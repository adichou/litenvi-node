// lite-ai-agent 门面的黑盒用例：模拟宿主经内存世界驱动真实钩子脚本（fixtures/ai-agent——虚拟 node
// 只能加载真实文件），断言配置读取、匹配、占位符与变量展开、退出码判定、超时、装配错误与适配器扩展。
// 真实子进程对照收口在 native-reference.test.mjs；本文件保持 mock 世界语义。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from '../../lite-fs.mjs';
import liteOs from '../../lite-os.mjs';
import liteChildProcess from '../../lite-child_process.mjs';
import { t_install as t_installNode } from '../../lite-cmd-node.mjs';
import { liteProcess } from '../../lite-process.mjs';
import liteTimer from '../../lite-timer.mjs';
import liteAiAgent, { createHost, dispatchToolCall, getAdapter, loadHookConfig, registerAdapter } from '../../lite-ai-agent.mjs';

const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'ai-agent');
const PROJECT_ROOT = '/mock/project'; // 被测项目的假根：内存卷
const TRACE = '/mock/hook-trace/log.jsonl'; // 钩子样本的执行痕迹：内存卷

// 私有：zcode 形态的条目——每个 name 对应一个 process 型 handler，都指向钩子样本并记录到 trace。
function f_zcodeEntry(matcher, ...names) {
  return {
    matcher,
    hooks: names.map((name) => ({
      type: 'process', command: 'node', args: ['${ZCODE_PLUGIN_ROOT}/guard.mjs', name, TRACE], timeoutMs: 10000, statusMessage: '看板守卫',
    })),
  };
}

// 私有：装配内存世界——钩子样本所在目录留在真实磁盘（exclude），项目数据落内存卷；timers 为真时
// 注入独立超时钟。钩子的工作目录须在世界里存在。
function f_world({ timers = false, exclude = [] } = {}) {
  liteTimer.t_unmock();
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  liteFs.t_mock({ exclude: [FIXTURE_DIR, ...exclude] });
  if (timers) liteTimer.t_mock({ now: 0 });
  liteChildProcess.t_mock(timers ? { timers: liteTimer } : {});
  t_installNode();
  liteFs.mkdirSync(PROJECT_ROOT, { recursive: true });
}

// 私有：归位所有 mock 过的门面。
function f_restore() {
  liteChildProcess.t_unmock();
  liteTimer.t_unmock();
  liteFs.t_unmock();
}

