// 宿主适配器黑盒验证：执行完整工具和真实钩子脚本，文件与命令均在 lite 内存世界中运行。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from '../../lite-fs.mjs';
import liteChildProcess from '../../lite-child_process.mjs';
import liteTimer from '../../lite-timer.mjs';
import { t_install as t_installNode } from '../../lite-cmd-node.mjs';
import { t_install as t_installOs } from '../../lite-cmd-os.mjs';
import mgr from '../../lite-cmd-mgr.mjs';
import liteAiAgent, { initAdapter } from '../../lite-ai-agent.mjs';

const FIXTURE = fileURLToPath(new URL('../fixtures/ai-agent/', import.meta.url));
const ROOT = '/mock/project';
const TRACE = '/mock/trace.jsonl';

// 私有：每次用例隔离环境，超时时钟通过 lite-timer 注入。
function f_world(virtual = false) {
  liteChildProcess.t_unmock();
  liteTimer.t_unmock();
  liteFs.t_unmock();
  liteFs.t_mock({ exclude: [FIXTURE] });
  if (virtual) liteTimer.t_mock({ now: 0 });
  liteChildProcess.t_mock(virtual ? { timers: liteTimer } : {});
  t_installNode();
  t_installOs();
  liteFs.mkdirSync(ROOT, { recursive: true });
}

// 私有：先卸载子进程，再归位时钟和文件系统。
function f_restore() {
  liteChildProcess.t_unmock();
  liteTimer.t_unmock();
  liteFs.t_unmock();
}

// 私有：宿主配置样本，保持两种原生 handler 形态。
function f_entry(protocol, matcher, ...names) {
  return { matcher, hooks: names.map((name) => protocol === 'zcode'
    ? { type: 'process', command: 'node', args: ['${ZCODE_PLUGIN_ROOT}/guard.mjs', name, TRACE], timeoutMs: 10000 }
    : { type: 'command', command: `node "$PLUGIN_ROOT/guard.mjs" ${name} ${TRACE}`, timeout: 10 }) };
}

// 私有：装配指定宿主，hooks 可由用例覆盖。
function f_agent(protocol = 'zcode', options = {}) {
  return initAdapter({ protocol, cwd: ROOT, pluginRoot: FIXTURE, ...options });
}

