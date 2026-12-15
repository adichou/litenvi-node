// lite-cmd-git 门面用例（node:test 形态，可 `node --test` 或直跑）：git 命令集——调用 t_install 后向
// lite-cmd-mgr 登记（/mock-cmd/usr/bin/git）；执行入口经 lite-child_process.spawnSync('git',
// argv, options) 分派到达：调用统一记在 liteChildProcess.t_calls()，回包经 onRun 钩子注入
//（mgr.command('git').t_onRun 安装；返回 { status, stdout, stderr } 浅合并覆盖默认）、钩子返回
// undefined 视为未命中——回落内置 mini-git 真实语义（未装钩子同口径）。运行账本与清理
// 统一归 lite-child_process。内置 mini-git：仓库模型落在 lite-fs 内存卷的
// <cwd>/.git/ 下（HEAD/refs/heads/objects/index.json，对象 = 类型行 + blob 原始内容或
// commit/tree JSON），提供 init/add/commit/status/log/rev-parse/rev-list/branch/switch/
// checkout/merge-base/ls-files/symbolic-ref/show/diff 等命令；写命令核对返回值与实际状态变化。
// mgr 仅用于配置测试钩子；命令执行统一
// 经 liteChildProcess.spawn/spawnSync，断言依据子进程结果、调用记录与文件系统状态。
// 用例注释格式：方法级写测试场景；语句中「输入」部分标记输入；断言按「预期 1/2/…」逐条注释。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteChildProcess from '../../lite-child_process.mjs';
import { t_install } from '../../lite-cmd-git.mjs';
import { t_install as t_installOsCommands } from '../../lite-cmd-os.mjs';
import mgr from '../../lite-cmd-mgr.mjs';
import liteFs from '../../lite-fs.mjs';
import os from 'litenvi-node/lite-os.mjs';
import { t_mock as t_mockTimer, t_unmock as t_unmockTimer, t_advanceMs } from '../../lite-timer.mjs';

// 逐用例装配：mock 内存卷 + spawn 边界（git 执行唯一入口——新架构执行寻址须卷内 /mock-cmd
// 系统卷）；收尾卸载子进程运行态并摘除钩子。卷排除本仓库根（真实文件不落卷）
const REAL_ROOT = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
function f_setup() {
  t_install();
  t_installOsCommands(); // 子命令故障负向断言以 /bin/echo（非 Git 命令）为对照，须在册
  liteFs.t_mock({ exclude: [REAL_ROOT] });
  liteFs.mkdirSync('/mock/project', { recursive: true });
  liteFs.mkdirSync('/mock/root', { recursive: true });
  liteFs.mkdirSync('/mock/elsewhere', { recursive: true });
  liteChildProcess.t_mock();
  mgr.command('git').t_onRun(null);
  return () => {
    mgr.command('git').t_onRun(null);
    liteChildProcess.t_unmock();
    liteFs.t_unmock();
  };
}

// Git 执行器：复用内存卷并固定 cwd，每次调用均经 liteChildProcess.spawnSync 执行；
// 卷随用例丢弃（f_setup 收尾统一 unmock），跨用例仓库自然消失
function f_volumeGit(cwd) {
  liteFs.t_mock({ exclude: [REAL_ROOT] });
  liteFs.mkdirSync(cwd, { recursive: true });
  return (argv) => liteChildProcess.spawnSync('git', argv, { cwd, encoding: 'utf8' });
}
const f_write = (root, rel, text) => {
  liteFs.mkdirSync(path.dirname(path.join(root, ...rel.split('/'))), { recursive: true });
  liteFs.writeFileSync(path.join(root, ...rel.split('/')), text);
};

/** 场景：未 t_install 时仅导入模块不会登记命令，spawn/spawnSync 均按真实 Node 语义返回 ENOENT。
 * 置于文件首位（其余用例的 f_setup 均会 t_install，登记随进程存活）；且不 mock lite-fs——
 * ENOENT 在寻址层返回无需卷，mock 后的失败寻址会触发 /mock-cmd 持久卷惰性创建，
 * 破坏后续用例「首次 mock 时 /mock-cmd 尚不存在 → 惰性安装全部登记命令」的时序。 */
test('未 t_install 时执行返回 ENOENT', async function test_未_t_install_时执行返回_ENOENT() {
  liteChildProcess.t_mock();
  try {
    // 输入：不调用 t_install，直接 spawnSync('git', ['status'])
    const synced = liteChildProcess.spawnSync('git', ['status'], { encoding: 'utf8' });
    // 预期 1：同步执行启动失败且错误码为 ENOENT
    assert.equal(synced.status, null, '未登记的 git 应启动失败');
    assert.equal(synced.error?.code, 'ENOENT', '应按真实 Node 语义返回 ENOENT');
    // 输入：异步 spawn('git', ['status'])
    const child = liteChildProcess.spawn('git', ['status']);
    const error = await new Promise((resolve) => child.once('error', resolve));
    await liteChildProcess.waitForClose(child);
    // 预期 2：异步执行同样以 ENOENT 错误事件失败
    assert.equal(error?.code, 'ENOENT', '异步 spawn 也应以 ENOENT 错误事件失败');
  } finally {
    liteChildProcess.t_unmock();
  }
});

/** 场景：重复显式安装不覆盖既有脚本钩子和一次性故障，后续 Git 仍执行内置实现。 */
test('重复 t_install 保留钩子与故障配置', function test_重复_t_install_保留钩子与故障配置() {
  // 输入：连续两次 t_install 后检查钩子与故障配置存续。
  const done = f_setup();
  let remove;
  try {
    const git = f_volumeGit('/mock/project');
    assert.equal(git(['init', '-b', 'main']).status, 0, '安装后应能初始化仓库');
    let hookCalls = 0;
    mgr.command('git').t_onRun(() => { hookCalls++; });
    remove = mgr.command('git').t_inject({ subcommand: 'status', exit: 73, stderr: 'installed-fault', once: true });
    t_install();
    t_install();
    const failed = git(['status', '--porcelain']);
    assert.equal(failed.status, 73, '重复安装应保留已有故障');
    assert.equal(failed.stderr, 'installed-fault', '故障内容应保持不变');
    const recovered = git(['status', '--porcelain']);
    assert.equal(recovered.status, 0, '一次性故障消费后应回到内置 Git');
    assert.equal(recovered.stdout, '', '空仓库状态应为空');
    assert.equal(hookCalls, 1, '重复安装应保留原钩子，故障请求不执行钩子');
  } finally {
    remove?.();
    done();
  }
});

/** 场景：已跟踪文件经 rm 暂存删除，路径限定提交保留其他暂存变更。 */
  // 输入：连续两次 t_install 后检查钩子与故障配置存续。
test('暂存删除：rm、无匹配 add 与限定提交', function test_暂存删除_rm_无匹配_add_与限定提交() {
  // 输入：内存卷内依次执行 rm、空匹配 add 与路径限定提交。
  const done = f_setup();
  try {
    const root = '/mock/project';
    const git = args => liteChildProcess.spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(git(['init']).status, 0, '应初始化仓库');
    f_write(root, 'shared.json', '原内容');
    f_write(root, 'other.txt', '原内容');
    assert.equal(git(['add', '--', 'shared.json', 'other.txt']).status, 0, '应暂存初始文件');
    assert.equal(git(['commit', '-m', '初始']).status, 0, '应提交初始文件');
    f_write(root, 'other.txt', '其他暂存修改');
    assert.equal(git(['add', '--', 'other.txt']).status, 0, '应暂存无关修改');
    assert.equal(git(['rm', '-q', '--', 'shared.json']).status, 0, '应成功暂存删除');
    assert.equal(liteFs.existsSync(`${root}/shared.json`), false, '工作树文件应被删除');
    assert.equal(git(['ls-files', '--error-unmatch', '--', 'shared.json']).status, 1, '已删除路径不应在暂存区');
    assert.match(git(['status', '--porcelain']).stdout, /D  shared\.json/, '状态应显示已暂存删除');
    const failedAdd = git(['add', '-A', '--', 'shared.json']);
    assert.notEqual(failedAdd.status, 0, '磁盘与暂存区均无匹配路径时 add 应失败');
    assert.match(failedAdd.stderr, /pathspec/, '失败应说明路径不匹配');
    assert.equal(git(['commit', '--only', '-m', '删除共享文件', '--', 'shared.json']).status, 0, '限定提交应收录暂存删除');
    assert.equal(git(['show', 'HEAD:shared.json']).status, 128, '新提交不应包含已删除文件');
    assert.equal(git(['show', 'HEAD:other.txt']).stdout, '原内容', '限定提交不应卷入其他暂存修改');
    assert.match(git(['status', '--porcelain']).stdout, /M  other\.txt/, '其他修改应仍在暂存区');
    assert.doesNotMatch(git(['status', '--porcelain']).stdout, /shared\.json/, '已提交删除应退出工作区差异');
  } finally { done(); }
});

  // 输入：内存卷内依次执行 rm、空匹配 add 与路径限定提交。
/** 场景：删除有未保存修改或不存在的路径时拒绝且不改变任何文件。 */
test('git rm 保护未提交修改并拒绝无匹配路径', function test_git_rm_保护未提交修改并拒绝无匹配路径() {
  // 输入：对含未提交修改的文件与不存在路径执行 git rm。
  const done = f_setup();
  try {
    const root = '/mock/project';
    const git = args => liteChildProcess.spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(git(['init']).status, 0, '应初始化仓库');
    f_write(root, 'one.txt', '原内容');
    f_write(root, 'two.txt', '原内容');
    assert.equal(git(['add', '--', 'one.txt', 'two.txt']).status, 0, '应暂存文件');
    assert.equal(git(['commit', '-m', '初始']).status, 0, '应提交文件');
    f_write(root, 'two.txt', '未暂存修改');
    assert.notEqual(git(['rm', '--', 'one.txt', 'two.txt']).status, 0, '包含未暂存修改时应拒绝删除');
    assert.equal(liteFs.existsSync(`${root}/one.txt`), true, '失败时不得删除其他路径');
    assert.equal(liteFs.readFileSync(`${root}/two.txt`, 'utf8'), '未暂存修改', '失败时应保留修改内容');
    assert.notEqual(git(['rm', '--', 'missing.txt']).status, 0, '未跟踪路径应拒绝删除');
    assert.notEqual(git(['add', '-A', '--', 'one.txt', 'missing.txt']).status, 0, '混合路径存在无匹配项时 add 应失败');
    assert.match(git(['status', '--porcelain']).stdout, / M two\.txt/, '失败操作后未暂存修改仍应保留');
  } finally { done(); }
});
  // 输入：对含未提交修改的文件与不存在路径执行 git rm。

/** 场景：目录删除需要 -r，且未支持的选项不会静默改变文件。 */
test('git rm 目录保护及递归删除', function test_git_rm_目录保护及递归删除() {
  // 输入：对目录执行 git rm（含 -r 形态）。
  const done = f_setup();
  try {
    const root = '/mock/project';
    const git = args => liteChildProcess.spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(git(['init']).status, 0, '应初始化仓库');
    f_write(root, 'shared/a.txt', '内容');
    assert.equal(git(['add', '--', 'shared']).status, 0, '应暂存目录内容');
    assert.equal(git(['commit', '-m', '初始']).status, 0, '应提交目录内容');
    assert.notEqual(git(['rm', '--', 'shared']).status, 0, '未指定 -r 时应拒绝目录');
    assert.notEqual(git(['rm', '--cached', '--', 'shared/a.txt']).status, 0, '不支持的选项应明确失败');
    assert.equal(liteFs.existsSync(`${root}/shared/a.txt`), true, '失败后文件应仍然存在');
    assert.equal(git(['rm', '-r', '--', 'shared']).status, 0, '指定 -r 后应删除目录内已跟踪文件');
    assert.match(git(['status', '--porcelain']).stdout, /D  shared\/a\.txt/, '递归删除应进入暂存区');
  } finally { done(); }
  // 输入：对目录执行 git rm（含 -r 形态）。
});