// 私有：读钩子样本的执行痕迹（每行一条 JSON）。
function f_trace() {
  if (!liteFs.existsSync(TRACE)) return [];
  return liteFs.readFileSync(TRACE, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/** 场景：包自引用 specifier 与相对导入共享同一单例——适配器登记表是模块级单例，经 litenvi-node/lite-ai-agent.mjs 导入的宿主与库内部相对导入必须是同一实例（exports 变动先红）。 */
test('包自引用 specifier 与相对导入共享同一单例', async function test_包自引用_specifier_与相对导入共享同一单例() {
  // 输入：经包 specifier 动态导入本模块并与相对导入实例对比。
  const selfRef = await import('litenvi-node/lite-ai-agent.mjs');
  assert.equal(selfRef.default, liteAiAgent, '同一模块经不同 specifier 应共享同一实例');
  assert.equal(selfRef.createHost, createHost, '具名导出同样来自同一实例');
});

/** 场景：配置读取——对象原样校验返回、路径经 lite-fs 读取；结构不合法与 JSON 损坏带定位报错。 */
test('配置读取：对象原样返回、路径经 lite-fs 读取、结构不合法明确报错', function test_配置读取_对象原样返回_路径经_lite_fs_读取_结构不合法明确报错() {
  const object = { hooks: { PreToolUse: [f_zcodeEntry('Write', 'a')] } };
  assert.equal(loadHookConfig(object), object, '对象配置应原样返回');
  f_world();
  try {
    liteFs.writeFileSync('/mock/hooks.json', JSON.stringify(object));
    assert.deepEqual(loadHookConfig('/mock/hooks.json'), object, '路径配置应经 lite-fs 从内存卷读取');
    liteFs.writeFileSync('/mock/broken.json', '{ not json');
    assert.throws(() => loadHookConfig('/mock/broken.json'), /\/mock\/broken\.json 不是合法 JSON/, 'JSON 损坏应带路径报错');
    assert.throws(() => loadHookConfig('/mock/missing.json'), /\/mock\/missing\.json 读取失败/, '文件不存在应带路径报错');
  } finally { f_restore(); }
  assert.throws(() => loadHookConfig(undefined), /钩子配置对象须为对象/, '未给配置应报错');
  assert.throws(() => loadHookConfig({ hooks: [] }), /钩子配置对象的 hooks 须为对象/, 'hooks 须为对象');
  assert.throws(() => loadHookConfig({ hooks: { PreToolUse: { matcher: 'Write' } } }), /hooks\.PreToolUse 须为数组/, '事件须为数组');
  assert.throws(() => loadHookConfig({ hooks: { PreToolUse: [{ matcher: 'Write' }] } }), /hooks\.PreToolUse\[0\]的 hooks 须为数组/, '条目须含 hooks 数组');
  assert.throws(() => loadHookConfig({ hooks: { PreToolUse: [{ matcher: '', hooks: [] }] } }), /\[0\]的 matcher 须为非空字符串/, '条目须含非空 matcher');
});

/** 场景：zcode 协议——matcher 整词匹配；${ZCODE_PLUGIN_ROOT} 以 pluginRoot 字面展开；命中条目按配置顺序执行，载荷、工作目录与变量表如实传给钩子。 */
test('zcode：整词匹配、占位符展开、按配置顺序执行并回传载荷', async function test_zcode_整词匹配_占位符展开_按配置顺序执行并回传载荷() {
  f_world();
  try {
    const host = createHost({
      config: { hooks: { PreToolUse: [f_zcodeEntry('Edit|Write', 'file-a', 'file-b'), f_zcodeEntry('Bash|exec_command', 'bash-a')] } },
      pluginRoot: FIXTURE_DIR,
      cwd: PROJECT_ROOT,
      env: { HOOK_MARK: 'm1' },
    });
    const result = await host.dispatchToolCall('Write', { file_path: '/mock/project/a.js', content: 'x' });
    // 预期 1：放行；两个条目只有第一个命中，条目内两个 handler 按配置顺序各执行一次
    assert.deepEqual([result.decision, result.matched, result.reason, result.event, result.tool], ['allow', true, null, 'PreToolUse', 'Write'], '命中并放行');
    assert.deepEqual(result.runs.map((run) => run.args[1]), ['file-a', 'file-b'], '命中条目内的 handler 应按配置顺序执行');
    // 预期 2：占位符按 pluginRoot 字面展开，运行记录如实
    assert.deepEqual([result.runs[0].protocol, result.runs[0].command, result.runs[0].args[0], result.runs[0].matcher], ['zcode', 'node', path.join(FIXTURE_DIR, 'guard.mjs'), 'Edit|Write'], '占位符应展开为 pluginRoot');
    assert.deepEqual([result.runs[0].code, result.runs[0].signal, result.runs[0].failed, result.runs[0].timedOut, result.runs[0].timeoutMs, result.deniedBy], [0, null, false, false, 10000, null], '正常放行的运行记录');
    // 预期 3：载荷、工作目录与变量表（含环境增量）如实到达钩子
    const first = f_trace()[0];
    assert.deepEqual([first.event, first.tool, first.payloadCwd, first.processCwd], ['PreToolUse', 'Write', PROJECT_ROOT, PROJECT_ROOT], '载荷与工作目录应原样送达');
    assert.deepEqual(first.input, { file_path: '/mock/project/a.js', content: 'x' }, 'tool_input 应原样透传');
    assert.deepEqual([first.pluginRoot, first.zcodeRoot, first.mark], [FIXTURE_DIR, FIXTURE_DIR, 'm1'], 'pluginRoot 与 env 应作为钩子环境增量');
    // 预期 4：另一个工具名命中另一条目
    const second = await host.dispatchToolCall('exec_command', { command: 'atb status' });
    assert.deepEqual(second.runs.map((run) => run.args[1]), ['bash-a'], 'exec_command 应命中第二个条目');
  } finally { f_restore(); }
});

/** 场景：未命中与无配置事件——matcher 只做整词匹配（Rewrite 不算 Write、小写不算），未命中不调起任何进程；配置里没有的事件直接放行。 */
test('zcode：未命中工具不调起任何进程，事件不存在直接放行', async function test_zcode_未命中工具不调起任何进程_事件不存在直接放行() {
  f_world();
  try {
    const host = createHost({ config: { hooks: { PreToolUse: [f_zcodeEntry('Edit|Write', 'a')] } }, pluginRoot: FIXTURE_DIR, cwd: PROJECT_ROOT });
    const before = liteChildProcess.t_calls().length;
    const result = await host.dispatchToolCall('Rewrite', { file_path: '/x' });
    assert.deepEqual([result.decision, result.matched, result.runs.length, result.reason, result.deniedBy], ['allow', false, 0, null, null], '整词不匹配应直接放行');
    assert.equal((await host.dispatchToolCall('write', {})).matched, false, '匹配区分大小写');
    assert.equal(liteChildProcess.t_calls().length, before, '未命中不应调起任何进程');
    const missing = await host.runHooks('PostToolUse', 'Write', {});
    assert.deepEqual([missing.decision, missing.matched, missing.runs.length, missing.event], ['allow', false, 0, 'PostToolUse'], '配置里没有的事件应直接放行');
    assert.equal(liteChildProcess.t_calls().length, before, '无配置事件不应调起任何进程');
  } finally { f_restore(); }
});

/** 场景：拦截——钩子以 2 退出即拦截，stderr 原文作为原因；同条目后续 handler 与后续条目都不再执行。 */
test('zcode：退出码 2 拦截并短路，stderr 作为原因', async function test_zcode_退出码_2_拦截并短路_stderr_作为原因() {
  f_world();
  try {
    const host = createHost({
      config: { hooks: { PreToolUse: [f_zcodeEntry('Write', 'deny-a', 'after-a'), f_zcodeEntry('Write', 'after-b')] } },
      pluginRoot: FIXTURE_DIR,
      cwd: PROJECT_ROOT,
    });
    const result = await host.dispatchToolCall('Write', { file_path: '/x', deny: 'deny-a' });
    assert.deepEqual([result.decision, result.reason, result.runs.length], ['deny', 'blocked by deny-a\n', 1], '拦截应带 stderr 原因并短路');
    assert.equal(result.deniedBy, result.runs[0], 'deniedBy 应指向拦截的那次运行');
    assert.deepEqual([result.runs[0].code, result.runs[0].failed], [2, false], '正常拦截不算失败');
    assert.deepEqual(f_trace().map((item) => item.name), ['deny-a'], '拦截后不应继续执行其他钩子');
  } finally { f_restore(); }
});

/** 场景：非阻断错误——钩子以其他退出码收场不拦截，记 failed，后续钩子照常继续。 */
test('非阻断错误：其他退出码不拦截且后续钩子继续', async function test_非阻断错误_其他退出码不拦截且后续钩子继续() {
  f_world();
  try {
    const host = createHost({
      config: { hooks: { PreToolUse: [f_zcodeEntry('Write', 'crash-a'), f_zcodeEntry('Write', 'after-b')] } },
      pluginRoot: FIXTURE_DIR,
      cwd: PROJECT_ROOT,
    });
    const result = await host.dispatchToolCall('Write', { file_path: '/x', crash: 'crash-a' });
    assert.deepEqual([result.decision, result.reason, result.deniedBy], ['allow', null, null], '非 2 退出码不拦截');
    assert.deepEqual(result.runs.map((run) => [run.args[1], run.code, run.failed]), [['crash-a', 1, true], ['after-b', 0, false]], '出错的那次记 failed，后续钩子继续');
    assert.equal(result.runs[0].stderr, 'crashed in crash-a\n', '应带回钩子的 stderr');
  } finally { f_restore(); }
});

/** 场景：超时——注入独立超时钟，推进到期后以 SIGTERM 收场；记 timedOut 与 failed，不拦截。 */
test('超时：注入时钟推进到期后以 SIGTERM 收场，记 timedOut 不拦截', async function test_超时_注入时钟推进到期后以_SIGTERM_收场_记_timedOut_不拦截() {
  f_world({ timers: true });
  try {
    const host = createHost({
      config: { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'process', command: 'node', args: ['-e', 'setInterval(() => {}, 1000)'], timeoutMs: 20 }] }] } },
      pluginRoot: FIXTURE_DIR,
      cwd: PROJECT_ROOT,
    });
    const pending = host.dispatchToolCall('Bash', { command: 'sleep' });
    await liteTimer.t_advanceMs(19);
    await liteTimer.t_advanceMs(1);
    const result = await pending;
    assert.deepEqual([result.decision, result.reason], ['allow', null], '超时不拦截');
    assert.deepEqual([result.runs[0].timedOut, result.runs[0].signal, result.runs[0].code, result.runs[0].failed, result.runs[0].timeoutMs], [true, 'SIGTERM', null, true, 20], '超时应记 timedOut 并按信号收场');
  } finally { f_restore(); }
});

