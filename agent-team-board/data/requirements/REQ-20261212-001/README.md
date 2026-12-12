# REQ-20261212-001 内置 node 命令的测试运行支持 --test-reporter 与 --test-reporter-destination

- 状态：submitted（待人工接受）
- 创建：2026-12-12T14:50:25.913Z

## 描述

使用方 agent-team-board 的定时测试会给测试命令追加报告器参数（--test-reporter=tap、--test-reporter-destination=stdout、--test-reporter=<自定义报告器文件>、--test-reporter-destination=<文件>），用来产出 TAP 输出和一份自定义报告。当前内置 node 命令的测试运行分支（scripts/lite-cmd-node.mjs）已支持 --test、--test-name-pattern、--experimental-test-coverage 及覆盖率范围旗标，但把 --test-reporter 系列当作未实现参数，遇到就直接抛错「lite-cmd-node：测试运行参数未实现：--test-reporter=tap」，测试根本没有运行。使用方有一条验证「真实执行 lint 与 test:coverage 两段脚本并读到分支覆盖率」的用例，它要测的正是真实执行，不能给 node 命令换替身，所以只能等本能力。

来源：agent-team-board 的 BUG-20261212-008（EXPECT-07，用例 scripts/tests/bin/tasks/cron-real-two-step-req-20261209-001.test.mjs 的 testRealExecutionCollectsBranchCoverage），在 litenvi-node 1.1.0 上复现。该单已决定等上游支持，不在使用方做例外。

期望的公开行为：
- 识别 --test-reporter=<名称> 与 --test-reporter-destination=<目标>，两种写法（等号、空格分开）都支持。
- 两个参数可重复出现、按出现顺序成对：第 i 个 destination 对应第 i 个 reporter。
- 内置报告器（tap、spec 等）按名称生效，输出送到对应目标（stdout、stderr 或文件路径）。
- 自定义报告器给出文件路径时，路径原样交给真实运行，报告器文件由它真实加载执行。
- 与现有的 --experimental-test-coverage 及覆盖率范围旗标同时使用时互不影响，覆盖率照常可读。

验收场景：
- 带上述参数运行 node --test <文件> 时命令正常启动并结束，不再报「测试运行参数未实现」。
- 指定 --test-reporter-destination=<文件> 时，该文件真实存在，内容是对应报告器的输出。
- 同一条命令同时带 tap 到 stdout 与自定义报告器到文件时，两处都有输出，且内容各自正确。
- destination 与 reporter 数量不匹配等错误用法，报错与真实 node 一致。
- 不带这些参数的现有测试运行行为不变，现有用例全部照常通过。

接口的具体写法（是在测试运行分支里实现，还是提供让指定参数透传给真实 node 的公开接口）留给分析阶段定。

## 验收标准

- [ ] （待补充）