/** 场景：Git 故障按子命令命中，同步与异步执行共享规则且忽略支持的全局选项。 */
test('Git 故障按子命令匹配并只在命中时消费', async function test_Git_故障按子命令匹配并只在命中时消费() {
  // 输入：注入指定子命令故障后交替执行命中与未命中命令。
  const done = f_setup();
  const removers = [];
  try {
    liteFs.mkdirSync('/mock/repo', { recursive: true });
    const git = args => liteChildProcess.spawnSync('git', args, { cwd: '/mock/repo', encoding: 'utf8' });
    assert.equal(git(['init']).status, 0, '应先初始化隔离仓库');
    liteFs.writeFileSync('/mock/repo/a.txt', 'a');
    removers.push(mgr.command('git').t_inject({ subcommand: 'commit', exit: 8, stderr: 'commit 错误', once: true }));
    removers.push(mgr.command('git').t_inject({ subcommand: 'add', exit: 7, stderr: 'add 错误', once: true }));
    assert.equal(git(['status', '--porcelain']).status, 0, '不匹配的子命令应正常运行');
    const add = git(['--no-optional-locks', '-c', 'user.name=test', '-C', '/mock/repo', 'add', '--', 'a.txt']);
    assert.equal(add.status, 7, '应跳过未匹配的先前规则并命中 add');
    assert.equal(add.stderr, 'add 错误', '应保留匹配规则的错误输出');
    assert.equal(git(['add', '--', 'a.txt']).status, 0, '一次性规则应在实际命中后移除');
    const child = liteChildProcess.spawn('git', ['commit', '-m', 'first'], { cwd: '/mock/repo' });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 8, signal: null }, '异步命令应命中 commit 故障');
    assert.equal(stderr, 'commit 错误', '异步命令应收到匹配的错误输出');
    assert.equal(git(['commit', '-m', 'first']).status, 0, '异步命中后一次性规则应消失');
    assert.throws(() => mgr.command('git').t_inject({ subcommand: '', exit: 1 }), /subcommand/, '空子命令应拒绝');
    assert.throws(() => mgr.command('git').t_inject({ subcommand: 2, exit: 1 }), /subcommand/, '非字符串子命令应拒绝');
    assert.throws(() => mgr.command('/bin/echo').t_inject({ subcommand: 'add', exit: 1 }), /git|Git/, '子命令匹配仅支持 Git');
  } finally {
    for (const remove of removers) remove();
    done();
  // 输入：注入指定子命令故障后交替执行命中与未命中命令。
  }
});

/** 场景：Git 子命令持续故障可解除，未筛选故障仍按注入顺序生效。 */
test('Git 子命令持续故障解除与全局规则兼容', async function test_Git_子命令持续故障解除与全局规则兼容() {
  // 输入：注入持续故障后执行命令、解除注入再执行。
  const done = f_setup();
  const removers = [];
  try {
    liteFs.mkdirSync('/mock/repo', { recursive: true });
    const git = args => liteChildProcess.spawnSync('git', args, { cwd: '/mock/repo', encoding: 'utf8' });
    assert.equal(git(['init']).status, 0, '应先初始化隔离仓库');
    liteFs.writeFileSync('/mock/repo/a.txt', 'a');
    removers.push(mgr.command('git').t_inject({ subcommand: 'add', exit: 12 }));
    removers.push(mgr.command('git').t_inject({ exit: 9, once: true }));
    assert.equal(git(['status', '--porcelain']).status, 9, '未筛选规则应命中其他子命令');
    assert.equal(git(['add', 'a.txt']).status, 12, '持续 add 故障应命中');
    assert.equal(git(['add', 'a.txt']).status, 12, '持续故障不应自动解除');
    assert.match(git(['status', '--porcelain']).stdout, /\?\? a\.txt/, '失败的 add 不应改变暂存区');
    removers[0]();
    assert.equal(git(['add', 'a.txt']).status, 0, '解除故障后应恢复正常 add');
    assert.match(git(['status', '--porcelain']).stdout, /A  a\.txt/, '恢复后文件应进入暂存区');
  } finally {
    for (const remove of removers) remove();
    done();
  }
});

/** 场景：显式安装——通过子进程入口执行 Git，裸名、系统路径与内存卷路径均命中同一仓库。 */
test('显式安装：spawnSync 通过裸名与绝对路径执行 Git', function test_显式安装_spawnSync_通过裸名与绝对路径执行_Git() {
  // 输入：建立内存会话，通过 git 裸名初始化仓库
  const done = f_setup();
  try {
    const cwd = '/mock/registered';
    liteFs.mkdirSync(cwd, { recursive: true });
    const init = liteChildProcess.spawnSync('git', ['init', '-b', 'main'], { cwd, encoding: 'utf8' });
    // 预期 1：导入后应能通过 git 裸名初始化仓库
    assert.equal(init.status, 0, '导入后应能通过 git 裸名初始化仓库');
    // 输入：通过系统绝对路径读取当前分支
    const system = liteChildProcess.spawnSync('/usr/bin/git', ['branch', '--show-current'], { cwd, encoding: 'utf8' });
    // 预期 2：系统绝对路径应成功执行 Git
    assert.equal(system.status, 0, '系统绝对路径应成功执行 Git');
    // 预期 3：系统绝对路径应命中已初始化的仓库
    assert.equal(system.stdout, 'main\n', '系统绝对路径应命中已初始化的仓库');
    // 输入：通过内存卷完整路径读取当前分支
    const memory = liteChildProcess.spawnSync('/mock-cmd/usr/bin/git', ['branch', '--show-current'], { cwd, encoding: 'utf8' });
    // 预期 4：内存卷完整路径应成功执行 Git
    assert.equal(memory.status, 0, '内存卷完整路径应成功执行 Git');
    // 预期 5：内存卷完整路径应命中同一仓库
    assert.equal(memory.stdout, 'main\n', '内存卷完整路径应命中同一仓库');
  } finally {
    done();
  }
});

/** 场景：默认回落内置——未装 onRun 钩子时走内置 mini-git：未 init 的目录非仓库，rev-parse 按 128 fatal 口径收场。 */
test('默认回落内置：未 init 的目录 → status 128 + fatal: not a git repository', function test_默认回落内置_未_init_的目录_status_128_fatal_not_a_git_repository() {
  const done = f_setup();
  try {
    // 输入：卷内未 init 的项目根执行 rev-parse（不装钩子）
    const run = f_volumeGit('/mock/nowhere');
    // 输入：通过 spawnSync 执行 git rev-parse
    const r = run(['rev-parse', 'HEAD']);
    // 预期 1：非 git 仓库应回 status 128
    assert.equal(r.status, 128, '非 git 仓库应回 status 128');
    // 预期 2：stderr 应为 not a git repository 口径
    assert.match(r.stderr, /^fatal: not a git repository/, 'stderr 应为 not a git repository 口径');
    // 预期 3：stdout 应为空串
    assert.equal(r.stdout, '', 'stdout 应为空串');
  } finally {
    done();
  }
});

/** 场景：调用入账——argv 与 options 如实记录，含调用方自行拼入的只读锁前缀。 */
test('调用入账：argv/options 原样记录（含 --no-optional-locks 前缀）', function test_调用入账_argv_options_原样记录_含_no_optional_locks_前缀() {
  const done = f_setup();
  try {
    // 输入：带只读锁前缀、cwd 与 encoding 选项，通过 spawnSync 执行 Git
    liteChildProcess.spawnSync('git', ['--no-optional-locks', 'status', '--porcelain'], { cwd: '/mock/project', encoding: 'utf8' });
    // 预期 1：调用应入账一条
    assert.equal(liteChildProcess.t_calls().length, 1, '调用应入账一条');
    const call = liteChildProcess.t_calls()[0];
    // 预期 2：argv 应原样记录
    assert.deepEqual(call.args, ['--no-optional-locks', 'status', '--porcelain'], 'argv 应原样记录');
    // 预期 3：options.cwd 应如实记录
    assert.equal(call.options.cwd, '/mock/project', 'options.cwd 应如实记录');
    // 预期 4：options.encoding 应如实记录
    assert.equal(call.options.encoding, 'utf8', 'options.encoding 应如实记录');
  } finally {
    done();
  }
});

/** 场景：onRun 全量覆盖——钩子返回完整回包对象时逐字段生效（装了钩子命中即不走内置）。 */
test('onRun 全量覆盖：status/stdout/stderr 逐字段生效', function test_onRun_全量覆盖_status_stdout_stderr_逐字段生效() {
  const done = f_setup();
  try {
    // 输入：安装返回完整回包的钩子后 spawnSync git
    mgr.command('git').t_onRun(() => ({ status: 1, stdout: 'out\n', stderr: 'err\n' }));
    const r = liteChildProcess.spawnSync('git', ['push'], { encoding: 'utf8' });
    // 预期 1：status 应为钩子注入的 1
    assert.equal(r.status, 1, 'status 应为钩子注入的 1');
    // 预期 2：stdout 应为钩子注入内容
    assert.equal(r.stdout, 'out\n', 'stdout 应为钩子注入内容');
    // 预期 3：stderr 应为钩子注入内容
    assert.equal(r.stderr, 'err\n', 'stderr 应为钩子注入内容');
  } finally {
    done();
  }
});

/** 场景：onRun 部分覆盖——钩子只返回部分字段时，其余字段保持默认值（浅合并口径）。 */
test('onRun 部分覆盖：仅返回 stdout，status/stderr 保持默认', function test_onRun_部分覆盖_仅返回_stdout_status_stderr_保持默认() {
  const done = f_setup();
  try {
    // 输入：安装只返回 stdout 的钩子后 spawnSync git
    mgr.command('git').t_onRun((call) => ({ stdout: `${call.argv[0]} ok\n` }));
    const r = liteChildProcess.spawnSync('git', ['status'], { encoding: 'utf8' });
    // 预期 1：stdout 应为钩子注入内容
    assert.equal(r.stdout, 'status ok\n', 'stdout 应为钩子注入内容');
    // 预期 2：status 应保持默认 0
    assert.equal(r.status, 0, 'status 应保持默认 0');
    // 预期 3：stderr 应保持默认空串
    assert.equal(r.stderr, '', 'stderr 应保持默认空串');
  } finally {
    done();
  }
});

/** 场景：onRun 未命中回落内置——钩子按 argv 分支未命中返回 undefined 时回落内置 mini-git（世界脚本
 * 常见形态：undefined 即获得真实语义），命中分支仍回钩子注入值。 */
test('onRun 未命中：返回 undefined 回落内置实现，命中分支回钩子注入', function test_onRun_未命中_返回_undefined_回落内置实现_命中分支回钩子注入() {
  const done = f_setup();
  try {
    // 输入：卷内 init 一个仓库，安装按子命令分支的钩子（log 命中、其余 undefined）
    const run = f_volumeGit('/mock/fallback');
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    mgr.command('git').t_onRun((call) => (call.argv[0] === 'log' ? { stdout: 'logs\n' } : undefined));
    // 输入：通过 spawnSync 执行 git log
    const hit = run(['log']);
    // 输入：通过 spawnSync 执行 git rev-parse
    const miss = run(['rev-parse', '--is-inside-work-tree']);
    // 预期 1：命中分支应回钩子内容
    assert.equal(hit.stdout, 'logs\n', '命中分支应回钩子内容');
    // 预期 2：未命中分支应回落内置实现（status 0）
    assert.equal(miss.status, 0, '未命中分支应回落内置实现（status 0）');
    // 预期 3：未命中分支应获得内置真实语义输出
    assert.equal(miss.stdout, 'true\n', '未命中分支应获得内置真实语义输出');
  } finally {
    done();
  }
});

/** 场景：钩子与账本同源——spawnSync 触发钩子，其参数与子进程调用账本保持一致。 */
test('钩子与账本同源：onRun 的 call.argv/call.options 与 calls() 记录一致', function test_钩子与账本同源_onRun_的_call_argv_call_options_与_calls_记录一致() {
  const done = f_setup();
  try {
    // 输入：安装捕获 call 的钩子后 spawnSync git
    let seen = null;
    mgr.command('git').t_onRun((call) => { seen = { argv: [...call.argv], cwd: call.options.cwd }; });
    liteChildProcess.spawnSync('git', ['branch', '--show-current'], { cwd: '/mock/root' });
    const rec = liteChildProcess.t_calls()[0];
    // 预期 1：钩子 call.argv 应与账本一致
    assert.deepEqual(seen.argv, rec.args, '钩子 call.argv 应与账本一致');
    // 预期 2：钩子 call.options 应与账本一致
    assert.equal(seen.cwd, rec.options.cwd, '钩子 call.options 应与账本一致');
  } finally {
    done();
  }
});

/** 场景：异步执行——spawn Git 实际执行命令，通过 stdout 与 close 返回结果。 */
test('异步执行：spawn Git 输出结果并正常退出', async function test_异步执行_spawn_Git_输出结果并正常退出() {
  const done = f_setup();
  try {
    // 输入：建仓后通过 spawn 执行 git branch --show-current
    const cwd = '/mock/async-git';
    const run = f_volumeGit(cwd);
    run(['init', '-b', 'main']);
    const child = liteChildProcess.spawn('git', ['branch', '--show-current'], { cwd });
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    const closed = await liteChildProcess.waitForClose(child);
    // 预期 1：异步 Git 返回当前分支名
    assert.equal(stdout, 'main\n', '异步 Git 应输出当前分支');
    // 预期 2：命令执行完毕正常退出
    assert.deepEqual(closed, { code: 0, signal: null }, '异步 Git 应正常退出');
  } finally {
    done();
  }
});

/** 场景：内置 mini-git 端到端——init → 写文件 → status(??) → add → status(A ) → commit → log 恰一条 →
 * 改文件 → status(' M') → 二次 commit → rev-list --count=2 → branch --show-current，全链真实语义。 */
