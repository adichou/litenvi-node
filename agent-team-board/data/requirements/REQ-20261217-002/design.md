# 设计 — REQ-20261217-002 lite-timer 增加查询：当前有几个虚拟定时器在等待

> 由 Agent 在 /dev 开发前补充，人可随时批注。

## 背景

litenvi 的 lite-timer 门面（`scripts/lite-timer.mjs`）按模块遮蔽注入定时器与 Date，`t_mock` 冻结世界、`t_advanceMs` 手动推进。消费方（如 agent-team-board 的看板装配用例）的典型等待场景是：冻结时钟后启动一条命令，命令先做真实工作（读磁盘加载模块），然后停在虚拟定时器上等若干毫秒——测试必须等「定时器已挂上」再拨时钟。当前门面只有推进接口、没有查询接口，测试只能按固定拍数盲拨，机器忙时定时器还没挂上拍数就用完，用例误报失败（agent-team-board 全量 44 例红灯，见其 BUG-20261217-005）。

## 方案

（技术选型、接口设计、影响面）

**接口设计**：在 `scripts/lite-timer.mjs` 新增测试专用方法 `t_pendingCount()`，返回当前假时钟上尚未触发的定时器总数，并加入默认导出对象；`scripts/lite-timer.d.mts` 同步声明。未 `t_mock` 时返回 `0`（不抛错）。

- **为什么返回 0 而不是像 `t_advanceMs` 那样抛错**：`t_advanceMs` 是动作，做不了就该报前置条件错误；`t_pendingCount` 是只读查询，问的是「现在有几个定时器在等」——没有假时钟时这个问题的天然答案就是「0 个」。返回 0 让调用方不必先判断是否冻结，等待循环可以直接写成「直到 `t_pendingCount() > 0` 再推进」。口径已写入方法注释。
- **只读保证**：实现只读取时钟的计数，不调用 tick / runToLast 等任何推进接口，不触发回调、不改变定时器状态。
- **线上行为不变**：只新增 `t_` 测试专用导出，公共绑定（setTimeout / clearTimeout / setInterval / clearInterval / Date）与既有 `t_` 接口零改动；方法隔离横幅（第一行固定文字）不动，头部规格注释补 `t_pendingCount` 条目。

**countTimers 口径结论（@sinonjs/fake-timers@15.4.0，本仓库实际安装版本）**：时钟实例有 `countTimers()`，实现为 `timerHeap.timers.length + jobs.length`。对本门面（只暴露 setTimeout / setInterval / clearTimeout / clearInterval）逐项核实并经真实时钟探针验证：

- 登记一个 `setTimeout` 记 1；到期触发后在派发路径移除（`deleteTimer` + `timerHeap.remove`），计数减 1；`clearTimeout` 同样移除。
- 登记一个 `setInterval` 记 1；到期触发后重排（移除再压回，`callAt += interval`），**计数不变**（仍在等下一次）；`clearInterval` 后减 1。
- 刚 `t_mock`、尚未登记任何定时器时计数为 0（heap 未创建时按 0 计，jobs 为空）。
- 库的 jobs 队列（`nextTick` / `queueMicrotask` 入队）也计入 `countTimers`，但 lite-timer 不暴露这两个入口，经本门面的调用 jobs 恒为空，不影响本单口径。
- 探针结果：fresh=0；2×setTimeout+1×interval=3；clearTimeout 后=2；推进 100ms（触发 1×timeout + interval 重排）后=2；再推进 100ms（触发剩余 timeout）后=1；clearInterval 后=0。

**开源选型（REQ-20260909-015）**：复用既有依赖 @sinonjs/fake-timers@15.4.0 的 `countTimers()`，零新增依赖、不复制库源码（MIT），本单不新建 licenses.md、无 license 变化。不自研计数（自己维护挂起账本会与库内部堆/清除路径双轨，易漂移）。

**影响面**：`scripts/lite-timer.mjs`（新增约 10 行 + 头注释）、`scripts/lite-timer.d.mts`（新增声明）、`scripts/tests/export/lite-timer.test.mjs`（新增 5 例）；文档同步 FEATURE.md、AGENTS(.md/_en) 模块地图、README(.md/_en) 模块地图、API-export(.md/_en) 接口表、GUIDE(.md/_en)、skills/litenvi-node-use。消费方（agent-team-board 装配等待改造）后续按 `t_pendingCount() > 0` 作为拨钟信号。

## 风险与边界

