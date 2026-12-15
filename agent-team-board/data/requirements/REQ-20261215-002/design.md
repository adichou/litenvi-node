# 设计 — REQ-20261215-002 为 lite-* 门面补 TypeScript 类型声明

> 由 Agent 在 /dev 开发前补充，人可随时批注。

## 背景

需求与验收规格见 README；用例与红灯基线见 test-cases.md。本节以下内容为分析阶段（refine-1）实测得到的实施要点，供开发直接使用。

## 方案

（技术选型、接口设计、影响面——由开发阶段定稿；以下是分析阶段已实测的实施要点）

## 实施记录（开发阶段，机制 B 落地）

- **声明文件**：为 16 个对外导出门面各补同名手写声明 `scripts/lite-*.d.mts`（与 `.mjs` 同目录同名，`.mjs` 的声明配对只能是 `.d.mts`）。逐门面对照实现源码声明：默认导出与命名导出（公共接口、`t_` 测试接口、`i_` 协作接口）逐一对齐，全程无宽泛 `any`。镜像原生模块的门面在原生面上复用 `@types/node` 签名（`lite-fs` 交叉 `typeof import('node:fs')`、`lite-child_process` 逐成员引用六个执行入口、`lite-http`/`lite-server` 引用 `http`/`https` 对应函数、`lite-process` 取 `NodeJS.Process` 的 Pick），附加的 `t_mock`/`t_inject`/账本查询等接口按实现声明；`lite-timer` 定时器签名带泛型回调（错误回调参数被 TS2345 拦下）、`Date` 声明为 `DateConstructor`；`lite-cmd-mgr` 以结构化接口声明命令条目（execPath/t_inject/t_onRun/t_impl/i_runSync 等）；`lite-ai-agent` 按 zcode/codex 两种协议分别声明适配器返回面（补丁结果复用 `diff` 包的 `StructuredPatchHunk` 类型）；`lite-browser` 驱动子对象复用 `playwright` 类型。
- **发布通道**：`package.json` 的 `files` 白名单补 `scripts/*.d.mts`；`exports` 保持字符串形态不动（机制 B，SC-02 预期 1 反向守护）。
- **文档（SPEC-05）**：README（中英）在「安装」后补 TypeScript 简述节，FEATURES（中英）补「TypeScript 项目怎么用」节（导入方式、能获得的类型面、typescript 仅为本仓库类型检查工具）；未动 CHANGELOG 与「本版新增」（本单变化随下个版本发布）。
- **验证记录**：本单关联用例 `node --test scripts/tests/config/package.test.mjs scripts/tests/export/native-reference.test.mjs` → 75/75 通过（SC-01～SC-05 红灯全部转绿）；`npm run lint`（eslint . --max-warnings 0）→ 0 错误 0 警告。未新增用例（5 条红灯用例均为分析阶段已登记），无用例登记变更。


- **环境已就绪**：`typescript@7.0.2` 与 `@types/node@26.6.12` 已作为 devDependencies 装入工作区并更新锁文件（licenses.md 已登记）。TypeScript 7 不再暴露 JS API（`import('typescript')` 只有 `version`），编译入口是 `node_modules/typescript/bin/tsc`（原生编译器，极快）；用例已按此接线。
- **tsc 调用要点**：以显式文件清单编译时不会自动包含 @types，必须显式 `--types node`，否则声明里的 `node:fs`、`Buffer` 全部解析失败（被 skipLibCheck 吞掉后会静默退化成 any）；统一参数 `--noEmit --strict --skipLibCheck --pretty false --types node`。
- **声明文件命名**：与 `.mjs` 同目录同名 `.d.mts`（ESM 语义配对，`.mjs` 的声明只能是 `.d.mts`）；机制已人工确认为 B，`exports` 保持 `"./lite-*.mjs": "./scripts/lite-*.mjs"` 字符串不动。
- **机制 A（未采纳，实测记录）**：`exports` 条件对象带 `types` 条件与 atb-eslint-plugin（≤1.2.0）的包身份校验（硬编码字符串相等）硬冲突，全仓 lint 爆 106 错（生产门面的原生导入权限与原生对照文件豁免全部失效）；且插件例外清单不向消费项目开放，须上游发版才能解除。人工决定不挂死本单，上游对象形态身份校验支持应作为独立需求另行登记（附实测踩坑：`exports` 键的 `*` 捕获完整文件名，`types` 值须写 `./scripts/*.d.mts` 而非 `./scripts/lite-*.d.mts`）。
- **机制 B（已确认采纳）**：`exports` 保持字符串不动，仅提供同名兄弟声明文件；node16 / nodenext / bundler 三种模式实测全部解析成功，插件身份校验不受影响，对现有使用方零破坏。
- **发布通道**：两种机制下 `package.json` 的 `files` 白名单都需要补声明文件条目（如 `scripts/*.d.mts`），否则 npm 安装后拿不到声明——SC-03 已按此红灯。
- **测试夹具**：`scripts/tests/fixtures/ts-consumer/correct-usage.ts`（全门面导入 + 类型化调用 + 非 any 检测）与 `wrong-usage.ts`（W1–W5 错误行带行尾标记）已就位；开发期可用「临时落地声明桩 + 临时改 exports」的方式本地预演转绿（用后还原），SC-01～SC-05 在合理实现下即可全绿。

**开源选型（REQ-20260909-015）**：动手自研前先评估是否有成熟、维护中的开源库，优先复用——以依赖方式引入
（Node/Web 项目走 npm，Apple 平台走 SPM / CocoaPods），禁止复制开源库源码进项目仓库；仅当库无包分发渠道
且确需使用时才允许 vendor（内嵌源码），须在 licenses.md 标注复制范围与原因。License 只用开源友好白名单：
MIT / Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / 0BSD / Unlicense；GPL / LGPL / AGPL / SSPL 等
强传染许可及 License 不明的库禁止引入。自研须写明理由（三选一）：引用了哪些库 / 无合适库的原因 /
引入成本高于自研的原因。引入开源库须在条目目录维护 licenses.md（库名 / 版本 / 引入方式 / License / 仓库地址），
未使用开源库的条目不创建该文件。

本单选型：typescript 官方编译器（Apache-2.0，白名单内）与 @types/node（MIT）以 devDependency 引入，登记见 licenses.md；无自研替代方案（类型检查必须用真实编译器）。

## 风险与边界

- 声明发布机制已由人工确认为机制 B（2026-12-15，README「SPEC-02 机制决策记录」）：开发按机制 B 落地，不动 `exports`；SC-02 预期 1 是字符串形态的反向守护，改 `exports` 会被它拦下。
- TypeScript 7 为 2026-12 当前 latest，API 形态与 5.x 不同（无 JS API，仅 CLI）；用例只依赖 CLI，升级/降级 typescript 版本不影响用例结构。
- 声明文件不在 atb-eslint-plugin 检查范围（插件只管 js/mjs/cjs），声明与实现一致性由 SC-04/SC-05 编译对照与人工评审保证。