// 私有：经公共文件门面读取钩子留痕。
function f_trace() {
  return liteFs.existsSync(TRACE) ? liteFs.readFileSync(TRACE, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
}

/** 场景：包自引用保持单例，只公开初始化入口，每个实例的工具面由宿主决定。 */
test('公共入口与宿主工具面', async function test_公共入口与宿主工具面() {
  const self = await import('litenvi-node/lite-ai-agent.mjs');
  assert.equal(self.default, liteAiAgent, '包自引用保持同一模块');
  assert.equal(self.initAdapter, initAdapter, '具名入口同一实例');
  assert.deepEqual(Object.keys(liteAiAgent), ['initAdapter'], '配置加载、事件分发与登记表均不公开');
  assert.deepEqual(Object.keys(f_agent('codex')), ['protocol', 'exec_command', 'write_stdin', 'apply_patch'], 'Codex 保留自己的工具名称');
  assert.deepEqual(Object.keys(f_agent()), ['protocol', 'Bash', 'Read', 'Write', 'Edit', 'apply_patch'], 'ZCode 保留自己的工具名称');
  assert.notEqual(f_agent(), f_agent(), '同协议可初始化多个独立实例');
});

/** 场景：无 hooks 仍执行工具，返回宿主字段，不添加统一 value 包装。 */
test('可选 hooks 与真实命令效果', async function test_可选_hooks_与真实命令效果() {
  f_world();
  try {
    const zcode = await f_agent().Bash({ command: 'echo 你好' });
    assert.equal(zcode.stdout, '你好\n', 'Bash 返回命令输出');
    assert.equal(zcode.exitCode, 0, 'Bash 保留 exitCode');
    assert.equal(zcode.interrupted, false, '前台命令未被中断');
    const codex = await f_agent('codex').exec_command({ cmd: 'echo codex', workdir: ROOT });
    assert.equal(codex.output, 'codex\n', 'Codex 保留 output');
    assert.equal(codex.exit_code, 0, 'Codex 保留 exit_code');
    assert.equal('value' in codex, false, '不包装统一工具结果');
    assert.equal(f_trace().length, 0, '没有 hooks 不启动钩子');
  } finally { f_restore(); }
});

/** 场景：初始化读取对象或路径配置，快照隔离；坏 JSON、缺文件和配置形态错误均明确报错。 */
test('初始化配置读取与校验', async function test_初始化配置读取与校验() {
  f_world();
  try {
    const config = { hooks: { PreToolUse: [f_entry('zcode', 'Bash', 'before')] } };
    liteFs.writeFileSync('/mock/hooks.json', JSON.stringify(config));
    await f_agent('zcode', { hooks: '/mock/hooks.json' }).Bash({ command: 'echo path' });
    const agent = f_agent('zcode', { hooks: config });
    config.hooks.PreToolUse.length = 0;
    await agent.Bash({ command: 'echo snapshot' });
    assert.deepEqual(f_trace().map((item) => item.name), ['before', 'before'], '路径读取和对象快照均生效');
    liteFs.writeFileSync('/mock/broken.json', '{ bad');
    assert.throws(() => f_agent('zcode', { hooks: '/mock/broken.json' }), /不是合法 JSON/, '坏 JSON 不接受');
    assert.throws(() => f_agent('zcode', { hooks: '/mock/missing.json' }), /读取失败/, '缺文件不接受');
    for (const hooks of [null, { hooks: [] }, { hooks: { PreToolUse: {} } }, { hooks: { PreToolUse: [{ matcher: '' }] } }, { hooks: { PreToolUse: [{ matcher: 'Bash' }] } }]) {
      assert.throws(() => f_agent('zcode', { hooks }), TypeError, '坏配置明确报错');
    }
    assert.throws(() => f_agent('unknown'), /未支持宿主协议/, '未知协议拒绝初始化');
    assert.throws(() => f_agent('zcode', { pluginRoot: '' }), /pluginRoot/, '插件根校验');
    assert.throws(() => f_agent('zcode', { env: { A: 1 } }), /env 的值/, '环境值须为字符串');
  } finally { f_restore(); }
});

/** 场景：ZCode 自动发出前后事件，工具结果完整传入 PostToolUse；按配置顺序执行，环境与 cwd 原样送达。 */
test('ZCode 前后 hooks 与载荷', async function test_ZCode_前后_hooks_与载荷() {
  f_world();
  try {
    const agent = f_agent('zcode', { env: { HOOK_MARK: 'mark' }, hooks: { hooks: {
      PreToolUse: [f_entry('zcode', 'Edit|Bash', 'a', 'b'), f_entry('zcode', 'Bash', 'c')],
      PostToolUse: [f_entry('zcode', 'Bash', 'after')],
    } } });
    const result = await agent.Bash({ command: 'echo yes', description: '说明' });
    const trace = f_trace();
    assert.deepEqual(trace.map((item) => item.name), ['a', 'b', 'c', 'after'], '按顺序触发全部命中 handler');
    assert.deepEqual(trace.map((item) => item.event), ['PreToolUse', 'PreToolUse', 'PreToolUse', 'PostToolUse'], '事件由适配器触发');
    assert.deepEqual(trace[0].input, { command: 'echo yes', description: '说明' }, '原始工具参数送入钩子');
    assert.deepEqual([trace[0].tool, trace[0].payloadCwd, trace[0].processCwd, trace[0].pluginRoot, trace[0].mark], ['Bash', ROOT, ROOT, FIXTURE, 'mark'], '规范名、目录与环境一致');
    assert.deepEqual(trace.at(-1).response, result, '执行后的结果送入钩子');
  } finally { f_restore(); }
});

/** 场景：Codex exec_command 的 hooks 使用 Bash/command，workdir 与实际执行相同。 */
test('Codex 工具到 hooks 的规范映射', async function test_Codex_工具到_hooks_的规范映射() {
  f_world();
  try {
    liteFs.mkdirSync('/mock/other');
    const agent = f_agent('codex', { hooks: { hooks: { PreToolUse: [f_entry('codex', '^Bash$', 'codex')], PostToolUse: [f_entry('codex', '^Bash$', 'after')] } } });
    const result = await agent.exec_command({ cmd: 'pwd', workdir: '/mock/other' });
    assert.equal(result.output, '/mock/other\n', '命令在指定目录执行');
    const trace = f_trace();
    assert.equal(trace[1].response.exit_code, 0, '完成钩子保留 Codex 返回字段');
    assert.equal(trace[1].response.output, result.output, '完成钩子包含命令完整输出');
    assert.deepEqual(trace.map((item) => [item.tool, item.payloadCwd, item.processCwd, item.input]), [['Bash', '/mock/other', '/mock/other', { command: 'pwd' }], ['Bash', '/mock/other', '/mock/other', { command: 'pwd' }]], 'hook 参数遵循宿主转换');
  } finally { f_restore(); }
});

/** 场景：不匹配的条目不启动钩子，仍执行工具；matcher 大小写敏感。 */
test('matcher 未命中与大小写', async function test_matcher_未命中与大小写() {
  f_world();
  try {
    const agent = f_agent('zcode', { hooks: { hooks: { PreToolUse: [f_entry('zcode', 'bash|Rewrite', 'never')] } } });
    await agent.Bash({ command: 'echo ok' });
    assert.deepEqual(f_trace(), [], '大小写或整词不匹配不启动 hook');
  } finally { f_restore(); }
});

/** 场景：执行前退出 2 拒绝，后续 handler 不执行，命令和文件均没有副作用。 */
test('拒绝短路且无副作用', async function test_拒绝短路且无副作用() {
  f_world();
  try {
    const agent = f_agent('zcode', { env: { HOOK_DENY: 'deny' }, hooks: { hooks: { PreToolUse: [f_entry('zcode', 'Write|Bash', 'deny', 'never'), f_entry('zcode', '.*', 'also-never')] } } });
    await assert.rejects(() => agent.Write({ file_path: ROOT + '/denied', content: 'x' }), { code: 'HOOK_BLOCKED', message: 'blocked by deny\n' }, '文件工具被拒绝');
    await assert.rejects(() => agent.Bash({ command: 'echo x > denied' }), /blocked by deny/, '命令工具被拒绝');
    assert.equal(liteFs.existsSync(ROOT + '/denied'), false, '拒绝没有文件副作用');
    assert.deepEqual(f_trace().map((item) => item.name), ['deny', 'deny'], '拒绝后不继续钩子');
  } finally { f_restore(); }
});

/** 场景：执行后拒绝返回错误，但不能撤销已经写入的文件。 */
test('执行后拒绝保留既有副作用', async function test_执行后拒绝保留既有副作用() {
  f_world();
  try {
    const agent = f_agent('zcode', { env: { HOOK_DENY: 'after' }, hooks: { hooks: { PostToolUse: [f_entry('zcode', 'Write', 'after')] } } });
    await assert.rejects(() => agent.Write({ file_path: ROOT + '/a', content: 'saved' }), { code: 'HOOK_BLOCKED' }, '执行后拒绝抛错');
    assert.equal(liteFs.readFileSync(ROOT + '/a', 'utf8'), 'saved', '执行后不能撤销副作用');
  } finally { f_restore(); }
});

/** 场景：非 2 退出不拦截，继续后续 hook 和工具。 */
test('非阻断 hook 失败', async function test_非阻断_hook_失败() {
  f_world();
  try {
    const agent = f_agent('zcode', { env: { HOOK_CRASH: 'crash' }, hooks: { hooks: { PreToolUse: [f_entry('zcode', 'Bash', 'crash', 'after')] } } });
    assert.equal((await agent.Bash({ command: 'echo ok' })).stdout, 'ok\n', '非阻断失败后仍执行工具');
    assert.deepEqual(f_trace().map((item) => item.name), ['crash', 'after'], '后续 hook 继续');
  } finally { f_restore(); }
});

/** 场景：结构化拒绝与输入改写由内部处理，命令使用改写后的参数。 */
test('结构化 hook 决定与输入改写', async function test_结构化_hook_决定与输入改写() {
  f_world();
  try {
    const hooks = { hooks: { PreToolUse: [f_entry('codex', '^Bash$', 'json')] } };
    const deny = f_agent('codex', { hooks, env: { HOOK_OUTPUT: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'no' } }) } });
    await assert.rejects(() => deny.exec_command({ cmd: 'echo denied' }), { code: 'HOOK_BLOCKED', message: 'no' }, 'JSON deny 拒绝工具');
    const update = f_agent('codex', { hooks, env: { HOOK_OUTPUT: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { command: 'echo changed' } } }) } });
    assert.equal((await update.exec_command({ cmd: 'echo original' })).output, 'changed\n', '执行更新后的命令');
  } finally { f_restore(); }
});

