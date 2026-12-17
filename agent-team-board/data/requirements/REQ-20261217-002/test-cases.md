# 测试用例 — REQ-20261217-002 lite-timer 增加查询：当前有几个虚拟定时器在等待

> TDD 流程：先在这里列出用例并跑红，再实现代码跑绿。

## 用例统计

- 总数：6，全部为登记到本条目的真实行为用例（无占位、无未覆盖范围）。其中 SC-01 ～ SC-05 共 5 例在分析阶段登记为红灯用例（实现前真实跑红：SC-03 断言红灯「t_pendingCount 应作为门面方法存在」，其余 4 例红在 `liteTimer.t_pendingCount is not a function`）；SC-06 为开发阶段新增的接口面契约用例（写出即绿，登记于此）。
- 规格对应：SPEC-01 → SC-01、SC-02；SPEC-02 → SC-03；SPEC-03 → SC-04；SPEC-04 → SC-05；SPEC-05 → SC-06。
- 测试文件与方法：`scripts/tests/export/lite-timer.test.mjs`（6 个具名回调，追加在既有 5 例之后）。
- 用例影响：本单为纯新增 `t_` 接口，既有绑定与既有用例不受影响、无需修订；既有 5 例作为线上行为不变的护栏随门面测试文件继续运行（护栏用例按约定不登记到本条目），SPEC-05 的回归证据即「既有 5 例 + 全量测试通过」。
- 分区与入口：测试文件位于 `scripts/tests/export/` 分区——导入 package.json exports 声明的 `./lite-*.mjs` 公开门面并围绕其公开 API 做黑盒验证；本单不新增测试文件，沿用既有文件满足的入口条件（无 helper，新增用例直接调门面）。

## 具体用例

### SPEC-01 挂起计数

规格原文：**SPEC-01 挂起计数**：lite-timer 新增测试专用方法 `t_pendingCount()`，`t_mock` 后返回当前虚拟时钟上尚未触发的定时器总数：登记几个返回几个；`t_advanceMs` 触发一部分后相应减少；`clearTimeout` 取消未到期定时器后减少；`setInterval` 到期触发后仍在等下一次、计数不减少，`clearInterval` 后减少。

#### 正常流程

##### SC-01 setTimeout 挂起计数随登记、触发与取消增减

- 对应规格：SPEC-01。
- 输入：`t_mock({ now: 0 })` 后登记 3 个不同到期的 `setTimeout`，推进 200ms 触发前 2 个，再 `clearTimeout` 取消最后一个。
- 预期：登记后计数 3；触发 2 个后减为 1（且被触发的回调确实执行）；取消后归 0（且被取消的定时器不再触发）。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-timer.test.mjs",
  "method": "test_挂起计数_登记返回总数_推进触发与clear后相应减少"
}
```

##### SC-02 setInterval 到期计数不减少、clearInterval 后减少

- 对应规格：SPEC-01 的 interval 口径。
- 输入：登记 1 个 `setTimeout(100ms)` 与 1 个 `setInterval(100ms)`，推进 200ms 跨过两者到期点，再 `clearInterval`。
- 预期：登记后计数 2；推进后计数 1（timeout 触发后移除、interval 触发后仍在等下一次）；取消后归 0，期间 interval 回调按期触发 2 次。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-timer.test.mjs",
  "method": "test_interval计数_到期不减少_clearInterval后减少"
}
```

### SPEC-02 未 mock 口径

规格原文：**SPEC-02 未 mock 口径**：未 `t_mock` 时 `t_pendingCount()` 返回 `0`，不抛错——「没有虚拟定时器在等」的语义，调用方不必先判断是否冻结。

#### 正常流程

##### SC-03 未 mock 时返回 0 不抛错

- 对应规格：SPEC-02。
- 输入：显式 `t_mock` 进入再 `t_unmock` 退出（门面装配纪律要求每例显式装配；被测语义是退出后的未 mock 状态），调用 `t_pendingCount()`。
- 预期：接口以函数形态存在于门面，返回 0 而不是抛错。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-timer.test.mjs",
  "method": "test_未mock_挂起计数返回0不抛错"
}
```

### SPEC-03 只读查询

规格原文：**SPEC-03 只读查询**：调用 `t_pendingCount()` 不推进时钟（`now()` / `Date.now()` 不变）、不触发任何回调、不改变任何定时器的状态；调用之后定时器仍按原到期序正常派发。

#### 正常流程

##### SC-04 查询不推进时钟、不触发回调、不改变定时器状态

- 对应规格：SPEC-03。
- 输入：`t_mock({ now: 1_000 })` 后挂 0/100/200ms 三个定时器，连续调用 `t_pendingCount()` 两次；0ms 定时器对「偷跑推进」最敏感——查询若内部推进了时钟它会被立即触发。
- 预期：两次查询都返回 3；无任何回调触发（含 0ms 定时器）、now 仍为纪元；随后推进仍按原到期序派发全部定时器且计数归 0。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-timer.test.mjs",
  "method": "test_挂起计数只读_不推进时钟不触发回调不改变状态"
}
```

### SPEC-04 复位语义

规格原文：**SPEC-04 复位语义**：`t_unmock()` 后 `t_pendingCount()` 回到 `0`；重新 `t_mock()` 后计数从 `0` 开始（旧世界的未触发定时器随时钟丢弃、不补触发）。

#### 正常流程

##### SC-05 t_unmock 后归 0、重新 mock 后从 0 开始

- 对应规格：SPEC-04。
- 输入：`t_mock` 挂 2 个未触发定时器后 `t_unmock()`；再重新 `t_mock({ now: 0 })` 登记 1 个新定时器并推进。
- 预期：卸载前计数 2；unmock 后归 0；重新 mock 后只计新世界的定时器，推进只派发新登记的定时器。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-timer.test.mjs",
  "method": "test_复位计数_unmock归零_重新mock从零开始"
}
```

### SPEC-05 线上行为不变

规格原文：**SPEC-05 线上行为不变**：`t_pendingCount` 与 `t_mock` / `t_unmock` / `t_advanceMs` 一样仅测试代码可调用（`t_` 前缀，生产代码禁止使用，文件头注释同步）；既有接口（`setTimeout` / `clearTimeout` / `setInterval` / `clearInterval` / `Date` / `now` / `t_mock` / `t_unmock` / `t_advanceMs`）行为零变化。

#### 正常流程

##### SC-06 接口面契约：t_pendingCount 进默认导出与具名导出、成员集合不增不减

- 对应规格：SPEC-05 的接口面锚定——`t_pendingCount` 以 `t_` 测试专用形态进入默认导出与同名具名导出，公共成员集合零变化、不设无前缀别名。
- 「既有接口行为零变化」的回归证据：门面既有 5 例护栏用例随本文件继续运行且全量测试通过（护栏用例按约定不登记到本条目）；`t_` 前缀「生产代码禁止使用」是命名与头注释约定，无运行时可断言行为，头注释已同步。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-timer.test.mjs",
  "method": "test_接口面契约_t_pendingCount进默认导出与具名导出_成员集合不增不减"
}
```