test('内置 mini-git 端到端：init→status→add→commit→log→再改→再提交→count=2', function test_内置_mini_git_端到端_init_status_add_commit_log_再改_再提交_count_2() {
  const done = f_setup();
  try {
    // 输入：卷内全新项目根，按生产 git-flow 的命令形态走一轮提交链
    const root = '/mock/e2e';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    const init = run(['init', '-b', 'main']);
    // 预期 1：init -b main 应成功
    assert.equal(init.status, 0, 'init -b main 应成功');
    f_write(root, 'a.txt', 'hello\n');
    // 输入：通过 spawnSync 执行 git status
    // 预期 2：新文件应为 ?? 码
    assert.equal(run(['status', '--porcelain']).stdout, '?? a.txt\n', '新文件应为 ?? 码');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 预期 3：暂存后应为 A 码
    assert.equal(run(['status', '--porcelain']).stdout, 'A  a.txt\n', '暂存后应为 A 码');
    // 输入：通过 spawnSync 执行 git commit
    const commit1 = run(['commit', '-q', '--only', '-m', 'feat: 第一条 REQ-20261029-001', '--', 'a.txt']);
    // 预期 4：commit --only 应成功
    assert.equal(commit1.status, 0, 'commit --only 应成功');
    // 预期 5：-q 提交应无 stdout
    assert.equal(commit1.stdout, '', '-q 提交应无 stdout');
    // 输入：通过 spawnSync 执行 git log
    const log = run(['log', '--format=%H%x09%s']);
    const lines = log.stdout.split('\n').filter(Boolean);
    // 预期 6：首次提交后 log 应恰一条
    assert.equal(lines.length, 1, '首次提交后 log 应恰一条');
    // 预期 7：log 行应为 <hash>\\t<主题>
    assert.match(lines[0], /^[0-9a-f]{40}\tfeat: 第一条 REQ-20261029-001$/, 'log 行应为 <hash>\\t<主题>');
    // 输入：通过 spawnSync 执行 git rev-parse
    // 预期 8：HEAD 应为该提交号
    assert.equal(run(['rev-parse', 'HEAD']).stdout.trim(), lines[0].split('\t')[0], 'HEAD 应为该提交号');
    f_write(root, 'a.txt', 'hello v2\n');
    // 输入：通过 spawnSync 执行 git status
    // 预期 9：修改后应为 M 码
    assert.equal(run(['status', '--porcelain']).stdout, ' M a.txt\n', '修改后应为 M 码');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git commit
    // 预期 10：第二次提交应成功
    assert.equal(run(['commit', '-q', '--only', '-m', 'feat: 第二条 REQ-20261029-001', '--', 'a.txt']).status, 0, '第二次提交应成功');
    // 输入：通过 spawnSync 执行 git rev-list
    // 预期 11：两次提交后 count 应为 2
    assert.equal(run(['rev-list', '--count', 'HEAD']).stdout, '2\n', '两次提交后 count 应为 2');
    // 输入：通过 spawnSync 执行 git branch
    // 预期 12：当前分支应为 main
    assert.equal(run(['branch', '--show-current']).stdout, 'main\n', '当前分支应为 main');
    // 输入：通过 spawnSync 执行 git status
    // 预期 13：全部提交后 porcelain 应为空
    assert.equal(run(['status', '--porcelain']).stdout, '', '全部提交后 porcelain 应为空');
  } finally {
    done();
  }
});

/** 场景：暂存区状态码——'A '→'AM'→提交后' M'→删除' D'→暂存删除'D '，pathspec 限定照做。 */
test('暂存区状态码：A/AM/ M/ D/D 与 pathspec 限定', function test_暂存区状态码_A_AM_M_D_D_与_pathspec_限定() {
  const done = f_setup();
  try {
    // 输入：卷内仓库单文件走完 暂存→再改→提交→修改→删除→暂存删除 状态迁移
    const root = '/mock/states';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'f.txt', 'one');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'f.txt']);
    // 输入：通过 spawnSync 执行 git status
    // 预期 1：暂存新文件应为 A 码
    assert.equal(run(['status', '--porcelain']).stdout, 'A  f.txt\n', '暂存新文件应为 A 码');
    f_write(root, 'f.txt', 'two');
    // 预期 2：暂存后再改应为 AM 码
    assert.equal(run(['status', '--porcelain']).stdout, 'AM f.txt\n', '暂存后再改应为 AM 码');
    f_write(root, 'g.txt', 'g');
    // 输入：通过 spawnSync 执行 git status
    // 预期 3：未跟踪 g.txt 应并列 ?? 码
    assert.equal(run(['status', '--porcelain']).stdout, 'AM f.txt\n?? g.txt\n', '未跟踪 g.txt 应并列 ?? 码');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'f.txt']);
    // 输入：通过 spawnSync 执行 git commit
    // 预期 4：提交 f.txt 应成功
    assert.equal(run(['commit', '-q', '--only', '-m', 'feat: 提交 REQ-20261029-002', '--', 'f.txt']).status, 0, '提交 f.txt 应成功');
    f_write(root, 'f.txt', 'three');
    // 输入：通过 spawnSync 执行 git status
    // 预期 5：提交后修改应为 M 码
    assert.equal(run(['status', '--porcelain']).stdout, ' M f.txt\n?? g.txt\n', '提交后修改应为 M 码');
    liteFs.rmSync(path.join(root, 'f.txt'));
    // 预期 6：工作树删除应为 D 码
    assert.equal(run(['status', '--porcelain']).stdout, ' D f.txt\n?? g.txt\n', '工作树删除应为 D 码');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'f.txt']);
    // 输入：通过 spawnSync 执行 git status
    // 预期 7：暂存删除应为 D 码且 pathspec 限定生效
    assert.equal(run(['status', '--porcelain', '--', 'f.txt']).stdout, 'D  f.txt\n', '暂存删除应为 D 码且 pathspec 限定生效');
    // 输入：通过 spawnSync 执行 git commit
    // 预期 8：提交删除应成功
    assert.equal(run(['commit', '-q', '--only', '-m', 'feat: 删除 REQ-20261029-002', '--', 'f.txt']).status, 0, '提交删除应成功');
    // 预期 9：删除提交后仅剩未跟踪文件
    assert.equal(run(['status', '--porcelain']).stdout, '?? g.txt\n', '删除提交后仅剩未跟踪文件');
  } finally {
    done();
  }
});

/** 场景：无变更提交——index 与 HEAD 一致时 commit 按 status 1 + nothing to commit 口径收场。 */
test('无变更提交：status 1 + nothing to commit', function test_无变更提交_status_1_nothing_to_commit() {
  const done = f_setup();
  try {
    // 输入：提交一次后立刻再次 commit（全 index 口径与路径限定口径各一次）
    const root = '/mock/empty-commit';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'x.txt', 'x');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'x.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 基线 REQ-20261029-003', '--', 'x.txt']);
    const again = run(['commit', '-q', '-m', 'feat: 空提交 REQ-20261029-003']);
    const againPaths = run(['commit', '-q', '--only', '-m', 'feat: 空提交 REQ-20261029-003', '--', 'x.txt']);
    // 预期 1：无变更提交应 status 1
    assert.equal(again.status, 1, '无变更提交应 status 1');
    // 预期 2：stdout 应包含无变更提交提示
    assert.match(again.stdout, /nothing to commit, working tree clean/, 'stdout 应包含无变更提交提示');
    // 预期 3：无变更提交不向 stderr 输出
    assert.equal(again.stderr, '', '无变更提交的 stderr 应为空');
    // 预期 4：路径限定无变更提交应 status 1
    assert.equal(againPaths.status, 1, '路径限定无变更提交应 status 1');
  } finally {
    done();
  }
});

/** 场景：commit --amend --no-edit 用暂存区内容替换 HEAD 提交——父提交沿用原 HEAD 的父，分支与
 * HEAD 指向新提交号，原提交号对象仍在但不再是分支头，暂存区入提交后工作区干净（REQ-20261215-001）。 */
test('amend --no-edit：用暂存区替换 HEAD，父提交不变且分支指向新提交', function test_amend_no_edit_用暂存区替换_HEAD_父提交不变且分支指向新提交() {
  const done = f_setup();
  try {
    // 输入：main 上两次普通提交（根提交 base → 待改写提交 old），随后修改与新增文件一并暂存
    const root = '/mock/amend-basic';
    const run = f_volumeGit(root);
    run(['init', '-b', 'main']);
    f_write(root, 'kept.txt', '保持不变\n');
    run(['add', '-A', '--', 'kept.txt']);
    run(['commit', '-m', 'feat: 根提交']);
    const base = run(['rev-parse', 'HEAD']).stdout.trim();
    f_write(root, 'doc.md', '第一版\n');
    run(['add', '-A', '--', 'doc.md']);
    run(['commit', '-m', 'feat: 待改写提交']);
    const old = run(['rev-parse', 'HEAD']).stdout.trim();
    f_write(root, 'doc.md', '第二版\n');
    f_write(root, 'added.txt', '新增文件\n');
    run(['add', '-A', '--', 'doc.md', 'added.txt']);
    // 输入：执行 commit --amend --no-edit
    const amended = run(['commit', '--amend', '--no-edit']);
    // 预期 1：命令成功，非 quiet 输出对齐真实 git 的 [分支 新号缩写] 原说明首行
    assert.equal(amended.status, 0, 'amend --no-edit 应成功：' + amended.stderr);
    const head = run(['rev-parse', 'HEAD']).stdout.trim();
    assert.equal(amended.stdout, `[main ${head.slice(0, 7)}] feat: 待改写提交\n`, 'stdout 应为 [main 新号缩写] 原说明首行');
    // 预期 2：生成新提交号，分支引用与 HEAD 一致指向新提交
    assert.notEqual(head, old, 'amend 应生成新的提交号');
    assert.equal(run(['rev-parse', 'refs/heads/main']).stdout.trim(), head, '分支引用应推进到新提交');
    // 预期 3：新 HEAD 的父提交等于原 HEAD 的父提交
    assert.equal(run(['show', '--format=%P', 'HEAD']).stdout, base + '\n', '新提交的父提交应沿用原 HEAD 的父提交');
    // 预期 4：内容取暂存区版本，未参与文件不受影响
    assert.equal(run(['show', 'HEAD:doc.md']).stdout, '第二版\n', '被修改文件应为暂存后的版本');
    assert.equal(run(['show', 'HEAD:added.txt']).stdout, '新增文件\n', '新增文件应进入改写后的提交');
    assert.equal(run(['show', 'HEAD:kept.txt']).stdout, '保持不变\n', '未参与改动的文件应原样保留在提交树');
    // 预期 5：暂存内容入提交后工作区干净
    assert.equal(run(['status', '--porcelain']).stdout, '', '改写提交后工作区应干净');
    // 预期 6：原提交号对象仍在仓库中，但不再是分支头（新 HEAD 可达历史不含它）
    assert.equal(run(['rev-parse', old]).stdout.trim(), old, '原提交号对象应仍可解析');
    assert.doesNotMatch(run(['log', '--format=%H']).stdout, new RegExp(old), '原提交号不应出现在当前分支可达历史里');
  } finally {
    done();
  }
});

/** 场景：commit --amend --no-edit 沿用原提交的完整说明、作者身份与作者时间；提交者身份取当前
 * -c 身份、提交时间取 lite-timer 当前时钟（REQ-20261215-001；与真实 Git 口径一致）。 */
test('amend --no-edit：沿用说明作者与作者时间，提交时间取当前时钟', async function test_amend_no_edit_沿用说明作者与作者时间_提交时间取当前时钟() {
  const done = f_setup();
  const t1 = Date.parse('2026-01-01T08:00:00Z');
  const t2 = t1 + 3 * 86_400_000;
  t_mockTimer({ now: t1 });
  try {
    // 输入：原作者身份 + 两次 -m 的多行说明生成基线提交（虚拟时钟 T1）
    const root = '/mock/amend-meta';
    const run = f_volumeGit(root);
    run(['init', '-b', 'main']);
    f_write(root, 'doc.md', '第一版\n');
    run(['add', '-A', '--', 'doc.md']);
    const baseline = run(['-c', 'user.name=原作者', '-c', 'user.email=orig@example.com', 'commit', '-m', 'fix: 待改写提交', '-m', '正文说明第一段']);
    assert.equal(baseline.status, 0, '基线提交应成功：' + baseline.stderr);
    const old = run(['rev-parse', 'HEAD']).stdout.trim();
    const oldAuthorTime = run(['show', '--format=%aI', 'HEAD']).stdout;
    // 输入：时钟推进 3 天后暂存修改，以不同身份执行 commit --amend --no-edit
    await t_advanceMs(t2 - t1);
    f_write(root, 'doc.md', '第二版\n');
    run(['add', '-A', '--', 'doc.md']);
    const amended = run(['-c', 'user.name=新作者', '-c', 'user.email=new@example.com', 'commit', '--amend', '--no-edit']);
    // 预期 1：命令成功且完整沿用原说明（含多行正文）
    assert.equal(amended.status, 0, 'amend --no-edit 应成功：' + amended.stderr);
    assert.equal(run(['show', '--format=%B', 'HEAD']).stdout, 'fix: 待改写提交\n\n正文说明第一段\n\n', '说明应完整沿用原提交（含正文，%B 以结尾空行收束）');
    // 预期 2：作者身份与作者时间沿用原提交，不取当前身份与时钟
    assert.equal(run(['show', '--format=%an', 'HEAD']).stdout, '原作者\n', '作者名应沿用原提交');
    assert.equal(run(['show', '--format=%ae', 'HEAD']).stdout, 'orig@example.com\n', '作者邮箱应沿用原提交');
    assert.equal(run(['show', '--format=%aI', 'HEAD']).stdout, oldAuthorTime, '作者时间应沿用原提交，不随当前时钟变化');
    // 预期 3：提交者身份取当前 -c 身份，提交时间取 lite-timer 当前时钟
    assert.equal(run(['show', '--format=%cn', 'HEAD']).stdout, '新作者\n', '提交者应取当前身份');
    assert.equal(run(['show', '--format=%ce', 'HEAD']).stdout, 'new@example.com\n', '提交者邮箱应取当前身份');
    assert.equal(run(['show', '--format=%ct', 'HEAD']).stdout, String(t2 / 1000) + '\n', '提交时间应取 lite-timer 当前时钟');
    // 预期 4：原提交自身时间口径不变（普通提交作者与提交者时间同源，不被改写波及）
    assert.equal(run(['show', '--format=%ct', old]).stdout, String(t1 / 1000) + '\n', '原提交的时间不应被改写');
  } finally {
    t_unmockTimer();
    done();
  }
});