/** 场景：hook 超时使用 lite-timer，非阻断，随后工具继续运行。 */
test('hook 虚拟超时', async function test_hook_虚拟超时() {
  f_world(true);
  try {
    const agent = f_agent('zcode', { hooks: { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'process', command: 'node', args: ['-e', 'setInterval(() => {}, 1000)'], timeoutMs: 20 }] }] } } });
    const pending = agent.Bash({ command: 'echo after' });
    await liteTimer.t_advanceMs(19);
    await liteTimer.t_advanceMs(1);
    assert.equal((await pending).stdout, 'after\n', 'hook 超时后工具继续');
  } finally { f_restore(); }
});

/** 场景：命中条目先校验所有 handler；非法类型、变量、正则、超时与无法启动的命令均不吞错。 */
test('hook 装配错误', async function test_hook_装配错误() {
  f_world();
  try {
    const run = (protocol, handler, matcher = 'Bash') => f_agent(protocol, { hooks: { hooks: { PreToolUse: [{ matcher, hooks: [handler] }] } } })[protocol === 'zcode' ? 'Bash' : 'exec_command'](protocol === 'zcode' ? { command: 'echo x' } : { cmd: 'echo x' });
    await assert.rejects(() => run('zcode', { type: 'command', command: 'node x' }), /process 型/, 'ZCode handler 类型校验');
    await assert.rejects(() => run('codex', { type: 'process', command: 'node', args: [] }), /command 型/, 'Codex handler 类型校验');
    await assert.rejects(() => run('zcode', { type: 'process', command: 'node', args: ['${MISSING}/x'] }), /未提供的变量/, '占位符缺失拒绝');
    await assert.rejects(() => run('codex', { type: 'command', command: 'node "$MISSING/x"' }), /未提供的变量/, '命令变量缺失拒绝');
    await assert.rejects(() => run('codex', { type: 'command', command: 'node x | cat' }), /不支持的 shell/, 'hook 命令只支持命令参数');
    await assert.rejects(() => run('zcode', { type: 'process', command: 'node', args: [], timeoutMs: 0 }), /有限正数/, '非法超时拒绝');
    await assert.rejects(() => run('codex', { type: 'command', command: 'node x', timeout: -1 }), /有限正数/, '秒超时校验');
    await assert.rejects(() => run('codex', { type: 'command', command: 'node x' }, '['), /合法正则/, '非法 matcher 拒绝');
    await assert.rejects(() => run('zcode', { type: 'process', command: 'no-such-command', args: [] }), /无法启动/, '启动错误抛出');
    const before = liteChildProcess.t_calls().length;
    const agent = f_agent('zcode', { hooks: { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'process', command: 'node', args: ['-e', '0'] }, { type: 'bad' }] }] } } });
    await assert.rejects(() => agent.Bash({ command: 'echo never' }), /process 型/, '条目内全部先校验');
    assert.equal(liteChildProcess.t_calls().length, before, '校验失败不启动进程');
  } finally { f_restore(); }
});

