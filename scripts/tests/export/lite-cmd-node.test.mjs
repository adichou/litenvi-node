// lite-cmd-node 门面用例：通过 lite-child_process 执行 Node/npm 命令。
// Node 异步脚本执行真实源码，输出、参数、环境与退出行为对照原生命令；同步面仅支持版本探测。
// 运行方式：node --test tests/lite-cmd-node.test.mjs，无需 VM 实验参数。
// 用例注释格式：方法级写测试场景；语句中「输入」标记输入；断言按「预期 1/2/…」逐条注释。
import { i_waitForEventLoopTurn } from '../event-loop.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import liteChildProcess from '../../lite-child_process.mjs';
import { liteProcess } from '../../lite-process.mjs';
import mgr from '../../lite-cmd-mgr.mjs';
// 命令集自测经显式 t_install() 安装（导入不登记，mgr 不再反向加载本模块，无 TDZ 约束）；
// echo 等 OS 命令是嵌套 spawn 用例的对照载荷，一并安装
import { t_commands, t_install } from '../../lite-cmd-node.mjs';
import { t_install as t_installOsCommands } from '../../lite-cmd-os.mjs';
import { t_stageStdin, t_releaseStdin } from '../../lite-fs.mjs';

const NODE_COMMAND_PATH = '/mock-cmd/usr/local/bin/node';
const selfFile = new URL(import.meta.url).pathname;
const EXCLUDED = selfFile.slice(0, selfFile.lastIndexOf('/'));

/** 场景：仅使用模拟 npm 安装后从生成的 bin 运行真实程序，以输出和业务落盘验收安装，卸载后入口失效。 */
test('npm install 后运行 bin，以实际业务结果验收安装', async function test_npm_install_后运行_bin_以实际业务结果验收安装() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const source = fileURLToPath(new URL('../fixtures/npm-bin-app/', import.meta.url));
  const env = { PATH: '/mock/bin-acceptance/bin', BIN_TEST_LABEL: 'after-install' };
  liteFs.t_mock({ exclude: [EXCLUDED, path.join(source, 'cli.mjs'), path.join(source, 'total.mjs')] });
  liteChildProcess.t_mock();
  t_install();
  t_installOsCommands();
  try {
    // 输入：只播种业务输入；源码夹具只读，安装位置和业务输出均留在内存世界。
    liteFs.mkdirSync(source, { recursive: true });
    liteFs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({
      name: 'npm-bin-acceptance-fixture', version: '1.0.0', type: 'module', bin: { 'installed-demo': 'cli.mjs' },
    }));
    liteFs.mkdirSync('/mock/work', { recursive: true });
    liteFs.writeFileSync('/mock/work/input.json', JSON.stringify({ id: 'installed-through-bin', values: [2, 3, 7] }));
    assert.equal(liteFs.existsSync('/mock/work/result.json'), false, '安装前不应存在业务结果');
    assert.equal(liteChildProcess.spawnSync('installed-demo', [], { cwd: '/mock/work', env }).error?.code, 'ENOENT', '安装前命令应不可寻址');

    // 输入：通过模拟 npm 执行本地目录安装，不预先登记 bin，不直接运行 node 或入口文件。
    const install = liteChildProcess.spawn('npm', ['install', '-g', source, '--prefix', '/mock/bin-acceptance'], { cwd: '/mock/work', env });
    let installError = '';
    install.stderr.on('data', chunk => { installError += chunk; });
    const installCode = await new Promise((resolve, reject) => { install.once('error', reject); install.once('close', resolve); });
    assert.equal(installCode, 0, `模拟 npm 安装应成功：${installError}`);
    assert.equal(liteFs.existsSync('/mock/work/result.json'), false, '安装本身不得伪造业务运行结果');

    // 输入：换到工作目录，只用 package.json.bin 声明的命令名运行，并传递真实输入输出路径。
    const child = liteChildProcess.spawn('installed-demo', ['input.json', 'result.json'], { cwd: '/mock/work', env });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });

    // 预期：由安装生成的 bin 完整运行相对 ESM 模块并计算，不能仅凭链接或安装返回码通过。
    assert.equal(code, 0, `安装后的 bin 应实际执行成功：${stderr}`);
    assert.equal(stdout, 'installed-through-bin:12\n', 'bin 输出应反映输入数据经过真实计算的结果');
    assert.deepEqual(JSON.parse(liteFs.readFileSync('/mock/work/result.json', 'utf8')), {
      id: 'installed-through-bin', total: 12, cwd: '/mock/work', label: 'after-install',
    }, 'bin 应读取传入文件并写入正确结果，保留 cwd 和环境变量');
    assert.deepEqual(JSON.parse(liteFs.readFileSync('/mock/work/input.json', 'utf8')), { id: 'installed-through-bin', values: [2, 3, 7] }, '程序运行不得改写输入数据');

    // 输入：卸载后再次从相同 PATH 调用，确认入口失效且已生成的业务结果仍保留。
    const uninstall = liteChildProcess.spawnSync('npm', ['uninstall', '-g', 'npm-bin-acceptance-fixture', '--prefix', '/mock/bin-acceptance'], { cwd: '/mock/work', env, encoding: 'utf8' });
    assert.equal(uninstall.status, 0, `本地目录安装应可卸载：${uninstall.stderr}`);
    assert.equal(liteChildProcess.spawnSync('installed-demo', [], { cwd: '/mock/work', env }).error?.code, 'ENOENT', '卸载后安装生成的命令必须失效');
    assert.equal(JSON.parse(liteFs.readFileSync('/mock/work/result.json', 'utf8')).total, 12, '卸载不得删除或改写业务运行结果');
  } finally { liteChildProcess.t_unmock(); liteFs.t_unmock(); }
});

/** 场景：从另一目录执行模拟 npm 安装的 Shell 启动器，原样转交参数、输出和退出码。 */
test('npm 安装的 Shell 入口转交参数和退出码', async function testNpmShellBin() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  liteFs.t_mock({ exclude: [EXCLUDED] });
  liteChildProcess.t_mock();
  t_install();
  t_installOsCommands();
  try {
    const source = '/mock/command package';
    const prefix = '/mock/shell-prefix';
    const options = { cwd: '/mock', env: { PATH: prefix + '/bin:/mock-cmd/bin' }, encoding: 'utf8' };
    liteFs.mkdirSync(source, { recursive: true });
    liteFs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({
      name: 'shell-bin-fixture', version: '1.0.0', bin: { 'shell-demo': 'launcher' },
    }));
    const launcher = path.join(source, 'launcher');
    const script = [
      '#!/bin/sh',
      'script=$0',
      'case $script in',
      '  /*) ;;',
      '  *) script=$(pwd)/$script ;;',
      'esac',
      'while [ -L "$script" ]; do',
      '  link=$(readlink "$script") || break',
      '  case $link in',
      '    /*) script=$link ;;',
      '    *) script=$(dirname "$script")/$link ;;',
      '  esac',
      'done',
      'root=$(CDPATH= cd "$(dirname "$script")/.." && pwd -P) || {',
      '  echo "无法定位入口" >&2',
      '  exit 1',
      '}',
      'if command -v echo >/dev/null 2>&1; then',
      '  exec echo "$root" "$@"',
      'fi',
      'exit 1',
    ].join('\n');
    liteFs.mkdirSync(path.join(source, 'bin'));
    liteFs.writeFileSync(path.join(source, 'bin', 'launch.sh'), script, { mode: 0o755 });
    liteFs.symlinkSync('bin/launch.sh', launcher);
    assert.equal(liteChildProcess.spawnSync('shell-demo', [], options).error?.code, 'ENOENT', '安装前不能找到 Shell 命令');
    const install = liteChildProcess.spawnSync('npm', ['install', '-g', source, '--prefix', prefix], options);
    assert.equal(install.status, 0, `应安装 Shell 命令：${install.stderr}`);

    const child = liteChildProcess.spawn('shell-demo', ['has spaces', '$(literal)', ''], options);
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    assert.equal(code, 0, `Shell 命令应执行：${stderr}`);
    assert.equal(stdout, '/mock/command package has spaces $(literal) \n', '应解析多层链接、保留根目录空格并转交位置参数');

    liteFs.writeFileSync(launcher, '#!/bin/sh\nexec test -e missing-file\n');
    assert.equal(liteChildProcess.spawnSync(prefix + '/bin/shell-demo', [], options).status, 1, '同步调用应返回脚本内命令的退出码');
  } finally { liteChildProcess.t_unmock(); liteFs.t_unmock(); }
});

/** 场景：已准备的生产及 peer 依赖允许离线目录安装，只有子路径导出的包也能被识别。 */
test('npm 本地安装接受已准备的依赖并登记 bin', function test_npm_本地安装接受已准备的依赖并登记_bin() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg/node_modules/subpath-only', { recursive: true });
    liteFs.mkdirSync('/pkg/node_modules/@scope/peer', { recursive: true });
    liteFs.writeFileSync('/pkg/node_modules/subpath-only/package.json', JSON.stringify({ name: 'subpath-only', version: '1.0.0', exports: { './value': './value.mjs' } }));
    liteFs.writeFileSync('/pkg/node_modules/@scope/peer/package.json', JSON.stringify({ name: '@scope/peer', version: '1.0.0' }));
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'demo', version: '1.0.0', bin: 'cli.mjs',
      dependencies: { 'subpath-only': '1.0.0' }, peerDependencies: { '@scope/peer': '1.0.0' }, optionalDependencies: { absent: '1.0.0' } }));
    liteFs.writeFileSync('/pkg/cli.mjs', '#!/usr/bin/env node\n');
    const result = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(result.status, 0, `已准备的依赖不应阻止链接安装：${result.stderr}`);
    assert.notEqual(mgr.command('/prefix/bin/demo'), null, '安装生成的 bin 应登记到命令管理器');
    assert.equal(liteFs.readlinkSync('/prefix/lib/node_modules/demo'), '/pkg', '包目录应链接到原源码');
    assert.deepEqual(liteChildProcess.t_calls().map(call => call.command), ['npm'], '安装不能额外启动下载命令');
    const removed = liteChildProcess.spawnSync('npm', ['uninstall', '-g', 'demo', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(removed.status, 0, `已登记的目录安装应可卸载：${removed.stderr}`);
    assert.equal(mgr.command('/prefix/bin/demo'), null, '卸载应移除命令登记');
    assert.equal(liteFs.existsSync('/pkg/node_modules/subpath-only/package.json'), true, '卸载不得删除已有依赖');
  } finally { cleanup(); }
});

/** 场景：安装登记随内存世界复位失效，同路径重新出现也不能复活旧入口或旧钩子。 */
test('npm bin 登记不跨内存世界泄漏', function test_npm_bin_登记不跨内存世界泄漏() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg');
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'demo', version: '1.0.0', bin: 'cli.mjs' }));
    liteFs.writeFileSync('/pkg/cli.mjs', '#!/usr/bin/env node\n');
    const installed = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(installed.status, 0, `目录安装应成功：${installed.stderr}`);
    assert.notEqual(mgr.command('/prefix/bin/demo'), null, '复位前应存在命令登记');
    liteFs.t_unmock();
    liteFs.t_mock({ exclude: [EXCLUDED] });
    liteFs.mkdirSync('/prefix/bin', { recursive: true });
    liteFs.symlinkSync('/prefix/lib/node_modules/demo/cli.mjs', '/prefix/bin/demo');
    assert.equal(mgr.command('/prefix/bin/demo'), null, '世界复位应清除安装登记');
    const stale = liteChildProcess.spawnSync('/prefix/bin/demo', [], { encoding: 'utf8' });
    assert.equal(stale.error?.code, 'ENOENT', '新世界的同路径链接不能复用旧命令实现');
  } finally { cleanup(); }
});

/** 场景：本地目录全局安装生成包链接及 bin 链接，卸载只清理所属文件。 */
test('npm 本地目录安装和卸载形成闭环', function test_npm_本地目录安装和卸载形成闭环() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg/lib', { recursive: true });
    liteFs.mkdirSync('/elsewhere');
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: '@scope/demo', version: '1.2.3', bin: { demo: 'cli.mjs' } }));
    liteFs.writeFileSync('/pkg/cli.mjs', '#!/usr/bin/env node\n');
    liteFs.writeFileSync('/pkg/lib/keep.txt', '保留内容');
    const installed = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/prefix'], { cwd: '/elsewhere', encoding: 'utf8' });
    assert.equal(installed.status, 0, `本地目录全局安装应成功：${installed.stderr}`);
    assert.equal(liteFs.readlinkSync('/prefix/lib/node_modules/@scope/demo'), '/pkg', '包目录应链接到源码');
    assert.equal(liteFs.realpathSync('/prefix/bin/demo'), '/pkg/cli.mjs', '命令应解析到本地源码入口');
    liteFs.writeFileSync('/prefix/bin/unrelated', '其他命令');
    const removed = liteChildProcess.spawnSync('npm', ['uninstall', '-g', '@scope/demo', '--prefix=/prefix'], { cwd: '/elsewhere', encoding: 'utf8' });
    assert.equal(removed.status, 0, `全局卸载应成功：${removed.stderr}`);
    assert.equal(liteFs.lstatSync('/prefix/bin/demo', { throwIfNoEntry: false }), undefined, '卸载应清理命令链接');
    assert.equal(liteFs.existsSync('/prefix/lib/node_modules/@scope/demo'), false, '卸载应删除包链接');
    assert.equal(liteFs.readFileSync('/prefix/bin/unrelated', 'utf8'), '其他命令', '卸载不得删除无关命令');
    assert.equal(liteFs.readFileSync('/pkg/lib/keep.txt', 'utf8'), '保留内容', '卸载不应删除源码');
  } finally { cleanup(); }
});

