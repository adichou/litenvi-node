# API 参考 — JS 接口

[中文](./API-export.md) | [English](./API-export_en.md)

本文列出 litenvi-node 1.2.0 每个 JS 入口对外提供的成员：谁能调用、做什么。接口的完整用法、示例和行为边界见 [FEATURE.md](FEATURE.md) 对应章节，上手步骤见 [GUIDE.md](GUIDE.md)。

本文只收录两类成员：**公共**（无前缀，生产代码和测试都可以用）和**测试专用**（`t_` 前缀，只能出现在测试与测试夹具里）。`i_`（仅包内协作）、`f_`（文件私有）前缀的成员不收录，也不要在业务代码里使用。

## 入口清单

`package.json` 用通配键配置了导出：`"./lite-*.mjs"` → `"./scripts/lite-*.mjs"`，没有 `main`。也就是说，`scripts/` 下的每个 `lite-*.mjs` 都是一个独立入口，按 `import liteFs from 'litenvi-node/lite-fs.mjs'` 的方式导入，共 16 个。

| 导入路径 | 导出形态 | 一句话说明 |
|---|---|---|
| `litenvi-node/lite-fs.mjs` | 默认导出 + 2 个具名导出 | `node:fs` 门面，内存文件系统 |
| `litenvi-node/lite-os.mjs` | 默认导出 | `node:os` 门面，路径锚点按键覆盖 |
| `litenvi-node/lite-process.mjs` | 具名导出 `liteProcess` | `process` 门面，假的 cwd / argv / env / pid |
| `litenvi-node/lite-process-exit-error.mjs` | 具名导出 `ProcessExitError` | 公开的退出异常类型 |
| `litenvi-node/lite-child_process.mjs` | 默认导出 | `node:child_process` 门面，内存命令分派 |
| `litenvi-node/lite-cmd-mgr.mjs` | 默认导出 | 命令内核：登记表、行为钩子与故障注入 |
| `litenvi-node/lite-cmd-node.mjs` | 具名导出 `t_install` / `t_commands` | node / npm 命令集 |
| `litenvi-node/lite-cmd-os.mjs` | 具名导出 `t_install` / `t_commands` | 系统命令集 |
| `litenvi-node/lite-cmd-git.mjs` | 具名导出 `t_install` | Git 命令集 |
| `litenvi-node/lite-http.mjs` | 默认导出 | `node:http` / `node:https` 客户端门面 |
| `litenvi-node/lite-server.mjs` | 默认导出 | `http.createServer` 门面 |
| `litenvi-node/lite-timer.mjs` | 默认导出 + 9 个具名导出 | 定时器与 `Date`，虚拟时钟 |
| `litenvi-node/lite-browser.mjs` | 默认导出 | Playwright 共享浏览器（全部为测试专用） |
| `litenvi-node/lite-browser-timer.mjs` | 默认导出 + 7 个具名导出 | 页面超时信号与周期定时门面 |
| `litenvi-node/lite-browser-clipboard.mjs` | 默认导出 + 8 个具名导出 | 页面剪贴板门面 |
| `litenvi-node/lite-browser-events.mjs` | 默认导出 + 4 个具名导出 | 页面事件观察 |
| `litenvi-node/lite-ai-agent.mjs` | 默认导出 + 具名导出 `initAdapter` | AI Agent 宿主工具 |

## 各入口成员

「公共」列标 ✅ 表示生产代码可用；「测试专用」列标 ✅ 表示只能写在测试里。

### lite-fs.mjs

默认导出是 `node:fs` 的门面：未 mock 时透传全部原生成员；`t_mock()` 后按路径分流到内存实现或真实 fs。

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| 原生 `fs` 同名成员 | ✅ | | `readFileSync`、`writeFileSync`、`promises` 等全部原生接口 |
| `isMocked()` | ✅ | | 当前是否处于内存世界 |
| `markPersistent(dir)` | ✅ | | 登记跨卷复位仍保留的持久根，一般由库内部使用 |
| `t_mock({ exclude })` | | ✅ | 进入内存世界；`exclude` 是留在真实磁盘的目录清单，须非空 |
| `t_unmock()` | | ✅ | 回到真实 fs，内存卷与注入规则一并丢弃 |
| `t_inject({ op?, path?, code?, error?, wait? })` | | ✅ | 给内存操作注入错误或挂起异步读写，返回移除函数 |
| `t_isPassthrough(path)` | | ✅ | 查询路径是否位于真实透传域 |
| `t_stageStdin(data)`（具名导出） | | ✅ | 为 fd 0 装配暂存输入 |
| `t_releaseStdin()`（具名导出） | | ✅ | 复位 fd 0 暂存 |

