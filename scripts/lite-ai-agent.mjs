// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-ai-agent：模拟本机 Codex App（CLI 0.171.0-alpha.13.2）与 ZCode 4.0.0 的工具交互。
// 公开入口仅 initAdapter({ protocol, hooks?, pluginRoot?, cwd?, env? })；每次初始化返回独立实例。
// codex 暴露 exec_command、write_stdin、apply_patch；zcode 暴露 Bash、Read、Write、Edit、apply_patch。
// 工具自行触发 PreToolUse 和 PostToolUse；ZCode 工具异常触发 PostToolUseFailure，再抛出原异常。
// hooks 可省略，给出时接受完整 { hooks: {事件: 条目数组} } 对象或 JSON 文件路径；初始化时快照配置。
// 命令和文件效果全部经 lite 门面，未 mock 时会执行真实 I/O；不调用模型，不启动真实 Agent 客户端。
// Codex 终端在 hooks 中规范名为 Bash，输入 command；apply_patch 为 command，并匹配 Edit/Write 别名。
// ZCode 使用工具原始名称和入参。PostToolUse 包含 tool_response，不将宿主工具结果包成统一 value 对象。
// 钩子 process/command、占位符、变量与 matcher 的规则沿用两种协议；命中 handler 顺序执行。
// 退出码 2 或结构化 deny/block 拒绝调用（Promise 抛 HOOK_BLOCKED）；执行后拦截不能撤销已产生的效果。
// 其他钩子退出错误继续执行；钩子无法启动直接抛错。结构化 updatedInput 仅作用于随后执行的工具输入。
// 边界：只模拟已声明的工具子集；不模拟模型循环、权限交互、MCP、远程工具、PTY、ZCode 后台任务、
// token 截断和完整 UI/审计上下文。未支持的参数明确报错；不提供 runCmd/remoteCall/destroyAdapter。
// 补丁严格匹配上下文，不实现宿主的模糊匹配；文本文件工具不支持图片/PDF/编码转换。
// 超时依赖 lite-child_process 的 timeout；SIGTERM 与超时区分沿用该门面现有能力限制。
// 依赖方向：lite-fs、lite-child_process、lite-process、shell-quote，以及包内工具模块；无全局登记表。
import shellQuote from 'shell-quote';
import path from 'node:path';
import liteFs from './lite-fs.mjs';
import liteChildProcess from './lite-child_process.mjs';
import liteTimer from './lite-timer.mjs';
import { liteProcess } from './lite-process.mjs';
import { i_createCodexTools, i_createZcodeTools } from './lib/i-ai-agent-tools.mjs';

const f_DENY_EXIT_CODE = 2; // 宿主口径：钩子以 2 退出即拦截，stderr 回给调用方
const f_KILL_SIGNAL = 'SIGTERM'; // 超时终止所用信号：以此收场记为超时
const f_MISSING_MARK = '\u0000litenvi-missing-variable:'; // 缺失变量回填的哨兵前缀（见 f_parseCommand）

// 私有方法：统一报错出口——配置与装配问题一律 TypeError，带 lite-ai-agent 前缀便于定位。
function f_fail(message) {
  throw new TypeError(`lite-ai-agent：${message}`);
}

// 私有方法：校验配置骨架——hooks 须为对象（按事件名分组），每个事件是条目数组，条目含非空
// matcher 与 hooks 数组。handler 的形态与协议相关，留到条目命中时由适配器校验（见 f_dispatch）。
function f_assertConfigShape(config, where) {
  if (config === null || typeof config !== 'object' || Array.isArray(config)) f_fail(`${where}须为对象`);
  const { hooks } = config;
  if (hooks === null || typeof hooks !== 'object' || Array.isArray(hooks)) f_fail(`${where}的 hooks 须为对象（按事件名分组）`);
  for (const [event, entries] of Object.entries(hooks)) {
    if (!Array.isArray(entries)) f_fail(`${where}的 hooks.${event} 须为数组`);
    entries.forEach((entry, index) => {
      const at = `${where}的 hooks.${event}[${index}]`;
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) f_fail(`${at}须为对象`);
      if (typeof entry.matcher !== 'string' || !entry.matcher) f_fail(`${at}的 matcher 须为非空字符串`);
      if (!Array.isArray(entry.hooks)) f_fail(`${at}的 hooks 须为数组`);
    });
  }
}

// 私有方法：${NAME} 占位符字面替换；引用未提供的变量即报错（调用方须保证 name 是字符串）。
function f_expandPlaceholders(text, vars, where) {
  return text.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (whole, name) => {
    if (!Object.hasOwn(vars, name)) f_fail(`${where}引用了未提供的变量 \${${name}}（请经 pluginRoot 或 env 提供）`);
    return vars[name];
  });
}

