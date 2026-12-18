# 测试用例 — REQ-20261218-001

## 用例统计

新增 1 条 config 分区红灯用例，通过 lite-fs 读取真实发布清单和锁文件。三处现有项目版本都是 1.2.0。

依赖版本断言位于 `scripts/tests/config/package.test.mjs`。清单声明、锁文件与安装面三个用例分别改验 atb-eslint-plugin 1.3.0，保持既有回调标识，便于旧条目定位；三例属于本次分析的依赖装配核对。清单门面、同名声明和发布白名单用例核对的是公开接口与产物，无需修改。

atb-eslint-plugin 1.3.0 的 lint 也影响下列既有回归。调整的是执行和观测方式，原有业务验收值继续由这些回归负责。

| 文件 | 影响与修订 |
| --- | --- |
| `scripts/tests/export/lite-child_process.test.mjs` | 异步钩子、故障闸门、同步回落、资源清理与暂停恢复用例通过消息事件等候排队工作，继续核对输出、退出及晚到回调。 |
| `scripts/tests/export/lite-cmd-mgr.test.mjs`、`scripts/tests/export/lite-cmd-node.test.mjs` | wait 闸门放行、长驻进程终止、撤销环境后的文件副作用用例改用消息事件观测。 |
| `scripts/tests/export/lite-server.test.mjs` | wait 闸门与服务关闭用例以消息事件观测挂起及放行前后结果。 |
| `scripts/tests/export/lite-timer.test.mjs` | 纪元冻结和推进用例用已 mock 的虚拟时钟观察到期次序，并保留回调新增任务的断言。 |
| `scripts/tests/export/native-reference.test.mjs`、`scripts/tests/lite-http-helpers.mjs` | 子进程、HTTP、服务端和定时器的原生对照继续验证可观察结果，等待方式改用消息事件、实际流事件或有界观测。 |
| `scripts/tests/fixtures/ts-consumer/wrong-usage.ts` | 显式使用已有导入以满足 lint，原有 TypeScript 错误用例继续核对错误诊断。 |

共享的 `scripts/tests/event-loop.mjs` 使用 MessageChannel 在消息到达时解除等待并关闭两个端口。该 helper 仅用于等待排队工作，业务断言留在各原用例。

- 执行红灯：`node --import tsx --test scripts/tests/config/package.test.ts`。
- 全仓既有回归和实际 lint：`npm test`，通过 374 项。
- 静态检查：`npx --no-install eslint scripts/tests/config/package.test.ts scripts/tests/config/package.test.mjs --max-warnings 0`。

## 场景登记

- SCEN-01 核对根包清单、锁文件顶层及锁定根包三处项目版本。（对应：SPEC-01 SC-01）

## 规格与用例

### SPEC-01 当 1.3.0 发布计划进入首次检查时，在 dev 更新项目自有版本字段。package.json、package-lock.json 顶层及 packages[""] 的版本均为 1.3.0，存在的插件清单也使用 1.3.0，除人工确认升级的 atb-eslint-plugin 及其所需工具链依赖外，其他依赖自身的锁定版本保持原值，并能在 dev 上找到对应提交。
##### SC-01

按项目真实 package.json 和 package-lock.json 读取。锁文件两处应与清单一致，清单版本应为 1.3.0。

```code-ref-js
{"path":"scripts/tests/config/package.test.ts","method":"testReleaseVersion"}
```

## 人工验收

- 人工检查 dev 提交、其他清单、各语言文档的内容与翻译，以及 test-report.md 的处理结论。依 README 的人工发布检查清单验收。当前根目录缺少 DESIGN.md，LICENSE.md 已存在。