/** 场景：codex 协议——整条命令串经 shell-quote 拆分，双引号里的 $PLUGIN_ROOT 以变量表展开，带空格的路径保持单个参数。 */
test('codex：命令串拆分与 $PLUGIN_ROOT 展开，带空格路径保持单个参数', async function test_codex_命令串拆分与_PLUGIN_ROOT_展开_带空格路径保持单个参数() {
  // 带空格的真实插件根：临时目录里放一份转发到钩子样本的入口（虚拟 node 只能加载真实文件）
  liteFs.t_unmock();
  const spacedRoot = liteFs.mkdtempSync(path.join(liteOs.tmpdir(), 'lite ai agent-'));
  liteFs.writeFileSync(path.join(spacedRoot, 'guard.mjs'), `import ${JSON.stringify(new URL('../fixtures/ai-agent/guard.mjs', import.meta.url).href)};\n`);
  f_world({ exclude: [spacedRoot] });
  try {
    const host = createHost({
      protocol: 'codex',
      config: { hooks: { PreToolUse: [{ matcher: '^Bash$', hooks: [{ type: 'command', command: 'node "$PLUGIN_ROOT/guard.mjs" codex-bash ' + TRACE, timeout: 10, statusMessage: '看板守卫' }] }] } },
      pluginRoot: spacedRoot,
      cwd: PROJECT_ROOT,
    });
    const result = await host.dispatchToolCall('Bash', { command: 'atb status' });
    assert.deepEqual([result.decision, result.runs[0].protocol, result.runs[0].command, result.runs[0].timeoutMs], ['allow', 'codex', 'node', 10000], 'codex 的 timeout 以秒计，应换算为毫秒');
    assert.deepEqual(result.runs[0].args, [path.join(spacedRoot, 'guard.mjs'), 'codex-bash', TRACE], '双引号里展开后的带空格路径应保持单个参数');
    assert.deepEqual(f_trace().map((item) => [item.name, item.pluginRoot, item.tool]), [['codex-bash', spacedRoot, 'Bash']], '钩子应按拆分后的参数执行并拿到变量表');
  } finally {
    f_restore();
    liteFs.rmSync(spacedRoot, { recursive: true, force: true }); // 归位后门面透传，清理真实磁盘上的临时目录
  }
});