/** 场景：分离 HEAD 上 commit --amend --no-edit 只改写 HEAD 本身——分离 HEAD 移到新提交，
 * 子提交的父引用不自动重排，分支引用不移动（REQ-20261215-001；与真实 Git 一致）。 */
test('amend 在 detached HEAD：只改写 HEAD，子提交父引用不重排', function test_amend_detached_只改写_HEAD_子提交父引用不重排() {
  const done = f_setup();
  try {
    // 输入：main 上三次提交 A→B→C，分离检出 B 并暂存修改
    const root = '/mock/amend-detached';
    const run = f_volumeGit(root);
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'A\n');
    run(['add', '-A', '--', 'a.txt']);
    run(['commit', '-m', 'A 基线']);
    const a = run(['rev-parse', 'HEAD']).stdout.trim();
    f_write(root, 'f.txt', 'v1\n');
    run(['add', '-A', '--', 'f.txt']);
    run(['commit', '-m', 'B 待改写']);
    const b = run(['rev-parse', 'HEAD']).stdout.trim();
    f_write(root, 'f.txt', 'v2\n');
    run(['add', '-A', '--', 'f.txt']);
    run(['commit', '-m', 'C 子提交']);
    const c = run(['rev-parse', 'HEAD']).stdout.trim();
    assert.equal(run(['checkout', 'HEAD~1']).status, 0, '应能分离检出历史提交');
    assert.equal(run(['rev-parse', 'HEAD']).stdout.trim(), b, '分离 HEAD 应指向 B');
    f_write(root, 'f.txt', 'v1.1\n');
    run(['add', '-A', '--', 'f.txt']);
    // 输入：分离态执行 commit --amend --no-edit
    const amended = run(['commit', '--amend', '--no-edit']);
    // 预期 1：命令成功，HEAD 移到新提交号
    assert.equal(amended.status, 0, '分离态 amend --no-edit 应成功：' + amended.stderr);
    const newB = run(['rev-parse', 'HEAD']).stdout.trim();
    assert.notEqual(newB, b, 'amend 应生成新提交号');
    // 预期 2：改写后的 B' 父提交仍为 A
    assert.equal(run(['show', '--format=%P', 'HEAD']).stdout, a + '\n', '改写提交的父应保持为 A');
    // 预期 3：分支 main 不移动，子提交 C 的父引用不自动重排（仍指向旧 B）
    assert.equal(run(['rev-parse', 'refs/heads/main']).stdout.trim(), c, '分支引用不应被 amend 移动');
    assert.equal(run(['show', '--format=%P', 'main']).stdout, b + '\n', '子提交 C 的父引用不应重排');
    // 预期 4：改写内容取暂存区；新 HEAD 的可达历史为 B→A 且不含旧 B
    assert.equal(run(['show', 'HEAD:f.txt']).stdout, 'v1.1\n', '改写提交内容应取暂存区版本');
    assert.deepEqual(run(['log', '--format=%H']).stdout.trimEnd().split('\n'), [newB, a], '新 HEAD 的可达历史应为改写 B 与 A，不含旧 B');
  } finally {
    done();
  }
});

/** 场景：unborn HEAD（init 后无任何提交）上 commit --amend --no-edit 报 fatal: You have
 * nothing to amend.（128），HEAD 保持未出生且不产生提交（REQ-20261215-001；与真实 Git 一致）。 */
test('amend 在 unborn HEAD：报 nothing to amend，HEAD 保持未出生', function test_amend_unborn_HEAD_报_nothing_to_amend_HEAD_保持未出生() {
  const done = f_setup();
  try {
    // 输入：init -b main 后不做任何提交（HEAD 未出生），直接执行 commit --amend --no-edit
    const root = '/mock/amend-unborn';
    const run = f_volumeGit(root);
    run(['init', '-b', 'main']);
    const amended = run(['commit', '--amend', '--no-edit']);
    // 预期 1：命令以 128 失败，stderr 与真实 Git 同文，stdout 无输出
    assert.equal(amended.status, 128, 'unborn HEAD 上 amend 应以 128 失败');
    assert.equal(amended.stderr, 'fatal: You have nothing to amend.\n', 'stderr 应为 fatal: You have nothing to amend.');
    assert.equal(amended.stdout, '', '失败时不应向 stdout 输出');
    // 预期 2：HEAD 保持未出生——分支引用仍不存在，当前分支名不变
    assert.equal(run(['rev-parse', '--verify', '--quiet', 'refs/heads/main']).status, 1, 'amend 失败后 main 引用应仍未出生');
    assert.equal(run(['branch', '--show-current']).stdout, 'main\n', '当前分支应保持 main 不变');
    // 预期 3：仓库不产生提交——HEAD 仍无可达提交
    assert.equal(run(['rev-list', '--count', 'HEAD']).status, 128, 'amend 失败后 HEAD 应仍无可达提交');
  } finally {
    done();
  }
});

/** 场景：暂存区与工作区相对 HEAD 均无改动时 commit --amend --no-edit 按原内容重建提交成功——
 * 跨秒重建生成新提交号（提交时间取当前时钟），树与说明沿用原提交，工作区保持干净
 * （REQ-20261215-001；与真实 Git 一致）。 */
test('amend --no-edit：空暂存区成功重建提交，跨秒生成新提交号', async function test_amend_no_edit_空暂存区_成功重建提交_跨秒生成新提交号() {
  const done = f_setup();
  const t1 = Date.parse('2026-02-01T08:00:00Z');
  const t2 = t1 + 86_400_000;
  t_mockTimer({ now: t1 });
  try {
    // 输入：单提交仓库（根提交 doc.md 第一版），提交后不做任何改动（暂存区与工作区干净）
    const root = '/mock/amend-empty-index';
    const run = f_volumeGit(root);
    run(['init', '-b', 'main']);
    f_write(root, 'doc.md', '第一版\n');
    run(['add', '-A', '--', 'doc.md']);
    run(['commit', '-m', 'feat: 基线提交']);
    const old = run(['rev-parse', 'HEAD']).stdout.trim();
    assert.equal(run(['status', '--porcelain']).stdout, '', '前置：基线提交后工作区应干净');
    // 输入：时钟跨秒推进后执行 commit --amend --no-edit（空暂存区）
    await t_advanceMs(t2 - t1);
    const amended = run(['commit', '--amend', '--no-edit']);
    // 预期 1：命令成功，非 quiet 输出 [main 新号缩写] 原说明首行
    assert.equal(amended.status, 0, '空暂存区 amend --no-edit 应成功：' + amended.stderr);
    const head = run(['rev-parse', 'HEAD']).stdout.trim();
    assert.equal(amended.stdout, `[main ${head.slice(0, 7)}] feat: 基线提交\n`, 'stdout 应为 [main 新号缩写] 原说明首行');
    // 预期 2：跨秒重建生成新提交号（提交时间取当前时钟），说明沿用原提交
    assert.notEqual(head, old, '跨秒重建应生成新提交号');
    assert.equal(run(['show', '--format=%ct', 'HEAD']).stdout, String(t2 / 1000) + '\n', '重建提交的提交时间应取当前时钟');
    assert.equal(run(['show', '--format=%B', 'HEAD']).stdout, 'feat: 基线提交\n\n', '说明应沿用原提交');
    // 预期 3：树沿用原提交且根提交保持无父，工作区保持干净
    assert.equal(run(['show', 'HEAD:doc.md']).stdout, '第一版\n', '树内容应沿用原提交');
    assert.equal(run(['rev-list', '--count', 'HEAD']).stdout, '1\n', '重建后应仍只有一个提交（根提交保持无父）');
    assert.equal(run(['status', '--porcelain']).stdout, '', '重建提交后工作区应保持干净');
  } finally {
    t_unmockTimer();
    done();
  }
});

/** 场景：log 组合——branchLog 六字段格式、-n/--skip 分页、裸提交号起点、a..b 范围、%B%x00 全量消息、--not 排除。 */
test('log 组合：六字段格式/-n/--skip/提交号起点/a..b 范围/%B%x00', function test_log_组合_六字段格式_n_skip_提交号起点_a_b_范围_B_x00() {
  const done = f_setup();
  try {
    // 输入：两次提交 + 在首个提交上建 feature 分支，覆盖生产面全部 log 形态
    const root = '/mock/logs';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', '1');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 甲 REQ-20261029-004', '--', 'a.txt']);
    f_write(root, 'a.txt', '2');
    run(['add', '-A', '--', 'a.txt']);
    run(['commit', '-q', '--only', '-m', 'feat: 乙 REQ-20261029-004', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git log
    const shas = run(['log', '--format=%H']).stdout.split('\n').filter(Boolean);
    const [shaNew, shaOld] = shas;
    const rows = run(['log', 'main', '-n', '50', '--skip', '0', '--format=%H%x09%h%x09%an%x09%aI%x09%P%x09%s'])
      .stdout.split('\n').filter(Boolean).map(l => l.split('\t'));
    // 预期 1：log 应恰两条
    assert.equal(rows.length, 2, 'log 应恰两条');
    // 预期 2：首行应为最新提交
    assert.equal(rows[0][0], shaNew, '首行应为最新提交');
    // 预期 3：短号应为前 7 位
    assert.equal(rows[0][1], shaNew.slice(0, 7), '短号应为前 7 位');
    // 预期 4：作者名非空
    assert.ok(rows[0][2].length > 0, '作者名非空');
    // 预期 5：aI 应为严格 ISO 偏移形态
    assert.match(rows[0][3], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/, 'aI 应为严格 ISO 偏移形态');
    // 预期 6：最新提交的父应为首提交
    assert.equal(rows[0][4], shaOld, '最新提交的父应为首提交');
    // 预期 7：主题应为提交消息首行
    assert.equal(rows[0][5], 'feat: 乙 REQ-20261029-004', '主题应为提交消息首行');
    // 预期 8：根提交 parents 应为空
    assert.equal(rows[1][4], '', '根提交 parents 应为空');
    // 输入：通过 spawnSync 执行 git log
    // 预期 9：-n 1 应只出最新一条
    assert.equal(run(['log', '-n', '1', '--format=%s']).stdout, 'feat: 乙 REQ-20261029-004\n', '-n 1 应只出最新一条');
    // 预期 10：--skip 1 应出旧提交
    assert.equal(run(['log', '--skip', '1', '--format=%s']).stdout, 'feat: 甲 REQ-20261029-004\n', '--skip 1 应出旧提交');
    // 预期 11：提交号起点应解析
    assert.equal(run(['log', shaOld, '--format=%s']).stdout, 'feat: 甲 REQ-20261029-004\n', '提交号起点应解析');
    // 输入：通过 spawnSync 执行 git branch
    run(['branch', 'feature', shaOld]);
    // 输入：通过 spawnSync 执行 git log
    // 预期 12：范围应为 b 可达减 a 可达
    assert.equal(run(['log', `feature..main`, '--format=%s']).stdout, 'feat: 乙 REQ-20261029-004\n', '范围应为 b 可达减 a 可达');
    const raw = run(['log', '--format=%B%x00']).stdout.split('\0');
    // 预期 13：%B 应含甲消息
    assert.ok(raw.some(p => p.includes('feat: 甲 REQ-20261029-004')), '%B 应含甲消息');
    // 预期 14：%B 应含乙消息
    assert.ok(raw.some(p => p.includes('feat: 乙 REQ-20261029-004')), '%B 应含乙消息');
    // 输入：通过 spawnSync 执行 git log
    // 预期 15：--not 应排除 feature 可达
    assert.equal(run(['log', 'main', '--not', 'feature', '--format=%s']).stdout, 'feat: 乙 REQ-20261029-004\n', '--not 应排除 feature 可达');
    const named = run(['log', 'main', '-n', '1', '--format=%H%x09%cI%x09%s', '--name-only', '--no-renames']).stdout.split('\n').filter(Boolean);
    // 预期 16：--name-only 应附变更文件
    assert.deepEqual(named, [`${shaNew}\t${rows[0][3]}\tfeat: 乙 REQ-20261029-004`, 'a.txt'], '--name-only 应附变更文件');
  } finally {
    done();
  }
});

