// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-ai-agent：模拟 AI Agent 宿主的钩子管线——读宿主钩子配置、按工具名匹配条目、启动钩子、
// 汇总执行结果，供测试驱动「工具调用 → 宿主钩子 → 放行或拦截」的完整链路（钩子是真实脚本，
// 守卫等被测逻辑原样执行）。无 mock 开关：自身不持有世界状态，环境边界全部经 lite-fs（读配置）
// 与 lite-child_process（启动钩子）门面——两门面未 mock 时读真实文件、起真实子进程；mock 后读
// 内存卷、经内存命令分派在进程内执行钩子脚本（node 命令集须显式安装；虚拟 node 只能加载真实
// 磁盘上的脚本，钩子工作目录须在世界里存在）。
// 宿主协议适配器（首批两种；其余宿主经 registerAdapter 按同一形状扩展）：
// - zcode：process 型 handler（command + args 数组）。command 与 args 里的 ${ZCODE_PLUGIN_ROOT}
//   占位符以 pluginRoot 字面替换；matcher 对工具名整词匹配（自动加 ^(?:…)$ 锚点）；超时取 timeoutMs。
// - codex：command 型 handler（整条命令串）。命令串经 shell-quote 拆成命令与参数：双引号内与
//   裸写的 $VAR / ${VAR} 以变量表展开（单引号内不展开），引用未提供的变量明确报错而不静默置空；
//   管道、重定向、通配、注释、命令替换等 shell 语法不支持（明确报错）。matcher 作为正则直接匹配
//   工具名（锚点由配置自带）；超时取 timeout（秒）。
// 变量表：pluginRoot 同时提供 ZCODE_PLUGIN_ROOT 与 PLUGIN_ROOT，再叠加调用方给的 env；变量表
// 同时作为钩子进程的环境增量（叠加在继承环境之上），两协议同口径。
// 载荷与工作目录：stdin 为 JSON 的 { hook_event_name, tool_name, cwd, tool_input }（tool_input 原样
// 透传，不做宿主间字段归一）；钩子工作目录取 createHost 的 cwd（缺省宿主当前目录），单次调用可覆盖，
// 载荷里的 cwd 与之同值。内存世界经 options.input 暂存为 fd 0，真实世界写 stdin 管道——钩子脚本
// 两种世界下都用 liteFs.readFileSync(0) 读到同一载荷。
// 钩子判定（两协议同口径）：按配置顺序执行 matcher 命中的全部条目、条目内按序执行全部 handler
//（命中条目的全部 handler 先校验形态再执行）。退出码 2 = 拦截——stderr 原文作为 reason，后续
// 钩子不再执行；退出码 0 = 放行并继续；其他退出码、被信号终止或超时属非阻断错误——不拦截，记入
// runs[].failed（超时另记 timedOut）供调用方断言。钩子进程无法启动（命令未登记、工作目录不存在等）
// 属装配问题：直接抛错，不吞成放行。
// 超时按缺省 killSignal（SIGTERM）收场即记为 timedOut；到期的时钟取决于 lite-child_process 的超时
// 时钟（t_mock({ timers }) 可注入）。注入时钟时若在钩子脚本加载完成前就推进到期，文件形态脚本的
// 模块加载不会被取消，脚本仍会在终止后开始执行（可能留下真实定时器使测试进程无法退出）——演示或
// 验证超时请用 -e 内联钩子，或使用真实超时值。
// 结果对象：{ event, tool, decision: 'allow'|'deny', reason, matched, runs, deniedBy }——matched 表示
// 配置里是否有条目命中该工具名；runs 每项含 protocol、matcher、command、args、timeoutMs、code、
// signal、stdout、stderr、timedOut、failed。配置里没有该事件时直接放行（matched 为 false）。
// 未覆盖面（如实声明）：不解析钩子 stdout 的结构化决定（如 JSON 输出）；不实现工具效果——写文件、
// 执行命令由调用方在放行后自行施加（invokeTool 的 effect 回调承接）；不归一化宿主工具名（如
// Codex 的 functions.* 前缀由配置 matcher 负责）；只在 PreToolUse 上验证过，其他事件名按同一载荷分发。
// 适配器登记表为模块级单例：经同一 specifier 导入（含动态 import）共享；重复登记同名协议报错，
// 不提供注销。
// 依赖方向（无环）：lite-fs、lite-child_process、lite-process、shell-quote；不被其他 lite-* 依赖。
import shellQuote from 'shell-quote';
import liteFs from './lite-fs.mjs';
import liteChildProcess from './lite-child_process.mjs';
import { liteProcess } from './lite-process.mjs';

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

// 适配器登记表（模块级单例）。
const f_adapters = new Map([['zcode', f_zcodeAdapter], ['codex', f_codexAdapter]]);

// 外部方法：登记宿主协议适配器，供 createHost 按名选用——适配器形状为
// { validateHandler(handler, where), planHook(handler, vars, where) → { command, args, timeoutMs? },
// matchTool(matcher, toolName, where) }，三个方法须齐备；同名协议重复登记报错。返回登记后的适配器。
export function registerAdapter(name, adapter) {
  if (typeof name !== 'string' || !name) f_fail('协议名须为非空字符串');
  if (f_adapters.has(name)) f_fail(`宿主协议「${name}」已登记`);
  if (adapter === null || typeof adapter !== 'object' || Array.isArray(adapter)) f_fail(`协议「${name}」的适配器须为对象`);
  for (const member of ['validateHandler', 'planHook', 'matchTool']) {
    if (typeof adapter[member] !== 'function') f_fail(`协议「${name}」的适配器缺少方法 ${member}`);
  }
  const registered = Object.freeze({ ...adapter });
  f_adapters.set(name, registered);
  return registered;
}