/** 场景：codex 协议——matcher 作为正则直接匹配（锚点与 functions.* 前缀都由配置负责）；变量表同时作为钩子进程的环境增量。 */
test('codex：matcher 直接作为正则、变量表作为环境增量', async function test_codex_matcher_直接作为正则_变量表作为环境增量() {
  f_world();
  try {
    const host = createHost({
      protocol: 'codex',
      config: { hooks: { PreToolUse: [{ matcher: '^Bash$|^(?:functions\\.)?exec_command$', hooks: [{ type: 'command', command: 'node "$PLUGIN_ROOT/guard.mjs" codex ' + TRACE, timeout: 10 }] }] } },
      pluginRoot: FIXTURE_DIR,
      cwd: PROJECT_ROOT,
      env: { HOOK_MARK: 'codex-env' },
    });
    for (const tool of ['Bash', 'exec_command', 'functions.exec_command']) {
      assert.equal((await host.dispatchToolCall(tool, {})).runs.length, 1, `${tool} 应命中 codex matcher`);
    }
    for (const tool of ['bash', 'my_exec_command', 'Write']) {
      assert.equal((await host.dispatchToolCall(tool, {})).matched, false, `${tool} 不应命中带锚点的 codex matcher`);
    }
    const last = f_trace().at(-1);
    assert.deepEqual([last.tool, last.pluginRoot, last.mark], ['functions.exec_command', FIXTURE_DIR, 'codex-env'], '工具名不归一化，变量表与 env 作为环境增量');
  } finally { f_restore(); }
});