/** 场景：Read/Write/Edit 保留 ZCode 返回结构，要求先读并检查旧内容、唯一性与过期状态。 */
test('ZCode 文本文件工具', async function test_ZCode_文本文件工具() {
  f_world();
  try {
    const agent = f_agent();
    const file = ROOT + '/a';
    const created = await agent.Write({ file_path: file, content: 'one\none\n' });
    assert.deepEqual([created.type, created.filePath, created.originalFile], ['create', file, null], 'Write 返回宿主字段');
    assert.ok(created.structuredPatch.length, '保留结构化差异');
    await assert.rejects(() => f_agent().Edit({ file_path: file, old_string: 'one', new_string: 'two' }), /not been read/, '不同实例不共享读取状态');
    const read = await agent.Read({ file_path: file, offset: 2, limit: 1 });
    assert.deepEqual(read, { type: 'text', filePath: file, content: 'one', numLines: 1, startLine: 2, totalLines: 2 }, 'Read 保留宿主结构');
    await assert.rejects(() => agent.Edit({ file_path: file, old_string: 'one', new_string: 'two' }), /not unique/, '多匹配需要 replace_all');
    await assert.rejects(() => agent.Edit({ file_path: file, old_string: 'missing', new_string: 'two' }), /not found/, '缺少旧文本拒绝');
    const edited = await agent.Edit({ file_path: file, old_string: 'one', new_string: 'two', replace_all: true });
    assert.deepEqual([edited.oldString, edited.newString, edited.replaceAll, edited.originalFile], ['one', 'two', true, 'one\none\n'], 'Edit 保留原生字段');
    assert.equal(liteFs.readFileSync(file, 'utf8'), 'two\ntwo\n', '实际替换所有匹配');
    liteFs.writeFileSync(file, 'outside');
    await assert.rejects(() => agent.Write({ file_path: file, content: 'overwrite' }), /modified since read/, '外部修改后必须重读');
    await agent.Read({ file_path: file });
    assert.equal((await agent.Write({ file_path: file, content: 'updated' })).type, 'update', '重读后可更新');
  } finally { f_restore(); }
});

