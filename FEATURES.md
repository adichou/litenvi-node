# 功能总览

[中文](./FEATURES.md) | [English](./FEATURES_en.md)

本文回答「litenvi-node 能帮我做什么、从哪个模块入手」。只列已经发布的能力；每个功能的接口细节、可执行示例和行为边界在 [FEATURE.md](FEATURE.md) 对应章节，操作步骤见 [GUIDE.md](GUIDE.md)，各版变化见 [CHANGELOG.md](CHANGELOG.md)。

## 它解决什么问题

写测试时，你往往不想真的写磁盘、起子进程、连网络、等时间。litenvi-node 把这些环境边界做成可切换的「门面」：业务代码照常 import `litenvi-node/lite-*.mjs`，平时是原生实现，测试里调用 `t_mock()` 就切到内存世界。业务逻辑跑的仍是完整的生产代码，被替换的只有环境本身。

## 能力一览

| 你想做的事 | 用哪个模块 | 能做到什么 |
|---|---|---|
| 不碰真实磁盘地读写文件 | `lite-fs` | 内存文件系统。只把声明过的目录留在真实磁盘，其余路径全部进内存，越界写不会穿透 |
| 在进程内执行命令，不起子进程 | `lite-child_process` | `spawn` / `exec` / `spawnSync` 等入口照常可用，命令交给内存命令分派，输出、退出码与真实子进程口径一致 |
| 模拟 `node`、`npm` | `lite-cmd-node` | 版本探测、运行脚本、`npm run`、本地安装与打包；内置 `node --test` 运行器跑真实测试并算真实覆盖率，可指定报告器与输出目标 |
| 模拟 Git | `lite-cmd-git` | 提交、分支、暂存区、日志、两个提交的文件差异等常用子命令 |
| 模拟系统命令 | `lite-cmd-os` | `ls` / `cat` / `mkdir` / `rm` / `cp` / `mv` 与 `cd` / `exit` |
| 定义自己的命令或改写已有命令的行为 | `lite-cmd-mgr` | 登记临时命令、给命令挂行为钩子、注入故障 |
| 假装在不同的目录、参数、环境变量下运行 | `lite-process` | 覆盖 cwd / argv / env / pid；`exit()` 不结束进程，只记录退出意图 |
| 让「用户目录」「临时目录」指向测试世界 | `lite-os` | 按需覆盖 homedir / tmpdir / platform 等只读信息 |
| 不联网地发 HTTP 请求 | `lite-http` | 请求走内存传输，不外联；可按规则注入故障应答 |
| 在进程内起 HTTP 服务 | `lite-server` | 多个服务同时监听；可只登记虚拟域名端口，也可绑定真实回环端口供浏览器访问 |
| 让时间停下来或快进 | `lite-timer` | 冻结时钟，定时器只在测试推进时间时触发 |
| 用真实浏览器跑页面测试 | `lite-browser` | 共享一个 Playwright 浏览器实例，默认无头 |
| 读写页面剪贴板 | `lite-browser-clipboard` | 页面照常调用剪贴板接口，测试里切到内存剪贴板 |
| 观察页面事件 | `lite-browser-events` | 记录页面上发生的事件类型，不改变传播 |
| 测试 AI Agent 的工具调用 | `lite-ai-agent` | 在测试里调用 Codex / ZCode 风格的宿主工具（执行命令、读写文件、打补丁），自动触发前后钩子 |

## TypeScript 项目怎么用

- **导入即有类型**：每个对外导出的 `lite-*.mjs` 门面都带有同名的手写声明文件（`scripts/lite-*.d.mts`）。TypeScript 项目照常写 `import liteFs from 'litenvi-node/lite-fs.mjs'`，`moduleResolution` 为 `node16` / `nodenext` / `bundler` 时都会解析到声明；`strict` 下的隐式 `any` 报错（TS7016）不再出现。
- **能获得什么类型**：默认导出与命名导出逐一对齐实际实现——公共接口、`t_` 测试接口、`i_` 协作接口都按实际导出声明。镜像原生模块的门面（`lite-fs` / `lite-child_process` / `lite-http` / `lite-os` / `lite-server` / `lite-process`）在原生面上复用 `@types/node` 的原生签名，附加的 `t_mock` / `t_inject` 等接口按实现声明；调用不存在的方法、传错参数类型在编译期就会被拦下。访问级别约束（`t_` 仅测试、`i_` 仅包内）仍由 ESLint 规则负责，声明只负责类型面。
- **消费方无须依赖 typescript**：本仓库 `devDependencies` 里的 `typescript`（及其配套 `@types/node`）只是本仓库自身对声明文件做类型检查的工具，随源码一起开发维护；消费方项目无须安装或对齐这个版本，npm 安装本包后声明文件随包发布（`files` 白名单已覆盖）。

## 本版（1.2.0）新增与修复

- **测试报告可以同时送到多个地方**：内置 `node --test` 支持 `--test-reporter` 与 `--test-reporter-destination`，两个参数可重复并按顺序一一对应。详见 [GUIDE 的 3.2 节](GUIDE.md)。
- **两个提交之间改了哪些文件**：内存 Git 的 `git diff --name-only --no-renames <基线> <目标>` 修复了返回空清单的问题。详见 [GUIDE 的 3.3 节](GUIDE.md)。

## 它不代替什么

- 内存 Git、内置的 `node` / `npm`、浏览器相关组件都是模拟实现，覆盖常用子命令与参数，不代表真实工具的全部行为；遇到未实现的部分会明确报错，而不是悄悄成功。
- 它不是真实网络、真实浏览器或平台验收的替代品；需要真实环境的验证仍要单独做。
- 每个门面的状态在进程内是单例，用完必须在 `try/finally` 里 `t_unmock()` 归位。