// 外部方法：取已登记的适配器；未登记的协议在报错里列出可用名单。
export function getAdapter(name) {
  const adapter = f_adapters.get(name);
  if (!adapter) f_fail(`未登记宿主协议「${String(name)}」，已登记：${[...f_adapters.keys()].join('、')}`);
  return adapter;
}

// 外部方法：读钩子配置——传对象则原样校验后返回，传字符串则按路径经 lite-fs 读取 JSON；
// 结构不合法（hooks 不是对象、条目缺 matcher 等）明确报错。handler 形态留到条目命中时校验。
export function loadHookConfig(source) {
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
async function f_dispatch({ adapter, protocol, config, event, toolName, toolInput, cwd, vars }) {
  if (typeof event !== 'string' || !event) f_fail('事件名须为非空字符串');
  if (typeof toolName !== 'string' || !toolName) f_fail('工具名须为非空字符串');
  if (toolInput !== undefined && (toolInput === null || typeof toolInput !== 'object')) f_fail('tool_input 须为对象');
  const result = { event, tool: toolName, decision: 'allow', reason: null, matched: false, runs: [], deniedBy: null };
  const entries = config.hooks[event];
  if (entries === undefined) return result;
  const payload = JSON.stringify({ hook_event_name: event, tool_name: toolName, cwd, tool_input: toolInput ?? {} });
  for (const [entryIndex, entry] of entries.entries()) {
    const entryWhere = `hooks.${event}[${entryIndex}]`;
    if (!adapter.matchTool(entry.matcher, toolName, entryWhere)) continue;
    result.matched = true;
    entry.hooks.forEach((handler, handlerIndex) => adapter.validateHandler(handler, `${entryWhere}.hooks[${handlerIndex}]`));
    for (const [handlerIndex, handler] of entry.hooks.entries()) {
      const where = `${entryWhere}.hooks[${handlerIndex}]`;
      const run = await f_runHook(adapter.planHook(handler, vars, where), { cwd, payload, vars, protocol, matcher: entry.matcher, where });
      result.runs.push(run);
      if (run.code === f_DENY_EXIT_CODE) {
        result.decision = 'deny';
        result.reason = run.stderr;
        result.deniedBy = run;
        return result;
      }
    }
  }
  return result;
}

// 私有方法：工具调用——先过 PreToolUse；拦截时不施加效果，放行后执行 effect 并带回其返回值。
async function f_invokeTool(runHooks, toolName, toolInput, effect) {
  const result = await runHooks('PreToolUse', toolName, toolInput);
  if (result.decision === 'deny') return { blocked: true, reason: result.reason, value: undefined, result };
  const value = typeof effect === 'function' ? await effect(toolInput ?? {}) : undefined;
  return { blocked: false, reason: null, value, result };
}

// 外部方法：创建模拟宿主。protocol 选适配器（缺省 zcode）；config 为钩子配置对象或其文件路径；
// pluginRoot 提供占位符与变量表；cwd 为钩子工作目录与载荷里的 cwd（缺省宿主当前目录）；env 追加
// 变量（值须为字符串）。返回冻结的宿主对象：
// - runHooks(event, toolName, toolInput, { cwd }?)：分发任意事件；
// - dispatchToolCall(toolName, toolInput, { cwd }?)：PreToolUse 的快捷方式；
// - invokeTool(toolName, toolInput, effect?)：放行后施加工具效果。
export function createHost({ protocol = 'zcode', config, pluginRoot, cwd, env } = {}) {
  const adapter = getAdapter(protocol);
  const hookConfig = loadHookConfig(config);
  if (pluginRoot !== undefined && (typeof pluginRoot !== 'string' || !pluginRoot)) f_fail('pluginRoot 须为非空字符串');
  if (env !== undefined && (env === null || typeof env !== 'object' || Array.isArray(env))) f_fail('env 须为对象');
  if (env !== undefined && Object.values(env).some((value) => typeof value !== 'string')) f_fail('env 的值须为字符串');
  const vars = {
    ...(pluginRoot === undefined ? {} : { ZCODE_PLUGIN_ROOT: pluginRoot, PLUGIN_ROOT: pluginRoot }),
    ...(env ?? {}),
  };
  const runHooks = (event, toolName, toolInput, { cwd: callCwd = cwd ?? liteProcess.cwd() } = {}) =>
    f_dispatch({ adapter, protocol, config: hookConfig, event, toolName, toolInput, cwd: callCwd, vars });
  return Object.freeze({
    protocol,
    runHooks,
    dispatchToolCall: (toolName, toolInput, options) => runHooks('PreToolUse', toolName, toolInput, options),
    invokeTool: (toolName, toolInput, effect) => f_invokeTool(runHooks, toolName, toolInput, effect),
  });
}

// 外部方法：一次性分发 PreToolUse——等价于按 options 建宿主后调用 dispatchToolCall。
export function dispatchToolCall(toolName, toolInput, options) {
  return createHost(options).dispatchToolCall(toolName, toolInput);
}

export default { loadHookConfig, createHost, dispatchToolCall, registerAdapter, getAdapter };