/** 场景：ZCode 文件工具异常发出 PostToolUseFailure，异常原文不丢失；失败没有成功事件。 */
test('ZCode 工具失败事件', async function test_ZCode_工具失败事件() {
  f_world();
  try {
    const agent = f_agent('zcode', { hooks: { hooks: { PostToolUseFailure: [f_entry('zcode', 'Read', 'failed')], PostToolUse: [f_entry('zcode', 'Read', 'never')] } } });
    await assert.rejects(() => agent.Read({ file_path: ROOT + '/missing' }), /ENOENT/, '原始文件错误抛出');
    assert.deepEqual(f_trace().map((item) => [item.event, item.name]), [['PostToolUseFailure', 'failed']], '只发失败事件');
    assert.match(f_trace()[0].error, /ENOENT/, '载荷带原始异常');
  } finally { f_restore(); }
});

/** 场景：非零命令退出仍产生 PostToolUse，保留真实退出码。 */
test('命令失败返回与完成事件', async function test_命令失败返回与完成事件() {
  f_world();
  try {
    const agent = f_agent('codex', { hooks: { hooks: { PostToolUse: [f_entry('codex', 'Bash', 'done')] } } });
    const result = await agent.exec_command({ cmd: 'node -e "process.exit(7)"' });
    assert.equal(result.exit_code, 7, '非零退出作为命令结果返回');
    assert.equal(f_trace()[0].event, 'PostToolUse', '非零退出仍是完成事件');
  } finally { f_restore(); }
});