### lite-os.mjs

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `homedir()`、`tmpdir()`、`platform()`、`arch()`、`hostname()`、`EOL` | ✅ | | 与 `node:os` 同名；未覆盖的值与本机一致 |
| `isMocked()` | ✅ | | 是否已有覆盖 |
| `t_mock({ homedir?, tmpdir?, platform?, arch?, hostname? })` | | ✅ | 按键覆盖，重复调用按键合并 |
| `t_unmock()` | | ✅ | 移除全部覆盖 |

### lite-process.mjs

具名导出 `liteProcess`，没有默认导出。

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `cwd()`、`chdir(dir)` | ✅ | | 当前目录及其切换 |
| `argv`、`env`、`pid` | ✅ | | 进程标识（属性） |
| `platform`、`version` | ✅ | | 只读标识，与本机一致 |
| `execPath` | ✅ | | 假世界里是 node 命令的实现路径，真实世界透传 |
| `exit(code)`、`kill(pid, signal?)` | ✅ | | 退出意图与信号投递；假世界里 `exit` 抛 `ProcessExitError` |
| `t_mock({ cwd, argv?, env?, pid? })` | | ✅ | 进入假世界，`cwd` 必填 |
| `t_unmock()` | | ✅ | 回到真实透传 |
| `t_exitCodes()` | | ✅ | 读出已记录的退出意图 |

### lite-process-exit-error.mjs

具名导出类 `ProcessExitError`（继承 `Error`），没有默认导出。假世界里调用 `liteProcess.exit(code)` 时抛出，退出码记录在案。

### lite-child_process.mjs

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `spawn(...)`、`spawnSync(...)` | ✅ | | 内存命令的异步 / 同步执行 |
| `exec(...)`、`execSync(...)` | ✅ | | 经内存 `/bin/sh -c` 执行命令字符串 |
| `execFile(...)`、`execFileSync(...)` | ✅ | | 按字面参数执行，不经 shell |
| `waitForClose(child)` | ✅ | | 等子进程关闭并取终态 `{ code, signal }` |
| `t_mock({ timers? })` | | ✅ | 切到内存命令分派 |
| `t_unmock()` | | ✅ | 回到原生执行 |
| `t_calls()` | | ✅ | 调用账本，每条 `{ command, args, options }` |
| `t_reset()` | | ✅ | 只清账本 |

### lite-cmd-mgr.mjs

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `command(nameOrPath)` | ✅ | | 取命令句柄，未登记返回 `null` |
| 命令句柄 `.path`、`.execPath` | ✅ | | 命令的登记路径与可执行路径 |
| 命令句柄 `.t_onRun(handler)` | | ✅ | 行为钩子，同时拦截同步与异步执行；传 `null` 移除 |
| 命令句柄 `.t_inject(fault)` | | ✅ | 故障或检查点注入，返回移除函数 |
| 命令句柄 `.t_impl()` | | ✅ | 返回命令实现对象，供用例核对 |
| `t_defineUserCommand(name, impl)` | | ✅ | 登记用户级临时命令 |
| `t_defined()` | | ✅ | 已定义命令的完整路径清单 |

### lite-cmd-node.mjs、lite-cmd-os.mjs

两个模块导出相同，都没有默认导出。命令集不会因导入而生效，必须调用 `t_install()`。

| 具名导出 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `t_install()` | | ✅ | 显式安装命令集，重复调用幂等 |
| `t_commands()` | | ✅ | 命令登记表本体，供用例核对 |

### lite-cmd-git.mjs

| 具名导出 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `t_install()` | | ✅ | 显式安装 Git 命令；只导入不安装时执行会返回 `ENOENT` |

### lite-http.mjs

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `request(...)`、`get(...)` | ✅ | | 对应 `http.request` / `http.get` |
| `httpsRequest(...)`、`httpsGet(...)` | ✅ | | 对应 `https.request` / `https.get` |
| `isMocked()` | ✅ | | 是否已切到内存传输 |
| `t_mock()` | | ✅ | 设置内存 http 实现 |
| `t_unmock()` | | ✅ | 回到真实实现，注入规则一并丢弃 |
| `t_inject({ url?, method?, path?, query?, status?, wait?, once?, … })` | | ✅ | 传输层故障注入，请求不会到达服务端；返回移除函数 |

### lite-server.mjs

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `createServer(handler)` | ✅ | | 未 mock 时透传 `http.createServer`，mock 后登记内存服务 |
| `isMocked()` | ✅ | | 是否已切到内存服务 |
| `t_mock()` | | ✅ | 换内存实现 |
| `t_unmock()` | | ✅ | 回到真实 `createServer` |
| `t_port()` | | ✅ | 首个在监听的回环服务端口，没有则 `null` |
| `t_inject(fault)` | | ✅ | 响应阶段故障注入，返回移除函数 |
| `t_requests()` | | ✅ | 请求观测账本快照 |
| `t_resetRequests()` | | ✅ | 清空账本 |

### lite-timer.mjs