/** 场景：装配错误不吞成放行——协议未登记、入参不合法、handler 类型不符、变量缺失、不支持的 shell 语法、非法 matcher、非法超时与命令未登记，均带定位报错。 */
test('装配错误：协议、入参、handler、变量、shell 语法、matcher、超时与命令未登记', async function test_装配错误_协议_入参_handler_变量_shell_语法_matcher_超时与命令未登记() {
  f_world();
  try {
    assert.throws(() => createHost({ protocol: 'claude', config: { hooks: {} } }), /未登记宿主协议「claude」，已登记：.*zcode.*codex/, '未知协议应列出已登记名单');
    assert.throws(() => createHost({ config: { hooks: {} }, pluginRoot: '' }), /pluginRoot 须为非空字符串/, 'pluginRoot 须为非空字符串');
    assert.throws(() => createHost({ config: { hooks: {} }, env: { A: 1 } }), /env 的值须为字符串/, 'env 的值须为字符串');
    const base = { pluginRoot: FIXTURE_DIR, cwd: PROJECT_ROOT };
    const zcode = (handler, tool = 'Write') => createHost({ ...base, config: { hooks: { PreToolUse: [{ matcher: 'Write', hooks: [handler] }] } } }).dispatchToolCall(tool, {});
    const codex = (handler, matcher = '^Write$') => createHost({ ...base, protocol: 'codex', config: { hooks: { PreToolUse: [{ matcher, hooks: [handler] }] } } }).dispatchToolCall('Write', {});
    await assert.rejects(() => zcode({ type: 'command', command: 'node x.mjs' }), /hooks\.PreToolUse\[0\]\.hooks\[0\]：zcode 宿主仅支持 process 型 handler，得到 "command"/, 'zcode 不接受 command 型 handler');
    await assert.rejects(() => zcode({ type: 'process', command: 'node', args: ['${MISSING_ROOT}/g.mjs'] }), /引用了未提供的变量 \$\{MISSING_ROOT\}/, '占位符变量缺失应报错');
    await assert.rejects(() => zcode({ type: 'process', command: 'node', args: ['-e', '0'], timeoutMs: 0 }), /timeoutMs 须为有限正数/, '非法超时应报错');
    await assert.rejects(() => zcode({ type: 'process', command: 'no-such-command', args: [] }), /hooks\[0\]的钩子进程无法启动（no-such-command ）.*ENOENT/, '命令未登记属装配问题，应抛错而不是放行');
    await assert.rejects(() => zcode({ type: 'process', command: 'node', args: [] }, ''), /工具名须为非空字符串/, '空工具名应报错');
    await assert.rejects(() => codex({ type: 'process', command: 'node', args: [] }), /codex 宿主仅支持 command 型 handler，得到 "process"/, 'codex 不接受 process 型 handler');
    await assert.rejects(() => codex({ type: 'command', command: 'node "$OTHER_ROOT/g.mjs" file' }), /命令引用了未提供的变量 \$OTHER_ROOT\/g\.mjs/, '命令串变量缺失应报错而不是置空');
    await assert.rejects(() => codex({ type: 'command', command: 'node g.mjs | cat' }), /命令含不支持的 shell 语法/, '管道等 shell 语法应报错');
    await assert.rejects(() => codex({ type: 'command', command: 'node g.mjs', timeout: -1 }), /timeout（秒） 须为有限正数/, '非法超时应报错');
    await assert.rejects(() => codex({ type: 'command', command: 'node g.mjs' }, '^(Write'), /matcher 不是合法正则/, '非法 matcher 应报错');
    // 命中条目的全部 handler 先校验再执行：有一个不合法时整条都不执行
    const before = liteChildProcess.t_calls().length;
    await assert.rejects(
      () => createHost({ ...base, config: { hooks: { PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'process', command: 'node', args: ['-e', '0'] }, { type: 'command', command: 'node x' }] }] } } }).dispatchToolCall('Write', {}),
      /hooks\[1\]：zcode 宿主仅支持 process 型 handler/,
      '条目内后面的 handler 不合法也应报错',
    );
    assert.equal(liteChildProcess.t_calls().length, before, 'handler 校验失败时不应调起任何进程');
  } finally { f_restore(); }
});