/** 场景：Codex 会话返回 session_id，后续 poll 取得增量输出；另一实例不能访问会话。 */
test('Codex 执行会话与实例隔离', async function test_Codex_执行会话与实例隔离() {
  f_world();
  let release;
  try {
    const gate = new Promise((resolve) => { release = resolve; });
    mgr.command('node').t_onRun(async (_call, runBuiltin) => { await gate; return runBuiltin(); });
    const agent = f_agent('codex', { hooks: { hooks: { PostToolUse: [f_entry('codex', 'Bash', 'finished')] } } });
    const first = await agent.exec_command({ cmd: 'node -e "console.log(123)"', yield_time_ms: 1 });
    assert.equal(typeof first.session_id, 'number', '未完成返回会话号');
    assert.equal(first.exit_code, null, '未完成没有退出码');
    assert.deepEqual(f_trace(), [], '未完成不提前发完成事件');
    await assert.rejects(() => f_agent('codex').write_stdin({ session_id: first.session_id }), /未知执行会话/, '会话仅属于本实例');
    release();
    const done = await agent.write_stdin({ session_id: first.session_id, yield_time_ms: 1000 });
    assert.equal(done.output, '123\n', 'poll 返回未消费的输出');
    assert.equal(done.exit_code, 0, 'poll 返回退出码');
    assert.equal('session_id' in done, false, '完成不再返回会话号');
    assert.deepEqual(f_trace().map((item) => item.name), ['finished'], '完成钩子仅执行一次');
    await assert.rejects(() => agent.write_stdin({ session_id: first.session_id }), /未知执行会话/, '完成后清理会话');
  } finally { release?.(); mgr.command('node').t_onRun(null); f_restore(); }
});

/** 场景：两个宿主的补丁入参和返回形状不同，但都执行完整文件变化，hooks 保留各自输入。 */
test('两种宿主 apply_patch', async function test_两种宿主_apply_patch() {
  f_world();
  try {
    const codex = f_agent('codex', { hooks: { hooks: { PreToolUse: [f_entry('codex', '^Edit$', 'alias')] } } });
    const add = '*** Begin Patch\n*** Add File: a.txt\n+old\n*** End Patch';
    assert.match(await codex.apply_patch(add), /Success\./, 'Codex 返回工具文本');
    assert.deepEqual(f_trace()[0].input, { command: add }, 'Codex patch hook 使用 command');
    assert.equal(f_trace()[0].tool, 'apply_patch', '别名匹配不改变规范名');
    const zcode = f_agent();
    const update = await zcode.apply_patch({ patch_text: '*** Begin Patch\n*** Update File: a.txt\n*** Move to: sub/b.txt\n@@\n-old\n+new\n*** End Patch' });
    assert.equal(update.files[0].type, 'move', 'ZCode 返回结构化文件列表');
    assert.equal(liteFs.existsSync(ROOT + '/a.txt'), false, '移动删除原文件');
    assert.equal(liteFs.readFileSync(ROOT + '/sub/b.txt', 'utf8'), 'new\n', '移动写入新内容');
    await codex.apply_patch('*** Begin Patch\n*** Delete File: sub/b.txt\n*** End Patch');
    assert.equal(liteFs.existsSync(ROOT + '/sub/b.txt'), false, '删除补丁生效');
  } finally { f_restore(); }
});

