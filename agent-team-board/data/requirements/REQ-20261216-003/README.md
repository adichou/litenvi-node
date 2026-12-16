# REQ-20261216-003 litenvi-node 支持 TypeScript

- 状态：submitted（待人工接受）
- 创建：2026-12-16T10:09:04.891Z

## 描述

让 TypeScript 项目导入 `litenvi-node/lite-*.mjs` 时直接获得类型：声明文件、类型测试和文档齐全。

### 现状（登记时盘点）

- 主体工作已由 REQ-20261215-002「为 lite-* 门面补 TypeScript 类型声明」完成并合入：16 个门面都有同名手写声明文件 `scripts/lite-*.d.mts`，`node16` / `nodenext` / `bundler` 三种解析模式下导入即有类型。
- **未提交的部分**：根目录文档的 TypeScript 说明还停在工作区，没有进仓库——`README.md`、`README_en.md` 新增「TypeScript」一节，`FEATURES.md`、`FEATURES_en.md` 新增「TypeScript 项目怎么用」一节。
- **未提交的源码（npm bin 入口支持 TypeScript）**，同样停在工作区：
  - `scripts/lite-cmd-node.mjs`：`install -g` 生成的 bin 入口新增识别 `#!/usr/bin/env -S node --experimental-strip-types`，转调虚拟 Node，由宿主加载器处理 `.ts`；不支持的 shebang 报错文案同步更新。
  - `scripts/tests/fixtures/npm-bin-app/cli.mjs`：安装验收用的小程序改用上述 TypeScript shebang。
  - `FEATURE.md`：同步 bin shebang 的行为说明。该文件另有一处 `git commit --amend --no-edit` 的说明改动，不属于 TypeScript，一并留在工作区。
- **已知的类型缺口**（是否纳入本单由分析阶段确认）：
  - `lite-cmd-node`、`lite-cmd-os` 的 `t_commands()` 返回的命令实现里，`ctx` 是 `unknown`，而 `lite-cmd-mgr` 已有结构化的 `LiteCommandContext`，三处各写了一份命令实现协议类型。
  - 自定义命令实现的 `i_runSync` 返回 `Record<string, unknown>`，`t_onRun` 的 `runBuiltin()` 返回 `unknown`。
  - `LiteFsFault`、`LiteHttpFault`、`LiteServerFault`、`LiteCommandFault` 等故障配置类型在声明文件里声明了但没有 `export`，使用方无法显式标注。
  - `lite-ai-agent` 的 `initAdapter` 返回联合类型，不按 `protocol` 收窄。
- **已知的类型测试缺口**：类型守护只有两条用例（`scripts/tests/export/native-reference.test.mjs`）。正确用法样例里，95 个顶层导出成员中 42 个带参数调用、10 个只在存在性数组里列出、33 个完全没出现（含 `spawn` / `spawnSync` / `httpsRequest` 等核心入口）；错误用法样例只有 5 处，只覆盖 4 个模块。

## 验收标准

- [ ] `README.md`、`README_en.md`、`FEATURES.md`、`FEATURES_en.md` 的 TypeScript 说明合入仓库，内容与声明文件的实际情况一致。
- [ ] 分析阶段逐条确认上面列出的类型缺口：纳入本单的补成精确类型，不纳入的写明原因。
- [ ] 正确用法样例覆盖全部顶层导出成员（默认导出与命名导出逐个带参数调用或读取返回值），核心入口的错误用法补进错误样例。
- [ ] 三种解析模式下 `tsc --noEmit` 零错误，错误样例按行报出预期错误码，`npm test` 全量通过。