/** 场景：工具调用——拦截时不施加效果；放行后执行 effect 并带回返回值；未命中时直接施加效果。 */
test('工具调用：拦截时不施加效果，放行后执行 effect 并带回返回值', async function test_工具调用_拦截时不施加效果_放行后执行_effect_并带回返回值() {
  f_world();
  try {
    const host = createHost({ config: { hooks: { PreToolUse: [f_zcodeEntry('Write', 'guard')] } }, pluginRoot: FIXTURE_DIR, cwd: PROJECT_ROOT });
    const effects = [];
    const write = (input) => {
      effects.push(input.file_path);
      liteFs.writeFileSync(input.file_path, input.content);
      return 'written';
    };
    const denied = await host.invokeTool('Write', { file_path: '/mock/project/a.js', content: 'a', deny: 'guard' }, write);
    assert.deepEqual([denied.blocked, denied.reason, denied.value], [true, 'blocked by guard\n', undefined], '拦截应带原因且无返回值');
    assert.deepEqual(effects, [], '拦截时不应施加效果');
    assert.equal(liteFs.existsSync('/mock/project/a.js'), false, '拦截后文件不应写入');
    const allowed = await host.invokeTool('Write', { file_path: '/mock/project/a.js', content: 'a' }, write);
    assert.deepEqual([allowed.blocked, allowed.reason, allowed.value], [false, null, 'written'], '放行后应执行 effect 并带回返回值');
    assert.equal(liteFs.readFileSync('/mock/project/a.js', 'utf8'), 'a', '放行后效果应已施加');
    const unhooked = await host.invokeTool('Read', { file_path: '/mock/project/a.js' }, (input) => liteFs.readFileSync(input.file_path, 'utf8'));
    assert.deepEqual([unhooked.blocked, unhooked.value, unhooked.result.matched], [false, 'a', false], '未命中的工具直接施加效果');
    assert.equal((await host.invokeTool('Read', {})).value, undefined, '未提供 effect 时返回 undefined');
  } finally { f_restore(); }
});