默认导出包含下表全部成员；其中 `setTimeout`、`clearTimeout`、`setInterval`、`clearInterval`、`Date`、`t_mock`、`t_unmock`、`t_advanceMs`、`now` 另有同名具名导出，供注入到被测模块时按名导入。

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `setTimeout`、`clearTimeout`、`setInterval`、`clearInterval` | ✅ | | 未 mock 时原样转发原生实现 |
| `Date` | ✅ | | `now()`、`new Date()`、`Date()` 走虚拟时钟，其余静态方法透传原生 |
| `now()` | ✅ | | 当前时刻（虚拟或真实） |
| `t_mock({ now? })` | | ✅ | 进入虚拟时钟，`now` 为起始时刻 |
| `t_advanceMs(ms)` | | ✅ | 推进时钟并触发到期的定时器 |
| `t_unmock()` | | ✅ | 丢弃在途定时器，恢复原生 |

### lite-browser.mjs

默认导出的成员全部是测试专用，需要真实浏览器（Playwright）。

| 成员 | 测试专用 | 说明 |
|---|---|---|
| `t_open({ locale, permissions, headless })` | ✅ | 启动或复用共享浏览器，默认无头 |
| `t_page()` | ✅ | 共享页 |
| `t_context()` | ✅ | 共享浏览器上下文 |
| `t_close()` | ✅ | 关停并清空单例 |
| `t_clipboard` | ✅ | 页面剪贴板驱动 |
| `t_events` | ✅ | 页面事件观察驱动 |
| `t_timer` | ✅ | 页面定时门面驱动 |

### lite-browser-timer.mjs

默认导出包含下表全部成员，且全部另有同名具名导出。页面代码显式导入使用；控制代码必须运行在页面内的同一模块实例上。

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `AbortSignal` | ✅ | | 超时信号门面，保留原生原型与其他静态方法 |
| `setInterval`、`clearInterval` | ✅ | | 周期定时代理 |
| `t_mock()` | | ✅ | 挂起超时信号与周期定时 |
| `t_fireSingalTimeout()` | | ✅ | 以原生 `TimeoutError` 触发当前批次挂起的信号 |
| `t_tickIntervals()` | | ✅ | 推进当前周期一轮并等待回调完成 |
| `t_unmock()` | | ✅ | 以 `AbortError` 清理挂起的信号，恢复默认行为 |

### lite-browser-clipboard.mjs

默认导出包含下表全部成员，且全部另有同名具名导出。

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `writeText(text)`、`readText()` | ✅ | | 页面生产使用；默认透传 `navigator.clipboard` |
| `t_mock({ text?, writeError?, readError?, writeWait? })` | | ✅ | 切到内存剪贴板；重复调用是全新的剪贴板 |
| `t_unmock()` | | ✅ | 回到透传，挂起中的写入以 `AbortError` 结束 |
| `t_calls()` | | ✅ | 调用账本，每条 `{ method, text }` |
| `t_reset()` | | ✅ | 清空账本与内容 |
| `t_pendingWrites()` | | ✅ | 当前挂起的写入条数 |
| `t_releaseWrites()` | | ✅ | 放行挂起的写入并关闭闸门，返回条数 |

### lite-browser-events.mjs

默认导出包含下表全部成员，且全部另有同名具名导出。

| 成员 | 测试专用 | 说明 |
|---|---|---|
| `t_watch(types)` | ✅ | 开始观察一组事件类型 |
| `t_unwatch()` | ✅ | 停止观察并清空账本 |
| `t_calls()` | ✅ | 账本，每条 `{ type, defaultPrevented }` |
| `t_reset()` | ✅ | 只清空账本 |

### lite-ai-agent.mjs

唯一入口是 `initAdapter`（既有具名导出，也是默认导出的唯一成员）。

| 成员 | 公共 | 测试专用 | 说明 |
|---|---|---|---|
| `initAdapter({ protocol, hooks?, pluginRoot?, cwd?, env? })` | ✅ | | 创建一个独立的宿主实例；`protocol` 取 `'zcode'`（缺省）或 `'codex'` |

实例上提供的工具如下：

| protocol | 工具 | 作用 |
|---|---|---|
| `codex` | `exec_command({ cmd, workdir?, yield_time_ms? })` | 执行命令 |
| `codex` | `write_stdin({ session_id, chars?, yield_time_ms? })` | 向会话写输入或轮询输出 |
| `codex` | `apply_patch(patchText)` | 应用补丁 |
| `zcode` | `Bash({ command, timeout?, description? })` | 执行命令 |
| `zcode` | `Read({ file_path, offset?, limit? })` | 读取文本文件 |
| `zcode` | `Write({ file_path, content })` | 创建或覆盖文件 |
| `zcode` | `Edit({ file_path, old_string, new_string, replace_all? })` | 精确替换文本 |
| `zcode` | `apply_patch({ patch_text })` | 应用补丁 |
