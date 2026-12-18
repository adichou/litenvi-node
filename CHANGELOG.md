# 更新日志

[中文](./CHANGELOG.md) | [English](./CHANGELOG_en.md)

按版本从新到旧记录每版带来的变化。只写已经合入版本的内容；各功能的完整用法见 [FEATURES.md](FEATURES.md)，上手步骤见 [GUIDE.md](GUIDE.md)。

## 1.3.0

- 内存 Git 支持 `git commit --amend --no-edit`，可将暂存区改动加入最近一次提交并沿用提交说明。
- 公开的 `lite-*.mjs` 门面随包提供 TypeScript 类型声明。
- 通过 `lite-timer.t_pendingCount()` 查询等待触发的虚拟定时器数量。
- 开发依赖 `atb-eslint-plugin` 升级到 1.3.0，支持对 TypeScript 测试执行 ESLint。

## 1.2.0

本版有三处变化：内置的 `node --test` 可以指定报告器和输出目标了；内存 Git 比较两个提交的文件差异不再返回空清单；页面时钟门面 `lite-browser-timer` 被移除，页面时钟改用 Playwright 自带的 `page.clock`。

### 新增

- **内置 `node --test` 支持 `--test-reporter` 与 `--test-reporter-destination`**。在内存世界里运行测试时，可以把结果同时交给多个报告器：例如把 TAP 送到标准输出，同时让一个自定义报告器把每条用例的结果写进文件。要点：
  - 两个参数都可以重复，按出现顺序一一对应（第 i 个报告器的输出送到第 i 个目标）；个数不相等时命令直接失败、不运行测试，报错文字与真实 node 一致。
  - 报告器是内置的 `tap`、`spec`，或一个自定义报告器文件的路径（须是真实磁盘上的文件）。
  - 目标是 `stdout`、`stderr` 或文件路径。报告文件落在哪里遵守 `lite-fs`：在 `exclude` 目录内是真实磁盘文件，否则只写进内存卷。
  - 测试只执行一遍，结果分发给所有报告器；可以与覆盖率参数同时使用；经 `npm run <脚本> -- …` 追加同样生效。
  - 此前带上这两个参数会直接报「测试运行参数未实现」，测试根本不运行。不带这两个参数时行为不变。
- `.gitignore` 增加 `node_modules`（不带斜杠，忽略软链接）与 `agent-team-board/runtime/`。

### 修复

- **内存 Git 的 `git diff --name-only --no-renames <基线> <目标>` 现在会列出两个提交之间的文件差异**。此前这条命令成功退出却返回空清单，依赖它核对「改了哪些文件」的程序会误判为没有变化。现在输出与真实 Git 一致：新增、删除和内容变化的文件各占一行，没有差异时为空；提交引用无法解析时以非 0 退出并指出无效引用。

### 移除

- **页面时钟门面 `litenvi-node/lite-browser-timer.mjs` 已移除**，`lite-browser` 上对应的 `t_timer` 驱动一并移除。1.1.0 里用它挂起页面超时信号和周期定时的写法在 1.2.0 不再可用；页面时钟改为使用 Playwright 自带的 `page.clock`（`page.clock.install()` 安装、`page.clock.runFor(ms)` 推进），用法见 [GUIDE.md](GUIDE.md) 的浏览器一节。

### 已知差异

- 带报告器参数运行时，报告器找不到、目标文件打不开、取值位置紧跟另一个选项这三种失败，退出码是 1；真实 node 是 7 或 9。报错文字中的错误码与路径不受影响。

更早版本的变化暂未补录。