/** 场景：目录安装 dry-run 不落盘，字符串 bin、环境 prefix、生命周期及错误输入明确处理。 */
test('npm 本地安装边界与 dry-run', function test_npm_本地安装边界与_dry_run() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg', { recursive: true });
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'demo', version: '1.0.0', bin: 'cli.mjs' }));
    liteFs.writeFileSync('/pkg/cli.mjs', '#!/usr/bin/env node\n');
    const dry = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/prefix', '--dry-run'], { encoding: 'utf8' });
    assert.equal(dry.status, 0, `目录安装 dry-run 应成功：${dry.stderr}`);
    assert.equal(liteFs.existsSync('/prefix'), false, 'dry-run 不应创建安装目录');
    const installed = liteChildProcess.spawnSync('npm', ['install', '--global', '/pkg'], { env: { npm_config_prefix: '/prefix' }, encoding: 'utf8' });
    assert.equal(installed.status, 0, `目录安装应成功：${installed.stderr}`);
    assert.equal(liteFs.realpathSync('/prefix/bin/demo'), '/pkg/cli.mjs', '字符串 bin 应以包名生成命令');
    liteFs.rmSync('/pkg', { recursive: true });
    const removed = liteChildProcess.spawnSync('npm', ['uninstall', '-g', 'demo', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(removed.status, 0, `源码丢失后仍应能卸载：${removed.stderr}`);
    assert.equal(liteFs.lstatSync('/prefix/bin/demo', { throwIfNoEntry: false }), undefined, '应清理已悬空的 bin 链接');
    liteFs.mkdirSync('/pkg');
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'demo', version: '1.0.0' }));
    for (const args of [['install', '-g', 'from-registry'], ['install', '/pkg'], ['install', '-g', '/pkg', '--unsupported']]) {
      const result = liteChildProcess.spawnSync('npm', args, { cwd: '/pkg', encoding: 'utf8' });
      assert.equal(result.status, 1, `未支持或错误输入应失败：${args.join(' ')}`);
      assert.ok(result.stderr.length > 0, `失败应有原因：${args.join(' ')}`);
    }
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'scripts-demo', version: '1.0.0', scripts: { preinstall: 'echo side-effect' } }));
    const blocked = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(blocked.status, 1, '未实现的生命周期不得静默跳过');
    const allowed = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/prefix', '--ignore-scripts'], { encoding: 'utf8' });
    assert.equal(allowed.status, 0, `显式 ignore-scripts 应允许目录安装：${allowed.stderr}`);
  } finally { cleanup(); }
});

/** 场景：npm 异步目录安装、命令冲突、依赖缺口和写失败均通过真实命令入口验证。 */
test('npm 本地命令：异步目录安装、冲突与错误', async function test_npm_本地命令_异步目录安装_冲突与错误() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg', { recursive: true });
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'demo', version: '1.0.0', bin: { demo: 'cli.mjs' } }));
    liteFs.writeFileSync('/pkg/cli.mjs', '#!/usr/bin/env node\n');
    const child = liteChildProcess.spawn('npm', ['install', '-g', '/pkg', '--prefix', '/prefix']);
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    assert.equal(code, 0, `异步目录安装应成功：${stderr}`);
    assert.match(stdout, /added 1 package/, '异步安装应返回操作结果');
    assert.equal(liteFs.lstatSync('/prefix/lib/node_modules/demo').isSymbolicLink(), true, '目录安装应建立源码链接');
    liteFs.unlinkSync('/prefix/bin/demo');
    liteFs.writeFileSync('/prefix/bin/demo', '用户替换的命令');
    const conflict = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(conflict.status, 1, '命令冲突应失败');
    assert.equal(liteFs.readFileSync('/prefix/bin/demo', 'utf8'), '用户替换的命令', '失败不得覆盖用户命令');
    const removed = liteChildProcess.spawnSync('npm', ['uninstall', '-g', 'demo', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(removed.status, 0, `卸载包仍应成功：${removed.stderr}`);
    assert.equal(liteFs.readFileSync('/prefix/bin/demo', 'utf8'), '用户替换的命令', '卸载应保留用户替换的命令');
    const protectedWrite = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', EXCLUDED], { encoding: 'utf8' });
    assert.equal(protectedWrite.status, 1, '不得向真实排除目录安装');
    const removeFault = liteFs.t_inject({ op: 'symlinkSync', path: '/other-prefix/lib/node_modules/demo', code: 'EACCES' });
    try {
      const failed = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--prefix', '/other-prefix'], { encoding: 'utf8' });
      assert.equal(failed.status, 1, '创建包链接被拒绝应非零退出');
      assert.match(failed.stderr, /EACCES/, '错误输出应保留权限错误');
    } finally { removeFault(); }
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'needs-dependencies', version: '1.0.0', dependencies: { missing: '1.0.0' } }));
    const dependencies = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg'], { encoding: 'utf8' });
    assert.equal(dependencies.status, 1, '未支持的依赖解析应明确失败');
    assert.equal(liteFs.existsSync('/usr/local/lib/node_modules/needs-dependencies'), false, '依赖检查失败前不应创建安装包目录');
  } finally { cleanup(); }
});

/** 场景：文件安装和复制安装说明内存模块加载限制，并在写入前拒绝。 */
test('npm 全局安装拒绝档案和复制模式并说明原因', function test_npm_全局安装拒绝档案和复制模式并说明原因() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg');
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'demo', version: '1.0.0' }));
    liteFs.writeFileSync('/pkg/demo-1.0.0.tgz', '档案占位，不应被读取或解包');
    for (const source of ['/pkg/demo-1.0.0.tgz', 'file:/pkg/demo-1.0.0.tgz', '/missing.tgz', '/pkg/package.json']) {
      for (const extra of [[], ['--dry-run']]) {
        const result = liteChildProcess.spawnSync('npm', ['install', '-g', source, '--prefix', '/prefix', ...extra], { encoding: 'utf8' });
        assert.equal(result.status, 1, `文件安装应明确失败：${source} ${extra}`);
        assert.match(result.stderr, /Node.*模块加载器/, '错误应说明 Node 模块加载器的限制');
        assert.match(result.stderr, /纯内存/, '错误应说明解包到纯内存后无法运行');
        assert.match(result.stderr, /npm install -g <本地源码目录>/, '错误应给出目录安装指引');
        assert.equal(liteFs.existsSync('/prefix'), false, '拒绝档案后不得创建安装目录');
      }
    }
    const copied = liteChildProcess.spawnSync('npm', ['install', '-g', '/pkg', '--install-links', '--prefix', '/prefix'], { encoding: 'utf8' });
    assert.equal(copied.status, 1, '复制到纯内存的模式也应拒绝');
    assert.match(copied.stderr, /--install-links.*纯内存/, '复制模式应说明同样的内存加载限制');
    assert.equal(liteFs.existsSync('/prefix'), false, '拒绝复制模式不得产生部分安装');
    assert.equal(liteFs.readFileSync('/pkg/demo-1.0.0.tgz', 'utf8'), '档案占位，不应被读取或解包', '拒绝安装不得修改已有文件');
  } finally { cleanup(); }
});

/** 场景：npm pack 按清单归集文件，快照保留打包时的原始字节。 */
test('npm pack 返回文件清单并保存包快照', function test_npm_pack_返回文件清单并保存包快照() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    for (const dir of ['/pkg/bin', '/pkg/lib', '/pkg/node_modules/dep', '/out']) {
      liteFs.mkdirSync(dir, { recursive: true });
    }
    const manifest = JSON.stringify({ name: '@demo/atb', version: '1.2.3', files: ['lib/*.mjs', 'lib/image.png', 'node_modules'], bin: { atb: 'bin/atb' } });
    liteFs.writeFileSync('/pkg/package.json', manifest);
    liteFs.writeFileSync('/pkg/.npmignore', 'lib/main.mjs');
    liteFs.writeFileSync('/pkg/lib/.npmignore', 'secret.mjs');
    liteFs.writeFileSync('/pkg/lib/main.mjs', 'export default 1;');
    liteFs.writeFileSync('/pkg/lib/secret.mjs', '忽略文件');
    liteFs.writeFileSync('/pkg/lib/other.txt', '不匹配收录模式');
    liteFs.writeFileSync('/pkg/lib/image.png', Buffer.from([0, 255, 128]));
    liteFs.writeFileSync('/pkg/node_modules/dep/index.js', '依赖不进包');
    liteFs.writeFileSync('/pkg/bin/atb', '#!/usr/bin/env node');
    liteFs.writeFileSync('/pkg/README.md', '用户文档');
    liteFs.writeFileSync('/pkg/development.md', '开发文件');
    liteFs.symlinkSync('/pkg/lib/main.mjs', '/pkg/lib/link.mjs');
    const result = liteChildProcess.spawnSync('npm', ['pack', '--pack-destination', '/out', '--json'], { cwd: '/pkg', encoding: 'utf8' });
    assert.equal(result.status, 0, '模拟打包应成功，诊断：' + result.stderr);
    const [report] = JSON.parse(result.stdout);
    assert.equal(report.filename, 'demo-atb-1.2.3.tgz', '作用域包名应转换为归档文件名');
    assert.deepEqual(report.files.map(file => file.path), ['README.md', 'bin/atb', 'lib/image.png', 'lib/main.mjs', 'package.json'], '应按收录、忽略和自动收录规则列出文件');
    liteFs.writeFileSync('/pkg/package.json', '{}');
    const snapshot = JSON.parse(liteFs.readFileSync('/out/' + report.filename, 'utf8'));
    assert.equal(snapshot.format, 'lite-npm-pack-v1', '包快照应可识别');
    assert.equal(Buffer.from(snapshot.files['package.json'], 'base64').toString('utf8'), manifest, '快照应保留打包时的清单内容');
    assert.deepEqual(Buffer.from(snapshot.files['lib/image.png'], 'base64'), Buffer.from([0, 255, 128]), '图片等二进制内容应逐字节保留');
  } finally { cleanup(); }
});

/** 场景：异步预览遵守忽略规则，失败输入不会留下输出。 */
test('npm pack 异步预览与无副作用失败', async function test_npm_pack_异步预览与无副作用失败() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg');
    liteFs.mkdirSync('/out');
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ name: 'demo', version: '1.0.0' }));
    liteFs.writeFileSync('/pkg/.gitignore', '*.txt');
    liteFs.writeFileSync('/pkg/a.txt', '忽略内容');
    liteFs.writeFileSync('/pkg/main.js', 'export default 1;');
    const child = liteChildProcess.spawn('npm', ['pack', '/pkg', '--dry-run', '--pack-destination=/out', '--json'], { cwd: '/out' });
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    assert.equal(code, 0, '异步预览应成功');
    assert.deepEqual(JSON.parse(stdout)[0].files.map(file => file.path), ['main.js', 'package.json'], '未配置 .npmignore 时应使用 .gitignore');
    liteFs.writeFileSync('/pkg/package.json', '{');
    const result = liteChildProcess.spawnSync('npm', ['pack', '--pack-destination=/out'], { cwd: '/pkg', encoding: 'utf8' });
    assert.equal(result.status, 1, '无效清单应导致失败');
    assert.match(result.stderr, /package\.json/, '失败应指向无效清单');
    assert.deepEqual(liteFs.readdirSync('/out'), [], '预览和失败均不应生成文件');
  } finally { cleanup(); }
});
// 通过打包命令创建产物，供模拟仓库用例发布。
function f_registryFixture(pkg = {}) {
  liteFs.mkdirSync('/registry-fixture');
  liteFs.writeFileSync('/registry-fixture/package.json', JSON.stringify({ name: '@demo/pkg', version: '1.2.3', ...pkg }));
  const result = f_registryNpm(['pack', '--json']);
  assert.equal(result.status, 0, '仓库测试夹具应生成包快照：' + result.stderr);
  return './' + JSON.parse(result.stdout)[0].filename;
}

function f_registryNpm(args, env) {
  return liteChildProcess.spawnSync('npm', args, { cwd: '/registry-fixture', encoding: 'utf8', ...(env && { env }) });
}

/** 场景：发布打包快照后仅目标仓库可查询该版本，重复提交失败。 */
test('npm 从包快照发布并查询指定仓库的版本', async function test_npm_从包快照发布并查询指定仓库的版本() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    const registry = 'https://registry.example.test/packages';
    const snapshot = f_registryFixture({ publishConfig: { registry } });
    const query = ['view', '@demo/pkg@1.2.3', 'version', '--json'];
    const before = f_registryNpm([...query, '--registry', registry]);
    assert.equal(before.status, 1, '发布前版本不存在');
    assert.match(before.stderr, /E404/, '缺失版本应能与权限及传输错误区分');
    liteFs.writeFileSync('/registry-fixture/package.json', '{}');
    const child = liteChildProcess.spawn('npm', ['publish', snapshot, '--json'], { cwd: '/registry-fixture' });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    assert.equal(code, 0, '应发布快照里的版本而非当前源码：' + stderr);
    assert.equal(JSON.parse(stdout).id, '@demo/pkg@1.2.3', '发布结果应返回包名与版本');
    const found = f_registryNpm([...query, '--registry=' + registry + '/']);
    assert.equal(found.status, 0, '目标仓库应能查询到已发布版本');
    assert.equal(JSON.parse(found.stdout), '1.2.3', 'JSON 查询应返回准确版本');
    assert.equal(f_registryNpm(query, { npm_config_registry: registry }).stdout, found.stdout, '环境变量应能指定查询仓库');
    assert.match(f_registryNpm(query).stderr, /E404/, '默认仓库应与自定义仓库隔离');
    const duplicate = f_registryNpm(['publish', snapshot, '--registry', registry]);
    assert.equal(duplicate.status, 1, '重复版本应被拒绝');
    assert.match(duplicate.stderr, /EPUBLISHCONFLICT/, '应区分重复版本和其他失败');
  } finally { cleanup(); }
});

/** 场景：用命令故障注入区分提交前失败和提交后回执丢失，查询按实际发布状态返回。 */
test('npm 发布失败可通过查询核对仓库状态', function test_npm_发布失败可通过查询核对仓库状态() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  const npm = mgr.command('/mock-cmd/usr/local/bin/npm');
  try {
    const registry = 'https://registry.example.test/';
    const snapshot = f_registryFixture({ publishConfig: { registry: 'https://other.example.test/' } });
    const publish = ['publish', snapshot, '--registry', registry];
    const query = ['view', '@demo/pkg@1.2.3', 'version', '--registry', registry];
    npm.t_inject({ exit: 1, stderr: 'npm error code E403', once: true });
    assert.match(f_registryNpm(publish).stderr, /E403/, '权限错误应从命令边界透传');
    assert.match(f_registryNpm(query).stderr, /E404/, '拒绝提交不得写入版本');
    npm.t_onRun((_call, runBuiltin) => {
      const result = runBuiltin();
      assert.equal(result.status, 0, '模拟仓库应已经提交版本');
      return { status: 1, stdout: '', stderr: 'npm error code ETIMEDOUT' };
    });
    assert.match(f_registryNpm(publish).stderr, /ETIMEDOUT/, '发布端应收到结果不明的错误');
    npm.t_onRun(null);
    assert.equal(f_registryNpm(query).stdout, '1.2.3\n', '回执丢失后应查询到已经提交的版本');
    assert.match(f_registryNpm([...query.slice(0, -1), 'https://other.example.test/']).stderr, /E404/, '显式仓库应覆盖清单配置');
  } finally {
    npm.t_onRun(null);
    cleanup();
  }
});

