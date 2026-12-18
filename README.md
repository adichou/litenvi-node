# litenvi-node

[中文](./README.md) | [English](./README_en.md)

通过 `lite-*` 门面装配 Node 与浏览器测试环境。默认透传原生实现；显式 `t_mock()` 后使用内存文件系统、命令执行、Git、HTTP 或可控时钟。业务逻辑与路由仍来自完整生产源码。

旧的 `environment.mjs`、VM/原生 worker 装配、快照与旧浏览器适配入口已退役。调用方直接使用 lite 门面。

## 本版新变化（1.3.0）

- 内存 Git 支持 `git commit --amend --no-edit`，可将暂存区改动加入最近一次提交并沿用提交说明。
- 公开的 `lite-*.mjs` 门面随包提供 TypeScript 类型声明。
- 通过 `lite-timer.t_pendingCount()` 查询等待触发的虚拟定时器数量。
- 开发依赖 `atb-eslint-plugin` 升级到 1.3.0，支持对 TypeScript 测试执行 ESLint。

完整说明见 [CHANGELOG.md](CHANGELOG.md)，上手步骤见 [GUIDE.md](GUIDE.md)。

## 安装

```sh
npm install litenvi-node
```

纯 ESM 包，经 `litenvi-node/lite-*.mjs` 子路径导入。

## TypeScript