// 私有方法：把 command 型 handler 的命令串拆成命令与参数。变量展开经记录型环境对象进行——
// shell-quote 只在真正展开某个变量时读取它，未提供的变量回填哨兵，解析后据此报错（shell-quote
// 本身对缺失变量静默置空）；非字符串 token（管道、重定向、通配、注释、命令替换等）不支持。
function f_parseCommand(command, vars, where) {
  const env = new Proxy({}, {
    get(_target, name) {
      if (typeof name !== 'string') return undefined;
      return Object.hasOwn(vars, name) ? vars[name] : `${f_MISSING_MARK}${name}`;
    },
  });
  const parts = shellQuote.parse(command, env).map((token) => {
    if (typeof token !== 'string') f_fail(`${where}的命令含不支持的 shell 语法（仅支持命令与参数）：${JSON.stringify(token)}`);
    if (token.includes(f_MISSING_MARK)) f_fail(`${where}的命令引用了未提供的变量 ${token.replaceAll(f_MISSING_MARK, '$')}（请经 pluginRoot 或 env 提供）`);
    return token;
  });
  if (!parts[0]) f_fail(`${where}的命令为空`);
  return parts;
}

// 私有方法：超时字段校验——缺省不设超时；给出时须为有限正数，scale 把秒换算为毫秒。
function f_timeoutMs(value, field, scale, where) {
  if (value === undefined) return {};
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) f_fail(`${where}的 ${field} 须为有限正数`);
  return { timeoutMs: value * scale };
}

// 私有方法：编译 matcher 正则；非法正则带定位报错。
function f_regex(source, where) {
  try {
    return new RegExp(source);
  } catch (error) {
    return f_fail(`${where}的 matcher 不是合法正则：${error.message}`);
  }
}

// 私有方法：handler 须为对象。
function f_assertHandlerObject(handler, where) {
  if (handler === null || typeof handler !== 'object' || Array.isArray(handler)) f_fail(`${where}须为对象`);
}

// zcode 协议适配器：process 型 handler、整词 matcher、${…} 占位符、timeoutMs。
const f_zcodeAdapter = Object.freeze({
  validateHandler(handler, where) {
    f_assertHandlerObject(handler, where);
    if (handler.async || handler.executionMode === 'background') f_fail(`${where}尚不支持后台钩子`);
    if (handler.type !== 'process') f_fail(`${where}：zcode 宿主仅支持 process 型 handler，得到 ${JSON.stringify(handler.type ?? null)}`);
    if (typeof handler.command !== 'string' || !handler.command) f_fail(`${where}的 command 须为非空字符串`);
    if (!Array.isArray(handler.args) || handler.args.some((arg) => typeof arg !== 'string')) f_fail(`${where}的 args 须为字符串数组`);
  },
  planHook(handler, vars, where) {
    return {
      command: f_expandPlaceholders(handler.command, vars, where),
      args: handler.args.map((arg) => f_expandPlaceholders(arg, vars, where)),
      ...f_timeoutMs(handler.timeoutMs, 'timeoutMs', 1, where),
    };
  },
  matchTool(matcher, toolName, where) {
    return f_regex(`^(?:${matcher})$`, where).test(toolName);
  },
});

// codex 协议适配器：command 型 handler（整条命令串）、matcher 直接作为正则、timeout 以秒计。
const f_codexAdapter = Object.freeze({
  validateHandler(handler, where) {
    f_assertHandlerObject(handler, where);
    if (handler.async || handler.executionMode === 'background') f_fail(`${where}尚不支持后台钩子`);
    if (handler.type !== 'command') f_fail(`${where}：codex 宿主仅支持 command 型 handler，得到 ${JSON.stringify(handler.type ?? null)}`);
    if (typeof handler.command !== 'string' || !handler.command.trim()) f_fail(`${where}的 command 须为非空命令串`);
  },
  planHook(handler, vars, where) {
    const [command, ...args] = f_parseCommand(handler.command, vars, where);
    return { command, args, ...f_timeoutMs(handler.timeout, 'timeout（秒）', 1000, where) };
  },
  matchTool(matcher, toolName, where) {
    return f_regex(matcher, where).test(toolName);
  },
});