/** 场景：适配器扩展——按同一形状登记新协议（command 型 + ${CLAUDE_PLUGIN_ROOT} 占位符）后可建宿主；缺方法、重复登记与非法协议名报错。 */
test('适配器扩展：registerAdapter 登记新协议后可建宿主，重复登记与缺方法报错', async function test_适配器扩展_registerAdapter_登记新协议后可建宿主_重复登记与缺方法报错() {
  f_world();
  try {
    const claude = registerAdapter('claude-code-sample', {
      validateHandler(handler, where) {
        if (handler.type !== 'command') throw new TypeError(`${where}：claude 仅支持 command 型`);
      },
      planHook(handler, vars) {
        return { command: 'node', args: handler.command.replaceAll('${CLAUDE_PLUGIN_ROOT}', vars.CLAUDE_PLUGIN_ROOT).split(' ') };
      },
      matchTool: (matcher, toolName) => new RegExp(`^(?:${matcher})$`).test(toolName),
    });
    assert.equal(getAdapter('claude-code-sample'), claude, '应返回登记后的适配器');
    const host = createHost({
      protocol: 'claude-code-sample',
      config: { hooks: { PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: '${CLAUDE_PLUGIN_ROOT}/guard.mjs claude ' + TRACE }] }] } },
      env: { CLAUDE_PLUGIN_ROOT: FIXTURE_DIR },
      cwd: PROJECT_ROOT,
    });
    const result = await host.dispatchToolCall('Write', { file_path: '/x' });
    assert.deepEqual([result.decision, result.runs[0].protocol, result.runs[0].args], ['allow', 'claude-code-sample', [path.join(FIXTURE_DIR, 'guard.mjs'), 'claude', TRACE]], '自定义协议应可建宿主并执行');
    assert.throws(() => registerAdapter('claude-code-sample', claude), /宿主协议「claude-code-sample」已登记/, '重复登记同名协议应报错');
    assert.throws(() => registerAdapter('half-baked', { validateHandler() {} }), /适配器缺少方法 planHook/, '适配器缺方法应报错');
    assert.throws(() => registerAdapter('', {}), /协议名须为非空字符串/, '空协议名应报错');
    assert.throws(() => getAdapter('trae'), /未登记宿主协议「trae」/, '未登记协议应报错');
  } finally { f_restore(); }
});

/** 场景：工作目录——单次调用可覆盖 cwd（钩子工作目录与载荷 cwd 同步变化）；未给 cwd 时取宿主当前目录；一次性分发与建宿主等价。 */
test('工作目录：单次调用覆盖 cwd，缺省取宿主当前目录，一次性分发等价', async function test_工作目录_单次调用覆盖_cwd_缺省取宿主当前目录_一次性分发等价() {
  f_world();
  liteProcess.t_unmock();
  try {
    liteFs.mkdirSync('/mock/other', { recursive: true });
    const options = { config: { hooks: { PreToolUse: [f_zcodeEntry('Bash', 'where')] } }, pluginRoot: FIXTURE_DIR, cwd: PROJECT_ROOT };
    const host = createHost(options);
    await host.dispatchToolCall('Bash', { command: 'pwd' }, { cwd: '/mock/other' });
    await host.dispatchToolCall('Bash', { command: 'pwd' });
    const oneShot = await dispatchToolCall('Bash', { command: 'pwd' }, options);
    assert.equal(oneShot.decision, 'allow', '一次性分发应正常放行');
    liteProcess.t_mock({ cwd: PROJECT_ROOT });
    await createHost({ config: options.config, pluginRoot: FIXTURE_DIR }).dispatchToolCall('Bash', { command: 'pwd' });
    assert.deepEqual(f_trace().map((item) => [item.payloadCwd, item.processCwd]), [['/mock/other', '/mock/other'], [PROJECT_ROOT, PROJECT_ROOT], [PROJECT_ROOT, PROJECT_ROOT], [PROJECT_ROOT, PROJECT_ROOT]], '载荷 cwd 与钩子工作目录应随单次调用或宿主当前目录变化');
  } finally {
    liteProcess.t_unmock();
    f_restore();
  }
});
