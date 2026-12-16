# REQ-20261216-001 新增 lite-cmd-swift：swift 命令的可配置替身（应答槽位、调用账本、Swift Testing 输出生成）

- 状态：submitted（待人工接受）
- 创建：2026-12-16T01:16:31.279Z

## 描述

## 背景

使用 litenvi-node 装配测试世界的项目，如果被测代码会执行 swift 命令（如 agent-team-board 对 SwiftPM 项目运行 `swift test --filter`、`swift test`、`swift package --disable-sandbox atb-lintest`），目前只能在每个测试文件里用 `mgr.t_defineUserCommand('swift')` 现场写替身。agent-team-board 已有 4 个测试文件各写了一份，其中 3 份逻辑几乎相同：每次调用把 argv 和 cwd 记进账本，再按命令形态返回预设的退出码与输出。

litenvi-node 不实现 Swift 工具链，本需求也不打算在内存里运行 Swift 测试；要提供的是一个公共的、可配置应答的 swift 命令替身，把重复的装配代码收进库里。

## 痛点

- 同一份替身在多个项目、多个测试文件里重复，修改命令形态或输出格式时要逐个文件改。
- 各处手拼的 Swift Testing 输出行格式互不一致，也不保证与真实 swift 输出一致。
- 新项目接入 Swift 场景测试时没有现成入口，需要先读别人的测试文件照抄。

## 规格

1. 新增 `litenvi-node/lite-cmd-swift.mjs`，与 lite-cmd-os 一致：导入不登记命令，测试显式调用 `t_install()` 安装。
2. `t_install(responses)` 按子命令配置应答：`swift test` 带 `--filter` 与不带 `--filter` 分两个槽位，`swift package` 一个槽位；每个应答含 `status`、`stdout`、`stderr`，可在用例中途改写以模拟「修复后复测」。
3. 每次调用把 argv 和 cwd 记入调用账本，测试通过测试专用接口读取，用于断言调用次数、实参与工作目录。
4. 未配置的命令形态返回非零退出码并在 stderr 说明「未装配的 swift 命令」，不回落真实 swift，也不静默成功。
5. 提供 Swift Testing 输出生成辅助函数：按方法名生成通过行、失败行与汇总行，格式以真实 swift 输出为准（实施时用真实 Swift Testing 输出核对）。
6. 同步面与异步面都支持：同步实现供 execFile / spawnSync 使用，异步实现供 spawn 使用。

## 验收标准

- 配置三个槽位后，`swift test --filter X`、`swift test`、`swift package …` 分别返回对应应答；未配置的形态返回非零退出码。
- 账本逐次记录 argv 与 cwd，与实际发起的调用一一对应。
- 输出生成函数产出的文本能被 agent-team-board 现有的 Swift 用例执行记录判定识别。
- 本仓库 lint 0 错误 0 警告，新增用例通过，既有用例不受影响。

## 验收标准

- [ ] （待补充）