/** 场景：rev-parse 组合——is-inside-work-tree、子目录上溯 show-toplevel、HEAD/refs/heads 取号、
 * --verify --quiet 静默失败、--verify 无 --quiet 的 128、上游探测失败。 */
test('rev-parse 组合：inside-work-tree/show-toplevel/HEAD/verify/上游', function test_rev_parse_组合_inside_work_tree_show_toplevel_HEAD_verify_上游() {
  const done = f_setup();
  try {
    // 输入：卷内仓库提交一次，从根与子目录分别执行 rev-parse 各形态
    const root = '/mock/rp';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'sub/x.txt', 'x');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'sub/x.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 基线 REQ-20261029-005', '--', 'sub/x.txt']);
    // 输入：通过 spawnSync 执行 git rev-parse
    const head = run(['rev-parse', 'HEAD']);
    // 预期 1：HEAD 应为 40 位提交号
    assert.match(head.stdout, /^[0-9a-f]{40}\n$/, 'HEAD 应为 40 位提交号');
    // 预期 2：refs/heads/main 应同 HEAD
    assert.equal(run(['rev-parse', 'refs/heads/main']).stdout, head.stdout, 'refs/heads/main 应同 HEAD');
    // 预期 3：仓库根应回 true
    assert.equal(run(['rev-parse', '--is-inside-work-tree']).stdout, 'true\n', '仓库根应回 true');
    // 输入：子目录（卷内 sub）执行上溯发现
    const inSub = liteChildProcess.spawnSync('git', ['rev-parse', '--is-inside-work-tree', '--show-toplevel'], { cwd: `${root}/sub`, encoding: 'utf8' });
    // 预期 4：子目录应上溯命中仓库
    assert.equal(inSub.status, 0, '子目录应上溯命中仓库');
    // 预期 5：应回 true 与仓库根路径
    assert.equal(inSub.stdout, `true\n${root}\n`, '应回 true 与仓库根路径');
    // 输入：通过 spawnSync 执行 git rev-parse
    const quietMiss = run(['rev-parse', '--verify', '--quiet', 'refs/heads/nope']);
    // 预期 6：--verify --quiet 未命中应 status 1
    assert.equal(quietMiss.status, 1, '--verify --quiet 未命中应 status 1');
    // 预期 7：--verify --quiet 未命中应静默
    assert.equal(quietMiss.stderr, '', '--verify --quiet 未命中应静默');
    // 预期 8：--verify 未命中应 status 128
    assert.equal(run(['rev-parse', '--verify', 'refs/heads/nope']).status, 128, '--verify 未命中应 status 128');
    // 输入：通过 spawnSync 执行 git rev-parse
    const upstream = run(['rev-parse', '--abbrev-ref', 'main@{upstream}']);
    // 预期 9：上游探测应失败
    assert.equal(upstream.status, 128, '上游探测应失败');
    // 预期 10：上游失败应为 no upstream 口径
    assert.match(upstream.stderr, /no upstream configured/, '上游失败应为 no upstream 口径');
  } finally {
    done();
  }
});

/** 场景：rev-list 组合——--count 按分支、--max-parents=0 根提交、--topo-order --reverse 父先于子。 */
test('rev-list 组合：count/max-parents=0/topo-order --reverse', function test_rev_list_组合_count_max_parents_0_topo_order_reverse() {
  const done = f_setup();
  try {
    // 输入：两次提交并在首个提交上建 feature 分支
    const root = '/mock/revs';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', '1');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 根 REQ-20261029-006', '--', 'a.txt']);
    f_write(root, 'b.txt', 'b');
    run(['add', '-A', '--', 'b.txt']);
    run(['commit', '-q', '--only', '-m', 'feat: 次 REQ-20261029-006', '--', 'b.txt']);
    // 输入：通过 spawnSync 执行 git log
    const [shaNew, shaOld] = run(['log', '--format=%H']).stdout.split('\n').filter(Boolean);
    // 输入：通过 spawnSync 执行 git branch
    run(['branch', 'feature', shaOld]);
    // 输入：通过 spawnSync 执行 git rev-list
    // 预期 1：main 计数应为 2
    assert.equal(run(['rev-list', '--count', 'main']).stdout, '2\n', 'main 计数应为 2');
    // 预期 2：feature 计数应为 1
    assert.equal(run(['rev-list', '--count', 'feature']).stdout, '1\n', 'feature 计数应为 1');
    // 预期 3：根提交应恰为首提交
    assert.equal(run(['rev-list', '--max-parents=0', 'HEAD']).stdout, `${shaOld}\n`, '根提交应恰为首提交');
    // 输入：通过 spawnSync 执行 git rev-list
    // 预期 4：拓扑反序应父先于子
    assert.equal(run(['rev-list', '--topo-order', '--reverse', 'HEAD']).stdout, `${shaOld}\n${shaNew}\n`, '拓扑反序应父先于子');
    // 预期 5：^排除应滤掉 feature 可达
    assert.equal(run(['rev-list', '--topo-order', '--reverse', '^feature', shaNew]).stdout, `${shaNew}\n`, '^排除应滤掉 feature 可达');
  } finally {
    done();
  }
});

/** 场景：branch/switch/checkout——分支清单、-r 恒空、switch -c 创建切换、切换同时更新 HEAD、暂存区与工作树、
 * checkout 提交号 detached、symbolic-ref 当前分支名。 */
test('branch/switch/checkout：清单/创建/切换更新工作树/detached', function test_branch_switch_checkout_清单_创建_切换更新工作树_detached() {
  const done = f_setup();
  try {
    // 输入：main 根提交后 switch -c dev 再提交，覆盖分支面全部生产形态
    const root = '/mock/branches';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'r.txt', 'r');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'r.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 根 REQ-20261029-007', '--', 'r.txt']);
    // 输入：通过 spawnSync 执行 git switch
    // 预期 1：switch -c dev 应成功
    assert.equal(run(['switch', '-q', '-c', 'dev']).status, 0, 'switch -c dev 应成功');
    // 输入：通过 spawnSync 执行 git branch
    // 预期 2：当前分支应为 dev
    assert.equal(run(['branch', '--show-current']).stdout, 'dev\n', '当前分支应为 dev');
    f_write(root, 'd.txt', 'd');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'd.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: dev REQ-20261029-007', '--', 'd.txt']);
    // 输入：通过 spawnSync 执行 git branch
    // 预期 3：本地分支清单应为 dev、main
    assert.equal(run(['branch', '--format=%(refname:short)']).stdout, 'dev\nmain\n', '本地分支清单应为 dev、main');
    // 预期 4：-r 清单应为空
    assert.equal(run(['branch', '-r', '--format=%(refname:short)']).stdout, '', '-r 清单应为空');
    // 输入：通过 spawnSync 执行 git rev-list
    // 预期 5：main 计数应为 1
    assert.equal(run(['rev-list', '--count', 'main']).stdout, '1\n', 'main 计数应为 1');
    // 预期 6：dev 计数应为 2
    assert.equal(run(['rev-list', '--count', 'dev']).stdout, '2\n', 'dev 计数应为 2');
    // 输入：通过 spawnSync 执行 git switch
    // 预期 7：切回 main 应成功
    assert.equal(run(['switch', '-q', 'main']).status, 0, '切回 main 应成功');
    // 输入：通过 spawnSync 执行 git symbolic-ref
    // 预期 8：symbolic-ref 应回 main
    assert.equal(run(['symbolic-ref', '--short', 'HEAD']).stdout, 'main\n', 'symbolic-ref 应回 main');
    // 预期 9：切回 main 后应移除仅属于 dev 的已提交文件
    assert.equal(liteFs.existsSync(path.join(root, 'd.txt')), false, '切回 main 后应移除 dev 独有的已提交文件');
    // 输入：通过 spawnSync 执行 git checkout
    // 预期 10：checkout 分支应成功
    assert.equal(run(['checkout', 'dev']).status, 0, 'checkout 分支应成功');
    // 输入：通过 spawnSync 执行 git branch
    // 预期 11：checkout 后当前分支应为 dev
    assert.equal(run(['branch', '--show-current']).stdout, 'dev\n', 'checkout 后当前分支应为 dev');
    // 输入：通过 spawnSync 执行 git rev-parse
    const mainTip = run(['rev-parse', 'refs/heads/main']).stdout.trim();
    // 预期 12：指定起点建分支应成功
    assert.equal(run(['branch', 'feature', mainTip]).status, 0, '指定起点建分支应成功');
    // 预期 13：feature 分支应存在
    assert.equal(run(['rev-parse', '--verify', '--quiet', 'refs/heads/feature']).status, 0, 'feature 分支应存在');
    // 输入：通过 spawnSync 执行 git checkout
    // 预期 14：checkout 提交号应成功
    assert.equal(run(['checkout', mainTip]).status, 0, 'checkout 提交号应成功');
    // 输入：通过 spawnSync 执行 git branch
    // 预期 15：detached 时 show-current 应为空
    assert.equal(run(['branch', '--show-current']).stdout, '', 'detached 时 show-current 应为空');
    // 输入：通过 spawnSync 执行 git symbolic-ref
    // 预期 16：detached 时非静默 symbolic-ref 应返回 128
    assert.equal(run(['symbolic-ref', '--short', 'HEAD']).status, 128, 'detached 时非静默 symbolic-ref 应返回 128');
    // 输入：通过 spawnSync 执行 git rev-parse
    // 预期 17：detached HEAD 应指向该提交
    assert.equal(run(['rev-parse', 'HEAD']).stdout.trim(), mainTip, 'detached HEAD 应指向该提交');
  } finally {
    done();
  }
});

/** 场景：空仓库分支口径——init 后未提交即 switch -c（未出生分支改名等价路径，ensureDevWorkflow 前置）。 */
test('空仓库分支：init 幂等 + 未出生分支 switch -c + 首提交落新分支', function test_空仓库分支_init_幂等_未出生分支_switch_c_首提交落新分支() {
  const done = f_setup();
  try {
    // 输入：init -b main 后重复 init，未提交即 switch -c dev，再落首个提交
    const root = '/mock/unborn';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    // 预期 1：重复 init 应幂等成功
    assert.equal(run(['init']).status, 0, '重复 init 应幂等成功');
    // 输入：通过 spawnSync 执行 git branch
    // 预期 2：重复 init 不应改当前分支
    assert.equal(run(['branch', '--show-current']).stdout, 'main\n', '重复 init 不应改当前分支');
    // 输入：通过 spawnSync 执行 git rev-list
    // 预期 3：未出生分支 rev-list 应失败
    assert.equal(run(['rev-list', '--count', 'HEAD']).status, 128, '未出生分支 rev-list 应失败');
    // 输入：通过 spawnSync 执行 git switch
    // 预期 4：空仓库 switch -c 应成功
    assert.equal(run(['switch', '-q', '-c', 'dev']).status, 0, '空仓库 switch -c 应成功');
    // 输入：通过 spawnSync 执行 git branch
    // 预期 5：当前分支应为 dev
    assert.equal(run(['branch', '--show-current']).stdout, 'dev\n', '当前分支应为 dev');
    f_write(root, 'first.txt', '1');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'first.txt']);
    // 输入：通过 spawnSync 执行 git commit
    // 预期 6：首个提交应成功
    assert.equal(run(['commit', '-q', '--only', '-m', 'feat: 首提交 REQ-20261029-008', '--', 'first.txt']).status, 0, '首个提交应成功');
    // 输入：通过 spawnSync 执行 git rev-list
    // 预期 7：首提交后 count 应为 1
    assert.equal(run(['rev-list', '--count', 'HEAD']).stdout, '1\n', '首提交后 count 应为 1');
    // 输入：通过 spawnSync 执行 git branch
    // 预期 8：首提交应落在 dev
    assert.equal(run(['branch', '--show-current']).stdout, 'dev\n', '首提交应落在 dev');
    // 输入：通过 spawnSync 执行 git rev-parse
    // 预期 9：main 分支应未出生
    assert.equal(run(['rev-parse', '--verify', '--quiet', 'refs/heads/main']).status, 1, 'main 分支应未出生');
  } finally {
    done();
  }
});

/** 场景：merge-base --is-ancestor——沿 parents 可达性判定（0 可达 / 1 不可达 / 非法引用 128）。 */
test('merge-base --is-ancestor：可达性判定', function test_merge_base_is_ancestor_可达性判定() {
  const done = f_setup();
  try {
    // 输入：两次提交，根提交与 HEAD 互相做祖先判定
    const root = '/mock/ancestry';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', '1');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 根 REQ-20261029-009', '--', 'a.txt']);
    f_write(root, 'a.txt', '2');
    run(['add', '-A', '--', 'a.txt']);
    run(['commit', '-q', '--only', '-m', 'feat: 次 REQ-20261029-009', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git log
    const [shaNew, shaOld] = run(['log', '--format=%H']).stdout.split('\n').filter(Boolean);
    // 输入：通过 spawnSync 执行 git merge-base
    // 预期 1：根提交应为 HEAD 祖先
    assert.equal(run(['merge-base', '--is-ancestor', shaOld, 'HEAD']).status, 0, '根提交应为 HEAD 祖先');
    // 预期 2：新提交不应是根提交祖先
    assert.equal(run(['merge-base', '--is-ancestor', shaNew, shaOld]).status, 1, '新提交不应是根提交祖先');
    // 预期 3：非法引用应 128
    assert.equal(run(['merge-base', '--is-ancestor', 'nope', 'HEAD']).status, 128, '非法引用应 128');
    // 输入：通过 spawnSync 执行 git merge-base
    // 预期 4：普通 merge-base 应返回共同祖先
    assert.equal(run(['merge-base', shaOld, 'HEAD']).stdout, `${shaOld}\n`, '普通 merge-base 应返回共同祖先');
  } finally {
    done();
  }
});