- **版本耦合**：`countTimers` 是依赖库的公开 API，口径以当前安装的 15.4.0 源码核实并有用例锚定；将来升级依赖若口径变化，本单用例会红灯提示，不会静默漂移。
- **只给总数**：不区分类型、不给最近到期时间（README 已声明超出范围，需要时另行登记）。interval 计「常驻 1 个」的口径已写进方法注释与 FEATURE.md，消费方按总数判断「是否有代码停在虚拟定时器上」时不会误读。
- **总数含真实用途外的计数面**：若被测代码通过本门面同时挂了大量定时器，总数只反映「挂起量」，不代表业务语义；本单不做过滤（超出范围）。
- **未 mock 返回 0 与 t_advanceMs 抛错口径不一致**：属有意设计（见方案节理由），README 异常流程已写明，避免后续被当成 bug 误报。

## 实施记录

**改动清单**（2026-12-17，owner: zcode-lite-timer-pending）：

- `scripts/lite-timer.mjs`：新增测试专用方法 `t_pendingCount()`（只读查询挂起定时器总数；未 `t_mock` 返回 0，已 mock 委托底层 `clock.countTimers()`），加入默认导出对象；头部规格注释补该方法的口径说明（方法隔离横幅第一行固定文字未动）。
- `scripts/lite-timer.d.mts`：同步声明 `t_pendingCount(): number` 与默认导出成员，含口径注释。
- `scripts/tests/export/lite-timer.test.mjs`：新增 6 个具名黑盒用例（SC-01 ～ SC-06，覆盖 SPEC-01 ～ SPEC-05；四要素注释、断言带中文诊断）。其中 SC-06（接口面契约：默认导出成员集合精确 10 项、`t_pendingCount` 具名导出同实现）为开发阶段新增，锚定 SPEC-05 的接口面，同时守护「不设无前缀别名」契约。
- 文档同步：FEATURE.md（接口表 + 使用说明「挂起计数」节 + 示例 3 处断言）、AGENTS.md / AGENTS_en.md 模块地图、README.md / README_en.md 模块地图、API-export.md / API-export_en.md 接口表与具名导出清单、GUIDE.md / GUIDE_en.md（模块地图 + 3.6 节拨钟信号用法）、skills/litenvi-node-use/SKILL.md（lite-timer 小节）。中英文同步。
- 条目文档：README（背景 / 痛点 / 编号规格 SPEC-01 ～ 05 / 验收条件）、design（本文档）、test-cases（用例统计 + SC-01 ～ 05 说明块 + code-ref-js 登记）。

**为什么这样实现**：直接委托依赖库既有的 `countTimers()`（方案见上节口径结论），不自建账本——账本会与库内部堆、清除、重排路径双轨漂移；未 mock 返回 0 而非抛错的理由见「方案」节，已写进方法注释。线上行为零改动：公共绑定与既有 `t_` 接口的代码路径一行未动。

**验证结果**（全部为实际执行，非推断）：

- 红灯（实现前，`node --test scripts/tests/export/lite-timer.test.mjs`）：10 例中既有 5 例通过、新增 5 例全红——SC-03 为断言红灯（`t_pendingCount 应作为门面方法存在`，actual `undefined` ≠ expected `function`），其余 4 例红在 `liteTimer.t_pendingCount is not a function`（行为未实现，文件加载正常，非装配报错）；红灯态 `npm run lint` 已 0 错误 0 警告。
- 转绿（实现后同命令）：11/11 通过，0 失败（含开发阶段新增的 SC-06 接口面契约用例）。
- 全量回归：`npm test`（含 pretest lint）374/374 通过、0 失败（本单前基线 368 例 + 本单新增 6 例；含 .d.mts 类型检查用例）。
- lint：`npm run lint`（eslint . --max-warnings 0）0 错误 0 警告。
- 文档示例真实执行：FEATURE.md 与 GUIDE.md 更新后的 lite-timer 示例逻辑经 `node --input-type=module -e` 实跑通过。
- countTimers 探针：@sinonjs/fake-timers@15.4.0 真实时钟实例验证（fresh=0；2×setTimeout+1×interval=3；clearTimeout 后=2；推进 100ms 后=2；再推进 100ms 后=1；clearInterval 后=0），与「方案」节源码结论一致。

**遗留说明**：根第一层文档（FEATURE.md、AGENTS(.md/_en)、README(.md/_en)、API-export(.md/_en)、GUIDE(.md/_en)）的按仓库约定同步完成，差异按收口规则保留在工作区，随人工 / 发布文档流程处理；FEATURES / CHANGELOG 未动（只写已发布版本的变化）。