/** 场景：无效快照及 private 包无法发布，重建内存卷后无法查询旧世界的包。 */
test('npm 模拟仓库拒绝无效产物且随内存卷复位', function test_npm_模拟仓库拒绝无效产物且随内存卷复位() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    const snapshot = f_registryFixture({ private: true });
    assert.match(f_registryNpm(['publish', snapshot]).stderr, /EPRIVATE/, 'private 包应明确拒绝');
    liteFs.writeFileSync('/registry-fixture/invalid.tgz', '无效归档');
    assert.match(f_registryNpm(['publish', './invalid.tgz']).stderr, /包快照/, '普通文件应作为无效快照拒绝');
    const query = ['view', '@demo/pkg@1.2.3', 'version'];
    assert.match(f_registryNpm(query).stderr, /E404/, '拒绝后仓库不应出现版本');
    liteFs.writeFileSync('/registry-fixture/package.json', JSON.stringify({ name: '@demo/pkg', version: '1.2.3' }));
    assert.equal(f_registryNpm(['pack']).status, 0, '应能重新打包可发布版本');
    assert.equal(f_registryNpm(['publish', snapshot]).status, 0, '应能提交有效产物');
    liteFs.t_unmock();
    liteFs.t_mock({ exclude: [EXCLUDED] });
    liteFs.mkdirSync('/registry-fixture');
    assert.match(f_registryNpm(query).stderr, /E404/, '新内存卷应拥有空仓库');
  } finally { cleanup(); }
});

// 逐用例装配：命令集安装（幂等）+ 内存卷（命令执行寻址依赖）+ spawn 边界
function f_setup() {
  t_install();
  t_installOsCommands();
  liteFs.t_mock({ exclude: [EXCLUDED] });
  liteChildProcess.t_mock();
  return () => {
    liteChildProcess.t_unmock();
    liteFs.t_unmock();
  };
}

// 夹具工厂：真实目录提供入口源码，共享 liteFs 门面承接内存文件副作用。
import liteFs from '../../lite-fs.mjs';
import liteServer from '../../lite-server.mjs';
const liteFsUrl = new URL('../../lite-fs.mjs', import.meta.url).href;
let fixtureSeq = 0;
function f_writeFixture(code) {
  const name = path.join(EXCLUDED, `lite-cmd-node-fixture-${process.pid}-${++fixtureSeq}.mjs`);
  liteFs.writeFileSync(name, `import liteFs from '${liteFsUrl}';\n${code}\n`);
  return name;
}

/** 场景：模拟 npm 固定版本，不依赖宿主 PATH 或 npm 安装。 */
test('npm 固定版本：空 PATH 也返回 10.9.0', function test_npm_固定版本_空_PATH_也返回_10_9_0() {
  const done = f_setup();
  const originalPath = process.env.PATH;
  try {
    // 输入：移除宿主 npm 搜索路径，分别查询两个版本入口。
    process.env.PATH = '';
    for (const flag of ['-v', '--version']) {
      const result = liteChildProcess.spawnSync('npm', [flag], { encoding: 'utf8' });
      // 预期 1：版本为固定模拟值，不需要读取本机安装信息。
      assert.equal(result.status, 0, '固定 npm 版本查询不应依赖本机安装');
      assert.equal(result.stdout, '10.9.0\n', '模拟 npm 版本应固定为 10.9.0');
      assert.equal(result.stderr, '', '固定 npm 版本查询不应产生错误');
    }
    // 预期 2：其余工具链信息使用固化快照，JSON 和文本输出均不需要本机 npm。
    const metadata = liteChildProcess.spawnSync('npm', ['--versions', '--json'], { encoding: 'utf8' });
    assert.equal(metadata.status, 0, '固定工具链信息查询应成功');
    const versions = JSON.parse(metadata.stdout);
    assert.equal(versions.npm, '10.9.0', '工具链信息应保留固定 npm 版本');
    assert.equal(versions.node, '22.12.0', '工具链信息应使用采集的 Node 版本');
    assert.equal(versions.v8, '12.4.254.21-node.21', '工具链信息应使用采集的 V8 版本');
    const text = liteChildProcess.spawnSync('npm', ['--versions'], { encoding: 'utf8' });
    assert.equal(text.status, 0, '文本工具链信息查询应成功');
    assert.match(text.stdout, /npm: '10.9.0'/, '文本信息应包含固定 npm 版本');

  } finally {
    if (originalPath === undefined) delete process.env.PATH; else process.env.PATH = originalPath;
    done();
  }
});

