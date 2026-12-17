# REQ-20261217-002 lite-timer 增加查询：当前有几个虚拟定时器在等待

- 状态：in-progress（开发中，owner: zcode-lite-timer-pending）
- 创建：2026-12-17T05:14:48.761Z

## 背景

使用 litenvi 的项目在测试里经常要「等一段代码跑完，再拨虚拟时钟」。典型场景是看板装配用例：冻结时钟（lite-timer `t_mock`）后启动一条命令，命令先做真实工作（读磁盘加载模块），然后停在一个虚拟定时器上等 200 毫秒。测试缺的是一个信号：现在到底有没有代码停在虚拟定时器上。

## 痛点

测试现在只能按固定拍数盲拨时钟（比如连拨 60 拍）。机器忙时，真实工作还没做完拍数就用完了，定时器还没挂上，用例误报失败（agent-team-board 全量测试有 44 例因此红灯，见其 BUG-20261217-005）；机器空闲时又白白多等拍数。等待时机只能靠猜，没有一个「定时器已经挂上」的可观察信号。

## 规格

### 正常流程

- **SPEC-01 挂起计数**：lite-timer 新增测试专用方法 `t_pendingCount()`，`t_mock` 后返回当前虚拟时钟上尚未触发的定时器总数：登记几个返回几个；`t_advanceMs` 触发一部分后相应减少；`clearTimeout` 取消未到期定时器后减少；`setInterval` 到期触发后仍在等下一次、计数不减少，`clearInterval` 后减少。
- **SPEC-02 未 mock 口径**：未 `t_mock` 时 `t_pendingCount()` 返回 `0`，不抛错——「没有虚拟定时器在等」的语义，调用方不必先判断是否冻结。
- **SPEC-03 只读查询**：调用 `t_pendingCount()` 不推进时钟（`now()` / `Date.now()` 不变）、不触发任何回调、不改变任何定时器的状态；调用之后定时器仍按原到期序正常派发。
- **SPEC-04 复位语义**：`t_unmock()` 后 `t_pendingCount()` 回到 `0`；重新 `t_mock()` 后计数从 `0` 开始（旧世界的未触发定时器随时钟丢弃、不补触发）。
- **SPEC-05 线上行为不变**：`t_pendingCount` 与 `t_mock` / `t_unmock` / `t_advanceMs` 一样仅测试代码可调用（`t_` 前缀，生产代码禁止使用，文件头注释同步）；既有接口（`setTimeout` / `clearTimeout` / `setInterval` / `clearInterval` / `Date` / `now` / `t_mock` / `t_unmock` / `t_advanceMs`）行为零变化。

实现提示（分析已确认）：底层依赖 @sinonjs/fake-timers@15.4.0 的时钟实例自带 `countTimers()`，本单把它经 lite-timer 暴露；计数口径结论见 design.md。

### 异常流程

- 未 `t_mock` 时调用 `t_pendingCount()`：返回 `0`，不抛错（SPEC-02）。这与 `t_advanceMs` 未 mock 抛错的口径不同、属有意设计：推进是带前置条件的动作，做不了就该报错；查询是只读的，答案天然是「没有在等」。理由已记入 design.md。
- 重复 `t_mock`（幂等，保留既有时钟与在途定时器）：`t_pendingCount()` 继续反映该时钟的挂起数，既有幂等语义不变。

### 验收条件

- [ ] SPEC-01 ～ SPEC-04 各有黑盒用例覆盖且全部通过（scripts/tests/export/lite-timer.test.mjs）。
- [ ] `npm run lint` 0 错误 0 警告；lite-timer 既有用例全部保持通过（线上行为不变的回归证据）。
- [ ] 文档同步：模块头注释、lite-timer.d.mts、FEATURE.md 对应章节、AGENTS / README / API-export / GUIDE 模块地图与接口表（中英文同步）。

关联：agent-team-board 仓库的看板装配等待改造需求消费本接口。