/** 场景：ls-files——全量清单、路径限定、--error-unmatch 命中（0）与未命中（1）。 */
test('ls-files：清单/路径限定/--error-unmatch', function test_ls_files_清单_路径限定_error_unmatch() {
  const done = f_setup();
  try {
    // 输入：两个文件入库后各 ls-files 形态
    const root = '/mock/lsf';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'a');
    f_write(root, 'sub/b.txt', 'b');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', '.']);
    // 输入：通过 spawnSync 执行 git ls-files
    // 预期 1：全量清单应为入库路径
    assert.equal(run(['ls-files']).stdout, 'a.txt\nsub/b.txt\n', '全量清单应为入库路径');
    // 预期 2：路径限定应只出命中项
    assert.equal(run(['ls-files', '--', 'sub']).stdout, 'sub/b.txt\n', '路径限定应只出命中项');
    const hit = run(['ls-files', '--error-unmatch', '--', 'a.txt']);
    // 预期 3：--error-unmatch 命中应 status 0
    assert.equal(hit.status, 0, '--error-unmatch 命中应 status 0');
    // 预期 4：命中应回显路径
    assert.equal(hit.stdout, 'a.txt\n', '命中应回显路径');
    // 输入：通过 spawnSync 执行 git ls-files
    const miss = run(['ls-files', '--error-unmatch', '--', 'missing.txt']);
    // 预期 5：--error-unmatch 未命中应 status 1
    assert.equal(miss.status, 1, '--error-unmatch 未命中应 status 1');
    // 预期 6：未命中应为 pathspec 错误口径
    assert.match(miss.stderr, /pathspec 'missing\.txt' did not match/, '未命中应为 pathspec 错误口径');
  } finally {
    done();
  }
});

/** 场景：show——-s --format=%B 取提交全消息、rev:path 取树内文件内容、缺失路径 128。 */
test('show：%B 消息/rev:path 内容/缺失路径', function test_show_B_消息_rev_path_内容_缺失路径() {
  const done = f_setup();
  try {
    // 输入：一次提交后按 rev 与 rev:path 两口径读取
    const root = '/mock/show';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'hello\n');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 展示 REQ-20261029-010', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git show
    // 预期 1：%B 应回提交消息
    assert.equal(run(['show', '-s', '--format=%B', 'HEAD']).stdout, 'feat: 展示 REQ-20261029-010\n\n', '%B 应回提交消息');
    // 预期 2：rev:path 应回文件内容
    assert.equal(run(['show', 'HEAD:a.txt']).stdout, 'hello\n', 'rev:path 应回文件内容');
    // 预期 3：缺失路径应 128
    assert.equal(run(['show', 'HEAD:nope.txt']).status, 128, '缺失路径应 128');
    // 输入：通过 spawnSync 执行 git rev-parse
    const short = run(['rev-parse', 'HEAD']).stdout.trim().slice(0, 7);
    // 输入：通过 spawnSync 执行 git show
    // 预期 4：短号前缀应可解析
    assert.equal(run(['show', '-s', '--format=%s', short]).stdout, 'feat: 展示 REQ-20261029-010\n', '短号前缀应可解析');
  } finally {
    done();
  }
});

/** 场景：diff 家族——HEAD -- path 有差异/无差异、--cached --quiet 退出码、diff-tree 变更路径、ls-tree 全量。 */
test('diff 家族：HEAD 差异/--cached 退出码/diff-tree/ls-tree', function test_diff_家族_HEAD_差异_cached_退出码_diff_tree_ls_tree() {
  const done = f_setup();
  try {
    // 输入：提交基线后修改、暂存、再提交，覆盖 diff 读取面
    const root = '/mock/diffs';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'one\n');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 基线 REQ-20261029-011', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git diff
    const clean = run(['diff', 'HEAD', '--', 'a.txt']);
    // 预期 1：diff 无差异应 status 0
    assert.equal(clean.status, 0, 'diff 无差异应 status 0');
    // 预期 2：diff 无差异应空输出
    assert.equal(clean.stdout, '', 'diff 无差异应空输出');
    f_write(root, 'a.txt', 'two\n');
    // 输入：通过 spawnSync 执行 git diff
    const dirty = run(['diff', 'HEAD', '--', 'a.txt']);
    // 预期 3：diff 应 status 0
    assert.equal(dirty.status, 0, 'diff 应 status 0');
    // 预期 4：应含 diff --git 头
    assert.ok(dirty.stdout.includes('diff --git a/a.txt b/a.txt'), '应含 diff --git 头');
    // 预期 5：应含旧行
    assert.ok(dirty.stdout.includes('-one'), '应含旧行');
    // 预期 6：应含新行
    assert.ok(dirty.stdout.includes('+two'), '应含新行');
    // 输入：通过 spawnSync 执行 git diff
    // 预期 7：未暂存应退出 0
    assert.equal(run(['diff', '--cached', '--quiet']).status, 0, '未暂存应退出 0');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 预期 8：已暂存差异应退出 1
    assert.equal(run(['diff', '--cached', '--quiet']).status, 1, '已暂存差异应退出 1');
    f_write(root, 'b.txt', 'b\n');
    run(['add', '-A', '--', 'b.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 追加 REQ-20261029-011', '--', 'b.txt']);
    // 输入：通过 spawnSync 执行 git diff-tree
    // 预期 9：diff-tree 应只出变更路径
    assert.equal(run(['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD']).stdout, 'b.txt\n', 'diff-tree 应只出变更路径');
    // 输入：通过 spawnSync 执行 git ls-tree
    // 预期 10：ls-tree 应出全量路径
    assert.equal(run(['ls-tree', '--name-only', '-r', 'HEAD']).stdout, 'a.txt\nb.txt\n', 'ls-tree 应出全量路径');
    // 输入：通过 spawnSync 执行 git diff
    // 预期 11：未合并清单应恒空
    assert.equal(run(['diff', '--name-only', '--diff-filter=U']).stdout, '', '未合并清单应恒空');
  } finally {
    done();
  }
});

/** 场景：忽略模型——根 .gitignore 的路径/目录模式使 status 不出被忽略路径，check-ignore 按退出码判定。 */
test('忽略模型：.gitignore 路径与目录模式/check-ignore', function test_忽略模型_gitignore_路径与目录模式_check_ignore() {
  const done = f_setup();
  try {
    // 输入：根 .gitignore 写入文件与目录两条模式，工作树放对应文件
    const root = '/mock/ignore';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, '.gitignore', 'skip.txt\ntmpdir/\n');
    f_write(root, 'skip.txt', 's');
    f_write(root, 'tmpdir/x.txt', 'x');
    f_write(root, 'keep.txt', 'k');
    // 输入：通过 spawnSync 执行 git status
    // 预期 1：被忽略路径不应出现在 porcelain
    assert.equal(run(['status', '--porcelain', '-uall']).stdout, '?? .gitignore\n?? keep.txt\n', '被忽略路径不应出现在 porcelain');
    // 输入：通过 spawnSync 执行 git check-ignore
    // 预期 2：文件模式命中应退出 0
    assert.equal(run(['check-ignore', '-q', '--', 'skip.txt']).status, 0, '文件模式命中应退出 0');
    // 预期 3：目录模式命中应退出 0
    assert.equal(run(['check-ignore', '-q', '--', 'tmpdir/x.txt']).status, 0, '目录模式命中应退出 0');
    // 预期 4：未命中应退出 1
    assert.equal(run(['check-ignore', '-q', '--', 'keep.txt']).status, 1, '未命中应退出 1');
  } finally {
    done();
  }
});

/** 场景：写命令按真实 Git 处理仓库状态，失败不伪装成功，成功具有实际文件与引用效果。 */
test('写命令：push/worktree/cherry-pick 失败、merge/reset/revert/stash 输出及标签引用', function test_写命令_push_worktree_cherry_pick_失败_merge_reset_revert_stash_输出及标签引用() {
  const done = f_setup();
  try {
    // 输入：创建一个有根提交且未配置远端的仓库
    const root = '/mock/t_write-commands';
    const run = f_volumeGit(root);
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'a\n');
    run(['add', '-A', '--', 'a.txt']);
    run(['commit', '-q', '--only', '-m', 'baseline', '--', 'a.txt']);
    const sha = run(['rev-parse', 'HEAD']).stdout.trim();
    // 输入：无远端时 fetch --all，再向不存在的 origin 推送
    const fetch = run(['fetch', '--all', '--prune']);
    // 预期 1：无远端 fetch --all 正常返回空输出
    assert.deepEqual([fetch.status, fetch.stdout, fetch.stderr], [0, '', ''], '无远端 fetch --all 应成功且无输出');
    const push = run(['push', 'origin', 'main']);
    // 预期 2：不存在的 origin 推送失败
    assert.equal(push.status, 128, '无 origin 的推送应返回 128');
    // 预期 3：错误指出 origin 不是可访问的仓库
    assert.match(push.stderr, /fatal: 'origin' does not appear to be a git repository/, '推送应说明远端不存在');
    // 输入：尝试将当前已检出的 main 添加到另一工作树，然后移除未创建的工作树
    const add = run(['worktree', 'add', '/mock/t_write-wt', 'main']);
    // 预期 4：同一分支已被当前工作树占用
    assert.equal(add.status, 128, '重复检出同一分支应失败');
    // 预期 5：错误文案包含工作树占用原因
    assert.match(add.stderr, /already used by worktree/, '应报告分支占用');
    // 预期 6：删除未创建的工作树失败
    assert.equal(run(['worktree', 'remove', '--force', '/mock/t_write-wt']).status, 128, '移除不存在的工作树应失败');
    // 输入：合并当前 HEAD，再次挑选同一个提交
    // 预期 7：无需合并时仍有正常提示
    assert.equal(run(['merge', '--no-ff', '-m', 'merge', sha]).stdout, 'Already up to date.\n', '已合并应输出正常提示');
    const pick = run(['cherry-pick', '-x', sha]);
    // 预期 8：重复挑选产生空提交，按失败收场
    assert.equal(pick.status, 1, '重复 cherry-pick 应返回 1');
    // 预期 9：错误指出挑选结果为空
    assert.match(pick.stderr, /previous cherry-pick is now empty/, '空挑选应提供失败原因');
    // 输入：创建标签，再执行 hard reset 清理挑选状态
    // 预期 10：轻量标签创建成功
    assert.equal(run(['tag', 'v1']).status, 0, '标签创建应成功');
    // 预期 11：标签列表包含新引用及其提交号
    assert.equal(run(['for-each-ref', 'refs/tags', '--format=%(refname:short)%09%(objectname)%09%(*objectname)']).stdout,
      `v1\t${sha}\t\n`, '标签查询应列出实际创建的引用');
    // 预期 12：hard reset 输出当前提交号与主题
    assert.equal(run(['reset', '--hard']).stdout, `HEAD is now at ${sha.slice(0, 7)} baseline\n`, 'reset 应回显当前提交');
    // 输入：revert 根提交，再在干净仓库中 stash
    const revert = run(['revert', 'HEAD']);
    // 预期 13：revert 创建新提交
    assert.equal(revert.status, 0, 'revert 应成功');
    // 预期 14：输出包含反向提交主题
    assert.match(revert.stdout, /Revert "baseline"/, 'revert 应输出提交摘要');
    // 预期 15：反向提交真正删除根提交创建的文件
    assert.equal(liteFs.existsSync(path.join(root, 'a.txt')), false, 'revert 应更新工作树');
    // 预期 16：历史新增一个反向提交
    assert.equal(run(['rev-list', '--count', 'HEAD']).stdout, '2\n', 'revert 应增加提交');
    // 预期 17：干净仓库 stash 输出没有本地变更
    assert.equal(run(['stash']).stdout, 'No local changes to save\n', '干净仓库 stash 应输出正常提示');
    // 预期 18：未配置远端时 remote 清单为空
    assert.equal(run(['remote']).stdout, '', '无远端时清单应为空');
  } finally {
    done();
  }
});

/** 场景：未知子命令与全局选项——未知命令 status 1；--no-optional-locks 只读锁前缀被剥除；
 * -C <dir> 全局重定向生效。 */