TypeScript 项目直接按包名子路径导入即可，无须自己写 `declare module` 垫片：每个对外导出的 `lite-*.mjs` 门面都带有同名的手写声明文件，`moduleResolution` 为 `node16` / `nodenext` / `bundler` 时导入即获得默认导出、命名导出（含 `t_` 测试接口）的完整类型。本仓库 `devDependencies` 里的 `typescript` 只是本仓库自身的类型检查工具，消费方无须依赖它。详见 [FEATURES 的「TypeScript 项目怎么用」](FEATURES.md#typescript-项目怎么用)。

## 核心模型

- **默认透传**：未 mock 时逐字透传原生实现，生产行为不变。业务代码统一 import `litenvi-node/lite-*.mjs`（代替 `node:fs`、`node:child_process`、`node:http`、`process` 等）。
- **测试开关**：`t_mock()` 打开内存世界，`t_unmock()` 回到真实。被切换的只有环境边界，业务逻辑与路由跑的始终是完整生产源码。
- **模块级单例**：同进程内经同一 specifier 导入（含动态 `import()`）共享同一实例；每个用例须在 `try/finally` 里归位所有 mock 过的门面。
- **方法隔离**：`t_` 仅测试代码可用，生产代码不得调用；`i_` 仅包内协作；`f_` 文件私有；无前缀为公共接口。

## 模块地图

| 模块 | 代替的原生面 | 说明 | 使用说明与示例 |
|---|---|---|---|
| `lite-fs.mjs` | `node:fs` | 黑名单制内存卷：`exclude` 外全部落内存，越界写不穿透真实磁盘 | [lite-fs](FEATURE.md#lite-fs) |
| `lite-os.mjs` | `node:os` | `homedir/tmpdir` 等路径锚点与只读标识按键覆盖 | [lite-os](FEATURE.md#lite-os) |
| `lite-process.mjs` | `process` | `cwd/argv/env/pid` 假世界，`exit()` 记录退出意图 | [lite-process](FEATURE.md#lite-process) |
| `lite-process-exit-error.mjs` | — | 公开的退出异常类型 `ProcessExitError` | [lite-process-exit-error](FEATURE.md#lite-process-exit-error) |
| `lite-child_process.mjs` | `node:child_process` | 内存命令分派，不启动 OS 子进程 | [lite-child_process](FEATURE.md#lite-child_process) |
| `lite-cmd-mgr.mjs` | —（命令内核） | 命令登记表、PATH 解析、行为钩子与故障注入 | [lite-cmd-mgr](FEATURE.md#lite-cmd-mgr) |
| `lite-cmd-node.mjs` | —（命令集） | node / npm 命令，含内置 `node --test` 运行器（支持报告器与输出目标参数）与本地 npm 安装 | [lite-cmd-node](FEATURE.md#lite-cmd-node) |
| `lite-cmd-os.mjs` | —（命令集） | `ls/cat/mkdir/rm/cp/mv` 等文件命令与 `cd/exit` 内建 | [lite-cmd-os](FEATURE.md#lite-cmd-os) |
| `lite-cmd-git.mjs` | —（命令集） | 内存 Git：提交、分支、暂存区与索引锁 | [lite-cmd-git](FEATURE.md#lite-cmd-git) |
| `lite-http.mjs` | `node:http` / `node:https` 客户端 | 内存传输：不外联，按注入规则应答 | [lite-http](FEATURE.md#lite-http) |
| `lite-server.mjs` | `http.createServer` | 多服务内存 listen（virtual 域名）与回环 socket | [lite-server](FEATURE.md#lite-server) |
| `lite-timer.mjs` | 定时器与 `Date` | 冻结时钟，只在 `t_advanceMs` 推进时派发；`t_pendingCount` 只读查询挂起定时器数 | [lite-timer](FEATURE.md#lite-timer) |
| `lite-browser.mjs` | Playwright 浏览器 | 共享单例页面承载，`t_clipboard` / `t_events` 驱动页面端门面（接口均为 `t_` 测试专用） | [lite-browser](FEATURE.md#lite-browser) |
| `lite-browser-clipboard.mjs` | 页面 `navigator.clipboard` | 剪贴板门面：`writeText` / `readText` 供页面生产使用，`t_mock()` 后为内存剪贴板（可挂起写入、放行完成） | [lite-browser-clipboard](FEATURE.md#lite-browser-clipboard) |
| `lite-browser-events.mjs` | 页面 `window` 事件 | 冒泡阶段事件观察：只记录类型与 defaultPrevented，不改传播 | [lite-browser-events](FEATURE.md#lite-browser-events) |
| `lite-ai-agent.mjs` | —（AI Agent 宿主钩子） | 初始化独立 Codex / ZCode 适配器，调用各宿主工具并自动触发 hooks | [lite-ai-agent](FEATURE.md#lite-ai-agent) |

包内 `i-http-transport.mjs` 是 `lite-http` 与 `lite-server` 共用的内部管线，不对外导出。

## 快速上手

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';

// 业务代码统一 import 门面；未 mock 时逐字透传原生实现
liteFs.t_unmock();
liteFs.t_mock({ exclude: [path.dirname(fileURLToPath(import.meta.url))] }); // exclude 外全部落内存卷
try {
  liteFs.mkdirSync('/app', { recursive: true });
  liteFs.writeFileSync('/app/hello.txt', 'hello');
  assert.equal(liteFs.readFileSync('/app/hello.txt', 'utf8'), 'hello', '内存卷应读回写入内容');
} finally {
  liteFs.t_unmock(); // 归位：门面状态是进程级单例
}
console.log('litenvi-node 快速上手通过');
```

## 使用前须知

- **`lite-fs` 是黑名单制**：`t_mock({ exclude })` 的 `exclude` 须非空，声明留在真实磁盘的源码或静态资源目录；其余路径全部落内存卷。
- **命令集必须显式 `t_install()`**：仅导入 `lite-cmd-node` / `lite-cmd-os` / `lite-cmd-git` 不会登记命令，未安装时执行返回 `ENOENT`。
- **要共享单例状态，必须经同一 specifier 导入**：`'litenvi-node/lite-fs.mjs'` 与相对路径导入是两个实例。

## 文档

| 文档 | 内容 |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | 各版本带来了什么变化 |
| [FEATURES.md](FEATURES.md) | 按能力分类的功能总览：能做什么、从哪个模块入手 |
| [GUIDE.md](GUIDE.md) | 上手教程：安装、第一次使用、常见任务 |
| [FEATURE.md](FEATURE.md) | 逐模块的接口、使用说明、可执行示例与行为边界（行为规格） |
| [AGENTS.md](AGENTS.md) | 模块地图、方法隔离契约与开发流程（贡献者与 Agent 阅读） |
| `skills/litenvi-node-use/`、`skills/litenvi-node-dev/` | 使用侧 / 开发侧的 Agent 操作指南 |

## 验证

运行 `npm test`（先 lint 再跑全量用例）。通用环境测试与项目的业务测试互补；内存 Git、工具链和浏览器组件模拟不代表真实网络、真实浏览器或平台验收。

文档与实现的对齐由 AI 按语义校验，不由测试守护；测试守护模块行为口径（每个模块测试文件含包自引用单例检查）。示例代码块均可真实执行（需真实浏览器/外部服务的示例除外）：块内只用包自引用 specifier、自带归位。

## 许可

[MIT](LICENSE)