/** 场景：真实测试夹具执行名称筛选、重复运行、失败退出和实际覆盖率，不回放 TAP。 */
test('node --test：真实断言、名称过滤、重复执行及覆盖率', async function test_node_test_真实断言_名称过滤_重复执行及覆盖率() {
  const fixture = f_writeFixture(`
    import { test } from 'node:test';
    import assert from 'node:assert/strict';
    test('alpha', function alpha() {
      console.log('fixture-executed:' + process.env.LITE_TEST_INPUT);
      assert.equal(Number(process.env.LITE_TEST_INPUT) * 2, 4, '实际计算结果应为 4');
    });
    test('beta', function beta() { assert.equal(1 + 1, 3, '真实失败断言'); });
  `);
  const done = f_setup();
  const run = async (args, value) => {
    const child = liteChildProcess.spawn('node', args, { env: { LITE_TEST_INPUT: value }, encoding: 'utf8' });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const closed = await liteChildProcess.waitForClose(child);
    return { ...closed, stdout, stderr };
  };
  try {
    // 输入：同一真实文件分别筛选通过、修改输入后重跑失败，再运行全部并收集覆盖率。
    const pass = await run(['--test', '--test-name-pattern', '^alpha$', fixture], '2');
    const fail = await run(['--test', '--test-name-pattern=^alpha$', fixture], '3');
    const coverage = await run(['--test', '--experimental-test-coverage', fixture], '2');
    // 预期 1：名称筛选只执行 alpha，输出来自真实方法体。
    assert.equal(pass.code, 0, `合法输入应通过：${pass.stderr}`);
    assert.match(pass.stdout, /^ok 1 - alpha$/m, '应输出真实 alpha 通过结果');
    assert.match(pass.stdout, /fixture-executed:2/, '应真实执行方法体并读取本次命令输入');
    assert.doesNotMatch(pass.stdout, /not ok .*beta/, '未匹配名称的 beta 不应执行');
    // 预期 2：新上下文重复加载相同文件，不复用首次结果或泄漏到宿主测试注册表。
    assert.equal(fail.code, 1, '改变输入后真实断言失败应退出 1');
    assert.match(fail.stdout, /fixture-executed:3/, '再次运行应读取新的输入并重新执行');
    assert.match(fail.stdout, /not ok 1 - alpha/, '应报告真实 alpha 失败');
    assert.match(fail.stdout, /实际计算结果应为 4/, '失败详情应来自真实断言');
    // 预期 3：覆盖率运行整个文件，失败退出码和实际 V8 覆盖率同时保留。
    assert.equal(coverage.code, 1, '覆盖率运行应保留 beta 的真实失败退出码');
    assert.match(coverage.stdout, /not ok 2 - beta/, '覆盖率运行应执行未筛选的 beta');
    assert.match(coverage.stdout, /# start of coverage report/, '应输出原生测试运行器的覆盖率报告');
    assert.match(coverage.stdout, /line %.*branch %.*funcs %/, '覆盖率表应包含行、分支和函数指标');
    assert.doesNotMatch(coverage.stdout, /lite-cmd-node(?:-test-worker)?\.mjs/, '目标项目覆盖率不应混入虚拟命令执行器');
    assert.match(coverage.stdout, new RegExp(path.basename(fixture).replaceAll('.', '\\.')), '覆盖率应包含实际执行的夹具文件');
  } finally { done(); liteFs.unlinkSync(fixture); }
});

/** 场景：测试启动参数、源码作用域和执行错误均明确失败，不能悄悄回退或产生成功 TAP。 */
test('node --test 边界：非法参数、缺失源码与内存独有源码明确失败', async function test_node_test_边界_非法参数_缺失源码与内存独有源码明确失败() {
  const fixture = f_writeFixture(`import { test } from 'node:test'; test('probe', () => console.log('真实执行'));`);
  const done = f_setup();
  liteFs.mkdirSync('/mock', { recursive: true });
  liteFs.writeFileSync('/mock/memory-only.mjs', `throw new Error('不应被原生加载');`);
  const scenarios = [
    { args: ['--test'], error: /需要显式指定测试文件/ },
    { args: ['--test', '--test-name-pattern'], error: /缺少表达式/ },
    { args: ['--test', '--unsupported', fixture], error: /测试运行参数未实现/ },
    { args: ['--test', '--test-name-pattern=[', fixture], error: /regular expression|Invalid/i },
    { args: ['--test', '--test-coverage-include', '--experimental-test-coverage', fixture], error: /缺少 glob/ },
    { args: ['--test', '--test-coverage-exclude'], error: /缺少 glob/ },
    { args: ['--test', '/mock/missing.mjs'], error: /Cannot find module/ },
    { args: ['--test', '/mock/memory-only.mjs'], error: /Cannot find module/ },
  ];
  try {
    // 输入：每次都通过公共子进程入口启动真实命令实现。
    for (const scenario of scenarios) {
      const child = liteChildProcess.spawn('node', scenario.args);
      let output = '';
      child.stdout.on('data', chunk => { output += chunk; });
      child.stderr.on('data', chunk => { output += chunk; });
      const closed = await liteChildProcess.waitForClose(child);
      // 预期 1：不支持的输入明确失败，不能凭空生成通过结果。
      assert.equal(closed.code, 1, `${scenario.args.join(' ')} 应明确失败`);
      assert.match(output, scenario.error, `${scenario.args.join(' ')} 应保留实际失败原因`);
      assert.doesNotMatch(output, /^ok \d+ - probe$/m, '启动或加载失败不能冒充测试已通过');
    }
  } finally { done(); liteFs.unlinkSync(fixture); }
});


/** 场景：等待中的真实测试 Worker 随虚拟子进程终止，后续命令仍正常运行。 */
test('node --test 信号：终止等待中的真实 Worker 并清理资源', async function test_node_test_信号_终止等待中的真实_Worker_并清理资源() {
  const fixture = f_writeFixture(`
    import { test } from 'node:test';
    test('blocked', async () => {
      const channel = new BroadcastChannel('litenvi-blocked-test');
      console.log('waiting-for-signal');
      await new Promise(resolve => { channel.onmessage = resolve; });
      channel.close();
    });
  `);
  const done = f_setup();
  let child;
  try {
    // 输入：真实方法已执行到等待状态，再从公共句柄发送终止信号。
    child = liteChildProcess.spawn('node', ['--test', '--', fixture]);
    const closed = liteChildProcess.waitForClose(child);
    await new Promise(resolve => {
      child.stdout.on('data', chunk => { if (String(chunk).includes('waiting-for-signal')) resolve(); });
    });
    const killed = child.kill('SIGTERM');
    const result = await closed;
    // 预期 1：回执保留信号，Worker 被清理，不生成伪造成功结果。
    assert.equal(killed, true, '应能终止等待中的测试命令');
    assert.deepEqual(result, { code: null, signal: 'SIGTERM' }, '终止回执应保留 SIGTERM');
    // 预期 2：终止不会污染宿主命令分派。
    const version = liteChildProcess.spawnSync('npm', ['-v'], { encoding: 'utf8' });
    assert.equal(version.stdout, '10.9.0\n', '终止后后续命令仍应正常运行');
  } finally { child?.kill('SIGKILL'); done(); liteFs.unlinkSync(fixture); }
});

// 报告器用例的公共运行器：经公共 spawn 入口启动虚拟 node，收齐 stdout、stderr 与关闭回执。
async function f_runNode(args, options = {}) {
  const child = liteChildProcess.spawn('node', args, { encoding: 'utf8', ...options });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  return { ...await liteChildProcess.waitForClose(child), stdout, stderr };
}

// 自定义报告器工厂：真实磁盘上的 ESM 文件，加载时向同名标记文件写一行，
// 通过、失败事件各输出一行带前缀的结果（内容来自报告器方法体，不是库内置 TAP）。
let reporterSeq = 0;
function f_writeReporter(dir, prefix) {
  const file = path.join(dir, `lite-cmd-node-reporter-${process.pid}-${++reporterSeq}.mjs`);
  liteFs.writeFileSync(file, `
    import fs from 'node:fs';
    fs.appendFileSync(${JSON.stringify(`${file}.loaded`)}, 'loaded\\n');
    export default async function* (source) {
      for await (const event of source) {
        if (event.type === 'test:pass') yield ${JSON.stringify(`${prefix}PASS `)} + event.data.name + '\\n';
        if (event.type === 'test:fail') yield ${JSON.stringify(`${prefix}FAIL `)} + event.data.name + '\\n';
      }
    }
  `);
  return file;
}

// 报告器用例的夹具：必过 alpha 与必败 beta；marker 给出时每个方法体执行一次追加一行（真实磁盘）。
function f_writeReporterFixture(marker) {
  return f_writeFixture(`
    import { test } from 'node:test';
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    const mark = name => { if (${JSON.stringify(marker ?? '')}) fs.appendFileSync(${JSON.stringify(marker ?? '')}, name + '\\n'); };
    test('alpha', function alpha() { mark('alpha'); assert.equal(1, 1); });
    test('beta', function beta() { mark('beta'); assert.equal(1, 2); });
  `);
}

/** 场景：报告器参数的等号、空格两种写法都被识别，命令不再报「未实现」。 */
test('node --test 报告器：等号与空格写法均生效', async function test_node_test_报告器_等号与空格写法均生效() {
  const fixture = f_writeFixture(`
    import { test } from 'node:test';
    import assert from 'node:assert/strict';
    test('alpha', function alpha() { assert.equal(Number(process.env.LITE_TEST_INPUT) * 2, 4, '实际计算结果应为 4'); });
  `);
  const done = f_setup();
  try {
    // 输入：同一文件分别用等号写法、空格写法运行，再把输入切到必败重跑。
    const equal = await f_runNode(['--test', '--test-reporter=tap', '--test-reporter-destination=stdout', fixture], { env: { LITE_TEST_INPUT: '2' } });
    const spaced = await f_runNode(['--test', '--test-reporter', 'tap', '--test-reporter-destination', 'stdout', fixture], { env: { LITE_TEST_INPUT: '2' } });
    const failed = await f_runNode(['--test', '--test-reporter=tap', '--test-reporter-destination=stdout', fixture], { env: { LITE_TEST_INPUT: '3' } });
    // 预期 1：两次都正常启动并跑完，stdout 含真实 TAP。
    for (const result of [equal, spaced]) {
      assert.equal(result.code, 0, `通过用例应退出 0：${result.stderr}`);
      assert.match(result.stdout, /^TAP version 13$/m, '应输出 TAP 版本行');
      assert.match(result.stdout, /^ok 1 - alpha$/m, '应输出 alpha 通过行');
    }
    // 预期 2：两种写法的 stderr 都不再出现「未实现」。
    assert.doesNotMatch(equal.stderr, /测试运行参数未实现/, '等号写法不应报未实现');
    assert.doesNotMatch(spaced.stderr, /测试运行参数未实现/, '空格写法不应报未实现');
    // 预期 3：报告器参数不影响失败判定。
    assert.equal(failed.code, 1, '有失败用例应退出 1');
    assert.match(failed.stdout, /not ok 1 - alpha/, '失败应如实出现在 TAP 中');
  } finally { done(); liteFs.unlinkSync(fixture); }
});

/** 场景：内置报告器 tap、spec 按名称生效，输出按目标送到 stdout 或 stderr。 */
test('node --test 报告器：内置报告器按名称送到 stdout 或 stderr', async function test_node_test_报告器_内置报告器按名称送到_stdout_或_stderr() {
  const fixture = f_writeFixture(`import { test } from 'node:test'; test('alpha', () => {});`);
  const done = f_setup();
  try {
    // 输入：spec 送到 stdout、tap 送到 stderr 各跑一次。
    const spec = await f_runNode(['--test', '--test-reporter=spec', '--test-reporter-destination=stdout', fixture]);
    const tap = await f_runNode(['--test', '--test-reporter=tap', '--test-reporter-destination=stderr', fixture]);
    // 预期 1：spec 输出在 stdout，不是 TAP。
    assert.match(spec.stdout, /✔ alpha/, 'stdout 应是 spec 样式的通过标记');
    assert.match(spec.stdout, /ℹ tests 1/, 'stdout 应有 spec 的汇总行');
    assert.doesNotMatch(spec.stdout, /TAP version 13/, 'spec 不应输出 TAP 版本行');
    // 预期 2：tap 输出在 stderr，stdout 为空。
    assert.match(tap.stderr, /^TAP version 13$/m, 'stderr 应有 TAP 版本行');
    assert.match(tap.stderr, /^ok 1 - alpha$/m, 'stderr 应有 alpha 通过行');
    assert.equal(tap.stdout, '', '报告送到 stderr 时 stdout 应为空');
    // 预期 3：两次退出码均为 0。
    assert.equal(spec.code, 0, `spec 运行应退出 0：${spec.stderr}`);
    assert.equal(tap.code, 0, `tap 运行应退出 0：${tap.stderr}`);
  } finally { done(); liteFs.unlinkSync(fixture); }
});

/** 场景：目标是文件路径时，报告写进该文件（绝对、相对、覆盖旧内容），不再出现在 stdout。 */
test('node --test 报告器：文件目标写入并可重读', async function test_node_test_报告器_文件目标写入并可重读() {
  const fixture = f_writeFixture(`import { test } from 'node:test'; test('alpha', () => {});`);
  const done = f_setup();
  const absolute = path.join(EXCLUDED, `lite-cmd-node-report-${process.pid}.tap`);
  const relativeDir = '/mock/reporter-relative';
  try {
    liteFs.mkdirSync(relativeDir, { recursive: true });
    liteFs.writeFileSync(absolute, 'old');
    // 输入：目标分别为绝对路径、相对工作目录的路径，以及事先写有 old 内容的同名文件。
    const byAbsolute = await f_runNode(['--test', '--test-reporter=tap', `--test-reporter-destination=${absolute}`, fixture]);
    const stale = liteFs.readFileSync(absolute, 'utf8');
    liteFs.unlinkSync(absolute);
    const byRelative = await f_runNode(['--test', '--test-reporter=tap', '--test-reporter-destination=report.tap', fixture], { cwd: relativeDir });
    const relative = liteFs.readFileSync(path.join(relativeDir, 'report.tap'), 'utf8');
    liteFs.writeFileSync(absolute, 'old');
    const overwritten = await f_runNode(['--test', '--test-reporter=tap', `--test-reporter-destination=${absolute}`, fixture]);
    const fresh = liteFs.readFileSync(absolute, 'utf8');
    const targets = [['绝对路径', byAbsolute, stale], ['相对路径', byRelative, relative], ['覆盖旧文件', overwritten, fresh]];
    for (const [label, result, report] of targets) {
      // 预期 1：各目标路径都能读到这个报告器的真实输出。
      assert.match(report, /^TAP version 13$/m, `${label}：应有 TAP 版本行`);
      assert.match(report, /^ok 1 - alpha$/m, `${label}：应有 alpha 通过行`);
      assert.match(report, /# tests 1/, `${label}：应有 tests 汇总`);
      // 预期 2：报告写进文件后不再出现在 stdout。
      assert.doesNotMatch(result.stdout, /# tests 1/, `${label}：stdout 不应再输出这份报告`);
      // 预期 4：退出码为 0。
      assert.equal(result.code, 0, `${label}：应退出 0：${result.stderr}`);
    }
    // 预期 3：事先存在的旧内容被覆盖而不是追加。
    assert.equal(fresh.includes('old'), false, '目标文件应被覆盖而非追加');
  } finally { done(); liteFs.unlinkSync(fixture); liteFs.rmSync(absolute, { force: true }); liteFs.rmSync(relativeDir, { recursive: true, force: true }); }
});

/** 场景：两组报告器按出现顺序与目标一一对应，测试只执行一遍。 */
test('node --test 报告器：多报告器按出现顺序成对', async function test_node_test_报告器_多报告器按出现顺序成对() {
  const marker = path.join(EXCLUDED, `lite-cmd-node-executions-${process.pid}.log`);
  const fixture = f_writeReporterFixture(marker);
  const done = f_setup();
  const repA = f_writeReporter(EXCLUDED, 'A:');
  const repB = f_writeReporter(EXCLUDED, 'B:');
  const f1 = '/mock/reporter-f1.txt', f2 = '/mock/reporter-f2.txt';
  try {
    liteFs.mkdirSync('/mock', { recursive: true });
    liteFs.rmSync(marker, { force: true });
    // 输入一：tap→stdout 加 rep-a→f1。
    const first = await f_runNode(['--test', '--test-reporter=tap', '--test-reporter-destination=stdout', `--test-reporter=${repA}`, `--test-reporter-destination=${f1}`, fixture]);
    // 预期 1：stdout 是 TAP。
    assert.match(first.stdout, /^ok 1 - alpha$/m, 'stdout 应有 alpha 通过行');
    assert.match(first.stdout, /^not ok 2 - beta$/m, 'stdout 应有 beta 失败行');
    // 预期 2：f1 恰为 rep-a 的两行输出。
    assert.equal(liteFs.readFileSync(f1, 'utf8'), 'A:PASS alpha\nA:FAIL beta\n', 'f1 应是 rep-a 的输出');
    // 预期 3：退出码为 1。
    assert.equal(first.code, 1, '有失败用例应退出 1');
    // 预期 5（输入一）：每个方法体只执行一次。
    assert.equal(liteFs.readFileSync(marker, 'utf8').trim().split('\n').length, 2, '两个报告器不应让测试重复执行');
    liteFs.rmSync(marker, { force: true });
    // 输入二：rep-b→f2 在前、rep-a→f1 在后。
    const second = await f_runNode(['--test', `--test-reporter=${repB}`, `--test-reporter-destination=${f2}`, `--test-reporter=${repA}`, `--test-reporter-destination=${f1}`, fixture]);
    // 预期 4：第 i 个目标收到第 i 个报告器的输出，顺序不串。
    assert.match(liteFs.readFileSync(f2, 'utf8'), /^B:/, 'f2 应是排在前的 rep-b 的输出');
    assert.match(liteFs.readFileSync(f1, 'utf8'), /^A:/, 'f1 应是排在后的 rep-a 的输出');
    // 预期 5（输入二）：测试仍只执行一遍。
    assert.equal(liteFs.readFileSync(marker, 'utf8').trim().split('\n').length, 2, '交换顺序后测试仍只执行一遍');
    assert.equal(second.code, 1, '第二次运行有失败用例应退出 1');
  } finally { done(); liteFs.unlinkSync(fixture); liteFs.rmSync(marker, { force: true }); liteFs.rmSync(repA, { force: true }); liteFs.rmSync(`${repA}.loaded`, { force: true }); liteFs.rmSync(repB, { force: true }); liteFs.rmSync(`${repB}.loaded`, { force: true }); }
});

/** 场景：自定义报告器的文件路径原样交给真实运行，由它真实加载并执行；仅存在于内存卷的报告器明确失败。 */
test('node --test 报告器：自定义报告器真实加载执行', async function test_node_test_报告器_自定义报告器真实加载执行() {
  const fixture = f_writeReporterFixture();
  const done = f_setup();
  const rep = f_writeReporter(EXCLUDED, '');
  const loaded = `${rep}.loaded`;
  const target = '/mock/reporter-events.txt';
  try {
    liteFs.mkdirSync('/mock', { recursive: true });
    // 输入一：报告器用绝对路径，目标为内存卷文件。
    const byAbsolute = await f_runNode(['--test', `--test-reporter=${rep}`, `--test-reporter-destination=${target}`, fixture]);
    // 预期 1：目标文件内容恰为报告器的两行输出。
    assert.equal(liteFs.readFileSync(target, 'utf8'), 'PASS alpha\nFAIL beta\n', '事件文件应是自定义报告器的输出');
    // 预期 2：加载标记文件存在，说明报告器被真实加载。
    assert.equal(liteFs.readFileSync(loaded, 'utf8'), 'loaded\n', '自定义报告器应被真实加载');
    // 预期 3：失败照常传递。
    assert.equal(byAbsolute.code, 1, '有失败用例应退出 1');
    // 输入二：cwd 设为报告器所在目录，用 ./ 相对路径引用。
    liteFs.unlinkSync(target);
    const byRelative = await f_runNode(['--test', '--test-reporter=./' + path.basename(rep), `--test-reporter-destination=${target}`, fixture], { cwd: EXCLUDED });
    // 预期 4：结果同输入一。
    assert.equal(liteFs.readFileSync(target, 'utf8'), 'PASS alpha\nFAIL beta\n', './ 相对路径应相对工作目录解析并同样生效');
    assert.equal(byRelative.code, 1, '相对路径运行有失败用例应退出 1');
    // 输入三：报告器只写进内存卷，真实磁盘上没有。
    liteFs.writeFileSync('/mock/rep-only-memory.mjs', `export default async function* () { yield 'PASS alpha\\n'; }`);
    const memoryOnly = await f_runNode(['--test', '--test-reporter=/mock/rep-only-memory.mjs', '--test-reporter-destination=stdout', fixture]);
    // 预期 5：明确失败，不静默改用别的报告器。
    assert.notEqual(memoryOnly.code, 0, '仅内存卷的报告器应明确失败');
    assert.match(memoryOnly.stderr + memoryOnly.stdout, /ERR_MODULE_NOT_FOUND/, '失败原因应说明模块找不到');
    assert.doesNotMatch(memoryOnly.stdout, /PASS/, '不应出现其他报告器伪造的输出');
  } finally { done(); liteFs.unlinkSync(fixture); liteFs.rmSync(rep, { force: true }); liteFs.rmSync(loaded, { force: true }); liteFs.rmSync(target, { force: true }); liteFs.rmSync('/mock/rep-only-memory.mjs', { force: true }); }
});

/** 场景：报告器参数与覆盖率旗标同时使用，覆盖率报告与范围旗标照常生效。 */
test('node --test 报告器：与覆盖率旗标共存', async function test_node_test_报告器_与覆盖率旗标共存() {
  const fixtureDir = path.join(EXCLUDED, `lite-cmd-node-cov-${process.pid}`);
  const foreignDir = `${fixtureDir}-foreign`;
  liteFs.mkdirSync(fixtureDir, { recursive: true });
  liteFs.mkdirSync(foreignDir, { recursive: true });
  liteFs.writeFileSync(path.join(foreignDir, 'foreign.mjs'), 'export const unused = () => 42;\n');
  const foreignFixture = path.join(fixtureDir, 'cov.test.mjs');
  liteFs.writeFileSync(foreignFixture, `import { unused } from '../${path.basename(foreignDir)}/foreign.mjs';\nimport { test } from 'node:test';\nimport assert from 'node:assert/strict';\nvoid unused;\ntest('alpha', () => { assert.equal(1, 1); });\ntest('beta', () => { assert.equal(1, 2); });\n`);
  const done = f_setup();
  const rep = f_writeReporter(EXCLUDED, '');
  const loaded = `${rep}.loaded`;
  const target = '/mock/reporter-cov-events.txt';
  try {
    liteFs.mkdirSync('/mock', { recursive: true });
    const base = ['--test', '--experimental-test-coverage', '--test-reporter=tap', '--test-reporter-destination=stdout', `--test-reporter=${rep}`, `--test-reporter-destination=${target}`];
    // 输入一：覆盖率、tap→stdout、自定义报告器→文件同时给出。
    const withCoverage = await f_runNode([...base, foreignFixture]);
    // 预期 1：覆盖率报告照常出现在内置报告器的输出里。
    assert.match(withCoverage.stdout, /# start of coverage report/, 'stdout 应有原生覆盖率报告');
    assert.match(withCoverage.stdout, /line %.*branch %.*funcs %/, '覆盖率表应包含行、分支和函数指标');
    assert.match(withCoverage.stdout, /cov\.test\.mjs/, '覆盖率应列出夹具文件');
    assert.match(withCoverage.stdout, /foreign\.mjs/, '未限定范围时应出现夹具导入的范围外模块');
    // 预期 2：失败照常传递。
    assert.match(withCoverage.stdout, /^not ok 2 - beta$/m, '应报告 beta 失败');
    assert.equal(withCoverage.code, 1, '有失败用例应退出 1');
    // 预期 3：自定义报告器的文件内容正确。
    assert.equal(liteFs.readFileSync(target, 'utf8'), 'PASS alpha\nFAIL beta\n', '事件文件应是自定义报告器的输出');
    // 输入二：再加 --test-coverage-include 限定到夹具目录。
    const scoped = await f_runNode([...base, `--test-coverage-include=${fixtureDir}/**`, foreignFixture]);
    // 预期 4：范围旗标照常生效。
    assert.doesNotMatch(scoped.stdout, /foreign\.mjs/, '限定范围后不应再出现范围外模块');
    assert.match(scoped.stdout, /cov\.test\.mjs/, '限定范围后仍应有夹具文件的覆盖率');
    assert.equal(liteFs.readFileSync(target, 'utf8'), 'PASS alpha\nFAIL beta\n', '限定范围不影响自定义报告器输出');
    assert.equal(scoped.code, 1, '限定范围后有失败用例仍应退出 1');
  } finally { done(); liteFs.rmSync(rep, { force: true }); liteFs.rmSync(loaded, { force: true }); liteFs.rmSync(target, { force: true }); liteFs.rmSync(fixtureDir, { recursive: true, force: true }); liteFs.rmSync(foreignDir, { recursive: true, force: true }); }
});

/** 场景：报告文件的落点遵守 lite-fs 门面——exclude 内落真实磁盘，内存卷路径不穿透到真实磁盘。 */
test('node --test 报告器：文件目标遵守 lite-fs 门面', async function test_node_test_报告器_文件目标遵守_lite_fs_门面() {
  const fixture = f_writeFixture(`import { test } from 'node:test'; test('alpha', () => {});`);
  const done = f_setup();
  const realTarget = path.join(EXCLUDED, `lite-cmd-node-report-real-${process.pid}.tap`);
  const memoryTarget = '/mock/report-memory.tap';

  try {
    liteFs.mkdirSync('/mock', { recursive: true });
    // 输入一：目标在 exclude 目录下。
    const toReal = await f_runNode(['--test', '--test-reporter=tap', `--test-reporter-destination=${realTarget}`, fixture]);
    const liteReport = liteFs.readFileSync(realTarget, 'utf8');
    assert.match(liteReport, /^ok 1 - alpha$/m, 'lite-fs 应读到报告');
    // 输入二：目标是内存卷路径。
    const toMemory = await f_runNode(['--test', '--test-reporter=tap', `--test-reporter-destination=${memoryTarget}`, fixture]);
    // 预期 2：lite-fs 能读到完整报告。
    const memoryReport = liteFs.readFileSync(memoryTarget, 'utf8');
    assert.match(memoryReport, /^TAP version 13$/m, '内存卷应有 TAP 版本行');
    assert.match(memoryReport, /^ok 1 - alpha$/m, '内存卷应有 alpha 通过行');
    // 预期 4：两次都成功结束。
    assert.equal(toReal.code, 0, `exclude 目标运行应退出 0：${toReal.stderr}`);
    assert.equal(toMemory.code, 0, `内存卷目标运行应退出 0：${toMemory.stderr}`);
    // 原生核验：本文件按仓库规则不直接加载 node:fs；撤销内存实现后 lite-fs 全量转发真实
    // node:fs，且内存卷已丢弃——此时读得到的一定是真实磁盘上的文件，读不到的一定没有落盘。
    // t_unmock 可重复调用：finally 里的 done() 仍照常兜底清理。
    liteChildProcess.t_unmock();
    liteFs.t_unmock();
    // 预期 1：liteFs 与原生 fs 读到同一份真实磁盘文件。
    assert.equal(liteFs.readFileSync(realTarget, 'utf8'), liteReport, 'exclude 内的目标应是真实磁盘文件');
    // 预期 3：真实磁盘上没有这个文件（没有穿透）。
    assert.equal(liteFs.existsSync(memoryTarget), false, '内存卷路径不应穿透到真实磁盘');
  } finally { done(); liteFs.unlinkSync(fixture); liteFs.rmSync(realTarget, { force: true }); liteFs.rmSync(memoryTarget, { force: true }); }
});

/** 场景：经 npm run <脚本> -- 追加的报告器参数同样生效（使用方定时测试的写法）。 */
test('node --test 报告器：经 npm run 追加参数生效', async function test_node_test_报告器_经_npm_run_追加参数生效() {
  const project = path.join(EXCLUDED, `lite-cmd-node-npm-project-${process.pid}`);
  liteFs.mkdirSync(project, { recursive: true });
  liteFs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'reporter-demo', version: '1.0.0', scripts: { cover: 'node --test sample.test.mjs' } }));
  liteFs.writeFileSync(path.join(project, 'sample.test.mjs'), `import { test } from 'node:test';\ntest('alpha', () => {});\n`);
  const rep = f_writeReporter(project, '');
  const events = path.join(project, 'events.txt');
  const done = f_setup();
  try {
    // 输入：npm run 把 -- 之后的四个参数原样接到脚本命令后。
    const npm = await new Promise((resolve, reject) => {
      const child = liteChildProcess.spawn('npm', ['run', 'cover', '--', '--test-reporter=tap', '--test-reporter-destination=stdout', `--test-reporter=${rep}`, `--test-reporter-destination=${events}`], { cwd: project, encoding: 'utf8' });
      let stdout = '', stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      child.once('error', reject);
      liteChildProcess.waitForClose(child).then(closed => resolve({ ...closed, stdout, stderr }));
    });
    // 预期 1：stdout 依次是 npm 的 banner 与 TAP。
    assert.match(npm.stdout, /^> reporter-demo@1\.0\.0 cover\n/, 'stdout 开头应是 npm 的 banner');
    assert.match(npm.stdout, /^TAP version 13$/m, '应有 TAP 版本行');
    assert.match(npm.stdout, /^ok 1 - alpha$/m, '应有 alpha 通过行');
    assert.match(npm.stdout, /# tests 1/, '应有 tests 汇总');
    // 预期 2：事件文件内容是自定义报告器的输出。
    assert.equal(liteFs.readFileSync(events, 'utf8'), 'PASS alpha\n', '事件文件应是自定义报告器的输出');
    // 预期 3：退出码为 0。
    assert.equal(npm.code, 0, `npm run 应退出 0：${npm.stderr}`);
  } finally { done(); liteFs.rmSync(project, { recursive: true, force: true }); }
});

/** 场景：报告器与目标数量不一致时明确失败，与真实 node 一致，且检查先于测试文件是否存在。 */
test('node --test 报告器：数量不匹配明确失败', async function test_node_test_报告器_数量不匹配明确失败() {
  const fixture = f_writeFixture(`import { test } from 'node:test'; test('alpha', () => {});`);
  const done = f_setup();
  try {
    // 输入：三种数量不等的参数组合，再以只给目标并指向不存在的测试文件跑一次。
    const runs = [
      ['--test', '--test-reporter-destination=stdout', fixture],
      ['--test', '--test-reporter=tap', '--test-reporter-destination=stdout', '--test-reporter-destination=stderr', fixture],
      ['--test', '--test-reporter=tap', '--test-reporter=spec', fixture],
      ['--test', '--test-reporter-destination=stdout', '/mock/no-such-test.mjs'],
    ];
    for (const args of runs) {
      const result = await f_runNode(args);
      // 预期 1：退出码 1。
      assert.equal(result.code, 1, `${args.join(' ')} 应退出 1`);
      // 预期 2：stderr 含与真实 node 相同的报错关键文字。
      assert.match(result.stderr, /'--test-reporter' must match the number of specified '--test-reporter-destination'/, '应报数量不匹配');
      // 预期 3：测试没有运行。
      assert.doesNotMatch(result.stdout + result.stderr, /^ok \d+ -/m, '数量不匹配时不应运行测试');
    }
    // 预期 4：文件不存在的那次同样报数量不匹配（检查在前）。
    const missing = await f_runNode(runs[3]);
    assert.doesNotMatch(missing.stderr, /Cannot find module/, '数量检查应先于测试文件是否存在');
  } finally { done(); liteFs.unlinkSync(fixture); }
});

/** 场景：取值位置缺值时不报内存实现自有的「缺少取值」错误，结果与真实 node 一致。 */
test('node --test 报告器：取值缺失与原生一致', async function test_node_test_报告器_取值缺失与原生一致() {
  const fixture = f_writeFixture(`import { test } from 'node:test'; test('alpha', () => {});`);
  const done = f_setup();
  try {
    // 输入一：目标参数在末尾、后面没有取值。
    const trailing = await f_runNode(['--test', fixture, '--test-reporter-destination']);
    // 预期 1：当作没给该参数，测试照常运行。
    assert.equal(trailing.code, 0, `末尾缺值应照常运行：${trailing.stderr}`);
    assert.match(trailing.stdout, /^ok 1 - alpha$/m, '末尾缺值应照常输出 TAP');
    // 输入二：报告器参数后面紧跟另一个选项。
    const optionValue = await f_runNode(['--test', '--test-reporter', '--test-reporter-destination=stdout', fixture]);
    // 预期 2：明确失败，不输出通过行。
    assert.notEqual(optionValue.code, 0, '报告器紧跟选项应明确失败');
    assert.doesNotMatch(optionValue.stdout + optionValue.stderr, /^ok \d+ -/m, '报告器紧跟选项时不应输出通过行');
    // 预期 3：两次都不出现内存实现自有的缺值报错。
    assert.doesNotMatch(trailing.stdout + trailing.stderr, /缺少/, '末尾缺值不应报缺少取值');
    assert.doesNotMatch(optionValue.stdout + optionValue.stderr, /缺少/, '紧跟选项不应报缺少取值');
  } finally { done(); liteFs.unlinkSync(fixture); }
});

/** 场景：报告器找不到、目标文件打不开时明确失败，不留下成功报告，也不悄悄改写到 stdout。 */
test('node --test 报告器：加载失败与目标打不开明确失败', async function test_node_test_报告器_加载失败与目标打不开明确失败() {
  const fixture = f_writeFixture(`import { test } from 'node:test'; test('alpha', () => {});`);
  const done = f_setup();
  try {
    // 输入一：报告器名称不是内置报告器，也解析不到模块。
    const byName = await f_runNode(['--test', '--test-reporter=nope', '--test-reporter-destination=stdout', fixture]);
    // 输入二：报告器是不存在的相对路径（cwd 设为不含该文件的目录）。
    const byPath = await f_runNode(['--test', '--test-reporter=./missing.mjs', '--test-reporter-destination=stdout', fixture], { cwd: EXCLUDED });
    // 预期 1：两次退出码均非 0。
    assert.notEqual(byName.code, 0, '找不到报告器应明确失败');
    assert.notEqual(byPath.code, 0, '报告器路径不存在应明确失败');
    // 预期 2：stderr 说明模块找不到，并带出该名称或路径。
    assert.match(byName.stderr, /ERR_MODULE_NOT_FOUND/, '裸名称找不到应报 ERR_MODULE_NOT_FOUND');
    assert.match(byName.stderr, /nope/, '报错应带出报告器名称');
    assert.match(byPath.stderr, /ERR_MODULE_NOT_FOUND/, '相对路径找不到应报 ERR_MODULE_NOT_FOUND');
    assert.match(byPath.stderr, /missing\.mjs/, '报错应带出报告器路径');
    // 预期 3：输出不含通过行，测试不被当作成功。
    assert.doesNotMatch(byName.stdout + byName.stderr, /^ok 1 - alpha$/m, '报告器找不到时不应有通过行');
    assert.doesNotMatch(byPath.stdout + byPath.stderr, /^ok 1 - alpha$/m, '报告器路径不存在时不应有通过行');
    // 输入三：目标的上级目录不存在。
    const badTarget = await f_runNode(['--test', '--test-reporter=tap', '--test-reporter-destination=nodir/x.out', fixture], { cwd: EXCLUDED });
    // 预期 4：明确失败。
    assert.notEqual(badTarget.code, 0, '目标文件打不开应明确失败');
    // 预期 5：stderr 含 ENOENT 与该路径。
    assert.match(badTarget.stderr, /ENOENT/, '目标打不开应报 ENOENT');
    assert.match(badTarget.stderr, /nodir\/x\.out/, '报错应带出目标路径');
    // 预期 6：没有悄悄改写到 stdout。
    assert.doesNotMatch(badTarget.stdout, /# tests 1/, '目标打不开时不应把报告改写到 stdout');
  } finally { done(); liteFs.unlinkSync(fixture); }
});

/** 场景：带报告器运行时中途被终止，保留信号回执，不补出成功汇总。 */
test('node --test 报告器：终止时保留信号回执', async function test_node_test_报告器_终止时保留信号回执() {
  const fixture = f_writeFixture(`
    import { test } from 'node:test';
    test('blocked', async () => {
      const channel = new BroadcastChannel('litenvi-reporter-blocked');
      console.log('waiting-for-signal');
      await new Promise(resolve => { channel.onmessage = resolve; });
      channel.close();
    });
  `);
  const done = f_setup();
  const report = '/mock/reporter-terminated.tap';
  let child;
  try {
    liteFs.mkdirSync('/mock', { recursive: true });
    // 输入：报告写到内存卷文件，夹具执行到等待处后再发送终止信号。
    child = liteChildProcess.spawn('node', ['--test', '--test-reporter=tap', `--test-reporter-destination=${report}`, fixture]);
    const closed = liteChildProcess.waitForClose(child);
    // 等待标记，或命令提前结束（例如报告器参数未生效时）以免用例挂起。
    await new Promise(resolve => {
      child.stdout.on('data', chunk => { if (String(chunk).includes('waiting-for-signal')) resolve(); });
      closed.then(resolve, resolve);
    });
    child.kill('SIGTERM');
    const result = await closed;
    // 预期 1：回执保留信号，不伪造成功。
    assert.deepEqual(result, { code: null, signal: 'SIGTERM' }, '终止回执应保留 SIGTERM');
    // 预期 2：已写的报告文件保持不完整，不补出成功汇总。
    const written = liteFs.existsSync(report) ? liteFs.readFileSync(report, 'utf8') : '';
    assert.doesNotMatch(written, /^# tests/m, '被终止的报告不应补出 tests 汇总行');
    // 预期 3：运行测试的线程被回收，后续命令照常可用。
    const version = liteChildProcess.spawnSync('npm', ['-v'], { encoding: 'utf8' });
    assert.equal(version.stdout, '10.9.0\n', '终止后后续命令仍应正常运行');
  } finally { child?.kill('SIGKILL'); done(); liteFs.unlinkSync(fixture); liteFs.rmSync(report, { force: true }); }
});


/** 场景：虚拟 Node 命令运行期间不替换原生 fs，CJS、ESM 默认和具名导入保持同一原生接口。

/** 场景：自研入口显式使用 lite-fs 执行读写和业务计算，写入故障经脚本处理后反映到 stderr 与退出码。 */
test('显式文件边界：lite-fs 读写与故障传播', async function test_显式文件边界_lite_fs_读写与故障传播() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const fixture = f_writeFixture(`
    try {
      const input = JSON.parse(liteFs.readFileSync('/mock/project/input.json', 'utf8'));
      liteFs.writeFileSync('/mock/project/output.json', JSON.stringify({ doubled: input.value * 2 }));
      console.log('saved');
    } catch (error) {
      console.error(error.code);
      process.exitCode = 7;
    }
  `);
  const done = f_setup();
  let remove;
  try {
    // 输入：内存输入值为 6，真实入口负责读取、计算并保存结果，不预置输出。
    liteFs.mkdirSync('/mock/project', { recursive: true });
    liteFs.writeFileSync('/mock/project/input.json', '{"value":6}');
    const normal = liteChildProcess.spawn('node', [fixture]);
    let stdout = '';
    normal.stdout.on('data', chunk => { stdout += chunk; });
    // 预期 1：完整入口真实计算并写入内存卷，命令正常退出。
    assert.deepEqual(await liteChildProcess.waitForClose(normal), { code: 0, signal: null }, '显式 lite-fs 入口应正常结束');
    assert.equal(stdout, 'saved\n', '入口成功写入后应报告 saved');
    assert.deepEqual(JSON.parse(liteFs.readFileSync('/mock/project/output.json', 'utf8')), { doubled: 12 }, '入口应根据内存输入真实计算出 doubled=12');

    // 输入：清除上次输出，仅在 lite-fs 写入边界注入 EACCES，再执行同一完整入口。
    liteFs.unlinkSync('/mock/project/output.json');
    remove = liteFs.t_inject({ op: 'writeFileSync', path: '/mock/project/output.json', code: 'EACCES' });
    const failed = liteChildProcess.spawn('node', [fixture]);
    let stderr = '', failedOutput = '';
    failed.stderr.on('data', chunk => { stderr += chunk; });
    failed.stdout.on('data', chunk => { failedOutput += chunk; });
    // 预期 2：故障由脚本自身处理，产生预期退出码，不伪造写入成功或终止宿主进程。
    assert.deepEqual(await liteChildProcess.waitForClose(failed), { code: 7, signal: null }, '写入被拒绝时应按脚本逻辑退出 7');
    assert.equal(stderr, 'EACCES\n', '脚本应通过 stderr 报告写入错误码');
    assert.equal(failedOutput, '', '写入失败时不得报告 saved');
    assert.equal(liteFs.existsSync('/mock/project/output.json'), false, '故障写入不应生成输出文件');
  } finally {
    remove?.();
    done();
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：入口通过原生 child_process 导出调用嵌套命令，执行仍统一留在内存分派中。 */
test('嵌套命令：spawn/spawnSync 统一入账，未实现的 fork 明确失败', async function test_嵌套命令_spawn_spawnSync_统一入账_未实现的_fork_明确失败() {
  const fixture = f_writeFixture(`
    import { spawn, spawnSync, fork } from 'node:child_process';
    console.log(spawnSync('echo', ['nested-sync'], { encoding: 'utf8' }).stdout.trim());
    try { fork(); } catch (error) { console.log('fork-blocked', /未实现内存语义/.test(error.message)); }
    const child = spawn('echo', ['nested-async']);
    child.stdout.on('data', chunk => process.stdout.write(chunk));
  `);
  const done = f_setup();
  try {
    // 输入：普通 import 入口执行同步与异步嵌套命令；fork 不传参数以保证回退错误时也不会启动真实进程
    const child = liteChildProcess.spawn('node', [fixture]);
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    // 预期 1：父命令等待嵌套命令完成，所有输出进入父 stdout
    assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 0, signal: null }, '嵌套命令完成后父命令应正常退出');
    assert.equal(output, 'nested-sync\nfork-blocked true\nnested-async\n', '嵌套命令输出与 fork 边界应正确');
    // 预期 2：嵌套 echo 均记入内存运行账本
    assert.deepEqual(liteChildProcess.t_calls().map(call => call.command), ['node', 'echo', 'echo'], '嵌套命令应通过内存分派');
  } finally {
    done();
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：导入即登记——lite-cmd-node 被 import 后，mgr 注册表可按名寻址 node 与 npm 实现。 */
test('导入即登记：node/npm 在 mgr 登记名单、node 命令路径为 execPath 常量', function test_导入即登记_node_npm_在_mgr_登记名单_node_命令路径为_execPath_常量() {
  // 输入：读 mgr 注册表自省名单
  // 预期 1：node 完整路径在名单
  assert.ok(mgr.t_defined().includes(NODE_COMMAND_PATH), 'node 应在登记名单');
  // 预期 2：npm 完整路径在名单
  assert.ok(mgr.t_defined().includes('/mock-cmd/usr/local/bin/npm'), 'npm 应在登记名单');
  // 预期 3：裸名寻址到句柄
  assert.equal(mgr.command('node').path, NODE_COMMAND_PATH, '裸名 node 应寻址到命令句柄');
  // 预期 4：常量值为 /mock-cmd/usr/local/bin/node（lite-process 的 execPath 取此值）
  assert.equal(mgr.command('node').execPath, '/mock-cmd/usr/local/bin/node', 'node 命令路径应为命名空间内完整路径');
});

/** 场景：版本探测——node 使用宿主版本，npm 固定为 10.9.0。 */
test('版本探测：node 回宿主版本，npm 回固定 10.9.0', function test_版本探测_node_回宿主版本_npm_回固定_10_9_0() {
  const done = f_setup();
  try {
    // 输入：spawnSync node -v / npm -v
    const nodeV = liteChildProcess.spawnSync('node', ['-v'], { encoding: 'utf8' });
    const npmV = liteChildProcess.spawnSync('npm', ['-v'], { encoding: 'utf8' });
    // 预期 1：node -v 成功
    assert.equal(nodeV.status, 0, 'node -v 应成功');
    // 预期 2：node 版本与 process.version 一致
    assert.equal(nodeV.stdout.trim(), process.version, 'node 版本应与 process.version 一致');
    // 预期 3：npm -v 成功
    assert.equal(npmV.status, 0, 'npm -v 应成功');
    // 预期 4：npm 版本使用固定模拟值，不依赖本机安装。
    assert.equal(npmV.stdout, '10.9.0\n', 'npm 版本应固定为 10.9.0');
  } finally {
    done();
  }
});

/** 场景：入口脚本执行——.mjs 入口执行真实源码，副作用/env/argv 均为子进程口径。 */
test('入口脚本执行：真实源码、env 落位、argv 子进程口径、旗标剔除', async function test_入口脚本执行_真实源码_env_落位_argv_子进程口径_旗标剔除() {
  liteFs.t_mock({ exclude: [EXCLUDED] });
  liteFs.mkdirSync('/mock/project', { recursive: true }); // fixture 副作用目录（卷内；缺失则入口写入 ENOENT）
  liteProcess.t_mock({ cwd: '/mock/project' });
  const fixture = f_writeFixture(`
liteFs.writeFileSync('/mock/project/fixture-out.json', JSON.stringify({
  argv: process.argv.slice(1, 4), env: process.env.APP_CMD_NODE_PROBE, url: import.meta.url,
}));`);
  liteChildProcess.t_mock();
  try {
    // 输入：spawn node（带入口前旗标 + 入口后参数 + 自定义 env）
    const child = liteChildProcess.spawn('node', ['--max-old-space-size=1', fixture, '--after'], {
      env: { APP_CMD_NODE_PROBE: 'lit' },
    });
    const closed = await liteChildProcess.waitForClose(child);
    const out = JSON.parse(liteFs.readFileSync('/mock/project/fixture-out.json', 'utf8'));
    // 预期 1：入口真实执行（副作用可见，import.meta.url 即入口自身）
    const entryUrl = new URL(out.url);
    // 原生 import 以 URL 缓存；运行序号只用于重执行入口，真实文件地址仍须一致。
    assert.match(entryUrl.searchParams.get('litenviRun'), /^\d+$/, '入口 URL 应包含重新执行入口所需的运行序号');
    entryUrl.searchParams.delete('litenviRun');
    assert.equal(entryUrl.href, pathToFileURL(liteFs.realpathSync(fixture)).href, '入口应对应真实文件（realpath 归一：macOS /var → /private/var）');
    // 预期 2：options.env 已落 process.env（入口加载期可读）
    assert.equal(out.env, 'lit', 'env 应先落 process.env');
    // 预期 3：argv 为子进程口径 [入口, 入口后参数]——入口前旗标剔除
    assert.deepEqual(out.argv, [fixture, '--after'], 'argv 应为子进程口径且剔除前置旗标');
    // 预期 4：入口及其任务结束后正常退出
    assert.deepEqual(closed, { code: 0, signal: null }, '有限入口应正常退出');
  } finally {
    liteChildProcess.t_unmock();
    liteProcess.t_unmock();
    liteFs.t_unmock();
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：假世界并发执行 Node 文件入口，argv 双视图一致、子进程互不串线且父世界保持原值。 */
test('假世界文件入口：argv 双视图一致、并发隔离与父世界保持', async function test_假世界文件入口_argv_双视图一致_并发隔离与父世界保持() {
  // 输入：父世界 argv 为 parent.mjs --parent，入口记录两条 argv 视图并等待 stdin 放行
  const nativeArgv = process.argv;
  const parentArgv = [NODE_COMMAND_PATH, '/mock/project/parent.mjs', '--parent'];
  const processUrl = new URL('../../lite-process.mjs', import.meta.url).href;
  const fixture = f_writeFixture(`
    import { liteProcess } from ${JSON.stringify(processUrl)};
    const f_snapshot = () => ({ native: [...process.argv], facade: [...liteProcess.argv] });
    const before = f_snapshot();
    console.log('ready');
    await new Promise(resolve => process.stdin.once('data', resolve));
    console.log(JSON.stringify({ before, after: f_snapshot() }));
  `);
  const done = f_setup();
  liteFs.mkdirSync('/mock/project', { recursive: true });
  liteProcess.t_mock({ cwd: '/mock/project', argv: parentArgv });
  const running = [];
  const launch = tag => {
    const child = liteChildProcess.spawn('node', ['--no-warnings', fixture, tag]);
    const run = { child, stdout: '', stderr: '', closed: liteChildProcess.waitForClose(child) };
    run.ready = new Promise((resolve, reject) => {
      child.stdout.on('data', chunk => {
        run.stdout += chunk;
        if (run.stdout.startsWith('ready\n')) resolve();
      });
      child.stderr.on('data', chunk => { run.stderr += chunk; });
      run.closed.then(() => {
        if (!run.stdout.startsWith('ready\n')) reject(new Error(`入口 ${tag} 未就绪：${run.stderr}`));
      }, reject);
    });
    running.push(run);
    return run;
  };
  const parentSnapshot = () => ({ native: [...process.argv], facade: [...liteProcess.argv] });
  try {
    // 预期 1：启动前父世界 argv 与 mock 给定值一致
    assert.deepEqual(liteProcess.argv, parentArgv, '启动前父世界 argv 应为给定值');
    // 输入：先启动 A 并等待就绪，再启动 B；分别记录只有 A 和 A/B 同时运行时的父世界视图
    const first = launch('A');
    await first.ready;
    const duringFirst = parentSnapshot();
    const second = launch('B');
    await second.ready;
    const duringBoth = parentSnapshot();
    // 输入：通过 stdin 先放行 B，保留 A 的等待状态
    second.child.stdin.end('continue');
    // 预期 2：B 在 A 仍等待时正常退出
    assert.deepEqual(await second.closed, { code: 0, signal: null }, `入口 B 应正常退出：${second.stderr}`);
    // 输入：B 退出后再通过 stdin 放行 A，使 A 重读自己的 argv
    first.child.stdin.end('continue');
    // 预期 3：A 恢复执行后正常退出
    assert.deepEqual(await first.closed, { code: 0, signal: null }, `入口 A 应正常退出：${first.stderr}`);

    const expectedChild = tag => {
      const argv = [NODE_COMMAND_PATH, fixture, tag];
      return { before: { native: argv, facade: argv }, after: { native: argv, facade: argv } };
    };
    const expectedParent = { native: [...nativeArgv], facade: parentArgv };
    // 预期 4：入口等待前后的双视图均为各自参数，父世界运行中和结束后保持原值，宿主 argv 不变
    assert.deepEqual({
      first: JSON.parse(first.stdout.slice('ready\n'.length)),
      second: JSON.parse(second.stdout.slice('ready\n'.length)),
      duringFirst, duringBoth, after: parentSnapshot(),
    }, {
      first: expectedChild('A'), second: expectedChild('B'),
      duringFirst: expectedParent, duringBoth: expectedParent, after: expectedParent,
    }, '文件入口的 argv 双视图应随各自运行上下文隔离，不能覆盖父世界或其他子进程');
  } finally {
    for (const { child } of running) {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
    await Promise.allSettled(running.map(run => run.closed));
    done();
    liteProcess.t_unmock();
    process.argv = nativeArgv;
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：假世界文件入口异常退出或被终止后，父世界与宿主 argv 保持原值。 */
test('假世界文件入口：异常退出与 kill 保持父世界 argv', async function test_假世界文件入口_异常退出与_kill_保持父世界_argv() {
  // 输入：入口先输出两条 argv 视图，收到 stdin 后抛错或显式退出；kill 场景保持等待
  const nativeArgv = process.argv;
  const parentArgv = [NODE_COMMAND_PATH, '/mock/project/parent.mjs', '--parent'];
  const processUrl = new URL('../../lite-process.mjs', import.meta.url).href;
  const fixture = f_writeFixture(`
    import { liteProcess } from ${JSON.stringify(processUrl)};
    console.log(JSON.stringify({ native: process.argv, facade: liteProcess.argv }));
    await new Promise(resolve => process.stdin.once('data', resolve));
    if (process.argv[2] === 'throw') throw new Error('argv-entry-failure');
    process.exit(7);
  `);
  const done = f_setup();
  liteFs.mkdirSync('/mock/project', { recursive: true });
  liteProcess.t_mock({ cwd: '/mock/project', argv: parentArgv });
  let child;
  try {
    for (const mode of ['throw', 'exit', 'kill']) {
      // 输入：分别执行抛错、显式退出与外部终止三个文件入口
      child = liteChildProcess.spawn('node', [fixture, mode]);
      const closed = liteChildProcess.waitForClose(child);
      const output = await new Promise(resolve => child.stdout.once('data', chunk => resolve(String(chunk))));
      let stderr = '';
      child.stderr.on('data', chunk => { stderr += chunk; });
      const argv = [NODE_COMMAND_PATH, fixture, mode];
      // 预期 1：异常发生前，两条 argv 视图一致，父世界和宿主参数未被覆盖
      assert.deepEqual(JSON.parse(output), { native: argv, facade: argv }, `${mode} 入口应读取自己的参数`);
      assert.deepEqual(liteProcess.argv, parentArgv, `${mode} 运行期间父世界参数应保持原值`);
      assert.equal(process.argv, nativeArgv, `${mode} 运行期间宿主 argv 引用应保持原值`);
      // 输入：kill 场景直接终止，其余场景通过 stdin 放行入口
      if (mode === 'kill') child.kill();
      else child.stdin.end('continue');
      // 预期 2：退出方式符合输入，退出后父世界和宿主参数保持原值
      assert.deepEqual(await closed, mode === 'kill' ? { code: null, signal: 'SIGTERM' }
        : { code: mode === 'throw' ? 1 : 7, signal: null }, `${mode} 应按对应方式退出`);
      if (mode === 'throw') assert.match(stderr, /argv-entry-failure/, '入口异常应通过 stderr 报告');
      assert.deepEqual(liteProcess.argv, parentArgv, `${mode} 结束后父世界参数应保持原值`);
      assert.equal(process.argv, nativeArgv, `${mode} 结束后宿主 argv 引用应保持原值`);
    }
  } finally {
    if (child?.exitCode === null && child.signalCode === null) {
      const closed = liteChildProcess.waitForClose(child);
      child.kill();
      await closed;
    }
    done();
    liteProcess.t_unmock();
    process.argv = nativeArgv;
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：入口加载失败——顶层抛错的入口按子进程异常退出收场（stderr + exit 1）。 */
test('入口加载失败：stderr 带错误信息、退出码 1', async function test_入口加载失败_stderr_带错误信息_退出码_1() {
  liteFs.t_mock({ exclude: [EXCLUDED] });
  const fixture = f_writeFixture(`throw new Error('fixture-boom');`);
  liteChildProcess.t_mock();
  try {
    // 输入：spawn node 加载必抛的入口
    const child = liteChildProcess.spawn('node', [fixture]);
    const stderr = new Promise((resolve) => child.stderr.once('data', (c) => resolve(String(c))));
    const { code } = await liteChildProcess.waitForClose(child);
    // 预期 1：stderr 带入口错误信息
    assert.match(await stderr, /fixture-boom/, 'stderr 应带入口错误信息');
    // 预期 2：退出码 1（子进程异常退出语义）
    assert.equal(code, 1, '加载失败应按退出码 1 收场');
  } finally {
    liteChildProcess.t_unmock();
    liteFs.t_unmock();
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：内联求值——-e 执行代码，stdout 写入子进程管道并正常退出。 */
test('内联求值：-e 输出进入 stdout，执行结束正常退出', async function test_内联求值_e_输出进入_stdout_执行结束正常退出() {
  const done = f_setup();
  try {
    // 输入：spawn node -e，输出一个值
    const child = liteChildProcess.spawn('node', ['-e', 'console.log(1)']);
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    const outcome = await liteChildProcess.waitForClose(child);
    // 预期 1：输出来自子进程 stdout
    assert.equal(stdout, '1\n', '内联求值应输出到 stdout');
    // 预期 2：求值结束正常退出
    assert.deepEqual(outcome, { code: 0, signal: null }, '内联求值完成应退出');
  } finally {
    done();
  }
});

/** 场景：长驻任务——定时器保持 Node 存活，kill 后取消定时器并关闭子进程。 */
test('长驻任务：定时器保持存活，kill 后停止输出并关闭', async function test_长驻任务_定时器保持存活_kill_后停止输出并关闭() {
  const done = f_setup();
  try {
    // 输入：启动持续输出的 Node 定时器，收到首条输出后终止
    const child = liteChildProcess.spawn('node', ['-e', "setInterval(() => console.log('tick'), 5)"]);
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    await new Promise(resolve => child.stdout.once('data', resolve));
    // 预期 1：主脚本执行完后，活动定时器仍使进程存活
    assert.equal(child.exitCode, null, '活动定时器应保持进程存活');
    const closed = liteChildProcess.waitForClose(child);
    assert.equal(child.kill(), true, '应能终止活动子进程');
    // 预期 2：信号退出且之后不再输出
    assert.deepEqual(await closed, { code: null, signal: 'SIGTERM' }, 'kill 应以信号退出');
    const stoppedOutput = output;
    await i_waitForEventLoopTurn(); // 负空间观察：终止后无新输出
    assert.equal(output, stoppedOutput, '终止后定时器不得继续输出');
  } finally {
    done();
  }
});

/** 场景：共享服务门面——入口使用调用方的 liteServer 环境，关闭监听后正常退出。 */
test('共享服务门面：内存服务关闭后 Node 正常退出', { timeout: 2000 }, async function test_共享服务门面_内存服务关闭后_Node_正常退出(t) {
  const done = f_setup();
  liteServer.t_mock();
  const serverUrl = new URL('../../lite-server.mjs', import.meta.url).href;
  const fixture = f_writeFixture(`
    import server from '${serverUrl}';
    const listener = server.createServer((request, response) => response.end('ok'));
    listener.listen(0, '127.0.0.1', () => {
      console.log('listening');
      listener.close(() => console.log('closed'));
    });
  `);
  try {
    // 输入：入口使用共享 liteServer 门面，监听成功后立即关闭
    const child = liteChildProcess.spawn('node', [fixture]);
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    const closed = liteChildProcess.waitForClose(child);
    const stopChild = () => child.kill('SIGKILL');
    t.signal.addEventListener('abort', stopChild, { once: true });
    try {
      // 预期 1：入口与服务均结束后正常退出
      assert.deepEqual(await closed, { code: 0, signal: null }, '关闭共享服务后应正常退出');
      // 预期 2：监听与关闭的回调均实际执行
      assert.equal(output, 'listening\nclosed\n', '服务回调的输出应进入子进程管道');
    } finally {
      t.signal.removeEventListener('abort', stopChild);
    }
  } finally {
    done();
    liteServer.t_unmock();
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：撤销环境——unmock 停止子进程任务，防止定时器继续修改内存文件。 */
test('撤销环境：unmock 后定时器不再产生文件副作用', async function test_撤销环境_unmock_后定时器不再产生文件副作用() {
  const fixture = f_writeFixture(`
    let count = 0;
    const timer = setInterval(() => {
      liteFs.writeFileSync('/node-ticks', String(++count));
      console.log('tick');
      if (count === 10) clearInterval(timer);
    }, 5);
  `);
  const done = f_setup();
  try {
    // 输入：定时器每次写文件，首次完成后撤销子进程 mock；次数上限防止失败时挂住测试
    const child = liteChildProcess.spawn('node', [fixture]);
    await new Promise(resolve => child.stdout.once('data', resolve));
    const last = liteFs.readFileSync('/node-ticks', 'utf8');
    liteChildProcess.t_unmock();
    await i_waitForEventLoopTurn(); // 负空间观察：撤销后无新写入
    // 预期 1：环境撤销后，原子进程的定时器不能再写文件
    assert.equal(liteFs.readFileSync('/node-ticks', 'utf8'), last, 'unmock 应取消活动子进程的定时器');
  } finally {
    done();
    liteFs.unlinkSync(fixture);
  }
});

/** 场景：同步入口限制——spawnSync('node', [入口]) 未实现（import 是异步的），失败并指引。 */
test('同步入口限制：spawnSync 入口按失败收场并指引改用 spawn', function test_同步入口限制_spawnSync_入口按失败收场并指引改用_spawn() {
  const done = f_setup();
  try {
    // 输入：spawnSync node 带入口参数
    const r = liteChildProcess.spawnSync('node', ['/mock/project/whatever.mjs'], { encoding: 'utf8' });
    // 预期 1：按失败收场
    assert.equal(r.status, 1, '同步执行入口应失败');
    // 预期 2：失败信息指引改用 spawn
    assert.match(r.stderr, /改用 spawn/, '失败信息应指引改用 spawn');
  } finally {
    done();
  }
});

/** 场景：npm 参数边界——除 -v 外的参数未实现内存语义，按失败收场。 */
test('npm 参数边界：非 -v 参数按失败收场', function test_npm_参数边界_非_v_参数按失败收场() {
  const done = f_setup();
  try {
    // 输入：spawnSync npm test
    const r = liteChildProcess.spawnSync('npm', ['test'], { encoding: 'utf8' });
    // 预期 1：按失败收场
    assert.equal(r.status, 1, '未实现的 npm 参数应失败');
    // 预期 2：失败信息说明未实现
    assert.match(r.stderr, /未实现/, '失败信息应说明未实现内存语义');
  } finally {
    done();
  }
});


/** 场景：-- 结束选项解析，脚本与 stdin 两条公共执行路径均能输出结果。 */
test('Node 选项终止符：-- 后运行脚本，无脚本时读取 stdin', async function test_Node_选项终止符_后运行脚本_无脚本时读取_stdin() {
  const done = f_setup();
  const fixture = f_writeFixture('console.log(process.argv.slice(2).join("|"));');
  const run = (args, input) => {
    const child = liteChildProcess.spawn('node', args);
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const closed = liteChildProcess.waitForClose(child);
    child.stdin.end(input);
    return closed.then(result => ({ ...result, stdout, stderr }));
  };
  try {
    // 输入：脚本名后的 -flag 是 argv；只有 -- 时通过 stdin 提供 JavaScript
    assert.deepEqual(await run(['--', fixture, '-flag']), { code: 0, signal: null, stdout: '-flag\n', stderr: '' }, '终止符后的脚本参数应保持字面值');
    assert.deepEqual(await run(['--'], 'console.log("stdin-after-separator")'),
      { code: 0, signal: null, stdout: 'stdin-after-separator\n', stderr: '' }, '无脚本名时应执行 stdin');
  } finally { done(); liteFs.unlinkSync(fixture); }
});

/** 场景：脚本重设 process 字段仅影响虚拟运行态，宿主同时写 argv 后仍能恢复。 */
test('Process 字段写入：脚本与宿主环境保持各自视图', async function test_Process_字段写入_脚本与宿主环境保持各自视图() {
  const done = f_setup();
  const originalArgv = process.argv;
  const originalEnv = process.env;
  try {
    // 输入：脚本从原生 process 入口写字段，并在退出前保持活动
    const child = liteChildProcess.spawn('node', ['-e', `
      const nativeProcess = require('node:process');
      nativeProcess.argv = ['script-argv'];
      nativeProcess.env = { MARK: 'script-env' };
      nativeProcess.execArgv = ['script-exec-argv'];
      process.liteCoverageMarker = 'shared-property';
      console.log(JSON.stringify([process.argv, process.env.MARK, process.execArgv, process.liteCoverageMarker]));
      delete process.liteCoverageMarker;
      setInterval(() => {}, 1000);
    `]);
    const closed = liteChildProcess.waitForClose(child);
    try {
      const output = await new Promise(resolve => child.stdout.once('data', chunk => resolve(chunk.toString())));
      // 预期：脚本可以写自己的 process 字段，宿主不读取到这些虚拟值
      assert.deepEqual(JSON.parse(output), [['script-argv'], 'script-env', ['script-exec-argv'], 'shared-property'], '脚本应看到自己的写入');
      assert.equal(process.env, originalEnv, '宿主环境对象不应被脚本替换');
      process.argv = [...originalArgv, 'host-argv'];
      assert.equal(process.argv.at(-1), 'host-argv', '宿主上下文仍能写自己的 argv');
    } finally { process.argv = originalArgv; child.kill(); await closed; }
    assert.equal(process.argv, originalArgv, '运行结束后宿主 argv 引用应恢复');
    assert.equal(process.liteCoverageMarker, undefined, '脚本创建的共享属性应已自行清理');
  } finally { process.argv = originalArgv; done(); }
});


/** 场景：信号到达虚拟进程时已注册处理器则消费执行，未注册则按默认语义终止。 */
test('内存 Node 收到信号时执行处理器，未处理信号仍直接终止', async function test_内存_Node_收到信号时执行处理器_未处理信号仍直接终止() {
  // 输入：虚拟进程注册 SIGTERM 处理器后收信号，对照未注册形态。
  const done = f_setup();
  try {
    const child = liteChildProcess.spawn('node', ['-e', "process.on('SIGTERM', () => { console.log('received'); process.exit(7); }); console.log('ready'); setInterval(() => {}, 1000)"]);
    let output = '';
    await new Promise(resolve => child.stdout.on('data', chunk => { output += chunk; if (output.includes('ready')) resolve(); }));
    const closed = liteChildProcess.waitForClose(child);
    child.kill('SIGTERM');
    assert.deepEqual(await closed, { code: 7, signal: null }, '处理器应决定退出码');
    assert.match(output, /received/, '处理器应收到信号');
    const other = liteChildProcess.spawn('node', ['-e', 'setInterval(() => {}, 1000)']);
    await new Promise(resolve => other.once('spawn', resolve));
    const terminated = liteChildProcess.waitForClose(other);
    other.kill('SIGTERM');
    assert.deepEqual(await terminated, { code: null, signal: 'SIGTERM' }, '未处理信号应按信号终止');
  } finally { done(); }
});

/** 场景：虚拟进程内经 process.kill 探测自身与他者 PID 的存活语义。 */
test('内存 Node 通过 process.kill 检查虚拟进程存活', async function test_内存_Node_通过_process_kill_检查虚拟进程存活() {
  // 输入：进程脚本内经 process.kill 以信号 0 探测自身与未知 PID。
  const done = f_setup();
  try {
    const child = liteChildProcess.spawn('node', ['-e', `
      try { console.log(process.kill(process.pid, 0)); }
      catch (error) { console.log(error.code); }
      try { process.kill(2147483647, 0); }
      catch (error) { console.log(error.code); }
    `]);
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 0, signal: null }, '处理器消费信号后应正常退出');
    assert.equal(output.trim(), 'true\nESRCH', '脚本应能检查虚拟 PID，未知 PID 返回 ESRCH');
  } finally { done(); }
});

/** 场景：服务关闭回调挂起不阻塞信号关停的进程内兜底退出路径。 */
test('信号关停遇到服务关闭挂起时仍触发进程内兜底退出', async function test_信号关停遇到服务关闭挂起时仍触发进程内兜底退出() {
  // 输入：关闭回调注入挂起故障后向进程发送关停信号。
  const done = f_setup();
  liteServer.t_mock();
  const fixture = f_writeFixture(`
    import liteServer from ${JSON.stringify(new URL('../../lite-server.mjs', import.meta.url).href)};
    const server = liteServer.createServer((_req, res) => res.end('ok'));
    server.listen(0, () => console.log('ready'));
    process.on('SIGTERM', () => {
      setTimeout(() => { console.log('fallback'); process.exit(0); }, 60).unref();
      server.close(() => { console.log('closed'); process.exit(0); });
    });
  `);
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  try {
    liteServer.t_inject({ operation: 'close', wait, once: true });
    const child = liteChildProcess.spawn('node', [fixture]);
    let output = '';
    await new Promise(resolve => child.stdout.on('data', chunk => { output += chunk; if (output.includes('ready')) resolve(); }));
    const closed = liteChildProcess.waitForClose(child);
    child.kill('SIGTERM');
    assert.deepEqual(await closed, { code: 0, signal: null }, '兜底应以正常退出码结束');
    assert.match(output, /fallback/, '关闭挂起时应执行兜底');
    assert.doesNotMatch(output, /closed/, '闸门释放前关闭回调不得执行');
  } finally { release(); liteServer.t_unmock(); done(); liteFs.rmSync(fixture, { force: true }); }
});

/** 场景：spawn 输入暂存为 fd 0——脚本内 liteFs.readFileSync(0) 同步读到 spawn 的 input；无输入读得空串。 */
test('stdin 同步读面：脚本 liteFs.readFileSync(0) 收到 spawn input，无输入为空', async function test_stdin_同步读面_脚本_liteFs_readFileSync_0_收到_spawn_input_无输入为空() {
  const done = f_setup();
  const fixture = f_writeFixture(`
    process.stdout.write(liteFs.readFileSync(0, 'utf8'));
  `);
  try {
    // 输入：带 input 的异步 spawn（脚本同步读 fd 0）
    const withInput = await new Promise(resolve => {
      const child = liteChildProcess.spawn('node', [fixture], { input: 'guard-payload\n' });
      let stdout = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.on('close', () => resolve({ stdout }));
    });
    assert.equal(withInput.stdout, 'guard-payload\n', '预期 1：stdout 回显 stdin 输入');
    // 输入：无 input（暂存空缓冲）
    const noInput = await new Promise(resolve => {
      const child = liteChildProcess.spawn('node', [fixture], {});
      let stdout = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.on('close', () => resolve({ stdout }));
    });
    assert.equal(noInput.stdout, '', '预期 2：无输入读得空串');
  } finally { done(); liteFs.rmSync(fixture, { force: true }); }
});

/** 场景：跨运行隔离——上一次运行的 fd 0 暂存在 dispose 时释放，后继运行只读到自己的输入。 */
test('stdin 暂存跨运行隔离：第二次运行不残留第一次输入', async function test_stdin_暂存跨运行隔离_第二次运行不残留第一次输入() {
  const done = f_setup();
  const fixture = f_writeFixture(`
    process.stdout.write(liteFs.readFileSync(0, 'utf8'));
  `);
  try {
    // 输入：同一夹具连续两次不同输入
    const outputs = [];
    for (const input of ['first\n', 'second\n']) {
      outputs.push(await new Promise(resolve => {
        const child = liteChildProcess.spawn('node', [fixture], { input });
        let stdout = '';
        child.stdout.on('data', chunk => { stdout += chunk; });
        child.on('close', () => resolve(stdout));
      }));
    }
    // 预期：两次运行各自读到自己的输入，无跨运行残留
    assert.deepEqual(outputs, ['first\n', 'second\n'], '输出应按完成顺序逐条到达');
  } finally { done(); liteFs.rmSync(fixture, { force: true }); }
});

/** 场景：并发命令的 stdin 暂存按命令隔离——两条虚拟 node 并发执行各自读 fd 0，各读到自己的
 * 输入；先结束命令的释放只删自己的记录，不影响后结束命令的暂存（旧实现全局只有一个 fd 0
 * 槽位，先行命令结束会删掉其他在途命令的输入，晚到命令透传真实 stdin 直接挂死）。 */
test('stdin 并发隔离：两条并发命令各读各的输入，先结束不影响后结束', async function test_stdin并发隔离_两条并发命令各读各的输入_先结束不影响后结束() {
  const done = f_setup();
  const fixture = f_writeFixture(`
    setTimeout(() => { process.stdout.write(liteFs.readFileSync(0, 'utf8')); }, Number(process.argv[2]));
  `);
  const collect = (delay, input) => new Promise(resolve => {
    const child = liteChildProcess.spawn('node', [fixture, String(delay)], { input });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', () => resolve({ stdout, stderr }));
  });
  try {
    // 输入：两条命令同 tick 并发 spawn（先 A 后 B）；A 立即读（先结束），B 延迟 150ms 读——
    // A 的释放发生在 B 的读之前
    const [a, b] = await Promise.all([collect(0, 'input-A\n'), collect(150, 'input-B\n')]);
    assert.equal(a.stdout, 'input-A\n', `预期 1：先结束的 A 读到 A 的输入：${JSON.stringify(a)}`);
    assert.equal(b.stdout, 'input-B\n', `预期 2：A 释放后 B 仍读到 B 的输入：${JSON.stringify(b)}`);
    // 输入：反向时序——B 立即读（先结束），A 延迟 150ms 读
    const [lateA, earlyB] = await Promise.all([collect(150, 'late-A\n'), collect(0, 'early-B\n')]);
    assert.equal(lateA.stdout, 'late-A\n', `预期 3：B 先结束释放后 A 仍读到 A 的输入：${JSON.stringify(lateA)}`);
    assert.equal(earlyB.stdout, 'early-B\n', `预期 4：先结束的 B 读到 B 的输入：${JSON.stringify(earlyB)}`);
  } finally { done(); liteFs.rmSync(fixture, { force: true }); }
});

/** 场景：t_stageStdin 测试槽位与在途命令并存——命令内读自己的输入（命令暂存优先），命令外
 * 读测试槽位；命令结束不释放测试槽位，t_releaseStdin 才复位（t_ 协作面对外行为保持兼容）。 */
test('stdin 测试槽位兼容：t_stageStdin 与在途命令并存互不干扰', async function test_stdin测试槽位兼容_t_stageStdin与在途命令并存互不干扰() {
  const done = f_setup();
  const fixture = f_writeFixture(`
    setTimeout(() => { process.stdout.write(liteFs.readFileSync(0, 'utf8')); }, 10);
  `);
  t_stageStdin('host-slot');
  try {
    // 输入：命令带自己的 input，宿主同时持有 t_ 槽位
    const childStdout = await new Promise(resolve => {
      const child = liteChildProcess.spawn('node', [fixture], { input: 'cmd-input\n' });
      let stdout = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.on('close', () => resolve(stdout));
    });
    assert.equal(childStdout, 'cmd-input\n', '预期 1：命令内读自己的输入（命令暂存优先于测试槽位）');
    // 输入：命令结束后宿主（无在途命令）读 fd 0
    assert.equal(liteFs.readFileSync(0, 'utf8'), 'host-slot', '预期 2：命令结束不释放测试槽位，宿主仍读到 t_ 装配');
    t_releaseStdin();
    assert.throws(() => liteFs.readFileSync(0, 'utf8'), err => err.code === 'EBADF', '预期 3：t_releaseStdin 复位后未登记读面 EBADF');
  } finally { t_releaseStdin(); done(); liteFs.rmSync(fixture, { force: true }); }
});

/** 场景：包自引用 specifier 与相对导入共享同一单例——命令集无独立门面实例，以测试协作面
 * t_commands 的函数身份验证（业务经 litenvi-node/lite-cmd-node.mjs 导入须与库内部相对导入一致）。 */
test('包自引用 specifier 与相对导入共享同一单例', async function test_包自引用_specifier_与相对导入共享同一单例() {
  // 输入：经 litenvi-node 包 specifier 动态导入本模块并与相对导入实例对比。
  const selfRef = await import('litenvi-node/lite-cmd-node.mjs');
  assert.equal(selfRef.t_commands(), t_commands(), '同一模块经不同 specifier 应共享同一实例');
});

/** 场景：npm run 在内存世界执行 package.json 脚本——banner、嵌套命令输出、退出码与 `--`
 * 参数透传均经内存分派，未找到脚本/清单、未登记命令与 shell 语法明确失败。 */
test('npm run：内存执行脚本、banner 与退出码透传', async function test_npm_run_内存执行脚本_banner_与退出码透传() {
  const done = f_setup();
  const helloFixture = f_writeFixture("console.log('hello-out');");
  try {
    // 输入：内存卷装配示例项目——入口脚本为真实夹具文件（import 经原生加载器），`--` 参数追加到脚本 argv。
    liteFs.mkdirSync('/proj', { recursive: true });
    liteFs.writeFileSync('/proj/package.json', JSON.stringify({
      name: 'demo', version: '1.2.3',
      scripts: {
        hello: `node ${helloFixture}`,
        args: 'node -p "process.argv.slice(1).join(\'|\')"',
        bad: 'no-such-cmd --flag',
        pipe: 'echo a && echo b',
      },
    }));
    const run = async (argv, cwd = '/proj') => {
      const child = liteChildProcess.spawn('npm', argv, { cwd, encoding: 'utf8' });
      let stdout = '', stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      const closed = await liteChildProcess.waitForClose(child);
      return { code: closed.code, stdout, stderr };
    };
    // 预期 1：合法脚本的 banner（含 name@version 与命令行）、嵌套输出与退出 0。
    const hello = await run(['run', 'hello']);
    assert.equal(hello.code, 0, 'npm run 合法脚本应退出 0');
    assert.ok(hello.stdout.includes(`> demo@1.2.3 hello\n> node ${helloFixture}\n\n`), 'banner 应含 name@version 与命令行');
    assert.ok(hello.stdout.includes('hello-out'), '嵌套命令输出应透传');
    // 预期 2：`--` 之后的参数原样追加到脚本 argv。
    const args = await run(['run', 'args', '--', 'x', 'y']);
    assert.equal(args.code, 0, '参数透传脚本应退出 0');
    assert.ok(args.stdout.includes('x|y'), '-- 参数应追加到脚本 argv');
    // 预期 3：脚本缺失、package.json 缺失、未登记命令与 shell 操作符均明确失败。
    const missing = await run(['run', 'absent']);
    assert.equal(missing.code, 1, '缺失脚本应退出 1');
    assert.ok(missing.stderr.includes('Missing script: "absent"'), '缺失脚本应按 npm 口径报错');
    const noPkg = await run(['run', 'hello'], liteFs.mkdirSync('/nowhere', { recursive: true }) && '/nowhere');
    assert.equal(noPkg.code, 1, '无 package.json 应退出 1');
    assert.ok(noPkg.stderr.includes('未找到 package.json'), '无 package.json 应明确报错');
    const bad = await run(['run', 'bad']);
    assert.equal(bad.code, 127, '未登记命令应退出 127');
    assert.ok(bad.stderr.includes('未在内存命令集登记'), '未登记命令应指明命令名');
    const pipe = await run(['run', 'pipe']);
    assert.equal(pipe.code, 1, 'shell 操作符脚本应退出 1');
    assert.ok(pipe.stderr.includes('未实现的 shell 语法'), 'shell 操作符应明确报错');
  } finally { done(); liteFs.unlinkSync(helloFixture); }
});

/** 场景：npm run 同步面要求嵌套命令提供同步实现；用户级命令可同步执行，异步专用命令明确
 * 报 127；信号转发给嵌套命令并由其结算退出码。 */
test('npm run：同步面限制与信号转发', async function test_npm_run_同步面限制与信号转发() {
  const done = f_setup();
  const slowFixture = f_writeFixture("process.stdout.write('ready');\nprocess.on('SIGTERM', () => { process.stdout.write('term'); process.exit(3); });\n");
  try {
    // 输入：用户级同步命令 + 仅异步的 node 真实夹具脚本（SIGTERM 自结算）。
    liteFs.mkdirSync('/proj', { recursive: true });
    liteFs.writeFileSync('/proj/package.json', JSON.stringify({
      name: 'demo', version: '1.0.0',
      scripts: { sync: 'mocksync --flag', nodeonly: `node ${slowFixture}`, slow: `node ${slowFixture}`, asynccmd: 'asyncmd' },
    }));
    mgr.t_defineUserCommand('mocksync', {
      i_runSync: argv => ({ status: 0, stdout: `sync-ok ${argv.join(',')}\n`, stderr: '' }),
    });
    mgr.t_defineUserCommand('asyncmd', {
      i_run(argv, ctx, child) { child.stdout.write('async\n'); child.emit('exit', 0, null); child.emit('close', 0, null); },
    });
    // 预期 1：同步面执行提供同步实现的命令，banner 与输出聚合。
    const sync = liteChildProcess.spawnSync('npm', ['run', 'sync'], { cwd: '/proj', encoding: 'utf8' });
    assert.equal(sync.status, 0, '同步命令经 npm run 应退出 0');
    assert.ok(sync.stdout.includes('> demo@1.0.0 sync\n> mocksync --flag\n\n'), '同步面应保留 banner');
    assert.ok(sync.stdout.includes('sync-ok --flag'), '同步面应聚合嵌套输出');
    // 预期 2：node 的同步限制按其自身消息透传（status 1）；完全无同步实现的命令报 127。
    const nodeOnly = liteChildProcess.spawnSync('npm', ['run', 'nodeonly'], { cwd: '/proj', encoding: 'utf8' });
    assert.equal(nodeOnly.status, 1, 'node 同步限制应透传其退出码');
    assert.ok(nodeOnly.stderr.includes('同步执行未实现'), 'node 同步限制消息应透传');
    const asyncOnly = liteChildProcess.spawnSync('npm', ['run', 'asynccmd'], { cwd: '/proj', encoding: 'utf8' });
    assert.equal(asyncOnly.status, 127, '无同步实现的命令应报 127');
    assert.ok(asyncOnly.stderr.includes('无法同步执行'), '同步面应说明无法同步执行');
    // 预期 3：npm 子进程的 SIGTERM 转发给嵌套命令，退出码由脚本结算。
    const child = liteChildProcess.spawn('npm', ['run', 'slow'], { cwd: '/proj', encoding: 'utf8' });
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    await new Promise(resolve => child.stdout.on('data', function ready(chunk) {
      if (String(stdout).includes('ready')) { child.stdout.off('data', ready); resolve(); }
    }));
    child.kill('SIGTERM');
    const closed = await liteChildProcess.waitForClose(child);
    assert.equal(closed.code, 3, 'SIGTERM 应转发嵌套命令并按脚本退出码结算');
    assert.ok(stdout.includes('term'), '信号处理输出应透传');
  } finally { done(); liteFs.unlinkSync(slowFixture); }
});

/** 场景：项目 install 和 ci 接受发布流程的选项，并验证准备好的依赖。 */
test('npm 项目安装接受 --no-audit 与 --no-fund', function test_npm_项目安装选项() {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  const cleanup = f_setup();
  try {
    liteFs.mkdirSync('/pkg/node_modules/demo', { recursive: true });
    liteFs.writeFileSync('/pkg/package.json', JSON.stringify({ devDependencies: { demo: '1.0.0' } }));
    liteFs.writeFileSync('/pkg/node_modules/demo/package.json', '{"name":"demo","version":"1.0.0"}');
    const run = command => liteChildProcess.spawnSync('npm', [command, '--no-audit', '--no-fund'], { cwd: '/pkg', encoding: 'utf8' });
    const noLock = run('ci');
    assert.equal(noLock.status, 1, 'npm ci 缺锁文件时应失败');
    assert.match(noLock.stderr, /需要 package-lock.json/, '应提示缺少锁文件');
    liteFs.writeFileSync('/pkg/package-lock.json', '{"lockfileVersion":3,"packages":{}}');
    for (const command of ['install', 'ci']) {
      const result = run(command);
      assert.equal(result.status, 0, `已准备依赖时 ${command} 应成功：${result.stderr}`);
      assert.equal(liteFs.readFileSync('/pkg/node_modules/demo/package.json', 'utf8'),
        '{"name":"demo","version":"1.0.0"}', '模拟安装应保留已准备的依赖');
    }
    liteFs.unlinkSync('/pkg/node_modules/demo/package.json');
    for (const command of ['install', 'ci']) {
      const result = run(command);
      assert.equal(result.status, 1, `缺开发依赖时 ${command} 应失败`);
      assert.match(result.stderr, /依赖未准备：demo/, '应指出缺少的依赖');
    }
  } finally { cleanup(); }
});