// 私有方法：读钩子配置——传对象则原样校验后返回，传字符串则按路径经 lite-fs 读取 JSON；
// 结构不合法（hooks 不是对象、条目缺 matcher 等）明确报错。handler 形态留到条目命中时校验。
function f_loadHookConfig(source) {
  let config = source;
  const where = typeof source === 'string' ? `钩子配置 ${source}` : '钩子配置对象';
  if (typeof source === 'string') {
    let text;
    try {
      text = liteFs.readFileSync(source, 'utf8');
    } catch (error) {
      return f_fail(`${where} 读取失败：${error.message}`);
    }
    try {
      config = JSON.parse(text);
    } catch (error) {
      return f_fail(`${where} 不是合法 JSON：${error.message}`);
    }
  }
  f_assertConfigShape(config, where);
  return config;
}

// 私有方法：启动单个钩子并归一化执行结果。输出按字节收集、收场后一次解码（多字节字符跨 chunk
// 不撕裂）；启动失败（命令未登记、工作目录不存在等）属装配问题，上抛带定位的错误。
async function f_runHook(plan, { cwd, payload, vars, protocol, matcher, where }) {
  const options = { cwd, input: payload };
  if (plan.timeoutMs !== undefined) {
    options.timeout = plan.timeoutMs;
    options.killSignal = f_KILL_SIGNAL;
  }
  if (Object.keys(vars).length) options.env = { ...liteProcess.env, ...vars };
  const child = liteChildProcess.spawn(plan.command, plan.args, options);
  // 真实世界的原生 spawn 忽略 options.input，载荷须经 stdin 管道写入；内存世界的 stdin 是无人
  // 消费的空流，写入无副作用。钩子未读完 stdin 就退出造成的管道错误不属钩子结果，就地吸收。
  child.stdin?.on('error', () => {});
  child.stdin?.end(payload);
  const stdout = [];
  const stderr = [];
  child.stdout.on('data', (chunk) => stdout.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  child.stderr.on('data', (chunk) => stderr.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  let closed;
  try {
    closed = await liteChildProcess.waitForClose(child);
  } catch (error) {
    return f_fail(`${where}的钩子进程无法启动（${plan.command} ${plan.args.join(' ')}）：${error.message}`);
  }
  const code = closed.code ?? null;
  const signal = closed.signal ?? null;
  const timedOut = plan.timeoutMs !== undefined && signal === f_KILL_SIGNAL;
  return {
    protocol,
    matcher,
    command: plan.command,
    args: [...plan.args],
    timeoutMs: plan.timeoutMs ?? null,
    code,
    signal,
    stdout: Buffer.concat(stdout).toString('utf8'),
    stderr: Buffer.concat(stderr).toString('utf8'),
    timedOut,
    failed: timedOut || signal !== null || (code !== 0 && code !== f_DENY_EXIT_CODE),
  };
}

// 私有方法：一次事件的分发——匹配条目、校验并执行命中条目的 handler、汇总判定；拦截即短路。
async function f_dispatch({ adapter, protocol, config, event, toolName, toolInput, cwd, vars, aliases = [], extra = {} }) {
  if (typeof event !== 'string' || !event) f_fail('事件名须为非空字符串');
  if (typeof toolName !== 'string' || !toolName) f_fail('工具名须为非空字符串');
  if (toolInput !== undefined && (toolInput === null || typeof toolInput !== 'object')) f_fail('tool_input 须为对象');
  const result = { event, tool: toolName, decision: 'allow', reason: null, matched: false, runs: [], deniedBy: null };
  const entries = config.hooks[event];
  if (entries === undefined) return result;
  const payload = JSON.stringify({ hook_event_name: event, tool_name: toolName, cwd, tool_input: toolInput ?? {}, ...extra });
  for (const [entryIndex, entry] of entries.entries()) {
    const entryWhere = `hooks.${event}[${entryIndex}]`;
    if (![toolName, ...aliases].some((name) => adapter.matchTool(entry.matcher, name, entryWhere))) continue;
    result.matched = true;
    entry.hooks.forEach((handler, handlerIndex) => adapter.validateHandler(handler, `${entryWhere}.hooks[${handlerIndex}]`));
    for (const [handlerIndex, handler] of entry.hooks.entries()) {
      const where = `${entryWhere}.hooks[${handlerIndex}]`;
      const run = await f_runHook(adapter.planHook(handler, vars, where), { cwd, payload, vars, protocol, matcher: entry.matcher, where });
      result.runs.push(run);
      let structured;
      if (run.code === 0 && run.stdout.trimStart().startsWith('{')) {
        try { structured = JSON.parse(run.stdout); }
        catch { run.failed = true; }
      }
      const output = structured?.hookSpecificOutput?.hookEventName === event ? structured.hookSpecificOutput : undefined;
      if (output?.permissionDecision === 'ask') f_fail('尚不支持交互式钩子权限询问');
      if (structured?.continue === false) f_fail('尚不支持钩子 continue: false');
      if (event === 'PreToolUse' && output?.updatedInput !== undefined) result.updatedInput = output.updatedInput;
      if (run.code === f_DENY_EXIT_CODE || output?.permissionDecision === 'deny' || structured?.decision === 'block') {
        result.decision = 'deny';
        result.reason = run.stderr || output?.permissionDecisionReason || structured?.reason || '工具调用被钩子拒绝';
        result.deniedBy = run;
        return result;
      }
    }
  }
  return result;
}

// 私有：把拒绝变为工具调用错误，保留诊断原因而不改变成功结果的形状。
function f_block(reason) {
  const error = new Error(reason || '工具调用被钩子拒绝');
  error.code = 'HOOK_BLOCKED';
  throw error;
}

// 外部：初始化指定宿主的独立工具适配器，配置读取与事件管线均为私有实现。
export function initAdapter({ protocol = 'zcode', hooks, pluginRoot, cwd = liteProcess.cwd(), env = {} } = {}) {
  const adapter = protocol === 'codex' ? f_codexAdapter : protocol === 'zcode' ? f_zcodeAdapter : null;
  if (!adapter) f_fail(`未支持宿主协议「${String(protocol)}」，可用：zcode、codex`);
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) f_fail('cwd 须为绝对路径');
  if (pluginRoot !== undefined && (typeof pluginRoot !== 'string' || !pluginRoot)) f_fail('pluginRoot 须为非空字符串');
  if (!env || typeof env !== 'object' || Array.isArray(env)) f_fail('env 须为对象');
  if (Object.values(env).some((value) => typeof value !== 'string')) f_fail('env 的值须为字符串');
  const config = structuredClone(hooks === undefined ? { hooks: {} } : f_loadHookConfig(hooks));
  const vars = { ...(pluginRoot === undefined ? {} : { ZCODE_PLUGIN_ROOT: pluginRoot, PLUGIN_ROOT: pluginRoot }), ...env };
  const dispatch = (event, toolName, toolInput, options = {}) => f_dispatch({
    adapter, protocol, config, event, toolName, toolInput, cwd: options.cwd ?? cwd, vars,
    aliases: options.aliases ?? [], extra: options.extra ?? {},
  });
  const host = {
    cwd, env: { ...liteProcess.env, ...vars },
    async invoke(toolName, input, execute, options = {}) {
      const snapshot = structuredClone(input);
      const before = await dispatch('PreToolUse', toolName, snapshot, options);
      if (before.decision === 'deny') f_block(before.reason);
      const effective = before.updatedInput ?? snapshot;
      let value;
      try { value = await execute(effective); }
      catch (error) {
        if (protocol === 'zcode') {
          // 失败钩子的装配错误不覆盖原始工具异常，作为 cause 保留。
          try { await dispatch('PostToolUseFailure', toolName, effective, { ...options, extra: { error: error.message, is_interrupt: false } }); }
          catch (hookError) { error.cause ??= hookError; }
        }
        throw error;
      }
      const after = await dispatch('PostToolUse', toolName, effective, { ...options, extra: { tool_response: value } });
      if (after.decision === 'deny') f_block(after.reason);
      return value;
    },
  };
  const dependencies = { fs: liteFs, childProcess: liteChildProcess, timers: liteTimer };
  if (protocol === 'codex') {
    const execution = i_createCodexTools(host, dependencies);
    return Object.freeze({
      protocol,
      // 外部：执行 Codex 终端工具，保留其参数与结果契约。
      exec_command(input) { return execution.i_execCommand(input); },
      // 外部：向 Codex 执行会话写输入或轮询输出。
      write_stdin(input) { return execution.i_writeStdin(input); },
      // 外部：执行 Codex freeform 补丁工具。
      apply_patch(patch) { return execution.i_applyPatch(patch); },
    });
  }
  const execution = i_createZcodeTools(host, dependencies);
  return Object.freeze({
    protocol,
    // 外部：执行 ZCode 前台终端工具。
    Bash(input) { return execution.i_bash(input); },
    // 外部：读取 ZCode 文本文件并记录已知内容。
    Read(input) { return execution.i_read(input); },
    // 外部：通过 ZCode 文件工具创建或覆盖内容。
    Write(input) { return execution.i_write(input); },
    // 外部：通过 ZCode 文件工具替换指定文本。
    Edit(input) { return execution.i_edit(input); },
    // 外部：执行 ZCode 对象形式的补丁工具。
    apply_patch(input) { return execution.i_applyPatch(input); },
  });
}

export default { initAdapter };