test('未知子命令/--no-optional-locks 前缀/-C 重定向', function test_未知子命令_no_optional_locks_前缀_C_重定向() {
  const done = f_setup();
  try {
    // 输入：仓库内分别执行未知命令、带锁前缀 status、-C 重定向 branch
    const root = '/mock/global';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'a');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git frobnicate
    const unknown = run(['frobnicate']);
    // 预期 1：未知子命令应 status 1
    assert.equal(unknown.status, 1, '未知子命令应 status 1');
    // 预期 2：应为 not a git command 口径
    assert.match(unknown.stderr, /is not a git command/, '应为 not a git command 口径');
    // 输入：通过 spawnSync 执行带 --no-optional-locks 全局选项的 Git 命令
    // 预期 3：锁前缀应被剥除
    assert.equal(run(['--no-optional-locks', 'status', '--porcelain']).stdout, 'A  a.txt\n', '锁前缀应被剥除');
    const redirected = liteChildProcess.spawnSync('git', ['-C', root, 'branch', '--show-current'], { cwd: '/mock/elsewhere', encoding: 'utf8' });
    // 预期 4：-C 重定向应命中仓库
    assert.equal(redirected.status, 0, '-C 重定向应命中仓库');
    // 预期 5：-C 重定向应回当前分支
    assert.equal(redirected.stdout, 'main\n', '-C 重定向应回当前分支');
  } finally {
    done();
  }
});

/** 场景：存储模型落盘形态——HEAD 文本、refs/heads/<分支> 提交号、objects 40 位对象文件（类型行 +
 * 载荷）、index.json 暂存映射，与模块头注释声明的目录布局一致。 */
test('存储模型：.git 目录布局与对象文件形态', function test_存储模型_git_目录布局与对象文件形态() {
  const done = f_setup();
  try {
    // 输入：一次提交后经 lite-fs 直读 .git 目录各文件
    const root = '/mock/layout';
    const run = f_volumeGit(root);
    // 输入：通过 spawnSync 执行 git init
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'content\n');
    // 输入：通过 spawnSync 执行 git add
    run(['add', '-A', '--', 'a.txt']);
    // 输入：通过 spawnSync 执行 git commit
    run(['commit', '-q', '--only', '-m', 'feat: 布局 REQ-20261029-013', '--', 'a.txt']);
    // 预期 1：HEAD 应为 ref 文本
    assert.equal(liteFs.readFileSync(path.join(root, '.git', 'HEAD'), 'utf8'), 'ref: refs/heads/main\n', 'HEAD 应为 ref 文本');
    const sha = liteFs.readFileSync(path.join(root, '.git', 'refs', 'heads', 'main'), 'utf8').trim();
    // 预期 2：分支文件应为 40 位提交号
    assert.match(sha, /^[0-9a-f]{40}$/, '分支文件应为 40 位提交号');
    const objects = liteFs.readdirSync(path.join(root, '.git', 'objects')).filter(n => n !== '.' && n !== '..');
    // 预期 3：对象应含 blob/tree/commit 至少三个
    assert.ok(objects.length >= 3, '对象应含 blob/tree/commit 至少三个');
    const kinds = new Set(objects.map((name) => {
      // 预期 4：对象文件名应为 40 位 hash
      assert.match(name, /^[0-9a-f]{40}$/, '对象文件名应为 40 位 hash');
      return liteFs.readFileSync(path.join(root, '.git', 'objects', name), 'utf8').split('\n')[0];
    }));
    // 预期 5：对象类型行应覆盖 blob/commit/tree
    assert.deepEqual([...kinds].sort(), ['blob', 'commit', 'tree'], '对象类型行应覆盖 blob/commit/tree');
    const index = JSON.parse(liteFs.readFileSync(path.join(root, '.git', 'index.json'), 'utf8'));
    // 预期 6：index 应映射到 blob hash
    assert.match(index['a.txt'], /^[0-9a-f]{40}$/, 'index 应映射到 blob hash');
    const blobFile = liteFs.readFileSync(path.join(root, '.git', 'objects', index['a.txt']), 'utf8');
    // 预期 7：blob 载荷应为原始内容
    assert.equal(blobFile, 'blob\ncontent\n', 'blob 载荷应为原始内容');
  } finally {
    done();
  }
});

/** 场景：读取待暂存文件失败时，同步和异步 Git 都报告失败且不提交部分暂存结果。 */
test('Git 文件故障：add 遇到 EACCES/EIO 失败，索引保留，撤销后恢复', async function test_Git_文件故障_add_遇到_EACCES_EIO_失败_索引保留_撤销后恢复() {
  const done = f_setup();
  let remove;
  try {
    for (const code of ['EACCES', 'EIO']) {
      const root = '/mock/git-fault-' + code.toLowerCase();
      const run = f_volumeGit(root);
      run(['init', '-q', '-b', 'main']);
      f_write(root, 'preserved', 'previously-staged');
      f_write(root, 'readable', 'readable-content');
      f_write(root, 'tracked', 'content');
      assert.equal(run(['add', 'preserved']).status, 0, '预先暂存应成功');
      // 输入：公开故障注入仅阻断 tracked；同次 add 先处理可读文件，再遇到读取失败
      remove = liteFs.t_inject({ op: 'readFileSync', path: root + '/tracked', code });
      const asyncAdd = async () => {
        const child = liteChildProcess.spawn('git', ['add', 'readable', 'tracked'], { cwd: root });
        let stdout = '', stderr = '';
        child.stdout.on('data', chunk => { stdout += chunk; });
        child.stderr.on('data', chunk => { stderr += chunk; });
        const closed = await liteChildProcess.waitForClose(child);
        return { status: closed.code, signal: closed.signal, stdout, stderr };
      };
      for (const execute of [() => run(['add', 'readable', 'tracked']), asyncAdd]) {
        const failed = await execute();
        // 预期 1：通过命令回包报告读取失败，不能返回成功或提前输出成功内容
        assert.equal(failed.status, 128, `${code} 应使 add 失败`);
        assert.equal(failed.stdout, '', '失败时不应有成功输出');
        assert.ok(failed.stderr.includes(code), '错误回包应保留底层错误码');
        // 预期 2：保留旧暂存项，不将同次操作的部分可读文件写入索引
        assert.equal(run(['ls-files']).stdout, 'preserved\n', '失败后索引应保持原状');
      }
      remove(); remove = undefined;
      // 预期 3：移除故障后两个文件均可正常暂存
      assert.equal(run(['add', 'readable', 'tracked']).status, 0, '移除故障后应能正常暂存');
      assert.equal(run(['ls-files']).stdout, 'preserved\nreadable\ntracked\n', '恢复后应包含所有暂存项');
    }
  } finally { remove?.(); done(); }
});

/** 场景：文件删除仍作为工作树差异处理，不能误报文件读取故障。 */
test('工作树删除：diff 展示删除，add 正常暂存删除', function test_工作树删除_diff_展示删除_add_正常暂存删除() {
  const done = f_setup();
  try {
    const root = '/mock/git-deleted-read';
    const run = f_volumeGit(root);
    run(['init', '-q', '-b', 'main']);
    f_write(root, 'tracked', 'content\n');
    run(['add', 'tracked']);
    assert.equal(run(['commit', '-q', '-m', 'baseline']).status, 0, '基线提交应成功');
    // 输入：经公共文件接口删除已提交的工作树文件，再调用 Git 命令
    liteFs.unlinkSync(root + '/tracked');
    const diff = run(['diff', 'HEAD', '--', 'tracked']);
    // 预期：缺失文件表现为删除，读取逻辑不会将 ENOENT 当成不可恢复故障
    assert.equal(diff.status, 0, '工作树文件删除仍应能查看差异');
    assert.match(diff.stdout, /\+\+\+ \/dev\/null/, '差异应标明文件已删除');
    assert.match(diff.stdout, /-content/, '差异应包含删除的文件内容');
    assert.equal(run(['add', 'tracked']).status, 0, '应能正常暂存删除');
    assert.equal(run(['ls-files']).stdout, '', '已删除文件应从索引移除');
  } finally { done(); }
});

/** 场景：磁盘写满通过公共故障接口注入，Git 返回失败而非抛出未处理异常。 */
test('Git 写入失败：ENOSPC 通过命令结果报告，撤销后可恢复', function test_Git_写入失败_ENOSPC_通过命令结果报告_撤销后可恢复() {
  const done = f_setup();
  let remove;
  try {
    const run = f_volumeGit('/mock/git-full');
    run(['init', '-q', '-b', 'main']);
    f_write('/mock/git-full', 'tracked', 'content');
    // 输入：模拟本次暂存期间整个文件系统无法写入，不指定 Git 内部布局路径
    remove = liteFs.t_inject({ op: 'writeFileSync', code: 'ENOSPC' });
    const result = run(['add', 'tracked']);
    // 预期：命令失败携带错误码，恢复写入能力后可继续操作
    assert.equal(result.status, 128, '写满应使暂存命令失败');
    assert.match(result.stderr, /ENOSPC/, '回包应包含底层写入失败原因');
    remove(); remove = undefined;
    assert.equal(run(['add', 'tracked']).status, 0, '恢复写入后应可暂存');
  } finally { remove?.(); done(); }
});

/** 场景：包自引用 specifier 与相对导入共享同一单例——业务经 litenvi-node/lite-cmd-git.mjs 导入的
 * 安装入口与库内部相对导入必须是同一实例（exports 变动先红）。 */
test('包自引用 specifier 与相对导入共享同一单例', async function test_包自引用_specifier_与相对导入共享同一单例() {
  // 输入：经 litenvi-node 包 specifier 动态导入本模块并与相对导入实例对比。
  const selfRef = await import('../../lite-cmd-git.mjs');
  assert.equal(selfRef.t_install, t_install, '同一模块经不同 specifier 应共享同一实例');
});

/** 场景：通过 lite-fs 在排除目录准备工作树，验证 Git 命令与真实文件系统的透传接线。
 * 仓库根整体排除，目录枚举和文件读写均透传；仅验证该接线下的暂存、提交和内容更新，
 * 不声称覆盖「内存父目录枚举看不到真实子树」的直读分支。普通提交语义由内存卷用例验证。 */
test('透传集成：通过 lite-fs 在排除目录暂存和限定提交', function test_透传集成_通过_lite_fs_在排除目录暂存和限定提交() {
  liteFs.t_unmock();
  liteChildProcess.t_unmock();
  // 输入：未 mock 时通过 lite-fs 创建临时目录，再将整个仓库声明为真实透传域。
  const realDir = liteFs.mkdtempSync(path.join(os.tmpdir(), 'lite-git-passthrough-'));
  try {
    liteFs.t_mock({ exclude: [REAL_ROOT, realDir] });
    liteChildProcess.t_mock();
    t_install();
    mgr.command('git').t_onRun(null);
    const git = (argv) => liteChildProcess.spawnSync('git', argv, { cwd: realDir, encoding: 'utf8' });
    assert.equal(git(['init', '-q', '-b', 'main']).status, 0, 'passthrough 目录内 init 应成功');
    liteFs.writeFileSync(path.join(realDir, 'probe.mjs'), 'export const v = 1;\n');
    // 预期 1：透传目录可枚举工作树文件，暂存后提交包含原始内容。
    assert.ok(liteFs.readdirSync(realDir).includes('probe.mjs'), '透传目录枚举应能看到工作树文件');
    assert.equal(git(['add', 'probe.mjs']).status, 0, 'passthrough 文件 add 应成功');
    const c1 = git(['commit', '-m', 'feat: passthrough 提交']);
    assert.equal(c1.status, 0, `passthrough 文件 commit 应成功：${c1.stdout}${c1.stderr}`);
    const tree = git(['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', 'HEAD']);
    assert.equal(tree.stdout, 'probe.mjs\n', '提交应仅包含透传工作树文件');
    assert.equal(git(['show', 'HEAD:probe.mjs']).stdout, 'export const v = 1;\n', '首次提交应保存原始内容');
    // 预期 2：通过 lite-fs 修改后，commit --only 读取更新后的工作树内容。
    liteFs.writeFileSync(path.join(realDir, 'probe.mjs'), 'export const v = 2;\n');
    const c2 = git(['commit', '--only', '-m', 'chore: passthrough 二次提交', '--', 'probe.mjs']);
    assert.equal(c2.status, 0, `commit --only 应成功：${c2.stdout}${c2.stderr}`);
    const blob = git(['show', 'HEAD:probe.mjs']);
    assert.equal(blob.stdout, 'export const v = 2;\n', '限定提交应保存修改后的完整内容');
    // 预期 3：嵌套文件可暂存，并可通过目录 pathspec 限定提交。
    liteFs.mkdirSync(path.join(realDir, 'sub'), { recursive: true });
    liteFs.writeFileSync(path.join(realDir, 'sub', 'inner.mjs'), 'export const w = 3;\n');
    const c3 = git(['add', 'sub/inner.mjs']);
    assert.equal(c3.status, 0, `子目录 passthrough 文件 add 应成功：${c3.stderr}`);
    const c4 = git(['commit', '--only', '-m', 'feat: passthrough 子目录提交', '--', 'sub']);
    assert.equal(c4.status, 0, `透传目录的限定提交应成功：${c4.stdout}${c4.stderr}`);
    assert.equal(git(['show', 'HEAD:sub/inner.mjs']).stdout, 'export const w = 3;\n', '目录限定提交应保存嵌套文件内容');
  } finally {
    mgr.command('git').t_onRun(null);
    liteChildProcess.t_unmock();
    liteFs.t_unmock();
    liteFs.rmSync(realDir, { recursive: true, force: true });
  }
});