/** 场景：坏补丁在校验阶段拒绝，不留下前面文件的部分变更。 */
test('补丁校验失败无部分修改', async function test_补丁校验失败无部分修改() {
  f_world();
  try {
    liteFs.writeFileSync(ROOT + '/existing', 'original\n');
    const patch = '*** Begin Patch\n*** Add File: new\n+created\n*** Update File: existing\n@@\n-missing\n+bad\n*** End Patch';
    await assert.rejects(() => f_agent('codex').apply_patch(patch), /上下文/, '上下文错误拒绝');
    assert.equal(liteFs.existsSync(ROOT + '/new'), false, '前面的新增也不施加');
    assert.equal(liteFs.readFileSync(ROOT + '/existing', 'utf8'), 'original\n', '原文件不改变');
    await assert.rejects(() => f_agent('codex').apply_patch('invalid'), /标记/, '非法补丁拒绝');
  } finally { f_restore(); }
});

/** 场景：不支持的宿主能力显式报错，不假装接受参数。 */
test('工具参数和能力边界', async function test_工具参数和能力边界() {
  f_world();
  try {
    const codex = f_agent('codex');
    await assert.rejects(() => codex.exec_command({ cmd: 'echo x', tty: true }), /PTY/, 'PTY 明确不支持');
    await assert.rejects(() => codex.exec_command({ cmd: 'echo x', shell: '/bin/zsh' }), /shell/, 'shell 覆盖明确不支持');
    await assert.rejects(() => codex.exec_command({ cmd: 'echo x', max_output_tokens: 1 }), /token/, 'token 截断明确不支持');
    await assert.rejects(() => codex.exec_command({ cmd: 'echo x', bogus: true }), /bogus/, '未知参数明确报错');
    await assert.rejects(() => codex.exec_command({ cmd: 'echo x', yield_time_ms: -1 }), /非负数/, '收集时间校验');
    await assert.rejects(() => f_agent().Bash({ command: 'echo x', run_in_background: true }), /后台/, '后台能力不虚构');
    await assert.rejects(() => f_agent().Bash({ command: 'echo x', timeout: 0 }), /有限正数/, '超时参数校验');
    await assert.rejects(() => f_agent().Write({ file_path: 'relative', content: 'x' }), /绝对路径/, '相对文件路径拒绝');
    assert.equal(path.isAbsolute(ROOT), true, '用例根目录为绝对路径');
  } finally { f_restore(); }
});

/** 场景：write_stdin 向持续运行的命令写入内容，轮询只返回新增输出，Ctrl-C 结束会话。 */
test('Codex stdin 与取消', async function test_Codex_stdin_与取消() {
  f_world();
  try {
    const agent = f_agent('codex');
    const first = await agent.exec_command({ cmd: 'cat', yield_time_ms: 1 });
    assert.equal(typeof first.session_id, 'number', 'cat 等待输入');
    const written = await agent.write_stdin({ session_id: first.session_id, chars: '你好\n', yield_time_ms: 1 });
    assert.equal(written.output, '你好\n', '输入到达进程并回显');
    const polled = await agent.write_stdin({ session_id: first.session_id, yield_time_ms: 1 });
    assert.equal(polled.output, '', '轮询不重复输出');
    const stopped = await agent.write_stdin({ session_id: first.session_id, chars: '\u0003' });
    assert.equal('session_id' in stopped, false, '取消后结束会话');
  } finally { f_restore(); }
});

/** 场景：Bash 命令超时使用注入时钟，返回宿主超时字段并完成事件。 */
test('ZCode 命令超时', async function test_ZCode_命令超时() {
  f_world(true);
  try {
    const pending = f_agent().Bash({ command: 'node -e "setInterval(() => {}, 1000)"', timeout: 20 });
    await liteTimer.t_advanceMs(0);
    await liteTimer.t_advanceMs(20);
    const result = await pending;
    assert.equal(result.status, 'timed_out', '返回超时状态');
    assert.equal(result.timedOut, true, '保留 timedOut');
    assert.equal(result.signal, 'SIGTERM', '超时终止进程');
  } finally { f_restore(); }
});
