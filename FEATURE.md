# litenvi-node 功能详解

本文按模块说明 litenvi-node 的使用方式：每个模块依次给出**接口**、**使用说明**、**可执行示例**和**行为规格与边界**。行为规格的真源是各模块头注释，本文与它保持一致。概览见 [README.md](README.md)，开发约定见 [AGENTS.md](AGENTS.md)，按任务组织的入门教程见 [GUIDE.md](GUIDE.md)。

> **示例约定**：除标注「需真实浏览器」的示例外，每个 `js` 代码块都可整块复制到文件里用 `node <文件>` 直接执行（仓库自身有 `exports` 自引用；业务项目经 npm 安装后同样可执行）。块内对本库的导入只用包自引用 specifier（`'litenvi-node/…'`），访问真实磁盘也经 `lite-fs`（未 mock 时透传），不直接加载 `node:fs` 等原生环境模块；每个示例自带归位（`try/finally` + `t_unmock`）。

## 目录

- [通用约定](#通用约定)
- [lite-fs](#lite-fs) — 内存文件系统
- [lite-os](#lite-os) — 路径锚点与只读标识
- [lite-process](#lite-process) — 进程环境
- [lite-process-exit-error](#lite-process-exit-error) — 退出异常类型
- [lite-child_process](#lite-child_process) — 内存命令执行
- [lite-cmd-mgr](#lite-cmd-mgr) — 命令内核
- [lite-cmd-node](#lite-cmd-node) — node / npm 命令集（含[本地 npm 安装与卸载](#本地-npm-安装与卸载)）
- [lite-cmd-os](#lite-cmd-os) — os 命令集
- [lite-cmd-git](#lite-cmd-git) — Git 命令集
- [lite-http](#lite-http) — HTTP 客户端
- [lite-server](#lite-server) — HTTP 服务端
- [lite-timer](#lite-timer) — 虚拟时钟
- [lite-browser](#lite-browser) — 浏览器承载（含页面端门面驱动）
- [lite-browser-timer](#lite-browser-timer) — 页面超时信号与周期定时
- [lite-browser-clipboard](#lite-browser-clipboard) — 页面剪贴板门面
- [lite-browser-events](#lite-browser-events) — 页面事件观察
- [lite-ai-agent](#lite-ai-agent) — AI Agent 宿主钩子管线
- [完整用例模板](#完整用例模板)
- [方法隔离与接口清单](#方法隔离与接口清单)

## 通用约定

### 核心模型

业务代码统一 import `litenvi-node/lite-*.mjs`（代替 `node:fs`、`node:child_process`、`node:http`、`process` 等）。**未 mock 时逐字透传原生实现，生产行为不变**；测试里 `t_mock()` 打开内存世界（内存文件系统、内存命令分派、虚拟服务、虚拟时钟），`t_unmock()` 回到真实。被切换的只有环境边界，业务逻辑与路由跑的始终是完整生产源码。

旧的 `environment.mjs`、VM/原生 worker 装配、快照与旧浏览器适配入口已退役，调用方直接使用 lite 门面。

### 世界装配

典型装配是「真实源码 + 内存数据」：被测源码是真实磁盘上的文件，运行数据留在内存世界。

1. **起手复位**：每个用例先对待用的门面 `t_unmock()`，防止上一轮遗留。
2. **建卷**：`liteFs.t_mock({ exclude: [...] })` 把源码、静态资源、代码 mtime 探测等系统本体所在目录登记为 `exclude`，其余路径全部落内存卷。
3. **打开命令边界**：`liteChildProcess.t_mock()` 之后，按需显式安装命令集——`lite-cmd-node`、`lite-cmd-os`、`lite-cmd-git` 各自的 `t_install()`。
4. **归位**：在 `try/finally` 里对每个 mock 过的门面 `t_unmock()`。

完整写法见文末的[完整用例模板](#完整用例模板)。

### 四条铁律

1. **`t_` 前缀只属于测试代码**。`t_mock/t_unmock/t_inject` 等测试专用接口只能出现在测试与测试夹具里，生产代码不得导入、读取或调用。方法前缀速记：无前缀 = 公共接口（生产与测试都可用）；`t_` = 仅测试；`i_` = 仅包内协作；`f_` = 文件私有。
2. **每个用例归位所有 mock 过的门面**。门面状态是模块级单例，漏归位会泄漏到后续用例。
3. **单例经同一 specifier 导入才共享**。`'litenvi-node/lite-fs.mjs'` 与相对路径导入是两个实例；动态 `import()` 的 specifier 也必须一致。
4. **命令集必须显式 `t_install()`**。仅导入 `lite-cmd-node` / `lite-cmd-os` / `lite-cmd-git` 不会登记命令，未安装时执行返回 `ENOENT`。

### 不经本库模拟的面

- **原生 `fs` 不会被自动替换**。虚拟 Node 不包装原生 `node:fs` 方法，也不改写其 ESM 具名导出：脚本想访问内存卷必须显式 import `lite-fs`，原生 `fs` 调用保持原生行为。`liteFs.t_mock()` 的契约是切换显式门面，不代表 Node 模块加载器和任意原生 API 都已被替换。第三方业务能力通过消费项目自己的代理控制，不能依赖虚拟 Node 自动隔离任意文件访问。
- **ESLint 规则与配置直接使用官方 API 测试**。单条规则使用 `RuleTester`，配置工厂的实际效果使用 `Linter.verify()` 或 `ESLint.lintText()`，需要验证真实配置加载与命令行行为时运行真实 ESLint。规则需要扫描项目数据时，继续显式使用 lite-fs 准备内存文件；无需模拟 ESLint 命令或生成临时配置模块。仓库自身的 `npm run lint` 仍使用真实 ESLint 开发依赖。
- **内存子进程只执行已登记的命令**，不会把未登记命令自动转交给宿主。

## lite-fs

`litenvi-node/lite-fs.mjs` 是 `node:fs` 的可切换门面。默认（未 mock）全量转发真实 `node:fs`，生产行为不变；`t_mock()` 后按作用域分流——排除目录内的路径走真实磁盘，其余路径全部落内存卷。

### 接口

| 接口 | 说明 |
|---|---|
| 原生 `fs` 同名方法 | `liteFs.readFileSync` 等。未 mock 时透传；mock 后按路径作用域分派到内存实现或真实 fs |
| `t_mock({ exclude: [...] })` | 进入内存世界。`exclude` 须为非空数组，声明保留真实访问的目录；重复调用幂等，复用当前卷 |
| `t_unmock()` | 移除内存实现。卷与注入规则随实例丢弃，`markPersistent` 登记的持久根子树除外 |
| `t_inject({ op?, path?, code?, error?, wait? })` | 对内存卷操作注入错误或挂起异步读写，返回移除函数。须先 `t_mock()`。 |
| `t_isPassthrough(path)` | 查询路径是否位于真实透传域。不检查文件存在性，也不改变文件访问方式 |
| `t_stageStdin(data)` / `t_releaseStdin()` | 装配 / 复位 fd 0 暂存，供 stdin 协议类用例的同步读面 |
| `isMocked()` | 公开的状态查询：当前是否处于内存世界 |
| `markPersistent(dir)` | 公开的持久目录配置：登记跨卷复位存活的持久根。一般由库内部使用（如命令系统卷 `/mock-cmd`） |

### 使用说明

- **黑名单制作用域**：`exclude` 声明保留真实访问的源码或静态资源目录，目录本身及其子路径透传真实磁盘，其余路径全部落内存卷——测试世界的越界写不可能穿透真实磁盘。`t_mock()` 不传或传空 `exclude` 直接报错。
- **作用域按首个路径参数判定**：`readFileSync` 的 encoding、flags 等字符串载荷不参与判定；`rename` 等多路径操作按首个路径定作用域。例外是 `symlinkSync`（按链接创建位置）与 `copyFileSync`（见下文）。`file:` URL 对象形态的路径参数统一归一为真实路径字符串。
- **慢读写**：用 `t_inject({ op: 'readFile', path, wait: gate.promise })` 挂起匹配的异步读取，`writeFile` 同理。回调接口和 `liteFs.promises` 使用同一个操作名。单独传 `wait` 时，放行后才执行读写。搭配 `code` 或 `error` 时，放行后直接报错。闸门拒绝时传播拒绝原因。卸载内存卷会以 `ABORT_ERR` 取消仍在等待的调用。移除规则只影响后续调用。
- **作用范围**：`op` 省略时不限方法，`path` 按绝对路径精确匹配。仅含 `wait` 的规则对同步操作无效，搭配错误时同步操作立即报错。内存异步读写支持路径、编码和取消信号，读取使用默认 `r`、写入使用默认 `w`。排除目录的异步读写仍走原生文件系统。
- **错误语义对齐原生**：内存卷带真实 fs 错误码（`ENOENT/EEXIST/EISDIR/ENOTDIR/ENOTEMPTY/EBADF`）。
- **未实现的操作面明确报错**：卷内触到未实现的 fs 面会抛出说明性错误，不静默落真实磁盘。
- **持久根**：`markPersistent` 登记的目录在 `t_unmock` 时快照、下次 `t_mock` 建卷后恢复，其余内容清零。lite-fs 不认识任何具体根，命令系统卷由 `lite-cmd-mgr` 自行登记。
- **fd 0 暂存**：虚拟命令运行期 `readFileSync(0)` / `readSync(0)` 同步返回 `spawn` 的输入快照，写侧报 `EBADF`。`spawn` 的 `input` 会在运行期自动暂存，一般无需手工装配；`t_stageStdin` / `t_releaseStdin` 供用例直接装配输入或收尾复位。暂存按虚拟命令隔离：并发的多条命令各读到自己的输入，一条命令结束只释放自己的记录，不影响其他在途命令；测试协作面装配仍走全局 0 号槽位，既有行为不变。
- **标准描述符边界（防挂死）**：mock 生效期未登记的 fd 0 / 1 / 2 一律报 `EBADF`（同步面与 `promises` / callback 异步 `readFile` / `writeFile` 同口径），不再透传真实标准流——并发场景下丢暂存的 `readFileSync(0)` 若透传真实 stdin 会同步阻塞永不返回，整个测试进程挂死。其余未登记的整数 fd（如 mock 之前经真实 fs 打开、mock 后仍在使用的描述符）保持透传，真实文件读写照旧；未 mock 时全量透传，行为完全不变。

### 示例

基础读写、作用域自省与错误注入：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';

// 演示文件所在的真实目录：列入 exclude 后留在真实磁盘
const here = path.dirname(fileURLToPath(import.meta.url));

// 起手先复位（门面状态是进程级单例），再用非空 exclude 声明保留真实访问的目录
liteFs.t_unmock();
liteFs.t_mock({ exclude: [here] });
try {
  assert.equal(liteFs.isMocked(), true, 't_mock 后应处于内存世界');
  assert.equal(liteFs.t_isPassthrough(fileURLToPath(import.meta.url)), true, 'exclude 内的路径透传真实磁盘');
  assert.equal(liteFs.t_isPassthrough('/app/data/config.json'), false, 'exclude 外的路径落内存卷');

  liteFs.mkdirSync('/app/data', { recursive: true });
  liteFs.writeFileSync('/app/data/config.json', JSON.stringify({ env: 'test' }));

  // 业务代码照常用 fs 语义读写，错误码与真实 fs 一致
  const config = JSON.parse(liteFs.readFileSync('/app/data/config.json', 'utf8'));
  assert.equal(config.env, 'test', '内存卷应原样读回写入内容');
  assert.throws(() => liteFs.readFileSync('/app/missing.txt'), error => error.code === 'ENOENT', '缺失路径应报 ENOENT');
  assert.equal(liteFs.existsSync('/app/missing.txt'), false, 'existsSync 对缺失路径返回 false');

  // 目录遍历：withFileTypes 区分文件与目录
  liteFs.mkdirSync('/app/data/logs');
  liteFs.writeFileSync('/app/data/logs/app.log', 'start');
  const entries = liteFs.readdirSync('/app/data', { withFileTypes: true });
  assert.deepEqual(entries.map(entry => `${entry.name}:${entry.isDirectory() ? 'dir' : 'file'}`).sort(), ['config.json:file', 'logs:dir'], 'readdirSync 应返回带类型的目录项');

  // stat：默认缺失即抛 ENOENT，throwIfNoEntry: false 返回 undefined
  assert.equal(liteFs.statSync('/app/data/config.json').isFile(), true, 'statSync 应返回文件状态');
  assert.throws(() => liteFs.statSync('/app/data/none'), error => error.code === 'ENOENT', '默认缺失路径应抛 ENOENT');
  assert.equal(liteFs.statSync('/app/data/none', { throwIfNoEntry: false }), undefined, 'throwIfNoEntry: false 时缺失返回 undefined');

  // 错误注入：模拟写入失败；t_inject 返回移除函数，用完必须移除
  const remove = liteFs.t_inject({ op: 'writeFileSync', path: '/app/data/config.json', code: 'EACCES' });
  try {
    assert.throws(() => liteFs.writeFileSync('/app/data/config.json', '{}'), error => error.code === 'EACCES', '注入后写入应按 EACCES 失败');
  } finally {
    remove();
  }
  assert.doesNotThrow(() => liteFs.writeFileSync('/app/data/config.json', '{}'), '移除注入后应恢复写入');
} finally {
  liteFs.t_unmock(); // 归位：内存卷与注入规则随实例丢弃
}
console.log('lite-fs 基础示例通过');
```

符号链接、悬空链接与跨域复制：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';

const source = fileURLToPath(import.meta.url); // 本演示文件：真实磁盘上的只读源码
liteFs.t_unmock();
liteFs.t_mock({ exclude: [path.dirname(source)] }); // 所在目录留在真实磁盘
try {
  liteFs.mkdirSync('/app', { recursive: true });
  liteFs.writeFileSync('/app/target.txt', 'memory target');

  // 卷内符号链接：readlink 读出目标字符串，读取与 stat 跟随链接，lstat 保留链接条目
  liteFs.symlinkSync('/app/target.txt', '/app/alias.txt');
  assert.equal(liteFs.readlinkSync('/app/alias.txt'), '/app/target.txt', 'readlinkSync 应返回链接保存的目标');
  assert.equal(liteFs.readFileSync('/app/alias.txt', 'utf8'), 'memory target', '读取应跟随链接');
  assert.equal(liteFs.lstatSync('/app/alias.txt').isSymbolicLink(), true, 'lstatSync 应保留链接条目');
  assert.equal(liteFs.statSync('/app/alias.txt').isFile(), true, 'statSync 应跟随链接');

  // 悬空链接：链接本身可读，跟随它取状态按缺失路径处理
  liteFs.symlinkSync('/app/nowhere.txt', '/app/dangling.txt');
  assert.equal(liteFs.readlinkSync('/app/dangling.txt'), '/app/nowhere.txt', '悬空链接的目标同样可读');
  assert.equal(liteFs.statSync('/app/dangling.txt', { throwIfNoEntry: false }), undefined, '悬空链接应按缺失路径处理');
  assert.throws(() => liteFs.readlinkSync('/app/target.txt'), error => error.code === 'EINVAL', '普通文件不是链接，应报 EINVAL');

  // symlinkSync 按链接创建位置（第二参）判定作用域：内存目录里的链接不会写到真实磁盘
  liteFs.symlinkSync(source, '/app/link-to-source.mjs');
  assert.equal(liteFs.t_isPassthrough('/app/link-to-source.mjs'), false, '链接本身应落内存卷');
  assert.equal(liteFs.readlinkSync('/app/link-to-source.mjs'), source, 'target 只是保存在链接中的字符串');
  // 边界：经该跨域链接读取内容尚不支持
  assert.throws(() => liteFs.readFileSync('/app/link-to-source.mjs'), error => error.code === 'ENOENT', '跨域链接的内容读取受能力边界限制');

  // copyFileSync：从排除目录复制到内存路径时读取真实源、只写内存目标
  liteFs.copyFileSync(source, '/app/source-copy.mjs');
  assert.equal(liteFs.t_isPassthrough('/app/source-copy.mjs'), false, '复制目标应落内存卷');
  assert.equal(liteFs.readFileSync('/app/source-copy.mjs', 'utf8'), liteFs.readFileSync(source, 'utf8'), '复制内容应来自真实源');
  assert.throws(() => liteFs.copyFileSync(source, '/app/source-copy.mjs', liteFs.constants.COPYFILE_EXCL), error => error.code === 'EEXIST', 'COPYFILE_EXCL 应防止覆盖');
} finally {
  liteFs.t_unmock();
}
console.log('符号链接与跨域复制示例通过');
```

### 行为规格与边界

- `statSync` 和 `lstatSync` 支持 `{ throwIfNoEntry: false }`：路径不存在时返回 `undefined`；省略该选项或显式传 `true` 时仍抛 `ENOENT`。此选项不吞掉权限、非目录（`ENOTDIR`）或链接循环（`ELOOP`）错误。`lstatSync` 检查链接本身，因此悬空链接仍返回链接的状态信息；`statSync` 跟随链接，悬空链接按缺失路径处理。
- `statSync` 逐段解析符号链接（跟随链接链，循环 `ELOOP`）；`lstatSync` 保留链接条目且 size 为目标字符串字节长。
- `readlinkSync` 返回链接中保存的目标路径，悬空链接同样可读；普通文件报 `EINVAL`，不存在的条目报 `ENOENT`。编码参数接受字符串或 `{ encoding }`，`buffer` 返回 Buffer。
- `symlinkSync(target, linkPath)` 按链接创建位置 `linkPath` 选择内存或真实文件系统，`target` 只是保存在链接中的字符串。因此可在内存目录里建立指向真实只读源码的链接，不会因源码位于 `exclude` 而把链接写到真实磁盘。**经这类跨域链接用 lite-fs 读取内容按 `ENOENT` 失败**：内存卷不解析指向真实磁盘的目标。需要真实内容时用真实路径访问（列入 `exclude`），或用 `copyFileSync` 复制到卷内。
- `readdirSync(..., { withFileTypes: true })` 返回文件、目录和符号链接类型。
- rename 覆盖既有目标按 rename(2) 口径：文件→目录 `EISDIR`、目录→文件 `ENOTDIR`、目录→非空目录 `ENOTEMPTY`。错误码与 syscall 标签（如 `rm` 缺失的 `lstat`、`utimes` 缺失的 `utime`、`copyfile`）对齐原生。
- `copyFileSync` 从排除目录复制到内存路径时读取真实源、只写入内存目标，可用 `COPYFILE_EXCL` 防止覆盖（卷内复制同样支持 EXCL 与 copyfile 口径错误）。
- `utimesSync` 更新卷内文件的 `mtimeMs`（目录无时间面，记为 no-op；时间参数接受 `Date`、毫秒数或日期字符串）。
- 包内安装命令通过内部作用域查询确认产物不会写进真实排除目录；业务测试通过 `t_isPassthrough` 观测作用域。
- **fd 0 暂存按虚拟命令隔离**（修复：旧实现全局只有一个 0 号槽位，依赖「虚拟命令串行执行」假定——并发时先行命令结束会删掉其他在途命令的暂存，晚到命令读不到输入进而透传真实 stdin 挂死）。生产侧以命令运行令牌为键：`lite-cmd-node` 启动命令时以本次运行对象登记输入、结束时只释放自己的记录；`lite-fs` 经 `i_bindStdinScope` 查询「当前在途命令」（执行上下文由 lite-cmd-node 持有，lite-fs 不依赖 `node:async_hooks`，保持依赖白名单约束）。解析顺序：在途命令自己的暂存 → 测试槽位 → 未登记（`EBADF`）。
- **mock 生效期未登记的标准描述符（0/1/2）按 `EBADF` 拒绝**，不透传真实 stdio：0/1/2 是进程级标准流，mock 世界没有对应物；错误文案与字段和内存实现同口径（`code` / `syscall` / `path`）。其余未登记的整数 fd 保持透传——内存卷不追踪真实打开的描述符，排除目录里的真实文件经 fd 读写照旧（mock 前打开的同样有效）。
- 状态为模块级单例：同进程内经同一 specifier 导入共享同一实例。

## lite-os

`litenvi-node/lite-os.mjs` 是 `node:os` 路径锚点与只读标识的可切换门面：默认原样转发真实 `node:os`，生产行为不变。

### 接口

| 接口 | 说明 |
|---|---|
| 原生 `os` 同名方法与常量 | `liteOs.homedir()`、`liteOs.EOL` 等。未覆盖的键与本机同源 |
| `t_mock({ homedir?, tmpdir?, platform?, arch?, hostname? })` | 按键覆盖；已覆盖时按键合并 |
| `t_unmock()` | 移除覆盖 |

### 使用说明

- 给出的键替换为指定值，未给出的键与本机同源（只读合理缺省）。
- `homedir/tmpdir` 是内存世界的路径锚点——注册表、用户级配置等 `<home>/.…` 路径的落点，覆盖后所有经本门面的路径解析随之落入调用方装配的世界。
- `platform/arch/hostname` 为只读标识，覆盖键仅留给环境敏感用例。
- `EOL` 为静态常量，原样透传，无覆盖面。

### 示例

```js
import assert from 'node:assert/strict';
import liteOs from 'litenvi-node/lite-os.mjs';

// 未 mock 时门面透传真实 node:os：先取真实值留作复位后的对照
const realHomedir = liteOs.homedir();

liteOs.t_unmock();
liteOs.t_mock({ homedir: '/home/alice', tmpdir: '/tmp/sandbox' });
try {
  assert.equal(liteOs.homedir(), '/home/alice', 'homedir 应为覆盖值');
  assert.equal(liteOs.tmpdir(), '/tmp/sandbox', 'tmpdir 应为覆盖值');

  // 按键合并：再次 t_mock 只覆盖给出的键，其余保留
  liteOs.t_mock({ hostname: 'test-host' });
  assert.equal(liteOs.homedir(), '/home/alice', '未给出的键应保留既有覆盖');
  assert.equal(liteOs.hostname(), 'test-host', '新给出的键应生效');

  // 未给出的键与本机同源；EOL 是静态常量，原样透传
  assert.equal(liteOs.platform(), process.platform, '未覆盖的标识应与本机同源');
  assert.equal(liteOs.EOL, process.platform === 'win32' ? '\r\n' : '\n', 'EOL 应原样透传');
} finally {
  liteOs.t_unmock();
}
assert.equal(liteOs.homedir(), realHomedir, '复位后应恢复真实 node:os');
console.log('lite-os 示例通过');
```

### 行为规格与边界

- 状态为模块级单例：同进程内经同一 specifier 导入（含动态 `import`）共享同一实例。
- 本门面只覆盖路径锚点与只读标识，不模拟 CPU、内存等负载信息。

## lite-process

`litenvi-node/lite-process.mjs` 是 `process` 的可切换门面：默认原样转发真实 `process` 对应能力，生产行为不变；`t_mock()` 后进入假世界。

### 接口

| 接口 | 说明 |
|---|---|
| `cwd()` / `chdir(dir)` | 当前目录及其切换 |
| `argv` / `env` / `pid` | 进程标识（属性） |
| `platform` / `version` | 只读标识，与本机同源 |
| `execPath` | 假世界为 node 命令的实现路径，真实世界透传 |
| `exit(code)` / `kill(pid, signal?)` | 退出意图与信号投递 |
| `t_mock({ cwd, argv?, env?, pid? })` | 进入假世界。`cwd` 必填（初始当前目录的绝对路径）；重复调用幂等，保留既有配置 |
| `t_exitCodes()` | 读取已记录的退出意图 |
| `t_unmock()` | 回到真实透传，原生 argv 一并恢复 |

### 使用说明

- `t_mock` 只设置 `cwd` 的值，不建目录、不依赖 lite-fs：目录须在 lite-fs 的世界里存在，`chdir` 才能成功。
- 缺省值：`argv` 取原生 argv；`env` 未显式给出时与真实 `process.env` 单轨同源；`pid` 与宿主同值。
- `chdir` 沿用目录校验（目标须为已存在的目录，相对路径按当前 cwd 解析），落点回写假世界 cwd；失败按 `ENOENT` / `ENOTDIR` 口径抛错。
- `exit` 不终止宿主进程：记录退出码并上抛 `ProcessExitError`，由调用方决定收场，不静默吞掉。
- `chdir/exit/kill` 转调对应命令实现，须由使用方显式安装 `lite-cmd-os`；未安装时抛出说明装配不完整的错误。
- `execPath` 在假世界经命令管理器取 node 命令的 `execPath`；世界未安装 node 命令集时抛错（装配不完整时直接暴露，不回落宿主路径）。
- 命令执行期间 `argv` 优先读取当前执行环境（分派层在调用命令实现时建立，规范化 `argv[0]` 为命令的 `execPath`），不改写父世界，避免并发命令参数串线。
- 本门面没有事件面与故障注入：事件与故障注入归命令模块（`mgr.command(...).t_inject`）。子进程执行由 `lite-child_process` 提供。

### 示例

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import { liteProcess } from 'litenvi-node/lite-process.mjs';
import { ProcessExitError } from 'litenvi-node/lite-process-exit-error.mjs';
import { t_install as t_installOs } from 'litenvi-node/lite-cmd-os.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
liteProcess.t_unmock();
liteFs.t_unmock();
liteFs.t_mock({ exclude: [here] }); // chdir 的目录校验经 lite-fs 进行
t_installOs(); // chdir / exit / kill 转调 os 命令实现，须显式安装
liteProcess.t_mock({ cwd: '/app', argv: ['node', 'cli.mjs', '--fast'], env: { APP_MODE: 'test' }, pid: 4242 });
try {
  assert.equal(liteProcess.cwd(), '/app', 'cwd 应来自假世界');
  assert.deepEqual(liteProcess.argv, ['node', 'cli.mjs', '--fast'], 'argv 应为装配值');
  assert.equal(liteProcess.env.APP_MODE, 'test', 'env 应来自假世界');
  assert.equal(liteProcess.pid, 4242, 'pid 应为装配值');
  assert.equal(liteProcess.platform, process.platform, '未覆盖的只读标识与本机同源');

  // chdir：目标须为已存在的目录，相对路径按当前 cwd 解析（t_mock 只设 cwd 的值，不建目录）
  assert.throws(() => liteProcess.chdir('/app/missing'), error => error.code === 'ENOENT', '切换到不存在的目录应报 ENOENT');
  liteFs.mkdirSync('/app/data', { recursive: true });
  liteProcess.chdir('data');
  assert.equal(liteProcess.cwd(), '/app/data', 'chdir 后 cwd 应更新');

  // exit：不终止宿主进程——记录退出意图并抛出 ProcessExitError，由调用方收场
  assert.throws(() => liteProcess.exit(3), error => error instanceof ProcessExitError && error.exitCode === 3, '假世界 exit 应抛出 ProcessExitError');
  assert.deepEqual(liteProcess.t_exitCodes(), [3], '退出意图应记录在案');
} finally {
  liteProcess.t_unmock(); // 恢复原生 argv
  liteFs.t_unmock();
}
console.log('lite-process 示例通过');
```

### 行为规格与边界

- 识别退出意图的 `ProcessExitError` 由调用方直接从 `litenvi-node/lite-process-exit-error.mjs` 导入；`lite-process` 与 `lite-cmd-mgr` 均不转出退出异常。
- 依赖关系：`lite-process → lite-cmd-mgr`（kill/exit/chdir 命令动态查询、node 命令寻址与当前执行 argv 查询，均为 mgr 通用接口，不依赖任何具体命令集）。命令集不依赖本模块：`lite-child_process` 派遣命令实现时把进程面能力以 ctx 传入。
- 状态为模块级单例。

## lite-process-exit-error

`litenvi-node/lite-process-exit-error.mjs` 提供公开的退出异常类型 `ProcessExitError`，携带 `exitCode`，供调用方识别和处理退出意图。

| 接口 | 说明 |
|---|---|
| `ProcessExitError` | `Error` 子类，公开类型，任何调用方都可导入或构造；实例带 `name === 'ProcessExitError'` 与 `exitCode` |

### 使用说明

- 无依赖，不依赖其他门面，使用方直接从本模块导入。命令实现与执行层共用同一个类，`instanceof` 判定不会因实例不同而失效。
- 仅携带退出码，不记录退出、不终止宿主；记录与收场由调用方负责。

### 示例

```js
import assert from 'node:assert/strict';
import { ProcessExitError } from 'litenvi-node/lite-process-exit-error.mjs';

// 公开的异常类型，无依赖；所有调用方直接从本模块导入，命令实现与执行层共用同一个类
const error = new ProcessExitError(2);
assert.ok(error instanceof Error, 'ProcessExitError 应是 Error 的子类');
assert.equal(error.name, 'ProcessExitError', '错误名应可用于识别');
assert.equal(error.exitCode, 2, '退出码应随异常携带');
console.log('lite-process-exit-error 示例通过');
```

## lite-child_process

`litenvi-node/lite-child_process.mjs` 是 `node:child_process` 的 `spawn`、`exec`、`execFile` 及同步版本的可切换门面。默认转发原生 Node；`t_mock()` 后经 `lite-cmd-mgr` 解析并执行内存命令，不启动 OS 子进程。

### 接口

| 接口 | 说明 |
|---|---|
| `spawn(...)` / `spawnSync(...)` | 内存命令的异步 / 同步执行 |
| `exec(...)` / `execSync(...)` | 经内存 `/bin/sh -c` 执行命令字符串 |
| `execFile(...)` / `execFileSync(...)` | 按字面 argv 执行，不经 shell |
| `waitForClose(child)` | 等待子进程 close 并取终态 `{ code, signal }`；真实与内存子进程同口径，spawn 失败按拒绝收场 |
| `t_mock({ timers? })` | 切换到内存命令分派。`timers` 注入仅控制超时的独立时钟（须提供 `setTimeout/clearTimeout`） |
| `t_unmock()` | 回到原生执行；调用记录与在册子进程随实例一并丢弃 |
| `t_calls()` | 调用账本快照：每条为 `{ command, args, options }`，按发生顺序；须先 `t_mock()` |
| `t_reset()` | 只清账本；命令配置、在册子进程与 PID 序列均保留 |

### 使用说明

- **命令必须已登记**：内存子进程只执行已登记的命令，未登记命令按真实 Node 语义返回 `ENOENT`，不会转交宿主执行。命令集须显式安装（见 [lite-cmd-node](#lite-cmd-node)、[lite-cmd-os](#lite-cmd-os)、[lite-cmd-git](#lite-cmd-git)）。
- **调用账本**：`spawn/spawnSync` 调用在边界处入账，先于命令解析——派发失败（命令未装卷、未注册）的调用同样在列。`t_reset()` 只清账本，不移除世界。
- **异步接口返回子进程**：`exec` / `execFile` 支持超时、AbortSignal、maxBuffer 与 `promisify`（`Promise` 上有 `child`，成功值为 `{ stdout, stderr }`）。`spawn` 支持超时。
- **spawn 的输入**：`options.input` 在运行期暂存为 fd 0，脚本内 `liteFs.readFileSync(0, 'utf8')` 同步读取；未给 input 时读到空串。暂存按命令隔离：并发多条命令各读各的输入，先结束命令的释放不影响其他在途命令。
- **execFile** 按字面 argv 执行，默认以 UTF-8 字符串回调 `(error, stdout, stderr)`。
- **同步接口**默认返回 Buffer（指定 `encoding` 返回字符串）。`execFileSync` / `execSync` 在非零退出或启动失败时抛出携带执行结果的错误（`status`、`signal`、`stdout`、`stderr`）；`spawnSync` 不抛出，以 `status` / `signal` / `error` 字段报告，并提供 `output`、`pid`。
- **超时**：`spawn` 支持 `options.timeout`，到期以 `killSignal`（缺省 `SIGTERM`）终止，`exit`/`close` 带信号、不发 `error` 事件，提前退出时撤销定时器（对齐原生）。
- **超时钟**：`t_mock({ timers })` 可注入独立时钟，仅 `setTimeout/clearTimeout` 控制的超时边界使用该时钟，I/O 与进程引用仍使用原生调度。先卸载旧世界再切换；`t_unmock` 清理在途超时后恢复原生。用于验证取消超时与卸载时，不需要用真实毫秒数抢先后顺序。
- **信号**：内存 Node 子进程注册了信号监听器时，`child.kill()` 将信号送入该进程的监听器；没有监听器时按信号终止，`SIGKILL` 始终直接终止。
- **卸载**：卸载世界会同时取消在途命令的超时，之后不再回调或发出迟到的退出事件；取消或卸载后不投递迟到回包与错误。

### 示例

总装：真实入口脚本 + 内存数据，经 `spawn` 在进程内执行：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install as t_installNode } from 'litenvi-node/lite-cmd-node.mjs';

// 真实入口脚本放真实磁盘（本目录），业务数据留在内存卷。
// 未 mock 时门面透传原生实现：下面这次写入落在真实磁盘
const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'collector.demo.mjs');
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.writeFileSync(script, `
  import liteFs from 'litenvi-node/lite-fs.mjs';
  const input = JSON.parse(liteFs.readFileSync(0, 'utf8'));
  liteFs.writeFileSync('/mock/job/output.json', JSON.stringify({ doubled: input.value * 2 }));
  console.log('saved');
`);

// 总装：exclude 登记真实入口目录，其余全部落内存卷；命令集须显式安装
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
t_installNode();
try {
  // 未安装的命令按 ENOENT 失败，不会转交宿主执行
  const git = liteChildProcess.spawnSync('git', ['--version'], { encoding: 'utf8' });
  assert.equal(git.error.code, 'ENOENT', '未安装的命令应报 ENOENT');

  // 异步执行：spawn 的 input 暂存为 fd 0，脚本用 liteFs.readFileSync(0) 同步读取
  liteFs.mkdirSync('/mock/job', { recursive: true });
  const child = liteChildProcess.spawn('node', [script], { input: '{"value":6}' });
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 0, signal: null }, '脚本应正常退出');
  assert.equal(stdout, 'saved\n', '入口应报告 saved');
  assert.deepEqual(JSON.parse(liteFs.readFileSync('/mock/job/output.json', 'utf8')), { doubled: 12 }, '脚本应按内存输入真实计算并落盘');

  // 全部调用统一入账，供测试断言执行轨迹；t_reset 只清账本，不移除世界
  assert.deepEqual(liteChildProcess.t_calls().map(call => call.command), ['git', 'node'], '调用账本应按发生顺序记录命令');
  liteChildProcess.t_reset();
  assert.equal(liteChildProcess.t_calls().length, 0, 't_reset 应清空账本');
  assert.equal(liteChildProcess.spawnSync('node', ['--version']).status, 0, 't_reset 只清账本，不移除内存世界');

  // 同步面：node 仅支持版本探测；未指定 encoding 时同步接口返回 Buffer
  assert.equal(typeof liteChildProcess.spawnSync('node', ['--version']).stdout, 'object', '未指定 encoding 时同步接口返回 Buffer');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock(); // 归位后门面恢复透传，下面的删除作用于真实磁盘
  liteFs.rmSync(script, { force: true });
}
console.log('lite-child_process 基础示例通过');
```

用独立时钟验证超时，不用真实毫秒数抢先后：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import liteTimer from 'litenvi-node/lite-timer.mjs';
import { t_install as t_installNode } from 'litenvi-node/lite-cmd-node.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// 先进入虚拟时钟，再把它注入子进程门面：仅 setTimeout/clearTimeout 控制的超时边界走该时钟
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteTimer.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteTimer.t_mock({ now: 0 });
liteChildProcess.t_mock({ timers: liteTimer });
t_installNode();
try {
  const child = liteChildProcess.spawn('node', ['-e', 'setInterval(() => {}, 1000)'], { timeout: 20 });
  const events = [];
  child.on('exit', (code, signal) => events.push(signal));
  child.on('error', error => events.push(error.code));
  const closed = liteChildProcess.waitForClose(child);

  // 真实时间流逝不会触发超时；只有推进虚拟时钟到位才终止
  await liteTimer.t_advanceMs(19);
  assert.deepEqual(events, [], '未推进到超时阈值不得终止');
  await liteTimer.t_advanceMs(1);
  assert.deepEqual(events, ['SIGTERM'], '到期应按 killSignal（缺省 SIGTERM）终止，不发 error 事件');
  assert.deepEqual(await closed, { code: null, signal: 'SIGTERM' }, 'close 应带信号收场');

  // 提前退出的命令会撤销超时定时器：之后再推进时钟也不会有迟到事件
  const quick = liteChildProcess.spawn('node', ['-e', 'process.stdout.write("ok")'], { timeout: 20 });
  assert.deepEqual(await liteChildProcess.waitForClose(quick), { code: 0, signal: null }, '正常退出不受超时影响');
  await liteTimer.t_advanceMs(1000);
  assert.deepEqual(events, ['SIGTERM'], '已退出的命令不得再产生超时事件');
} finally {
  liteChildProcess.t_unmock(); // 卸载时清理在途超时，再恢复原生时钟
  liteTimer.t_unmock();
  liteFs.t_unmock();
}
console.log('子进程超时示例通过');
```

### 行为规格与边界

- **exec 的内存 shell**：`exec` 使用内存 `/bin/sh -c`，解析复用 `shell-quote@1.12.0`（MIT）。当前支持普通引号、初始环境变量展开、`;`/`&&`/`||`、缓冲管道、`<`/`>`/`>>`、`1>&2`/`2>&1` 和局部 `cd`。直接传入脚本路径时，支持启动器所需的路径赋值、路径命令替换、符号链接循环和参数转发。其他命令替换、通配符和通用循环明确报错；mock 不启动真实 shell。独立且无重定向的命令在退出前直接转发 stdout/stderr，可供会话轮询；管道中间结果仍缓冲。
- **AbortSignal 与 maxBuffer**：`exec` / `execFile` 的行为对齐原生——信号中止时以 `killSignal` 终止并回调 `AbortError`（`code: 'ABORT_ERR'`，`cause` 为信号的 reason）；输出超过 `maxBuffer`（缺省 1 MiB）时回调 `RangeError`（`code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'`）。
- **`spawn` 尚未实现 `options.signal`**：传入不生效，也不校验（原生 `spawn` 会在信号中止时终止子进程并发出 `AbortError`）。需要取消语义时用 `child.kill()`、`options.timeout`，或改用 `execFile` + `signal`。
- **node 脚本的同步执行限制**：`spawnSync('node', 脚本)` 只支持版本探测，执行脚本一律用 `spawn` + `waitForClose`。`fork/IPC` 尚未提供。
- 命令实现通过 `lite-process` 的内部命令上下文获取进程能力；子进程账本（PID 登记、信号投递）归本门面，命令模块不维护。
- 寻址时将该次 cwd 和显式 env（未提供则继承 `lite-process` 环境）传给命令管理器；`npm install -g` 生成的 bin 支持 PATH 裸名、绝对路径和带斜线的相对路径，未登记或卸载后的入口仍按 `ENOENT` 失败。

## lite-cmd-mgr

`litenvi-node/lite-cmd-mgr.mjs` 是命令模拟内核：维护「完整路径 → 实现」注册表，在 lite-fs 内存卷内维护 `/mock-cmd` 系统卷，负责 PATH 解析与统一的故障注入。它没有 mock/unmock 开关——世界开闭由各门面自理（lite-fs 管卷、lite-child_process 管 spawn 边界、lite-process 管进程环境面）。

### 接口

| 接口 | 说明 |
|---|---|
| `command(nameOrPath)` | 配置与转调寻址：返回命令句柄，未登记返回 `null`。不要求命令文件已装，`t_onRun` / `t_inject` 可在内存世界建立前配置 |
| 命令句柄 `.path` / `.execPath` | 命令的登记路径与可执行路径 |
| 命令句柄 `.t_onRun(handler)` | 行为钩子，同时拦截同步和异步执行；`t_onRun(null)` 移除 |
| 命令句柄 `.t_inject(fault)` | 故障注入或检查点注入，返回移除函数 |
| 命令句柄 `.t_impl()` | 返回命令实现对象，供用例核对实现面契约 |
| `t_defineUserCommand(name, impl)` | 登记用户级临时命令；须先 `liteFs.t_mock()` |
| `t_defined()` | 注册表自省：已定义命令的完整路径清单（有序） |

### 使用说明

- **命令集分层**：mgr 不自动加载任何命令集。node/npm、os、git 命令一律由测试显式调用所属模块的 `t_install()` 安装，导入不登记。需要哪些系统命令由世界装配方（测试用例）显式决定。
- **系统卷**：`/mock-cmd` 在导入时即登记为 lite-fs 的持久根，跨卷复位存活——测试世界 `t_unmock` + `t_mock` 重建用户数据时，命令文件无须重装。
- **寻址**（对齐真实 exec 语义）：裸名按 PATH 顺序搜 `/mock-cmd/usr/local/bin` → `/mock-cmd/usr/bin` → `/mock-cmd/bin`；用户级命令所在的 `/mock/bin` 排在系统命令之前，可遮蔽同名系统命令。绝对路径按前缀映射到 `/mock-cmd` 命名空间（`/usr/bin/open` → `/mock-cmd/usr/bin/open`）。
- **用户级临时命令**：`t_defineUserCommand(name, impl)` 把命令落在 `/mock/bin`（卷内普通路径，非持久根），卷复位即清。
- **命令实现协议**：`impl = { i_run(argv, ctx, child)?, i_runSync(argv, ctx)? }`。`i_run` 服务异步 spawn（向 `child` 写输出并发出 `exit` / `close` 事件），`i_runSync` 服务 spawnSync（返回 `{ status, stdout?, stderr? }`）。`ctx` 由 lite-child_process 派遣时传入，提供 `cwd()` 等进程面能力。
- **钩子 `t_onRun((call, runBuiltin) => result)`**：`call` 包含 `argv` 与 `options`。返回 `{ status, stdout, stderr, signal? }` 替换命令结果，返回 `undefined` 回落内置实现。异步入口允许钩子返回 Promise，可用显式闸门控制完成时机；同步入口遇到 Promise 明确失败。`runBuiltin()` 惰性且同次执行只运行一次：同步实现返回结果对象，异步实现返回聚合输出的 Promise。只有存在钩子时才聚合异步内置输出，无钩子时保留流式执行。
- **钩子的清理**：句柄配置不随内存世界复位而消失，用完须 `t_onRun(null)`。
- **故障注入 `t_inject(fault)`**，`fault = { exit?, stderr?, wait?, once?, subcommand? }`：
  - `exit` 须为 ≥1 整数（不允许成功回包替换），或 `wait` 为 Promise 闸门（命中后挂起、放行再回失败包；同步面无法阻塞事件循环，直接回包）。
  - 失败包为 `{ status: exit, stdout: '', stderr }`。
  - 规则按注入顺序选取首个匹配项；`once` 仅在命中时消费。
  - `subcommand` 匹配仅支持 git（见 [lite-cmd-git](#lite-cmd-git)）。
  - 故障优先于钩子和内置执行。
  - 返回的函数解除故障，用完必须调用。
- **检查点注入**：`{ checkpoint, onHit }`，与故障配置互斥，不写在同一次 `t_inject` 中。用法见 [lite-cmd-git](#lite-cmd-git)。
- **同步钩子不能返回 Promise**：误返回时立即报告 TypeError；后续 Promise 若拒绝，会记录原始错误，避免静默丢弃。

### 示例

钩子替换、故障注入与包裹异步执行：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import mgr from 'litenvi-node/lite-cmd-mgr.mjs';
import { t_install as t_installNode } from 'litenvi-node/lite-cmd-node.mjs';

// 演示文件所在的真实目录：列入 exclude 后留在真实磁盘
const here = path.dirname(fileURLToPath(import.meta.url));

t_installNode(); // 命令集须显式安装；句柄可在内存世界建立前取得并配置
const node = mgr.command('node');
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
try {
  // 整体替换：钩子直接回结果、不调 runBuiltin，内置实现零执行。
  // 这只验证消费命令输出的业务行为，不代表真的运行了测试或测得覆盖率
  node.t_onRun(call => (call.argv.includes('--test')
    ? { status: 1, stdout: 'TAP version 13\n# fail 1\n', stderr: '' }
    : undefined)); // 返回 undefined：回落内置实现
  const tap = liteChildProcess.spawnSync('node', ['--test', 'a.test.mjs'], { encoding: 'utf8' });
  assert.deepEqual({ status: tap.status, stdout: tap.stdout }, { status: 1, stdout: 'TAP version 13\n# fail 1\n' }, '钩子应替换命令结果');
  assert.equal(liteChildProcess.spawnSync('node', ['--version'], { encoding: 'utf8' }).stdout, `${process.version}\n`, '未命中的调用应回落内置实现');

  // 故障注入先于钩子：exit 须为 ≥1 整数，stderr 随失败包返回；返回移除函数
  const remove = node.t_inject({ exit: 127, stderr: 'node: command not found\n' });
  const failed = liteChildProcess.spawnSync('node', ['--version'], { encoding: 'utf8' });
  assert.deepEqual({ status: failed.status, stdout: failed.stdout, stderr: failed.stderr }, { status: 127, stdout: '', stderr: 'node: command not found\n' }, '故障应先于钩子命中');
  remove();

  // 包裹异步执行：钩子可返回 Promise；runBuiltin() 同次只执行一次，返回聚合输出
  let ran = 0;
  node.t_onRun(async (call, runBuiltin) => {
    ran += 1;
    const result = await runBuiltin(); // { status, signal, stdout: Buffer, stderr: Buffer }
    return { ...result, stdout: `<<${result.stdout.toString().trim()}>>\n` };
  });
  const child = liteChildProcess.spawn('node', ['--version']);
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 0, signal: null }, '包裹不应改变退出结果');
  assert.equal(stdout, `<<${process.version}>>\n`, '钩子应能改写内置输出');
  assert.equal(ran, 1, '钩子每次执行只运行一次');
} finally {
  node.t_onRun(null); // 移除钩子：句柄配置不随内存世界复位而消失
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
console.log('命令句柄钩子与故障注入示例通过');
```

上面的钩子只验证业务如何消费 `node --test` 的输出，不代表实际执行了 Node 测试或测得覆盖率；命令自身的执行能力由库的独立测试验证。需要真实运行测试时用内置的 `node --test` 运行器（见 [lite-cmd-node](#lite-cmd-node)）。

用户级临时命令：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import mgr from 'litenvi-node/lite-cmd-mgr.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
try {
  // 用户级临时命令：落 /mock/bin（PATH 序在系统命令之前，可遮蔽系统命令），卷复位即清
  mgr.t_defineUserCommand('backup', {
    // 同步面：服务 spawnSync / execFileSync，直接返回结果对象
    i_runSync(argv) {
      const [target] = argv;
      liteFs.writeFileSync(`${target}.bak`, liteFs.readFileSync(target));
      return { status: 0, stdout: `backed up ${target}\n`, stderr: '' };
    },
    // 异步面：服务 spawn / execFile，向 child 写输出并发出 exit / close 事件
    async i_run(argv, ctx, child) {
      const { status, stdout, stderr } = this.i_runSync(argv, ctx);
      child.stdout.write(Buffer.from(stdout));
      if (stderr) child.stderr.write(Buffer.from(stderr));
      child.emit('exit', status, null);
      child.emit('close', status, null);
    },
  });

  liteFs.mkdirSync('/app', { recursive: true });
  liteFs.writeFileSync('/app/data.txt', 'payload');
  assert.equal(liteChildProcess.spawnSync('backup', ['/app/data.txt'], { encoding: 'utf8' }).stdout, 'backed up /app/data.txt\n', '同步入口应执行用户命令');
  assert.equal(liteFs.readFileSync('/app/data.txt.bak', 'utf8'), 'payload', '命令应经 lite-fs 写入内存卷');

  const child = liteChildProcess.spawn('backup', ['/app/data.txt']);
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 0, signal: null }, '异步入口应正常退出');
  assert.equal(stdout, 'backed up /app/data.txt\n', '异步入口应输出命令结果');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock(); // 卷复位：/mock/bin/backup 随之清除
}
console.log('用户级临时命令示例通过');
```

### 行为规格与边界

- mgr 只维护注册表与系统卷，不在命令模块维护子进程账本；异步等待与分派由 lite-child_process 统一处理。
- `command()` 与执行寻址使用相同的名字映射，但执行寻址要求命令文件已在卷内安装。lite-process 的 `chdir/exit/kill` 转调与 `command()` 同口径。
- 状态为模块级单例：同进程内经同一 specifier 导入共享同一实例。
- 本地安装入口（`npm install -g` 生成的 bin）不进入持久系统卷：卷复位、入口链接被删除或被替换后，旧登记与钩子自动失效，不能借同路径文件复活旧实现。

## lite-cmd-node

`litenvi-node/lite-cmd-node.mjs` 提供 node / npm 命令定义，执行入口统一经 `lite-child_process`。导入不登记命令。

### 接口

| 接口 | 说明 |
|---|---|
| `t_install()` | 显式安装 node / npm 系统命令。重复调用幂等，保留已配置的钩子和故障规则 |
| `t_commands()` | 命令登记表本体，供用例核对实现面契约 |

### 使用说明

- **安装时机**：`t_install()` 可在建立内存卷之前或之后调用——卷尚未建立时先登记，执行命令时由管理器安装命令文件；系统卷已存在时立即补齐命令文件。
- **虚拟 Node 脚本**：脚本经普通 import 在宿主内执行，不启动真实子进程，也不使用 VM 模块加载器。`process`、`console`、定时器及服务调用被路由到当前虚拟命令，输出、argv、env、退出码都是子进程口径。
- **脚本访问内存卷须显式用 lite-fs**：自研脚本显式 import `litenvi-node/lite-fs.mjs`；原生 `fs` 调用保持原生行为。
- **入口须是真实文件**：入口存在性检查经 lite-fs，真实入口及其代码资源须由调用方在 `exclude` 中明确登记，运行数据继续留内存。纯内存源码不能由原生模块加载器执行。
- **stdin**：`spawn` 输入运行期暂存为 fd 0，脚本内 `liteFs.readFileSync(0)` 同步可读。暂存以本次运行令牌隔离（`i_bindStdinScope` 提供在途命令查询）：并发的多条虚拟命令各读各的输入，命令结束只释放自己的暂存。
- **重复执行**：入口 URL 带运行序号以重新执行入口，依赖保持原生 import 缓存与共享全局语义。
- **同步面限制**：`node` 的同步执行仅支持版本探测（`--version` / `-v`）；执行脚本或 `-e` 代码请用 `spawn` / `execFile`。
- **内置 `node --test` 运行器**：`node --test <文件…>` 在独立 Worker 中调用原生 `node:test`（`isolation: 'none'`），输出真实 TAP 与实际 V8 覆盖率，失败退出 1，每次运行独立模块缓存，不启动 OS 子进程；终止或取消同步回收 Worker。支持 `--test-name-pattern <表达式>`／`--test-name-pattern=<表达式>`、`--experimental-test-coverage` 及覆盖率范围旗标 `--test-coverage-include`／`--test-coverage-exclude`（空格与等号取值均可、可重复，语义与原生命令一致——显式 include 会覆盖 node_modules 默认排除），以及 `--` 后的字面文件路径。还支持报告器参数 `--test-reporter`／`--test-reporter-destination`（两者均可重复，按出现顺序一一对应；空格与等号取值均可）：报告器是内置的 `tap`、`spec`，或一个自定义报告器文件路径（`./rep.mjs`、绝对路径；须是真实磁盘上的文件，找不到时报 `ERR_MODULE_NOT_FOUND`，只存在于内存卷的报告器不会被加载）；目标是 `stdout`、`stderr` 或文件路径（相对虚拟工作目录解析）。同一份测试事件流分发给每个报告器，测试只执行一遍；覆盖率报告由内置报告器各自渲染，自定义报告器会额外收到覆盖率事件。报告文件的落点遵守 lite-fs：目标在 exclude 内是真实磁盘文件，否则只写进内存卷，不穿透到真实磁盘；目标文件先清空旧内容再写，上级目录不存在时命令以非 0 退出并报 `ENOENT`。报告器与目标个数不等时报与真实 node 相同的错误且不运行测试。失败退出码为 1，不模拟真实 node 的 7、9 等内部退出码。不带报告器参数时仍固定输出 TAP 到 stdout。
- **npm 版本探测**：`npm -v`／`npm --version` 固定返回 `10.9.0`；`npm --versions`／`npm --versions --json` 返回 2026-11-09 本机采集并固化的工具链信息（Node `22.12.0`、V8 `12.4.254.21-node.21` 等；仅工具链字段）。不扫描宿主 PATH，不读取本机 npm 安装信息。
- **npm run**：`npm run <script> [-- args]` 在内存世界执行——自 cwd 逐级向上读最近 `package.json` 的 `scripts[name]`，经 shell-quote 解析为单命令 argv 后经内存分派执行。banner（`> name@version script` 与命令行）记 stdout，嵌套输出与退出码透传，`--` 之后的参数原样追加。同步面要求嵌套命令提供同步实现。

### 示例

真实入口脚本的执行见 [lite-child_process](#lite-child_process)。内置 `node --test` 运行器：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install as t_installNode } from 'litenvi-node/lite-cmd-node.mjs';

// 被执行的测试文件须是真实磁盘上的文件，结束后删除。未 mock 时门面透传原生实现
const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, 'sample.demo.test.mjs');
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.writeFileSync(file, [
  "import { test } from 'node:test';",
  "import assert from 'node:assert/strict';",
  "test('通过', () => { assert.equal(1 + 1, 2); });",
  "test('失败', () => { assert.equal(1 + 1, 3); });",
  '',
].join('\n'));

liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
t_installNode();
try {
  const run = async args => {
    const child = liteChildProcess.spawn('node', ['--test', ...args, file], { cwd: here });
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    const { code } = await liteChildProcess.waitForClose(child);
    return { code, summary: stdout.split('\n').filter(line => /^# (tests|pass|fail) /.test(line)) };
  };

  // 在独立 Worker 中运行原生 node:test：输出真实 TAP，失败退出 1，不启动 OS 子进程
  assert.deepEqual(await run([]), { code: 1, summary: ['# tests 2', '# pass 1', '# fail 1'] }, 'node --test 应产出真实 TAP 与退出码');
  // --test-name-pattern 只运行名称匹配的用例
  assert.deepEqual(await run(['--test-name-pattern=通过']), { code: 0, summary: ['# tests 1', '# pass 1', '# fail 0'] }, '名称筛选应生效');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock(); // 归位后门面恢复透传，下面的删除作用于真实磁盘
  liteFs.rmSync(file, { force: true });
}
console.log('内置 node --test 运行器示例通过');
```

npm 版本探测、`npm run` 与未实现面的报错：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install as t_installNode } from 'litenvi-node/lite-cmd-node.mjs';
import { t_install as t_installOs } from 'litenvi-node/lite-cmd-os.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
try {
  // 导入不登记命令：未安装时执行按 ENOENT 失败，不会转交宿主
  assert.equal(liteChildProcess.spawnSync('npm', ['-v'], { encoding: 'utf8' }).error.code, 'ENOENT', '未安装的命令应报 ENOENT');
  t_installNode(); // 安装 node / npm
  t_installOs(); // npm run 的嵌套命令 echo 由 os 命令集提供

  liteFs.mkdirSync('/proj', { recursive: true });
  liteFs.writeFileSync('/proj/package.json', JSON.stringify({ name: 'demo', version: '1.0.0', scripts: { greet: 'echo hello from npm', absent: 'no-such-command' } }));
  const npm = args => liteChildProcess.spawnSync('npm', args, { cwd: '/proj', encoding: 'utf8' });

  // 版本探测返回固化快照，不扫描宿主 PATH、不读取本机 npm 安装信息
  assert.equal(npm(['-v']).stdout, '10.9.0\n', 'npm -v 应返回固化版本');
  // npm run：自 cwd 逐级向上读最近 package.json 的 scripts[name]，嵌套命令经内存分派执行
  assert.equal(npm(['run', 'greet']).stdout, '> demo@1.0.0 greet\n> echo hello from npm\n\nhello from npm\n', 'npm run 应输出 banner 与嵌套命令结果');
  assert.equal(npm(['run', 'absent']).status, 127, '脚本已声明但命令未登记应报 127');
  assert.match(npm(['run', 'not-declared']).stderr, /Missing script/, '未声明的脚本应明确报错');
  // 未实现的面明确报错，不静默偏差
  assert.match(npm(['test']).stderr, /别名未实现/, 'npm test 别名应明确报错');
  const packed = npm(['pack', '--json']);
  assert.equal(packed.status, 0, 'npm pack 应返回模拟打包结果');
  const [report] = JSON.parse(packed.stdout);
  assert.equal(report.filename, 'demo-1.0.0.tgz', '返回模拟产物文件名');
  const snapshot = JSON.parse(liteFs.readFileSync('/proj/' + report.filename, 'utf8'));
  const manifest = Buffer.from(snapshot.files['package.json'], 'base64').toString('utf8');
  assert.equal(JSON.parse(manifest).version, '1.0.0', '可以检查入包清单内容');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
console.log('node / npm 命令集示例通过');
```

### 行为规格与边界

- **Worker 启动逻辑内置于 `lite-cmd-node.mjs` 的私有方法**，无独立入口文件。
- **测试 Worker 的 lite 模块单例与父世界独立**：测试文件需自行装配自己的数据环境。测试文件只存在于内存卷时不能由原生模块加载器执行；没有显式文件或未知测试选项明确失败，不回放结果、不静默退回普通 import。
- **`npm run` 的未实现面**：pre/post 生命周期钩子、`npm test`／`start` 等别名、`node_modules/.bin` PATH 前缀与 `npm_*` 环境变量注入未实现，调用即明确报错。脚本含操作符／管道／重定向等 shell 语法时明确报错，不回退真实 shell；未登记命令报 127，仅异步的命令（如 node 脚本）按其自身限制或 127 明确失败。
- 未开启 mock 时继续透传真实命令。

### 模拟 npm 仓库

在已装配的内存卷中，可用命令门面发布包快照并查询指定版本。每个内存卷从空仓库开始，测试可以先发布一个样例包来准备仓库状态。不同仓库地址各自维护版本记录，不发送网络请求。

| 命令 | 行为 |
| --- | --- |
| `npm publish <包快照.tgz> [--registry URL] [--json]` | 读取模拟打包得到的产物，以快照内的 `package.json` 确定包名和版本。成功时记录版本并输出包名和版本。同仓库重复提交同一版本报 `EPUBLISHCONFLICT`，私有包报 `EPRIVATE`。 |
| `npm view <包名>@<精确版本> version [--registry URL] [--json]` | 返回指定仓库中已发布的版本。普通输出是一行版本号，JSON 输出是版本字符串。不存在时报 `E404`。 |

- 地址优先使用显式 `--registry`。发布随后读取快照清单中的 `publishConfig.registry`。两条命令都可使用 `npm_config_registry` 或 `NPM_CONFIG_REGISTRY`，默认采用 npm 公共仓库地址作为模拟标识。
- 发布只接受内存卷中的模拟包快照，查询只支持精确版本。凭据、标签、版本范围、生命周期脚本和下载包不在模拟范围内。未开启 mock 时命令继续透传原生 npm。
- 用命令句柄的 `t_inject` 模拟权限或提交前传输失败。也可在 `t_onRun` 中先调用 `runBuiltin()`，再返回超时错误来模拟提交成功但调用方没收到回执。随后查询版本即可区分这两种情况。

### 本地 npm 打包、安装与卸载

先装配 lite-fs 与 lite-child_process 的 mock，并显式调用 `t_install()`，即可通过 `spawn`、`spawnSync`、`execFile` 等门面执行以下命令。安装目录和命令链接只写内存域，源码可以读取 `exclude` 中的真实目录。

| 命令 | 当前行为 |
|---|---|
| `npm pack [本地目录] [--pack-destination 目录] [--json] [--dry-run]` | 默认打包当前目录，输出到当前目录或指定的已存在内存目录。文本输出为文件名，JSON 输出包含包名、版本、文件名和文件清单。`--dry-run` 只预览，兼容同步和异步命令入口。 |
| `npm install --no-audit --no-fund` / `npm ci --no-audit --no-fund` | 验证当前项目已准备的生产、开发和必需 peer 依赖。两个选项均可省略，模拟不会审计或查询资助信息。`ci` 还要求可读取且版本受支持的锁文件。两者均不下载依赖、重建安装树或验证锁文件与清单的一致性。 |
| `npm install -g [本地源码目录] --prefix /prefix` | 默认来源为 cwd；检查已准备的必需依赖，在 `/prefix/lib/node_modules/<包名>` 建立源码链接，按照 bin 对象或字符串生成并登记 `/prefix/bin/<命令名>` |
| `npm uninstall -g <包名> --prefix /prefix` | 删除包链接和仍归该包所有的命令链接，同时注销入口；保留被用户替换的命令及源码，重复卸载成功 |

- **包快照**：模拟产物沿用 `.tgz` 文件名，文件内容是 JSON，含 `format: "lite-npm-pack-v1"`、`name`、`version` 和 `files`。其中 `files` 的键是包内相对路径，值是打包时的 Base64 字节。命令的 JSON 输出是数组，条目中的 `files` 包含每个文件的 `path` 和 `size`。真实压缩归档由原生 npm 处理。
- **打包选文件**：支持根清单的 `files` 路径与 glob，目录包含子文件。没有 `files` 时按根目录的 `.npmignore` 或 `.gitignore` 过滤，前者优先。逐级读取子目录的忽略文件。根清单、README、LICENSE、COPYING 和清单声明的入口会自动收录。跳过 Git 元数据、`node_modules`、npm 配置、根锁文件以及符号链接。
- **打包边界**：支持单个本地包。捆绑依赖、工作区选项和联网打包会明确报错。声明了打包相关生命周期脚本时，须传 `--ignore-scripts`。模拟产物只允许写入内存卷，文件读取或参数验证失败时没有新产物。
- **选项**：全局模式也接受 `--global`；prefix 支持 `--prefix=/prefix` 和子进程环境的 `npm_config_prefix`，缺省 `/usr/local`（仍在内存卷）。仅实现 Unix 目录布局，每次一个包。全局安装/卸载也接受 `--dry-run` 和简化的 `--json` 计数输出。
- **仅接受本地源码目录**：`.tgz`/`.tar.gz` 及其他文件安装直接非零退出，不读取、解包或写入安装树——当前 Node 模块加载器只能读取真实磁盘，无法运行解包到纯内存目录的 ESM 应用。`--install-links` 复制模式因同样的内存加载限制被拒绝；dry-run 也不能把这些未支持能力报告为成功。目录安装不处理 `files`、`.npmignore` 或 `.gitignore`，源码保持原样。
- **依赖须由调用方准备**：安装不会下载、复制、升级或修改依赖。声明生产或 peer 依赖时沿源码目录及其父级 `node_modules` 查找必需包的 `package.json`，找不到时明确报「依赖未准备」，并在写入安装树前结束。仅提供子路径 exports 的包也能识别；缺失的可选依赖及标为 optional 的 peer 不阻止链接安装。这只检查包是否可定位，不验证版本范围、锁文件或完整依赖图；真实运行时由 Node 按源码位置加载依赖。
- **尚未支持**：联网包名安装、依赖下载与版本解析、工作区、捆绑依赖和生命周期执行。包声明有关生命周期时必须显式 `--ignore-scripts`。
- **生成的 bin 已接入 lite-cmd-mgr**：使用 `spawn`、`execFile` 等异步门面，可在其他 cwd 下按 PATH 裸名、绝对路径或带斜线的相对路径执行；PATH 通过子进程 env 或 lite-process 的环境设置。入口转调现有虚拟 Node，完整执行真实源码及其 ESM 导入，保留参数、cwd、环境和数据副作用的既有边界，不启动真实 OS 子进程。支持 `#!/usr/bin/env node`、无附加选项的绝对 Node shebang，以及 `#!/bin/sh`。Shell 启动文件支持路径赋值、pwd / dirname / readlink / 局部 cd 的命令替换、路径 case 分支、符号链接 while、command -v 检查和 exec 参数透传。其他解释器及超出该子集的语法明确失败。
- **同步执行仍受异步 import 限制**，请用异步门面。命令冲突、无效输入、写入错误和未支持能力均非零退出，不回退宿主 npm。
- **登记归当前内存卷所有**：卸载、卷复位、入口链接被删除或替换后失效，不能借同路径文件复活旧实现或钩子。可用 `mgr.command('/prefix/bin/<命令名>')` 获取已安装命令的测试句柄。

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install as t_installNode } from 'litenvi-node/lite-cmd-node.mjs';

// 入口脚本须是真实磁盘上的文件（原生模块加载器才能执行）：写到演示文件旁边，结束后删除。
// 未 mock 时门面透传原生实现，这次写入落在真实磁盘
const source = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(source, 'greeting-cli.mjs');
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.writeFileSync(cli, [
  '#!/usr/bin/env node',
  "import fs from 'litenvi-node/lite-fs.mjs';",
  'const [input, output] = process.argv.slice(2);',
  "const { name } = JSON.parse(fs.readFileSync(input, 'utf8'));",
  "fs.writeFileSync(output, 'hello ' + name + '\\n');",
  "console.log('greeted');",
  '',
].join('\n'));

liteFs.t_mock({ exclude: [cli] }); // 只把入口脚本留在真实磁盘；源码目录的其余路径（含 package.json）落内存卷
liteChildProcess.t_mock();
t_installNode();
try {
  // 包声明写在内存卷：模拟安装读取它，真实磁盘不被改动
  liteFs.mkdirSync(source, { recursive: true });
  liteFs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'greet-demo', version: '1.0.0', bin: { greet: 'greeting-cli.mjs' } }));
  liteFs.mkdirSync('/mock/work', { recursive: true });
  liteFs.writeFileSync('/mock/work/input.json', JSON.stringify({ name: 'litenvi' }));
  const env = { PATH: '/mock/tools/bin' }; // 安装生成的 bin 按 PATH 裸名寻址
  const greet = args => liteChildProcess.spawnSync('greet', args, { cwd: '/mock/work', env, encoding: 'utf8' });
  assert.equal(greet([]).error.code, 'ENOENT', '安装前命令应不可寻址');

  // 安装：在 <prefix>/lib/node_modules/<包名> 建立指向源码目录的链接，并按 bin 字段生成命令入口
  const install = liteChildProcess.spawnSync('npm', ['install', '-g', source, '--prefix', '/mock/tools'], { encoding: 'utf8' });
  assert.equal(install.status, 0, `模拟 npm 安装应成功：${install.stderr}`);
  assert.equal(liteFs.readlinkSync('/mock/tools/lib/node_modules/greet-demo'), source, '包目录应是指向源码的链接');

  // 运行：入口转调虚拟 Node，完整执行真实源码；同步执行受异步 import 限制，须用异步门面
  const child = liteChildProcess.spawn('greet', ['input.json', 'output.txt'], { cwd: '/mock/work', env });
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 0, signal: null }, `安装后的 bin 应实际执行成功：${stderr}`);
  assert.equal(stdout, 'greeted\n', 'bin 应输出程序结果');
  assert.equal(liteFs.readFileSync('/mock/work/output.txt', 'utf8'), 'hello litenvi\n', 'bin 应读取输入并写出业务结果');

  // 卸载：删除包链接与命令入口，业务数据保留
  const uninstall = liteChildProcess.spawnSync('npm', ['uninstall', '-g', 'greet-demo', '--prefix', '/mock/tools'], { encoding: 'utf8' });
  assert.equal(uninstall.status, 0, `本地目录安装应可卸载：${uninstall.stderr}`);
  assert.equal(greet([]).error.code, 'ENOENT', '卸载后命令应失效');
  assert.equal(liteFs.existsSync('/mock/work/output.txt'), true, '卸载不得删除业务运行结果');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock(); // 归位后门面恢复透传，下面的删除作用于真实磁盘
  liteFs.rmSync(cli, { force: true });
}
console.log('本地 npm 安装与卸载示例通过');
```

## lite-cmd-os

`litenvi-node/lite-cmd-os.mjs` 是 OS 命令集：`open/ls/pwd/cwd/kill`、常用文件命令（`mkdir/rm/cp/mv/cat/touch/test`，桥接 lite-fs）与 shell 内建 `cd/exit`，另含供嵌套命令对照的 `echo`。导入不登记命令，测试须显式调用 `t_install()` 安装。

### 接口

| 接口 | 说明 |
|---|---|
| `t_install()` | 显式安装 OS 命令集。重复调用幂等，保留已配置的钩子与故障规则 |
| `t_commands()` | 命令登记表本体，供用例核对实现面契约 |

### 使用说明

- 文件命令桥接 lite-fs，读写当前作用域（mock 即内存卷、未 mock 即真实盘），错误按真实命令行风格 `status 1` + stderr。
- `pwd` / `cwd` 回显当前工作目录（假世界为虚拟 cwd，否则为真实 `process.cwd()`）。
- `cd`（shell 内建）：目标须为已存在的目录，相对路径按当前 cwd 解析；落点回写进程环境面。假世界外（`liteProcess` 未 mock）改不了父进程 cwd，按失败收场。
- `exit`（shell 内建）：同步面记录退出意图并上抛 `ProcessExitError`，由调用方决定收场；异步面按子进程以该码退出收场。
- `open`：Finder 打开等桌面动作，内存世界一律成功（真实副作用本就不在测试断言面）。
- `kill`：向内存子进程发信号。
- 本模块不依赖 `lite-process`：进程面能力经 ctx 传入。`lite-process` 的 `chdir/exit/kill` 转调本命令集对应实现。

### 示例

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install } from 'litenvi-node/lite-cmd-os.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
t_install(); // 导入不登记：未安装时执行按 ENOENT 失败
try {
  // 文件命令桥接 lite-fs：读写的是当前作用域（mock 即内存卷）
  liteFs.mkdirSync('/notes', { recursive: true });
  liteFs.writeFileSync('/notes/a.txt', 'first\n');
  assert.equal(liteChildProcess.spawnSync('ls', ['/notes'], { encoding: 'utf8' }).stdout, 'a.txt\n', 'ls 应列出内存卷目录');
  assert.equal(liteChildProcess.spawnSync('cat', ['/notes/a.txt'], { encoding: 'utf8' }).stdout, 'first\n', 'cat 应读出内存卷文件');

  // exec：内存 /bin/sh -c，支持引号、环境变量展开、; && ||、管道与重定向
  const sh = command => new Promise(resolve => liteChildProcess.exec(command, { cwd: '/notes', encoding: 'utf8' }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr })));
  assert.deepEqual(await sh('echo second >> a.txt && cat a.txt'), { code: 0, stdout: 'first\nsecond\n', stderr: '' }, '内存 shell 应支持追加重定向与 &&');
  assert.equal((await sh('ls *.txt')).code, 2, '未实现的 shell 语法应明确报错');

  // 同步接口非零退出时抛出携带执行结果的错误；成功时返回 stdout
  assert.throws(() => liteChildProcess.execFileSync('test', ['-f', '/notes/missing.txt'], { encoding: 'utf8' }), error => error.status === 1, 'test 条件不成立应以 1 退出并抛错');
  assert.equal(liteChildProcess.execFileSync('test', ['-f', '/notes/a.txt'], { encoding: 'utf8' }), '', '条件成立时应正常返回');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
console.log('os 命令集示例通过');
```

### 行为规格与边界

- 命令安装位置：`open` / `kill` 在 `/mock-cmd/usr/bin`，其余基础命令与内建在 `/mock-cmd/bin`。
- 退出意图类型来自无依赖的 `lite-process-exit-error`，不经命令注册表引用。

## lite-cmd-git

`litenvi-node/lite-cmd-git.mjs` 是 Git 命令集。导入不注册命令；测试须显式调用 `t_install()` 安装 `/mock-cmd/usr/bin/git`。

### 接口

| 接口 | 说明 |
|---|---|
| `t_install()` | 显式安装 Git 命令。重复调用幂等，保留已配置的钩子和故障规则；可在内存卷建立之前或之后调用 |

Git 没有门面对象：执行统一走 `lite-child_process` 的公共入口，钩子与故障经 `mgr.command('git')` 配置。

### 使用说明

- **执行方式与真实 Git 一致**：命令均由 `lite-child_process.spawn/spawnSync` 派遣，调用账本与清理统一归该门面。支持 init/add/commit/status/show/log/branch/diff 等常用子命令。
- **安装时机**：`t_install()` 在内存卷建立前后调用皆可——卷尚未建立时先登记，执行命令时由管理器安装命令文件；系统卷已存在时立即补齐 Git 文件。仅导入模块不会登记 Git，也不会创建 Git 命令文件；未安装时执行返回 `ENOENT`。
- **仓库随卷生命周期**：本模块在 lite-fs 当前作用域维护仓库、提交 DAG、暂存区、引用与工作树，执行命令时不调用系统 Git。状态随 lite-fs 卷生命周期保存或丢弃，不在命令模块中另设运行账本。
- **故障注入可指定子命令**：`mgr.command('git').t_inject({ subcommand: 'add', exit: 128, stderr: 'index.lock', once: true })` 只对指定子命令生效，支持跳过 `-c <配置>`、`-C <目录>`、`--no-optional-locks`、`--no-pager` 和 `--literal-pathspecs` 全局选项。未指定 `subcommand` 时匹配该命令的所有调用。同步与异步执行均遵循此规则，返回的函数解除故障。
- **索引锁**：`add`、`rm`、`commit` 模拟独占索引锁；锁已存在时返回冲突并保留原锁。`status` 采用简化的可选锁模型：默认尝试持锁，锁已被占用时继续读取；`--no-optional-locks` 不尝试持锁。真实 Git 是否执行可选索引刷新取决于仓库状态，这里默认尝试持锁是为了提供可控的竞争场景，不代表真实 Git 每次扫描均会加锁。其他 Git 写命令的锁语义尚未模拟。
- **检查点**：需要在同步扫描期间测试并发写入时，注册同步检查点——回调在扫描尚未完成时执行，可重入内存 Git 命令。检查点只接受同步回调，通过同步重入模拟确定的重叠次序，不创建真实并行进程或模拟操作系统调度。可设置 `once: true`，使规则在首次到达检查点时移除。用完必须调用返回的移除函数，避免影响其他用例。
- **`git rm [-q] [-r] -- <路径>`**：删除已跟踪文件并暂存删除；有未提交修改时拒绝删除，目录须指定 `-r`，其他选项明确报错。`git add` 对工作树和暂存区均无匹配项的路径返回错误；已暂存删除可由 `git commit --only -- <路径>` 收录。提交内容可经 `git show HEAD:<路径>` 等命令核验。

### 示例

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import mgr from 'litenvi-node/lite-cmd-mgr.mjs';
import { t_install } from 'litenvi-node/lite-cmd-git.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
try {
  // 仅导入模块不会登记 Git：未安装时执行返回 ENOENT
  assert.equal(liteChildProcess.spawnSync('git', ['--version'], { encoding: 'utf8' }).error.code, 'ENOENT', '未安装时执行 Git 应报 ENOENT');
  t_install(); // 幂等；在内存卷建立前后调用皆可

  // 走公共子进程入口执行，与真实 Git 的调用方式一致
  const git = (...args) => liteChildProcess.execFileSync('git', args, { cwd: '/repo', encoding: 'utf8' });
  liteFs.mkdirSync('/repo', { recursive: true });
  liteFs.writeFileSync('/repo/README.md', 'hello\n');
  git('init');
  git('add', '.');
  git('commit', '-m', 'init');
  assert.equal(git('status', '--porcelain'), '', '提交后工作树应干净');
  assert.match(git('show', 'HEAD:README.md'), /^hello$/m, '提交内容应可核验');

  // 故障注入：只命中 commit 子命令，once 命中即自毁；返回移除函数
  liteFs.writeFileSync('/repo/NOTES.md', 'note\n');
  git('add', '.');
  const remove = mgr.command('git').t_inject({ subcommand: 'commit', exit: 128, stderr: 'fatal: Unable to create index.lock', once: true });
  try {
    assert.throws(() => git('commit', '-m', 'second'), error => error.status === 128 && error.stderr.includes('index.lock'), '注入后 commit 应按 128 失败并带 stderr');
    assert.equal(git('status', '--porcelain'), 'A  NOTES.md\n', '未命中子命令的其他调用不受影响');
  } finally {
    remove();
  }
  git('commit', '-m', 'second'); // 注入已移除，恢复正常提交

  // git rm：删除已跟踪文件并暂存删除
  assert.equal(git('rm', 'NOTES.md'), "rm 'NOTES.md'\n", 'git rm 应回显被删除的路径');
  assert.equal(liteFs.existsSync('/repo/NOTES.md'), false, 'git rm 应删除工作树文件');
  assert.equal(git('status', '--porcelain'), 'D  NOTES.md\n', '删除应进入暂存区');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
console.log('内存 Git 示例通过');
```

索引锁冲突与检查点：

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import mgr from 'litenvi-node/lite-cmd-mgr.mjs';
import { t_install } from 'litenvi-node/lite-cmd-git.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
t_install();
try {
  const run = args => liteChildProcess.spawnSync('git', args, { cwd: '/repo', encoding: 'utf8' });
  liteFs.mkdirSync('/repo', { recursive: true });
  run(['init']);
  assert.equal(run(['status', '--porcelain']).status, 0, '空仓库的 status 应成功');

  // 索引锁：add / rm / commit 模拟独占索引锁，锁已存在时返回冲突并保留原锁
  liteFs.writeFileSync('/repo/.git/index.lock', '');
  const blocked = run(['add', '.']);
  assert.equal(blocked.status, 128, '锁被占用时 add 应失败');
  assert.match(blocked.stderr, /index\.lock/, '失败应说明索引锁冲突');
  assert.equal(liteFs.existsSync('/repo/.git/index.lock'), true, '冲突时不得删除他人的锁');
  liteFs.rmSync('/repo/.git/index.lock');

  // 检查点：在同步扫描尚未完成时重入内存 Git 命令，确定重叠次序
  const events = [];
  const remove = mgr.command('git').t_inject({
    checkpoint: 'status-scan',
    onHit({ lockAcquired }) {
      const writer = run(['add', '--', 'a.txt']); // 同步回调：此刻 status 扫描尚未结束
      events.push({ lockAcquired, writerStatus: writer.status });
    },
  });
  try {
    liteFs.writeFileSync('/repo/a.txt', 'content');
    assert.equal(run(['status', '--porcelain']).status, 0, '默认尝试持锁的扫描应完成');
    assert.equal(run(['--no-optional-locks', 'status', '--porcelain']).status, 0, '关闭可选锁的扫描应完成');
    // 默认 status 持有索引锁，重叠写入失败；--no-optional-locks 不持锁，重叠写入成功
    assert.deepEqual(events, [{ lockAcquired: true, writerStatus: 128 }, { lockAcquired: false, writerStatus: 0 }], '检查点应区分可选锁的两种竞争结果');
  } finally {
    remove(); // 用完必须移除，避免影响其他用例
  }
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
console.log('Git 索引锁与检查点示例通过');
```

### 行为规格与边界

- `mgr.command('git').t_onRun` 只负责配置脚本钩子；异步执行由子进程门面复用同步命令实现。
- 分支切换会更新工作树并检查覆盖冲突；标签、reset、revert、cherry-pick、merge、stash 与 worktree 更新对应状态。面向用户的输出文案对齐真实 Git（如 switch/checkout 的 `Switched` 行、merge 冲突提示）。
- `git worktree list --porcelain -z` 可从仓库的任一工作树查询，先输出主工作树，再输出登记的独立工作树。每条记录包含路径、HEAD 和分支或 `detached`，字段以 NUL 分隔，记录以额外的 NUL 结束。尚无首笔提交时，HEAD 为 40 个零。暂不提供其他 `worktree list` 格式及锁定、待清理标记。
- `git update-ref -d refs/heads/<分支> <旧 SHA>` 按完整旧 SHA 删除分支引用及引用历史。旧值不符时保留引用并返回错误；全零 SHA 表示不比较旧值。暂不提供普通引用更新和批量模式。
- `git reflog show --date=unix --format=%H|%gD refs/heads/dev` 以最新记录在前返回本地分支的历史。每行包含新分支头的完整 SHA 和形如 `refs/heads/dev@{1764201600}` 的引用更新时间，单位为 Unix 秒。`%gd` 使用短分支名。省略 `--date=unix` 时选择器使用从 0 开始的序号。可用 `-n N`、`-N` 或 `--max-count=N` 限制条数。
- 模拟引用更新和提交使用同一个 `lite-timer` 时钟。先在功能分支提交，再推进时钟并快进合入，目标分支的 `%gD` 会显示合入时刻，`%ct` 仍显示原提交时刻。没推进分支头的操作不会新增记录。链接工作树共享本地分支历史。本模块支持本地分支查询，`HEAD` 切换历史、远端引用和 reflog 写入或过期子命令暂无模拟。
- 无远端时 `fetch --all` 成功，不可访问远端的传输命令失败。
- `diff --name-only --no-renames <base> <target>` 比较两个提交的快照，按路径顺序逐行输出新增、删除和内容变化的普通文件。无净差异时输出为空，任一提交无法解析时返回非零退出码并指出无效引用。暂存区和工作区的改动不参与比较。
- `diff --no-index` 免仓库门禁，输出与真实 git 逐字节对照锚定（`diff --git` 头、index 7 位 blob 缩写、`@@` 折叠、`\ No newline at end of file` 注记等）。
- **内部存储是测试环境的私有格式，不是原生 Git 磁盘格式**：`.git/HEAD`、`refs/heads/*`、`refs/tags/*` 为文本引用；`.git/objects/<sha1>` 为类型行加 blob 原文或 tree/commit JSON；`.git/index.json` 为 path → blobSha 的暂存映射；`.git/worktrees/*` 共享对象与引用，各工作树独立维护 HEAD 和暂存区。不要让业务代码依赖这些路径的内部形态。

## lite-http

`litenvi-node/lite-http.mjs` 是 `node:http` 与 `node:https` 客户端的可切换门面，供业务代码统一 import：`request/get` 走 http，`httpsRequest/httpsGet` 走 https。

### 接口

| 接口 | 说明 |
|---|---|
| `request(...)` / `get(...)` | 对应 `http.request` / `http.get` |
| `httpsRequest(...)` / `httpsGet(...)` | 对应 `https.request` / `https.get`。对象形态 options 缺省补 protocol `'https:'`（显式给出的 protocol 优先），与原生语义一致 |
| `t_mock()` | 设置内存 http 实现（幂等：已设置时复用当前实例） |
| `t_unmock()` | 移除并回到真实实现，注入规则随实例丢弃 |
| `isMocked()` | 公开状态查询：内存实现是否已设置 |
| `t_inject({ url?, method?, path?, query?, status?, wait?, once?, error?/body? })` | 登记传输层故障规则，返回移除函数；须先 `t_mock()` |

### 使用说明

- 默认（未设置内存实现）原样转发真实 `node:http` / `node:https`，生产行为不变。
- **内存实现不触网**：经包内 `i-http-transport` 分派到 `lite-server` 登记的真实 handler；无监听服务时按 `ECONNREFUSED` 拒连。需要同时 `liteServer.t_mock()` 才有服务可路由。
- **传输层注入**：`t_inject` 在请求未达 handler 时拦截应答。`status` 限 400–599，或用 `wait` 闸门挂起请求；至少指定其一（不允许成功回包替换）。回包为 JSON，内容取 `body` 或 `error`，缺省为 `{ error: '注入的 HTTP <status> 错误' }`。
- **`wait` 可单独使用**：命中后挂起请求，放行后继续前往 handler；与 `status` 同给则放行后回错误包。
- **https 面**：mock 后走同一内存传输，协议标记进入匹配 URL 与 443 端口缺省，故障注入与 loopback 路由同口径——内存世界不真实外联。
- 回调式 `request/get/httpsRequest/httpsGet` 与真实 `ClientRequest` 消费面兼容（`statusCode` / `data` / `end` / `error` 事件）。

### 匹配条件

两个注入入口共用同一套匹配条件，同时给出时全部满足才命中：

| 条件 | 口径 |
|---|---|
| `url` | 接受字符串或 `URL` 对象。绝对 HTTP/HTTPS URL 精确比较规范化后的 origin、pathname 和 search（主机名大小写、默认端口按 URL 标准规范化）；以 `/` 开头的路径 URL 只比较 pathname 和 search。两者均忽略 fragment |
| `method` | 不指定时适用于所有 HTTP 方法 |
| `path` | 只比较 pathname（忽略查询串）；接受字符串精确匹配或正则 |
| `query` | 对象：每个键值都在请求的查询串中匹配才命中（部分匹配） |
| `once` | 仅在完整匹配时消耗 |
| `wait` | 只挂起匹配的请求 |

查询串按完整顺序精确比较：额外参数、重复参数的顺序变化都不会命中 `url` 规则。需要忽略查询串时使用 `path`，需要部分查询匹配时使用 `query`。不指定任何匹配条件时保持全局规则。

请求 origin 优先采用请求的 `Host` 头，缺省使用请求配置的 hostname/host 和端口；真实 socket 回灌保留原始 Host，不会因为内部连接回环地址而改变匹配来源。

### 示例

与 `lite-server` 配合的虚拟外部服务、传输层注入与匹配口径：

```js
import assert from 'node:assert/strict';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';

liteHttp.t_unmock();
liteServer.t_unmock();
liteHttp.t_mock();
liteServer.t_mock();
try {
  // 模拟外部服务：virtual listen 只在内存登记域名与端口，不绑定 socket、不外联
  await new Promise(resolve => liteServer.createServer((req, res) => {
    if (req.url.split('?')[0] === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    } else {
      res.writeHead(404);
      res.end('not found');
    }
  }).listen({ host: 'api.example.test', port: 443, virtual: true }, resolve));

  const ask = url => new Promise((resolve, reject) => liteHttp.get(url, res => {
    let body = '';
    res.on('data', chunk => { body += chunk; });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  }).on('error', reject));

  // 传输层注入（lite-http）：请求未达 handler 即被拦截应答；once 命中即自毁
  liteHttp.t_inject({ url: 'https://api.example.test/api/health?full=1', status: 503, once: true });
  assert.deepEqual(await ask('https://api.example.test/api/health?full=1'), { status: 503, body: '{"error":"注入的 HTTP 503 错误"}' }, '命中注入应在传输层按 503 应答');
  assert.deepEqual(await ask('https://api.example.test/api/health?full=1'), { status: 200, body: '{"ok":true}' }, 'once 消耗后应走真实 handler');

  // 匹配口径：url 的查询串按完整顺序精确比较；path 忽略查询串；query 按键值匹配
  const removeUrl = liteHttp.t_inject({ url: 'https://api.example.test/api/health?full=1', status: 504 });
  assert.equal((await ask('https://api.example.test/api/health?verbose=1')).status, 200, '查询串不同不应命中 url 规则');
  removeUrl();
  const removePath = liteHttp.t_inject({ path: '/api/health', status: 504 });
  assert.equal((await ask('https://api.example.test/api/health?verbose=1')).status, 504, 'path 规则应忽略查询串');
  removePath();
  const removeQuery = liteHttp.t_inject({ query: { verbose: '1' }, status: 504 });
  assert.equal((await ask('https://api.example.test/api/health?other=x&verbose=1')).status, 504, 'query 规则应按键值匹配');

  // 响应阶段注入（lite-server）：handler 已执行，回包被替换为错误状态
  const removeServer = liteServer.t_inject({ path: '/api/health', status: 503, body: { error: '服务暂不可用' } });
  assert.deepEqual(await ask('https://api.example.test/api/health'), { status: 503, body: '{"error":"服务暂不可用"}' }, '响应阶段注入应替换回包');
  removeServer();
  removeQuery();

  // 未监听的域名按 ECONNREFUSED 拒连，不会真实外联
  await assert.rejects(ask('https://other.example.test/'), error => error.code === 'ECONNREFUSED', '无服务域名应拒连');
} finally {
  liteServer.t_unmock(); // 两侧复位各自清理：服务端撤销路由与响应阶段故障
  liteHttp.t_unmock(); // 客户端清除传输层故障
}
console.log('lite-http / lite-server 示例通过');
```

### 行为规格与边界

- **注入分层**：`liteHttp.t_inject` 是传输层（请求未达 handler 即被拦截），`liteServer.t_inject` 是响应阶段（handler 已执行）。改匹配条件时两侧同步。
- **两侧生命周期独立**：客户端复位清除传输层故障，不撤销服务路由；服务端复位撤销路由并清除服务端故障，不清除客户端故障。已经命中的请求保留各自的故障配置，门面复位不追溯改写在途请求。
- **取消**：取消请求后不路由或投递，闸门拒绝向调用方传播。
- 多条规则同时命中时按登记顺序生效：先依次等待闸门，再取首个错误状态应答。
- 状态为模块级单例：同进程内经同一 specifier 导入（含动态 `import()`）共享同一实例。

## lite-server

`litenvi-node/lite-server.mjs` 是 `node:http` 服务端面（`createServer`）的可切换门面。`lite-http` 只承载客户端，本门面承载服务端；两个门面不互相导入，共用包内 `i-http-transport.mjs`。

### 接口

| 接口 | 说明 |
|---|---|
| `createServer(handler)` | 未 mock 时透传 `http.createServer`；mock 后登记内存服务。可同时创建多个服务 |
| `t_mock()` | 换内存实现（幂等：已设置时复用当前实例） |
| `t_unmock()` | 回到真实 `createServer`；服务登记、故障与真实 socket 随实例一并关停丢弃 |
| `isMocked()` | 公开状态查询，供调用方确认虚拟服务不会落到真实网络 |
| `t_port()` | 首个仍在监听的回环服务端口；未 mock 或无回环服务为 `null` |
| `t_inject(fault)` | 注入服务端故障（handler 已执行后的回包阶段），返回移除函数；须先 `t_mock()` |
| `t_requests()` | socket 前端观测账本快照，未 mock 时空集 |
| `t_resetRequests()` | 清空账本 |

### 使用说明

- **两种 listen**：
  - 回环服务：`listen(0)`（或显式端口）真实绑定 `127.0.0.1`，供浏览器等真实客户端访问；实际端口从 `server.port` 或 `liteServer.t_port()` 取。
  - 虚拟外部服务：`listen({ host: 'api.example.test', port: 443, virtual: true }, callback)` 只在内存中注册域名与端口，不绑定 socket。其他域名不会误入该服务，也不会外联。
- **路由前提**：启用 `liteHttp.t_mock()` 和 `liteServer.t_mock()` 后，发往已登记域名端口的请求才由对应 handler 处理。
- **响应阶段注入**：`liteServer.t_inject({ url?, method?, path?, query?, status?, body?, error?, wait?, once? })` 使用与 `liteHttp.t_inject` 相同的匹配条件，作用于 handler 执行后的回包阶段；`status` 同样限 400–599。
- **关闭闸门**：`t_inject({ operation: 'close', wait, once: true })` 使服务实际关闭后的 close 事件和回调等待 Promise 闸门，用于模拟关闭收尾挂起；该规则不影响请求响应。关闭后路由立即失效，新请求按 `ECONNREFUSED` 拒连。
- **移除规则只阻止后续命中**，已命中的闸门仍须由调用方释放。
- **观测账本**：`t_requests()` 记录经真实 loopback socket 到达的请求（浏览器或进程内的真实 `fetch`）。每条为 `{ method, path, query, body, status, aborted, finished, response, serverResponse }`：`path` 不含查询串，`response` 是最终送达的回包（故障或真实），`serverResponse` 仅真实路由产物。进程内客户端直调不经 socket，不入账。
- **各服务可独立关闭**；`t_unmock` 关停实际 socket 后发出 close，测试可等待真实关闭事件，再独立检查端口拒连。

### 示例

回环服务、真实 socket 回灌与两种闸门：

```js
import assert from 'node:assert/strict';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';

// 闸门：命中后挂起，由测试显式放行
const f_createGate = () => {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
};
// 等待可观察信号（账本出现该请求），不用固定睡眠猜测异步完成
const f_waitForRecord = async path => {
  const find = () => liteServer.t_requests().find(record => record.path === path);
  while (!find()) await new Promise(resolve => setImmediate(resolve));
  return find();
};

liteHttp.t_unmock();
liteServer.t_unmock();
liteHttp.t_mock();
liteServer.t_mock();
try {
  // 回环服务：listen(0) 真实绑定 127.0.0.1 的动态空闲端口，供浏览器等真实客户端访问
  const server = liteServer.createServer((req, res) => { res.end(`echo ${req.url}`); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  assert.equal(liteServer.t_port(), server.port, 't_port 应返回首个仍在监听的回环服务端口');

  // 进程内的真实 fetch 经真实 loopback socket 到达同一个 handler，并记入观测账本
  assert.equal(await (await fetch(`http://127.0.0.1:${server.port}/ping`)).text(), 'echo /ping', '真实 socket 流量应由内存 handler 应答');
  const ping = await f_waitForRecord('/ping');
  assert.deepEqual({ path: ping.path, status: ping.status, finished: ping.finished }, { path: '/ping', status: 200, finished: true }, '观测账本应记录真实到达的请求');

  // wait 闸门：命中后挂起请求，放行再回失败包
  const gate = f_createGate();
  const removeGate = liteHttp.t_inject({ path: '/slow', wait: gate.promise, status: 503 });
  let settled = false;
  const pending = fetch(`http://127.0.0.1:${server.port}/slow`).then(response => { settled = true; return response.status; });
  const slow = await f_waitForRecord('/slow');
  assert.deepEqual({ status: slow.status, finished: slow.finished, settled }, { status: 0, finished: false, settled: false }, '闸门放行前请求应保持挂起');
  gate.release();
  assert.equal(await pending, 503, '放行后应回失败包');
  assert.deepEqual({ status: slow.status, finished: slow.finished }, { status: 503, finished: true }, '放行后账本应回填状态');
  removeGate(); // 移除规则只阻止后续命中；已命中的闸门须由调用方释放

  // close 闸门：模拟服务关闭后的收尾挂起
  const closeGate = f_createGate();
  liteServer.t_inject({ operation: 'close', wait: closeGate.promise, once: true });
  let closed = false;
  const closedPromise = new Promise(resolve => server.close(() => { closed = true; resolve(); }));
  // 关闭后路由立即失效：新请求按 ECONNREFUSED 拒连，而关闭回调仍在等待闸门
  const refusal = await new Promise(resolve => liteHttp.request({ hostname: '127.0.0.1', port: server.port }).on('error', error => resolve(error.code)).end());
  assert.equal(refusal, 'ECONNREFUSED', '关闭后不应继续响应新请求');
  assert.equal(closed, false, '闸门放行前关闭回调不应触发');
  closeGate.release();
  await closedPromise;
  assert.equal(closed, true, '放行后关闭应完成');
  assert.equal(liteServer.t_port(), null, '关闭后不再有回环服务端口');
} finally {
  liteServer.t_unmock();
  liteHttp.t_unmock();
}
console.log('回环服务与闸门示例通过');
```

虚拟外部服务与响应阶段注入见 [lite-http](#lite-http) 的示例。

### 行为规格与边界

- **socket 前端**：真实到达的请求被回灌进程内管线（传输层故障 → 真实 handler → 响应阶段故障），回包写回真实 socket。传输层故障对浏览器流量同样生效，真实 socket 流量与进程内直调共用同一故障与观测管线。进程内客户端经同一管线进入 handler，不经 socket。
- **socket 回灌须启用内存传输**：未 `liteHttp.t_mock()` 时，真实 socket 请求会收到说明性的 500 应答。
- **`aborted` 与 `finished`**：`aborted` 表示弃连已传播，`finished` 表示管线已结算。客户端弃连时，服务端闸门放行后仍结算内部 Promise，不补发响应。
- 状态为模块级单例：同进程内经同一 specifier 导入（含动态 `import()`）共享同一实例。

## lite-timer

`litenvi-node/lite-timer.mjs` 是 Node 侧定时器与时钟替身门面，面向「按模块遮蔽注入」的用法：测试装配（`node:module` register hook）向被测模块源码头部注入下面这行 import，ESM import 绑定遮蔽全局，仅被注入模块的定时器与 Date 运行在虚拟时钟上，宿主进程不受影响。

```
import { setTimeout, clearTimeout, setInterval, clearInterval, Date } from 'litenvi-node/lite-timer.mjs';
```

### 接口

| 接口 | 说明 |
|---|---|
| `setTimeout` / `clearTimeout` / `setInterval` / `clearInterval` | 具名导出。未 mock 时原样转发原生实现（含额外实参、返回句柄） |
| `Date` | 具名导出。`now()` / `new Date()` / `Date()` 走虚拟时钟；`new Date(x)` 与 `parse`/`UTC` 等静态面透传原生 |
| `now()` | 当前时刻（虚拟或真实） |
| `t_mock({ now? })` | 进入虚拟时钟。`now` 为起始纪元（数值毫秒或可解析时间字符串，缺省当前真实时刻）；重复调用幂等，保留既有纪元与在途定时器 |
| `t_advanceMs(ms)` | 推进虚拟时钟并派发到期回调；须先 `t_mock()` |
| `t_unmock()` | 丢弃时钟与未触发定时器，恢复原生（不补触发） |

### 使用说明

- **冻结世界**：`t_mock` 之后，定时器只在 `t_advanceMs(ms)` 推进时到期派发（tickAsync 口径：派发到期回调并让微任务沉淀，回调内新建的定时器等待后续推进）。真实时间流逝不会触发。
- **未 mock 时与未注入等价**：五个绑定全部原样转发原生实现。静态 import 恒在，开关只由 `t_mock/t_unmock` 控制。
- **句柄**：定时器句柄是时钟内部 id 的句柄对象（`valueOf` 为数值 id，`ref/unref/refresh` 安全可用），被注入模块的 `handle.unref?.()` 等可选消费安全短路，不持真实事件循环句柄。
- **独立时钟**：复用 `@sinonjs/fake-timers` 的 `createClock`，不 `install`——不触碰宿主全局，lite 链单进程内共存成为可能。

### 示例

```js
import assert from 'node:assert/strict';
// 业务模块经遮蔽注入（node:module register hook）导入这些绑定；本例直接演示门面本身
import { setTimeout, setInterval, Date } from 'litenvi-node/lite-timer.mjs';
import timer from 'litenvi-node/lite-timer.mjs';

timer.t_unmock();
timer.t_mock({ now: '2026-01-01T00:00:00.000Z' }); // 冻结世界：定时器只随 t_advanceMs 推进
try {
  assert.equal(Date.now(), Date.parse('2026-01-01T00:00:00.000Z'), 'mock 后 Date 应返回虚拟纪元');
  assert.equal(new Date(0).toISOString(), '1970-01-01T00:00:00.000Z', 'new Date(x) 与静态面透传原生');

  let fired = 0;
  setTimeout(() => { fired += 1; }, 60_000);

  // 真实时间流逝不触发；推进到位才派发
  await timer.t_advanceMs(59_999);
  assert.equal(fired, 0, '未推进到位不得派发');
  await timer.t_advanceMs(1);
  assert.equal(fired, 1, '推进过时限应派发回调');
  assert.equal(timer.now(), Date.parse('2026-01-01T00:01:00.000Z'), 'now() 应返回虚拟当前时刻');

  // 周期定时同样只随推进派发
  let ticks = 0;
  setInterval(() => { ticks += 1; }, 1_000);
  await timer.t_advanceMs(3_500);
  assert.equal(ticks, 3, '周期定时应随推进派发');
} finally {
  timer.t_unmock(); // 丢弃在途定时器，恢复原生
}
assert.notEqual(Date.now(), Date.parse('2026-01-01T00:00:00.000Z'), '复位后 Date 应恢复真实时间');
console.log('lite-timer 示例通过');
```

### 行为规格与边界

- **未覆盖面**：`process.hrtime`、`performance`、`queueMicrotask` 与真实 I/O 的到达时刻不经本门面；`setInterval` 到期同样依赖 `t_advanceMs` 推进，不随真实时间自走。
- **与 `lite-browser-timer` 的分工**：那是页面端超时信号与周期定时的 gate 门面，本模块面向 Node 侧普通定时器与 Date 读取，两端互不感知。
- 依赖方向（无环）：仅 `@sinonjs/fake-timers`，不依赖其他 lite-* 模块。

## lite-browser

`litenvi-node/lite-browser.mjs` 是独立的共享浏览器门面，直接使用 `playwright` 浏览器 API，不加载 `@playwright/test` 测试框架。通过本地软链接引用 litenvi-node 时，即使调用方与库各有一份 Playwright 安装，也不会重复初始化测试框架；调用方仍可使用自己的 `@playwright/test` 断言。

### 接口

全部接口都是 `t_` 测试专用方法（只有测试代码调用，页面生产代码不导入本文件）：

| 接口 | 说明 |
|---|---|
| `t_open({ locale, permissions, headless })` | 启动或复用共享浏览器。`headless` 缺省 `true`；`locale` 透传 `newContext`，不传用浏览器默认 |
| `t_page()` | 共享页（进程级单例） |
| `t_context()` | 共享浏览器上下文（弹层用例 `waitForEvent('page')` 等） |
| `t_close()` | 关停并清空单例 |
| `t_clipboard` | 页面端剪贴板门面驱动：`t_readText()` / `t_writeText(text)` 与 `t_mock(options)` / `t_unmock()` / `t_calls()` / `t_reset()` / `t_pendingWrites()` / `t_releaseWrites()` |
| `t_events` | 页面端事件观察驱动：`t_watch(types)` / `t_unwatch()` / `t_calls()` / `t_reset()` |
| `t_timer` | 页面端定时门面驱动：`t_mock(options)` / `t_unmock()` / `t_tickIntervals()` / `t_fireSingalTimeout()` |

### 使用说明

- **无 mock 开关**：浏览器承载只有 `t_open` / `t_close`。
- **幂等复用**：首个调用启动共享浏览器，后续调用直接复用既有实例——多用例共享同一 chrome 实例与页面，无须每例重建。
- **模式只由显式参数决定**：默认无头。`t_open({ headless: false })` 显式启用有头模式，供特定排查场景在调用处按需开启，不提供全局开关。单例在既有实例上收到异模式请求时关停重建（控制台告警提示），同模式保持幂等复用；实例对象携带生效模式（`shared.headless`）。
- **纯承载**：不感知服务端口、不做请求拦截。服务由 `lite-server` 提供，调用方自行 `page.goto` 导航到实际绑定端口。
- **使用约定**：每例断言前先导航回首页，DOM 从已知起点出发、选择器可精确定位。`pageerror` / `console` 等监听由用例侧自行挂接。
- **页面端门面驱动**：`t_clipboard` / `t_events` / `t_timer` 三个子对象供测试在 Node 侧操作页面内门面（页面生产代码经同一模块实例使用剪贴板、定时等能力），测试不再自己写 `page.evaluate("import('litenvi-node/…')")` 字符串。前置条件：先 `t_open()` 且页面已导航到注册了 import map、由同源依赖资源服务提供对应模块的页面；未 `t_open()` 时沿 `t_page()` 口径报错，页面无法解析模块时报可定位的失败（含子对象名与模块路径），页面端方法自身的报错原样透出。入参原样透传，语义与返回见各页面端模块；页面端返回门面自身的方法（`t_mock` / `t_watch` 等）在 Node 侧得到 `undefined`。
- **每条用例结束必须清理**（浏览器与页面是多条用例共享的单例，残留会漏给下一条用例）：观察与替身先归位再关浏览器，标准收尾顺序——

  ```js
  t.after(async () => {
    await liteBrowser.t_events.t_unwatch();   // 停止观察并清空账本
    await liteBrowser.t_clipboard.t_unmock(); // 卸载内存剪贴板并清空账本、终止挂起写入
    await liteBrowser.t_timer.t_unmock();     // 丢弃 gate 周期并以 AbortError 清理挂起信号
    await liteBrowser.t_close();              // 关停并清空共享浏览器单例
  });
  ```

  对应的装配↔清理配对：`t_clipboard.t_mock` ↔ `t_clipboard.t_unmock`（writeWait 挂起闸门由 `t_mock({ writeWait: true })` 开启，放行用 `t_releaseWrites`、终止用 `t_unmock`）；`t_events.t_watch` ↔ `t_events.t_unwatch`；`t_timer.t_mock` ↔ `t_timer.t_unmock`。

### 示例

需真实浏览器（Playwright Chromium）——示例约定的例外：

```js
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';
import browser from 'litenvi-node/lite-browser.mjs';

// 页面生产经同源依赖资源服务加载剪贴板门面（这里由本地服务提供模块源码，未 mock 时 lite-fs 透传）
const moduleFile = new URL(import.meta.resolve('litenvi-node/lite-browser-clipboard.mjs'));
liteFs.t_unmock();
liteHttp.t_unmock();
liteServer.t_unmock();
liteHttp.t_mock();
liteServer.t_mock();
try {
  const server = liteServer.createServer((req, res) => {
    if (req.url === '/vendor/litenvi-node/lite-browser-clipboard.mjs') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(liteFs.readFileSync(moduleFile)); // 同源依赖资源服务：把包内模块源码发给浏览器
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><script type="importmap">'
      + '{"imports":{"litenvi-node/lite-browser-clipboard.mjs":"/vendor/litenvi-node/lite-browser-clipboard.mjs"}}'
      + '</script><button id="copy">复制</button><div id="copied">0</div><div id="ready">pending</div>'
      + '<script type="module">\n'
      + "import clipboard from 'litenvi-node/lite-browser-clipboard.mjs';\n"
      + "document.getElementById('ready').textContent = 'ready';\n"
      + "document.getElementById('copy').addEventListener('click', async () => {\n"
      + "  await clipboard.writeText('页面写入');\n"
      + "  document.getElementById('copied').textContent = String(Number(document.getElementById('copied').textContent || 0) + 1);\n"
      + '});\n'
      + '</script>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

  await browser.t_open({ permissions: ['clipboard-read', 'clipboard-write'] }); // 透传用例需授予剪贴板权限
  const page = browser.t_page();
  await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.waitForFunction(() => document.querySelector('#ready')?.textContent === 'ready');

  // 页面生产点击复制：透传命中真实剪贴板，Node 侧经驱动透传读回
  await page.click('#copy');
  await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
  assert.equal(await browser.t_clipboard.t_readText(), '页面写入', '页面生产的透传写入应命中真实剪贴板');

  // t_mock 内存剪贴板：页面生产的写入被记录，真实剪贴板不被动到
  await browser.t_clipboard.t_mock({ text: '预置内容' });
  await page.click('#copy');
  await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '2');
  assert.deepEqual(await browser.t_clipboard.t_calls(), [
    { method: 'writeText', text: '页面写入' },
  ], '页面经门面的写入应入账并从 Node 侧读到');
  assert.equal(await browser.t_clipboard.t_readText(), '页面写入', '内存剪贴板应返回最新写入内容');

  // writeWait 闸门：写入挂起在途，放行后按序完成
  await browser.t_clipboard.t_mock({ text: '预置', writeWait: true });
  await page.click('#copy'); // 页面写入挂起在途（页面完成计数不前进）
  assert.deepEqual(await browser.t_clipboard.t_calls(), [{ method: 'writeText', text: '页面写入' }], '挂起写入应在调用时入账');
  assert.equal(await browser.t_clipboard.t_pendingWrites(), 1, '挂起中的写入应可计数');
  assert.equal(await browser.t_clipboard.t_releaseWrites(), 1, '放行应完成挂起批次并返回条数');
  await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '3');
  assert.equal(await browser.t_clipboard.t_readText(), '页面写入', '放行后内容应为最后一条写入');
} finally {
  // 标准收尾：先归位替身与观察，再关停共享浏览器
  await browser.t_clipboard.t_unmock(); // 卸载内存剪贴板并清空账本、终止挂起写入
  await browser.t_close();              // 关停并清空共享浏览器单例
  liteServer.t_unmock();
  liteHttp.t_unmock();
  liteFs.t_unmock();
}
console.log('lite-browser 示例通过');
```

## lite-browser-timer

`litenvi-node/lite-browser-timer.mjs` 是浏览器端超时信号与周期定时的显式门面：业务显式导入，不改写页面全局。

### 接口

| 接口 | 说明 |
|---|---|
| `AbortSignal` | 具名导出的信号门面。默认与 mock 均保留原生原型及其他静态 API |
| `setInterval` / `clearInterval` | 具名导出的周期定时代理 |
| `t_mock()` | 同时挂起超时信号和周期定时（只支持 `gate` 模式，不支持选择性 mock） |
| `t_fireSingalTimeout()` | 以原生 `TimeoutError` 触发当前批次的挂起信号 |
| `t_tickIntervals()` | 推进当前周期一轮并等待全部异步回调完成 |
| `t_unmock()` | 以 `AbortError` 清理仍挂起的信号，丢弃 gate 周期，恢复默认行为 |

### 使用说明

- **默认透传**：业务导入 `AbortSignal` 或使用默认对象的 `AbortSignal`，原生超时、abort/any 与原型保持不变，页面全局不被替换。
- **控制必须在页面内**：浏览器应通过正常 ESM URL / import map 加载该模块，测试控制也必须在该页面内导入**同一个 URL**——Node 端状态不会跨进程传入页面。页面导航会得到新的模块实例，测试须在新页面重新启用 gate。
- **超时信号**：`t_mock()` 后经门面创建的 timeout 信号被挂起，`t_fireSingalTimeout()` 触发当前批次；事件中新建的信号留给下一批。缓存过的门面 timeout 函数同样跟随开关。
- **周期定时**：`t_mock()` 接管已通过门面注册的原生周期（清除原生周期并保留回调），后续注册同样挂起。`await t_tickIntervals()` 手动推进一轮，保留参数和浏览器全局接收者；某个回调失败时，待本轮全部结束后向测试传播错误。已清除周期不执行，回调中新建周期留给下一轮。gate 支持函数回调。
- **不支持的参数**：`signals`、`intervals` 选择性参数传入会报错。

### 示例

需真实浏览器（Playwright Chromium）——示例约定的例外。页面经本地服务加载同一模块，测试控制在页面内操作同一实例：

```js
import assert from 'node:assert/strict';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';
import browser from 'litenvi-node/lite-browser.mjs';

// 页面必须经正常 ESM URL 加载该模块；这里由本地服务提供模块源码（未 mock 时 lite-fs 透传原生实现）
const moduleFile = new URL(import.meta.resolve('litenvi-node/lite-browser-timer.mjs'));
liteFs.t_unmock();
liteHttp.t_unmock();
liteServer.t_unmock();
liteHttp.t_mock();
liteServer.t_mock();
try {
  const server = liteServer.createServer((req, res) => {
    if (req.url === '/timer.mjs') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(liteFs.readFileSync(moduleFile));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><script type="module">\n'
      + "import timer, { AbortSignal, setInterval } from '/timer.mjs';\n"
      + 'window.app = { timer, AbortSignal, setInterval };\n' // 页面侧持有同一模块实例
      + '</script>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  await browser.t_open();
  const page = browser.t_page();
  await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.waitForFunction(() => !!window.app);

  // 测试控制必须运行在页面内、同一 URL 的模块实例上：Node 端状态不会传入页面
  const reason = await page.evaluate(async () => {
    const { timer, AbortSignal } = window.app;
    timer.t_mock(); // gate：挂起之后创建的超时信号
    const signal = AbortSignal.timeout(5000);
    const outcome = new Promise(resolve => signal.addEventListener('abort', () => resolve(signal.reason.name)));
    timer.t_fireSingalTimeout(); // 以原生 TimeoutError 触发当前批次
    timer.t_unmock(); // 以 AbortError 清理仍挂起的信号
    return await outcome;
  });
  assert.equal(reason, 'TimeoutError', '页面内的超时信号应由测试触发');

  const ticks = await page.evaluate(async () => {
    const { timer, setInterval } = window.app;
    timer.t_mock();
    let count = 0;
    setInterval(() => { count += 1; }, 60_000);
    await timer.t_tickIntervals(); // 手动推进一轮并等待全部异步回调
    await timer.t_tickIntervals();
    timer.t_unmock(); // 丢弃挂起周期
    return count;
  });
  assert.equal(ticks, 2, '周期定时应随 t_tickIntervals 推进');
} finally {
  await browser.t_close();
  liteServer.t_unmock();
  liteHttp.t_unmock();
  liteFs.t_unmock();
}
console.log('lite-browser-timer 页面示例通过');
```

### 行为规格与边界

- `t_unmock()` 丢弃挂起周期，之后的新调用恢复原生，不自动重启旧周期。
- 不依赖 addInitScript，不改写 `AbortSignal` 全局。
- 旧的浏览器信号控制入口已移除。

## lite-browser-clipboard

`litenvi-node/lite-browser-clipboard.mjs` 是浏览器端剪贴板门面：页面业务显式导入它代替直接使用 `navigator.clipboard`，不改写页面全局。纯浏览器模块，不引入任何 Node 模块（页面的同源依赖资源服务把源码原样发给浏览器）。

### 接口

| 接口 | 说明 |
|---|---|
| `writeText(text)` | 写剪贴板。默认透传 `navigator.clipboard.writeText`；`t_mock()` 后写内存并按发生顺序入账 |
| `readText()` | 读剪贴板。默认透传 `navigator.clipboard.readText`；`t_mock()` 后读内存并入账 |
| `t_mock({ text?, writeError?, readError?, writeWait? })` | 切到内存剪贴板，返回门面自身。`text` 预置内容（缺省 `''`）；`writeError` / `readError` 注入对应方向的失败（拒绝值原样透出，通常为 Error）；`writeWait: true` 开启写入挂起闸门。重复调用是全新的内存剪贴板，不继承上一轮的预置、账本、注入与挂起 |
| `t_unmock()` | 丢弃内存实现与调用账本，回到透传；挂起中的写入以 AbortError 明确结束 |
| `t_calls()` | 调用账本（须先 `t_mock()`）：按发生顺序的独立副本，条目 `{ method, text }` |
| `t_reset()` | 清空调用账本与内存内容（须先 `t_mock()`）；失败注入与挂起中的写入保留 |
| `t_pendingWrites()` | 当前挂起条数（须先 `t_mock()`，只读） |
| `t_releaseWrites()` | 放行当前挂起批次并关闭闸门（须先 `t_mock()`）：按调用顺序完成并返回条数，无挂起时为 0 |

### 使用说明

- **公共方法与测试方法的区分**：无前缀的 `writeText` / `readText` 是给页面生产代码用的公共方法；`t_mock` / `t_unmock` / `t_calls` / `t_reset` / `t_pendingWrites` / `t_releaseWrites` 是仅测试代码可用的测试专用方法。
- **默认透传**：页面业务导入 `liteBrowserClipboard.writeText(text)` / `readText()`，原样转给 `navigator.clipboard`，保留原生 Promise 语义与报错。非安全上下文没有 `navigator.clipboard` 时，报错与页面直写 `navigator` 一致。
- **门面不做页面业务**：`execCommand` 降级这类页面既定行为留在页面侧，门面只接管经它进来的调用；页面自己的能力探测（`if (navigator.clipboard)`）仍看真实全局。
- **`t_mock()` 后为内存剪贴板**：不碰真实剪贴板（测试期间真实剪贴板保持原样），用例之间不串内容；写入按 `String(text)` 收敛（与原生 DOMString 语义一致），内存内容始终是字符串，未预置或 `t_reset()` 后为 `''`。重复 `t_mock()` 是全新的内存剪贴板（不继承预置、账本、注入与挂起，跨用例防残留）；`t_unmock()` 丢弃一切回到透传，挂起中的写入以 AbortError 明确结束。
- **writeWait 闸门（写入挂起与放行）**：`t_mock({ writeWait: true })` 后 writeText 调用时即入账并返回挂起的 Promise（内容不更新，`t_pendingWrites()` 可查条数）；`t_releaseWrites()` 按调用顺序放行当前批次并关闭闸门——成功批次把内容更新为最后一条写入的文本，注入 `writeError` 时整批按失败语义拒绝（内容不更新）；放行后写入立即完成，要再挂起一批须重复 `t_mock({ writeWait: true })`。在途确认不靠真实睡眠：挂起期间 `t_calls()` 已入账、`t_pendingWrites()` 计数、`readText()` 内容未更新即可断言「未完成」；页面里 `await writeText` 的续体在放行前不会执行，放行后用页面状态断言「恰好发生一次」。
- **观察接口只在 mock 后可用**：`t_calls()` / `t_reset()` / `t_pendingWrites()` / `t_releaseWrites()` 未 `t_mock()` 时明确拒绝。`t_calls()` 返回独立副本（改写副本不影响账本）：`writeText` 条目的 `text` 是尝试写入的文本（注入失败仍入账），`readText` 条目的 `text` 是返回内容（注入失败时为 `undefined`）。
- **每条用例结束必须卸载**：`t_unmock()` 清空预置、账本、注入并终止挂起写入（详见 [lite-browser](#lite-browser) 的清理段）。
- **测试驱动**：测试通常不经页面内 evaluate，而是用 `lite-browser` 的 `t_clipboard` 子对象在 Node 侧驱动同一实例（预置内容、读账本、注入失败、挂起与放行），见 [lite-browser](#lite-browser)。

### 示例

需真实浏览器（Playwright Chromium）——示例约定的例外。页面经同源依赖资源服务（import map + 本地模块源码）加载同一模块，页面业务经门面复制，测试在 Node 侧驱动同一实例（预置、账本、挂起与放行）：

```js
import assert from 'node:assert/strict';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';
import browser from 'litenvi-node/lite-browser.mjs';

// 页面必须经正常 ESM URL 加载该模块；这里由本地服务提供模块源码（未 mock 时 lite-fs 透传原生实现）
const moduleFile = new URL(import.meta.resolve('litenvi-node/lite-browser-clipboard.mjs'));
liteFs.t_unmock();
liteHttp.t_unmock();
liteServer.t_unmock();
liteHttp.t_mock();
liteServer.t_mock();
try {
  const server = liteServer.createServer((req, res) => {
    if (req.url === '/vendor/litenvi-node/lite-browser-clipboard.mjs') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(liteFs.readFileSync(moduleFile)); // 同源依赖资源服务：把包内模块源码发给浏览器
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><script type="importmap">'
      + '{"imports":{"litenvi-node/lite-browser-clipboard.mjs":"/vendor/litenvi-node/lite-browser-clipboard.mjs"}}'
      + '</script><button id="copy">复制</button><div id="copied">0</div><div id="ready">pending</div>'
      + '<script type="module">\n'
      + "import clipboard from 'litenvi-node/lite-browser-clipboard.mjs';\n"
      + "document.getElementById('ready').textContent = 'ready';\n"
      + "document.getElementById('copy').addEventListener('click', async () => {\n"
      + "  await clipboard.writeText('页面写入');\n"
      + "  document.getElementById('copied').textContent = String(Number(document.getElementById('copied').textContent || 0) + 1);\n"
      + '});\n'
      + '</script>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await browser.t_open({ permissions: ['clipboard-read', 'clipboard-write'] }); // 透传用例需授予剪贴板权限
  const page = browser.t_page();
  await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.waitForFunction(() => document.querySelector('#ready')?.textContent === 'ready');

  // t_mock 内存剪贴板：页面生产的写入被记录，真实剪贴板不被动到
  await browser.t_clipboard.t_mock({ text: '预置内容' });
  await page.click('#copy');
  await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '1');
  assert.deepEqual(await browser.t_clipboard.t_calls(), [
    { method: 'writeText', text: '页面写入' },
  ], '页面经门面的写入应入账并从 Node 侧读到');
  assert.equal(await browser.t_clipboard.t_readText(), '页面写入', '内存剪贴板应返回最新写入内容');

  // writeWait 闸门：写入挂起在途，放行后按序完成
  await browser.t_clipboard.t_mock({ text: '预置', writeWait: true });
  await page.click('#copy'); // 页面写入挂起在途（页面完成计数不前进）
  assert.deepEqual(await browser.t_clipboard.t_calls(), [{ method: 'writeText', text: '页面写入' }], '挂起写入应在调用时入账');
  assert.equal(await browser.t_clipboard.t_pendingWrites(), 1, '挂起中的写入应可计数');
  assert.equal(await browser.t_clipboard.t_releaseWrites(), 1, '放行应完成挂起批次并返回条数');
  await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '2');
  assert.equal(await browser.t_clipboard.t_readText(), '页面写入', '放行后内容应为最后一条写入');

  // t_unmock 后回到透传：写入命中真实剪贴板（页面授予了剪贴板权限）
  await browser.t_clipboard.t_unmock();
  await page.click('#copy');
  await page.waitForFunction(() => document.querySelector('#copied')?.textContent === '3');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '页面写入', '透传写入应命中真实剪贴板');
} finally {
  // 标准收尾：先卸载内存剪贴板，再关停共享浏览器
  await browser.t_clipboard.t_unmock(); // 卸载内存剪贴板并清空账本、终止挂起写入
  await browser.t_close();              // 关停并清空共享浏览器单例
  liteServer.t_unmock();
  liteHttp.t_unmock();
  liteFs.t_unmock();
}
console.log('lite-browser-clipboard 页面示例通过');
```

### 行为规格与边界

- **未覆盖面**：不模拟「Document is not focused」等原生剪贴板的环境性失败（失败注入只支持 `writeError` / `readError` 固定值与 `writeWait` 挂起，读取方向无挂起闸门）；不提供选区、粘贴事件等其他剪贴板相关面。
- **与 `lite-browser` 的分工**：页面端模块只管剪贴板本身；Node 侧驱动、共享页承载与前置报错在 `lite-browser`。
- **模块级单例**：页面内同一 specifier（含动态 `import()`）共享同一实例；页面导航得到新实例，全部状态随之复位。

## lite-browser-events

`litenvi-node/lite-browser-events.mjs` 是浏览器端事件观察门面：在 `window` 上挂监听并按发生顺序入账，供测试确认「页面有没有拦掉浏览器默认行为」等传播结果。只观察：不改事件传播、不 `preventDefault`、不往 `window` 挂任何属性。纯浏览器模块，不引入任何 Node 模块。

### 接口

| 接口 | 说明 |
|---|---|
| `t_watch(types)` | 开始观察一组事件类型（`types` 须为非空字符串数组），在 `window` 冒泡阶段挂监听，返回门面自身。重复调用换一组类型（先摘旧监听再装新监听），已有账本保留 |
| `t_unwatch()` | 摘除全部监听、停止记录并清空账本（读结果须在 `t_unwatch()` 之前取）；未观察时静默 no-op |
| `t_calls()` | 调用账本（须先 `t_watch()` 过）：按发生顺序的独立副本，每条 `{ type, defaultPrevented }` |
| `t_reset()` | 清空账本，不影响观察状态 |

### 使用说明

- **监听挂 `window` 冒泡阶段**：`document` 等页面处理器先跑，`window` 冒泡监听后跑，读到的 `defaultPrevented` 即页面处理结果——捕获阶段会早于页面处理器，读到的恒是处理前的值。代价是不冒泡的事件类型（如 `focus`）不会到达 `window` 冒泡阶段，因此不被观察到。
- **观察从 `t_watch()` 起生效**：之前发生的事件不入账，测试先 `t_watch()` 再触发交互。被验证的交互用真实用户输入（如 Playwright 的 `mouse.click(x, y, { button: 'right' })`），不用合成事件。
- **`t_calls()` 未观察过时明确拒绝**：防止漏装监听后误读空账本；`t_unwatch()` 会清空账本——共享浏览器实例跨用例复用，卸载不留残留，需要读结果的测试先 `t_calls()` 再 `t_unwatch()`。`t_calls()` 返回独立副本，`defaultPrevented` 是记录时的快照。
- **每条用例结束必须卸载**：`t_unwatch()` 摘除监听并清空账本（详见 [lite-browser](#lite-browser) 的清理段）。
- **测试驱动**：测试通常用 `lite-browser` 的 `t_events` 子对象在 Node 侧开始观察并读账本，见 [lite-browser](#lite-browser)。

### 示例

需真实浏览器（Playwright Chromium）——示例约定的例外。页面在 document 冒泡阶段拦掉右键默认菜单（页面业务形态），测试经 Node 侧驱动观察拦截结果：

```js
import assert from 'node:assert/strict';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';
import browser from 'litenvi-node/lite-browser.mjs';

const moduleFile = new URL(import.meta.resolve('litenvi-node/lite-browser-events.mjs'));
liteFs.t_unmock();
liteHttp.t_unmock();
liteServer.t_unmock();
liteHttp.t_mock();
liteServer.t_mock();
try {
  const server = liteServer.createServer((req, res) => {
    if (req.url === '/vendor/litenvi-node/lite-browser-events.mjs') {
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end(liteFs.readFileSync(moduleFile));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><script type="importmap">'
      + '{"imports":{"litenvi-node/lite-browser-events.mjs":"/vendor/litenvi-node/lite-browser-events.mjs"}}'
      + '</script><script>document.addEventListener(\'contextmenu\', (event) => event.preventDefault());</script>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await browser.t_open();
  const page = browser.t_page();
  await page.goto(`http://127.0.0.1:${server.port}/`);

  // 测试在 Node 侧开始观察，用真实右键触发页面业务，读拦截结果
  await browser.t_events.t_watch(['contextmenu']);
  await page.mouse.click(10, 10, { button: 'right' });
  assert.deepEqual(await browser.t_events.t_calls(), [
    { type: 'contextmenu', defaultPrevented: true },
  ], '页面拦掉的右键应记录 defaultPrevented=true');
  await browser.t_events.t_unwatch();
  await browser.t_events.t_reset();
} finally {
  await browser.t_close();
  liteServer.t_unmock();
  liteHttp.t_unmock();
  liteFs.t_unmock();
}
console.log('lite-browser-events 页面示例通过');
```

### 行为规格与边界

- **未覆盖面**：不记录事件的其他字段（坐标、目标元素等），不观察不冒泡的事件类型，不提供捕获阶段监听；需要这些时在用例内用浏览器公开接口自行补充。
- **与 `lite-browser` 的分工**：页面端模块只管事件账本；Node 侧驱动、共享页承载与前置报错在 `lite-browser`。
- **模块级单例**：页面内同一 specifier（含动态 `import()`）共享同一实例；页面导航得到新实例，监听与账本随之消失。

## lite-ai-agent

`litenvi-node/lite-ai-agent.mjs` 模拟 Agent 宿主与应用交互：调用工具时，适配器自行运行执行前钩子、工具效果和执行后钩子。它不调用模型，也不启动真实 Agent 客户端。文件、命令和钩子全部经过 lite 门面，未 mock 时会产生真实 I/O。

### 初始化与工具接口

工具与补丁实现位于 `scripts/lib/i-ai-agent-tools.mjs` 和 `scripts/lib/i-ai-agent-patch.mjs`，由门面注入文件、进程和时钟依赖。公开工具方法显式定义在 `lite-ai-agent.mjs`，内部模块只提供 `i_` 协作方法，不将内部对象展开为公开接口。它们随包发布，但没有公开子路径；包名导入受 `exports` 限制，直接磁盘路径访问不属于公开接口。

唯一模块入口为 `initAdapter({ protocol = 'zcode', hooks?, pluginRoot?, cwd?, env? })`。每次调用创建独立实例，配置、文件读取状态和命令会话互不共享；不再公开协议登记表、配置加载、宿主构建或事件分发方法。

`hooks` 可省略；给出时是完整的 `{ hooks: { PreToolUse: [...] } }` 配置对象或 JSON 文件路径。初始化会读取、校验并快照配置。`cwd` 缺省为初始化时的当前目录，须为绝对路径。`env` 为字符串环境增量，`pluginRoot` 提供 `PLUGIN_ROOT` 和 `ZCODE_PLUGIN_ROOT`。工具成功结果直接返回，不附加统一的 `value`、`blocked` 包装。

| 宿主 | 工具 | 当前支持的调用面 |
|---|---|---|
| codex | `exec_command({ cmd, workdir?, yield_time_ms? })` | 执行命令，返回 `{ output, exit_code, wall_time_seconds, session_id? }`。未结束时 `exit_code` 为 null，带会话号；非零退出仍返回结果 |
| codex | `write_stdin({ session_id, chars?, yield_time_ms? })` | 向当前实例的会话写输入或轮询增量输出。单独的 Ctrl-C 字符发送 SIGINT；完成后删除会话，不重复运行完成钩子 |
| codex | `apply_patch(patchText)` | 接受 freeform 补丁字符串，返回成功说明文本 |
| zcode | `Bash({ command, timeout?, description? })` | 前台命令，超时单位毫秒，返回 `stdout`、`stderr`、`status`、`exitCode?`、`signal?`、`timedOut`、`interrupted` |
| zcode | `Read({ file_path, offset?, limit? })` | UTF-8 文本读取，返回 `type: 'text'`、`filePath`、`content`、`numLines`、`startLine`、`totalLines`；当前 offset 从 1 开始 |
| zcode | `Write({ file_path, content })` | 创建或覆盖文件，返回 `type: 'create'|'update'`、`filePath`、`content`、`structuredPatch`、`originalFile` |
| zcode | `Edit({ file_path, old_string, new_string, replace_all? })` | 精确替换，返回 `filePath`、`oldString`、`newString`、`originalFile`、`structuredPatch`、`userModified`、`replaceAll` |
| zcode | `apply_patch({ patch_text })` | 返回 `files`、`structuredPatch`、`summary`，保留 ZCode 的对象入参和返回形状 |

文件工具的 `file_path` 须为绝对路径。覆盖或编辑既有文件前，同一实例须先 Read；读取后被外部修改则须重读。自身 Write/Edit 会更新已知文件内容。Edit 的旧文本须存在，多处匹配须显式 `replace_all: true`。

### hooks 行为

- ZCode 保留工具名及原始入参。Codex 的 `exec_command` 在 hooks 中映射为 `Bash` 和 `{ command }`，`workdir` 同时决定钩子及命令目录；`write_stdin` 延续原命令，不创建新的终端调用事件。
- Codex 补丁的规范名是 `apply_patch`，输入 `{ command: patchText }`，matcher 也可以用 `Edit` 或 `Write` 别名；ZCode 补丁输入仍为 `{ patch_text }`。通过终端写文件只触发终端工具事件。
- 工具执行前触发 PreToolUse，完成后触发 PostToolUse，后者包含 `tool_response`。非零命令退出仍是命令结果。ZCode 工具抛错触发 PostToolUseFailure，载荷包含 `error`，随后保留原异常抛出。
- `process` handler 使用 command/args、`${ZCODE_PLUGIN_ROOT}` 字面占位符与毫秒 `timeoutMs`；`command` handler 使用 shell-quote 拆分命令串、变量展开与秒 `timeout`。钩子命令串不支持管道、重定向、通配等 Shell 语法；工具执行的命令串则交由 lite-child_process 的 Shell 能力处理。
- ZCode matcher 自动整词锚定；Codex matcher 直接作为正则。命中条目的全部 handler 先校验，再依配置顺序执行。
- 退出码 2、结构化 `permissionDecision: 'deny'` 或 `decision: 'block'` 拒绝工具调用，Promise 抛出带 `code: 'HOOK_BLOCKED'` 的错误。执行前拒绝不执行工具；执行后拒绝不能撤销已经产生的效果。结构化 `updatedInput` 用于随后的工具执行，执行阶段再次校验参数。
- 钩子其他非零退出、信号或超时为非阻断错误；无法启动属于装配错误，直接抛出。钩子超时采用 lite-child_process 的时钟，可注入 lite-timer。

### 基线与明确边界

契约核对日期：2026-11-30。本机 Codex App 内置 CLI `0.171.0-alpha.13.2`；ZCode `4.0.0`，其工具输入和结构化输出核对自安装包 `Contents/Resources/glm/zcode.cjs` 的工具 schema。Codex 工具与 hook 名称映射另参照 [官方 hooks 文档](https://learn.chatgpt.com/docs/hooks)。这是宿主工具的可测试子集，不保证所有客户端版本的完整结果相同。

当前不模拟：模型循环、权限审批 UI、完整 session/transcript/审计上下文、MCP 或其他远程工具、PTY、Shell/login 选择、按模型 token 截断、ZCode 后台命令、图片/PDF/编码转换、模糊编辑匹配、后台钩子、交互式 ask 与 continue:false。相关参数明确报错。没有 `runCmd`、`remoteCall` 或 `destroyAdapter`。长时间命令由调用方完成轮询或发送 Ctrl-C，卸载内存子进程世界会清理在途命令。

补丁支持 Add/Update/Delete/Move、顺序上下文块和 End of File 标记；按完整行精确匹配，不实现宿主的空白容错和模糊匹配。全部目标先校验再写入，重复目标或上下文错误不会留下此前文件的部分修改；不保证真实文件系统写入失败时的事务回滚。结构化差异复用 npm `diff@9.0.0`（BSD-3-Clause），不复制其源码。

### 示例

```js
import assert from 'node:assert/strict';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install as t_installOs } from 'litenvi-node/lite-cmd-os.mjs';
import { initAdapter } from 'litenvi-node/lite-ai-agent.mjs';

liteChildProcess.t_unmock();
liteFs.t_unmock();
liteFs.t_mock({ exclude: ['/usr'] });
liteChildProcess.t_mock();
t_installOs();
try {
  liteFs.mkdirSync('/mock/project', { recursive: true });
  const codex = initAdapter({ protocol: 'codex', cwd: '/mock/project' });
  const result = await codex.exec_command({ cmd: 'echo hello' });
  assert.equal(result.output, 'hello\n');
  assert.equal(result.exit_code, 0);

  const zcode = initAdapter({ protocol: 'zcode', cwd: '/mock/project' });
  const created = await zcode.Write({ file_path: '/mock/project/a.txt', content: 'before' });
  assert.equal(created.type, 'create');
  await zcode.Edit({ file_path: '/mock/project/a.txt', old_string: 'before', new_string: 'after' });
  assert.equal(liteFs.readFileSync('/mock/project/a.txt', 'utf8'), 'after');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
```

旧调用方需要迁移：`createHost/dispatchToolCall/invokeTool/runHooks/registerAdapter/getAdapter/loadHookConfig` 已移除。应用应按所模拟宿主调用具体工具，不能把仅执行守卫的旧 helper 直接改名后当成完整工具调用。

## 完整用例模板

把上面的装配纪律放进 `node:test`：场景注释、中文断言、起手复位、`try/finally` 收尾。被测入口 `report.mjs` 是真实业务源码。这份模板可直接通过本仓库的 ESLint 测试纪律规则。

```js
// 用 node --test 运行（或直接 node 本文件）
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install as t_installNode } from 'litenvi-node/lite-cmd-node.mjs';

// 被测入口 report.mjs 是真实业务源码（本目录），须在 exclude 中登记。
// 未 mock 时门面透传原生实现：这里的写入落在真实磁盘
const here = path.dirname(fileURLToPath(import.meta.url));
const report = path.join(here, 'report.mjs');
liteFs.t_unmock();
liteFs.writeFileSync(report, [
  "import liteFs from 'litenvi-node/lite-fs.mjs';",
  'try {',
  "  const tasks = JSON.parse(liteFs.readFileSync('/mock/task/list.json', 'utf8'));",
  '  console.log(`done ${tasks.filter(task => task.done).length}/${tasks.length}`);',
  '} catch (error) {',
  "  if (error.code === 'EACCES') {",
  "    console.error('cannot read task list');",
  '    process.exitCode = 3;',
  '  } else {',
  '    throw error;',
  '  }',
  '}',
  '',
].join('\n'));
after(() => { liteFs.t_unmock(); liteFs.rmSync(report, { force: true }); });

/** 场景：报告器从内存卷读取任务列表，读失败时按业务约定退出 3。 */
test('报告器：读取内存任务并输出汇总', async function testReportReadsMemoryTasks() {
  liteFs.t_unmock(); // 起手复位：门面状态是进程级单例
  liteChildProcess.t_unmock();
  liteFs.t_mock({ exclude: [here] });
  liteChildProcess.t_mock();
  t_installNode();
  let remove;
  try {
    // 输入：内存卷预置业务数据
    liteFs.mkdirSync('/mock/task', { recursive: true });
    liteFs.writeFileSync('/mock/task/list.json', JSON.stringify([{ title: 'a', done: true }, { title: 'b', done: false }]));

    // node 脚本只有异步执行面：spawn + waitForClose 收集输出与退出码
    const run = async () => {
      const child = liteChildProcess.spawn('node', [report], { cwd: '/mock/task' });
      let stdout = '', stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      const { code } = await liteChildProcess.waitForClose(child);
      return { code, stdout, stderr };
    };

    // 注入读失败故障，验证业务容错路径
    remove = liteFs.t_inject({ op: 'readFileSync', path: '/mock/task/list.json', code: 'EACCES' });
    const damaged = await run();
    remove();
    remove = undefined;
    // 预期 1：读失败按业务约定退出 3，不伪造成功
    assert.equal(damaged.code, 3, '读失败应按业务约定退出 3');
    assert.equal(damaged.stderr, 'cannot read task list\n', '应向 stderr 报告业务诊断');

    // 预期 2：移除注入后同一入口真实计算并输出汇总
    const good = await run();
    assert.equal(good.code, 0, '正常路径应成功退出');
    assert.equal(good.stdout, 'done 1/2\n', '汇总应来自真实计算');
  } finally {
    remove?.();
    liteChildProcess.t_unmock();
    liteFs.t_unmock();
  }
});
```

## 方法隔离与接口清单

方法按用途分为四类：

- `f_`：文件私有，不导出。
- `i_`：仅供同一包内模块协作。
- `t_`：测试专用，只允许测试代码及其夹具引用或调用；生产代码不得导入、读取、转存或调用。
- 无前缀：公共运行接口，生产代码与测试均可使用。

访问约定由 ESLint 规则校验（`no-wrong-access-level`、`no-out-of-level-access`）；没有运行时访问限制，命名不替代运行时安全隔离。

**测试专用接口**：`t_mock/t_unmock/t_inject`、`lite-fs` 的 `t_isPassthrough` 与 `t_stageStdin/t_releaseStdin`、子进程的 `t_calls/t_reset`、服务端的 `t_port/t_requests/t_resetRequests`、进程的 `t_exitCodes`、Node 时钟的 `t_advanceMs`、浏览器时钟的 `t_fireSingalTimeout/t_tickIntervals`、命令管理器的 `t_defineUserCommand/t_defined`、命令集的 `t_install/t_commands`，以及命令句柄的 `t_inject/t_onRun/t_impl`。不保留旧的无前缀别名；时钟具名导出也使用新名称。原生 API 和请求/响应数据字段保持原名。

**内部接口**（调用方不应触碰）：`mgr.i_defineCommand/i_resolve`、命令条目的 `i_takeFault/i_runSync`、`liteProcess` 模块的 `i_commandContext`、`liteChildProcess.i_signal`、`lite-fs` 的 `i_bindStdinScope/i_stageStdin/i_releaseStdin/i_isMemoryPath/i_memoryToken`，以及 `i-http-transport.mjs` 的所有 `i_` 接口。HTTP 服务路由由服务端向 transport 登记，客户端和 socket 前端通过同一管线分派。`lite-cmd-node/-os` 只导出测试专用的 `t_install()` 与 `t_commands()`，命令表与 Node 路径常量不对外导出；`lite-cmd-git` 只导出测试专用的 `t_install()`，仅显式调用后安装命令，不导出原始命令条目。`f_installArgv`、`f_liveRequests` 与 exec/shell 辅助方法保持文件内私有；`lite-cmd-mgr` 的 `f_install()` 仅在本文件内使用，不挂到默认导出对象。

**公共接口的边界**：`t_mock()` 返回公共门面，私有运行态不作为返回值暴露。`isMocked()` 是公开的状态查询；`liteFs.markPersistent()` 是公开的持久目录配置，均允许测试使用。命令实现（含 `t_defineUserCommand` 的实现对象）统一声明 `i_run/i_runSync`，仅供包内执行层分派，不保留 `run/runSync` 别名。外部调用方使用 `child_process` 的 `spawn/spawnSync`、`exec/execSync` 或 `execFile/execFileSync` 执行命令；`mgr.command(...)` 同时供包内执行层查询命令；测试通过该句柄配置 `t_inject/t_onRun`。`lite-ai-agent` 只导出公共接口（没有 `t_` 与 `i_` 接口）：工具结果对象是普通数据，不继承接口访问级别，仅 `initAdapter` 为模块入口，具体工具随宿主返回；配置加载与事件分发不公开。