/** 场景：diff --no-index 内存世界的独立形态——空侧计数折叠、quiet 退出码、目录形态报错、
 * 单例入口一致性（黑盒格式断言，不依赖真实 git）。 */
test('diff --no-index：内存形态、quiet 与目录报错', function test_diff_no_index_内存形态_quiet_与目录报错() {
  // 输入：内存卷内对两文件/目录执行 diff --no-index 各形态。
  const cleanup = f_setup();
  try {
    const git = f_volumeGit('/mock/elsewhere');
    liteFs.writeFileSync('/mock/elsewhere/a.txt', 'old');
    liteFs.writeFileSync('/mock/elsewhere/b.txt', 'new');
    // 预期 1：相同文件零输出退出 0；--quiet 只给退出码
    const same = git(['diff', '--no-index', '--', '/mock/elsewhere/a.txt', '/mock/elsewhere/a.txt']);
    assert.equal(same.status, 0, '相同文件应退出 0');
    assert.equal(same.stdout, '', '相同文件应无输出');
    const quiet = git(['diff', '--no-index', '--quiet', '--', '/mock/elsewhere/a.txt', '/mock/elsewhere/b.txt']);
    assert.equal(quiet.status, 1, 'quiet 差异应退出 1');
    assert.equal(quiet.stdout, '', 'quiet 不应输出差异正文');
    // 预期 2：单行无尾换行 → @@ -1 +1 @@ 折叠 + 注记紧随两侧受影响行
    const single = git(['diff', '--no-index', '--', '/mock/elsewhere/a.txt', '/mock/elsewhere/b.txt']);
    assert.match(single.stdout, /^diff --git a\/mock\/elsewhere\/a\.txt b\/mock\/elsewhere\/b\.txt\nindex [0-9a-f]{7}\.\.[0-9a-f]{7} 100644\n/, '头形态应为 git --no-index 标准头');
    assert.ok(single.stdout.includes('@@ -1 +1 @@'), '单行 hunk 应折叠计数');
    assert.ok(single.stdout.includes('-old\n\\ No newline at end of file\n+new\n\\ No newline at end of file\n'), '无尾换行注记应紧随受影响行');
    // 预期 3：一侧空文件 → 空侧计数 0 形态（@@ -1,1 +0,0 @@）
    liteFs.writeFileSync('/mock/elsewhere/empty.txt', '');
    const cleared = git(['diff', '--no-index', '--', '/mock/elsewhere/a.txt', '/mock/elsewhere/empty.txt']);
    assert.ok(cleared.stdout.includes('@@ -1 +0,0 @@'), `空侧计数应为 0 形态：${cleared.stdout}`);
    // 预期 4：目录形态与单路径明确报错（不静默）
    const dirHit = git(['diff', '--no-index', '--', '/mock/elsewhere', '/mock/elsewhere/a.txt']);
    assert.notEqual(dirHit.status, 0, '目录形态应报错');
    assert.match(dirHit.stderr, /目录形态不支持/, '目录形态应有明确报错');
    const solo = git(['diff', '--no-index', '--', '/mock/elsewhere/a.txt']);
    assert.notEqual(solo.status, 0, '单路径应报错');
    assert.match(solo.stderr, /两个文件路径/, '单路径应有明确报错');
  } finally {
    cleanup();
  }
});

/** 场景：从主工作树和独立工作树读取 NUL 分隔列表，移除后列表同步变化。 */
test('worktree list --porcelain -z 列出当前登记的工作树', function test_worktree_porcelain_nul() {
  const done = f_setup();
  try {
    const root = '/mock/board repo';
    const linked = '/mock/topic repo';
    const run = f_volumeGit(root);
    const listArgs = ['--no-optional-locks', 'worktree', 'list', '--porcelain', '-z'];
    run(['init', '-b', 'main']);
    const mainRecord = `worktree ${root}\0HEAD ${'0'.repeat(40)}\0branch refs/heads/main\0\0`;
    const unborn = run(listArgs);
    assert.equal(unborn.status, 0, '没有首笔提交的仓库也应能列出主工作树');
    assert.equal(unborn.stdout, mainRecord, '尚无首笔提交时应输出全零 HEAD 和当前分支');

    f_write(root, 'a.txt', 'a\n');
    run(['add', 'a.txt']);
    run(['commit', '-m', 'baseline']);
    const sha = run(['rev-parse', 'HEAD']).stdout.trim();
    run(['branch', 'topic']);
    assert.equal(run(['worktree', 'add', linked, 'topic']).status, 0, '应成功创建带空格路径的独立工作树');
    const main = `worktree ${root}\0HEAD ${sha}\0branch refs/heads/main\0\0`;
    const topic = `worktree ${linked}\0HEAD ${sha}\0branch refs/heads/topic\0\0`;

    const result = run(listArgs);
    assert.deepEqual([result.status, result.stderr, result.stdout], [0, '', main + topic], '应先输出主工作树，每个字段和记录以 NUL 分隔');
    const fromLinked = liteChildProcess.spawnSync('git', listArgs, { cwd: linked, encoding: 'utf8' });
    assert.equal(fromLinked.stdout, main + topic, '从独立工作树查询也应列出同一个仓库的工作树');

    const detach = liteChildProcess.spawnSync('git', ['checkout', sha], { cwd: linked, encoding: 'utf8' });
    assert.equal(detach.status, 0, '应能按提交检出为 detached HEAD');
    assert.equal(run(listArgs).stdout, main + `worktree ${linked}\0HEAD ${sha}\0detached\0\0`, 'detached 工作树应输出 detached 字段');

    assert.equal(run(['worktree', 'remove', linked]).status, 0, '应成功移除干净的独立工作树');
    assert.equal(run(listArgs).stdout, main, '列表应立即移除已删除的工作树');
  } finally {
    done();
  }
});

// 夹具提交经普通 Git 命令生成，返回实际创建的提交号。
function f_reflogCommit(root, git, name) {
  f_write(root, name + '.md', name);
  assert.equal(git(['add', name + '.md']).status, 0, '夹具文件应加入暂存区');
  assert.equal(git(['commit', '-m', name]).status, 0, '夹具应产生提交');
  return git(['rev-parse', 'HEAD']).stdout.trim();
}

/** 场景：集成分支 fast-forward 后，引用历史保留旧分支头及独立的实际更新时间。 */
test('reflog 区分分支合入时刻和提交时间', async function test_reflog_区分分支合入时刻和提交时间() {
  const cleanup = f_setup();
  const root = '/mock/project';
  const git = f_volumeGit(root);
  const start = Date.parse('2026-11-27T00:00:00Z');
  t_mockTimer({ now: start });
  try {
    assert.equal(git(['init', '-b', 'dev']).status, 0, '应初始化集成分支');
    const baseline = f_reflogCommit(root, git, 'baseline');
    await t_advanceMs(1000);
    assert.equal(git(['switch', '-c', 'feature/topic']).status, 0, '应创建功能分支');
    const feature = f_reflogCommit(root, git, 'feature');
    await t_advanceMs(86400_000);
    assert.equal(git(['switch', 'dev']).status, 0, '应切回集成分支');
    assert.equal(git(['merge', '--ff-only', 'feature/topic']).status, 0, '应实际推进 dev 引用');
    assert.equal(git(['merge', '--ff-only', 'feature/topic']).status, 0, '再次合入没有新变更');
    const result = git(['reflog', 'show', '--date=unix', '--format=%H|%gD|%ct', 'refs/heads/dev']);
    assert.equal(result.status, 0, '应能读取分支引用历史：' + result.stderr);
    assert.deepEqual(result.stdout.trimEnd().split('\n'), [
      feature + '|refs/heads/dev@{' + (start / 1000 + 86401) + '}|' + (start / 1000 + 1),
      baseline + '|refs/heads/dev@{' + (start / 1000) + '}|' + (start / 1000),
    ], '应按更新顺序倒序输出，fast-forward 时更新时刻和提交时间不同');
    const topic = git(['reflog', 'show', '--format=%H|%gd', '-n', '1', 'feature/topic']);
    assert.equal(topic.stdout, feature + '|feature/topic@{0}\n', '功能分支应有独立历史并支持索引和条数限制');
  } finally {
    t_unmockTimer();
    cleanup();
  }
});

/** 场景：链接工作树共享分支历史；引用删除后，重建同名分支只带新历史。 */
test('reflog 随分支引用共享和清理', function test_reflog_随分支引用共享和清理() {
  const cleanup = f_setup();
  const git = f_volumeGit('/mock/project');
  try {
    assert.equal(git(['init', '-b', 'dev']).status, 0, '应初始化仓库');
    const baseline = f_reflogCommit('/mock/project', git, 'base');
    assert.equal(git(['branch', 'topic']).status, 0, '应创建功能分支');
    assert.equal(git(['worktree', 'add', '/mock/topic-wt', 'topic']).status, 0, '应登记独立工作树');
    const linked = f_volumeGit('/mock/topic-wt');
    const tip = f_reflogCommit('/mock/topic-wt', linked, 'topic');
    const query = ['reflog', 'show', '--format=%H', 'topic'];
    assert.equal(git(query).stdout, tip + '\n' + baseline + '\n', '主工作树应看到链接工作树的分支更新');
    assert.equal(git(['update-ref', '-d', 'refs/heads/topic', tip]).status, 0, '删除引用应成功');
    assert.notEqual(git(query).status, 0, '已删除分支的历史不能查询');
    assert.equal(git(['branch', 'topic']).status, 0, '应能重建同名分支');
    assert.equal(git(query).stdout, baseline + '\n', '重建不得复用已删除分支的历史');
  } finally { cleanup(); }
});

/** 场景：引用历史无法写入时拒绝推进分支，修正后可重试。 */
test('reflog 写入失败保留原分支引用和历史', function test_reflog_写入失败保留原分支引用和历史() {
  const cleanup = f_setup();
  const git = f_volumeGit('/mock/project');
  try {
    assert.equal(git(['init', '-b', 'dev']).status, 0, '应初始化仓库');
    const baseline = f_reflogCommit('/mock/project', git, 'base');
    f_write('/mock/project', 'next.md', 'next');
    assert.equal(git(['add', 'next.md']).status, 0, '应暂存待提交文件');
    const removeFault = liteFs.t_inject({ op: 'appendFileSync', path: '/mock/project/.git/logs/refs/heads/dev', code: 'EACCES' });
    try {
      assert.notEqual(git(['commit', '-m', 'next']).status, 0, '历史写失败应导致命令失败');
      assert.equal(git(['rev-parse', 'HEAD']).stdout.trim(), baseline, '失败不能推进分支');
      assert.equal(git(['reflog', 'show', '--format=%H', 'dev']).stdout, baseline + '\n', '失败不能留下虚假的历史记录');
    } finally { removeFault(); }
    assert.equal(git(['commit', '-m', 'next']).status, 0, '清除故障后可用原暂存内容重试');
    const tip = git(['rev-parse', 'HEAD']).stdout.trim();
    assert.equal(git(['reflog', 'show', '--format=%H', 'dev']).stdout, tip + '\n' + baseline + '\n', '仅成功重试应进入历史');
  } finally { cleanup(); }
});

/** 场景：仅在当前值等于预期提交时删除已经解除检出的分支引用。 */
test('update-ref -d 校验分支引用的旧值', function test_update_ref_delete_expected() {
  const done = f_setup();
  try {
    const root = '/mock/update-ref';
    const run = f_volumeGit(root);
    run(['init', '-b', 'main']);
    f_write(root, 'a.txt', 'a\n');
    run(['add', 'a.txt']);
    run(['commit', '-m', 'baseline']);
    const original = run(['rev-parse', 'HEAD']).stdout.trim();
    run(['branch', 'atb/topic']);
    f_write(root, 'a.txt', 'b\n');
    run(['add', 'a.txt']);
    run(['commit', '-m', 'another']);
    const later = run(['rev-parse', 'HEAD']).stdout.trim();
    const ref = 'refs/heads/atb/topic';

    const denied = run(['update-ref', '-d', ref, later]);
    assert.equal(denied.status, 1, '旧值不匹配应拒绝删除分支引用');
    assert.match(denied.stderr, /cannot lock ref/, '失败应说明引用旧值无法核对');
    assert.equal(run(['rev-parse', ref]).stdout.trim(), original, '拒绝删除后分支应仍指向原来的提交');

    assert.equal(run(['update-ref', '-d', ref, original]).status, 0, '旧值匹配时应删除分支引用');
    assert.equal(run(['rev-parse', '--verify', '--quiet', ref]).status, 1, '删除后不应再解析到分支引用');
    assert.equal(run(['rev-parse', 'HEAD']).stdout.trim(), later, '删除其他分支不应改变当前 HEAD');
    assert.equal(run(['update-ref', '-d', ref, original]).status, 1, '要求旧值时，引用已不存在应报错');
  } finally {
    done();
  }
});
