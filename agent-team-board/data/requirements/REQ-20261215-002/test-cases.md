# 测试用例 — REQ-20261215-002 为 lite-* 门面补 TypeScript 类型声明

> 全部用例为可执行 Blackbox 用例（真实读取清单文件、真实运行 TypeScript 编译器子进程），
> 不 mock 自研业务步骤。当前为本单开发开始前的红灯基线：5 条用例全部因「声明与解析尚未
> 实现」而红灯，属本单新行为的预期红灯；其余既有用例保持绿灯。

## 用例统计

- 总数：5 条（SC-01～SC-05），全部为真实行为红灯用例，无占位、无跳过。
- 规格维度与用例分布：
  - SPEC-01 声明文件覆盖面 → SC-01（1 条，`scripts/tests/config/package.test.mjs`）
  - SPEC-02 TS 项目解析与发布通道 → SC-02、SC-03、SC-04（3 条，`scripts/tests/config/package.test.mjs` ×2、`scripts/tests/export/native-reference.test.mjs` ×1）
  - SPEC-03 类型检查样例 → SC-04、SC-05（2 条，均在 `scripts/tests/export/native-reference.test.mjs`；跨组用例按主分组计一次）
  - SPEC-04 typescript 开发依赖与 License 登记 → 豁免专用用例：依赖归类与 License 登记属依赖清单与条目文档簿记，且本单分析阶段已把 typescript@7.0.2、@types/node@26.6.12 作为 devDependencies 落入清单并完成 licenses.md 登记，可执行断言只能写「已存在」而无法（也不应）红灯；由人工评审核对。
  - SPEC-05 文档说明 → 豁免专用用例：README/FEATURES 用法说明是纯用户文档产出，不属于 skills/commands/hooks 可测行为面；由人工评审核对。
- 用例影响及变更说明：
  - **受影响既有用例（机制确认后回退原形态）**：`scripts/tests/config/package.test.mjs` 的 `test_清单公开_lite_门面并在测试前执行_lint`。上一轮曾为兼容机制 A（exports 条件对象）把断言放宽为「字符串原值或条件对象的 `default`」；人工确认机制 B（exports 保持字符串）后该放宽分支已回退，断言恢复原严格字符串口径 `'./scripts/lite-*.mjs'`（对现行清单行为与改动前完全一致），exports 字符串形态的反向守护由改写后的 SC-02 承担。反查记录：在全测试目录检索 `exports[` 断言、`package.json` 读取与 `files` 白名单断言，断言本包 exports 形态的用例仅此一处（护栏）与 SC-02；`lite-cmd-node.test.mjs` 的 npm pack 用例在内存世界用合成清单验证命令本身，与本包真实清单无关，不受影响。
  - **新增用例文件位置**：清单与发布白名单守护（SC-01/02/03）放 `scripts/tests/config/package.test.mjs`（config 分区的 packageJsonPath 约定守护名）；真实 tsc 子进程用例（SC-04/05）按仓库纪律收口在原生对照文件 `scripts/tests/export/native-reference.test.mjs`（真实子进程不进入门面主测试文件）。
  - **新增测试夹具**：`scripts/tests/fixtures/ts-consumer/correct-usage.ts`（全部门面导入与类型化调用 + 非 any 类型层检测）与 `wrong-usage.ts`（W1–W5 五处故意错误行，行尾标记供按行定位）。夹具为 `.ts` 文件，不在本仓 ESLint 检查范围（插件只管 js/mjs/cjs），也不在 npm 发布 `files` 白名单内。
  - **测试环境装配**：devDependencies 新增 `typescript@7.0.2`（真实编译器，tsc CLI 经 `node_modules/typescript/bin/tsc` 调用）与 `@types/node@26.6.12`（声明引用 node 类型时编译解析所需；tsc 以显式文件清单编译时不自动包含 @types，须 `--types node` 显式给出）。两项均不进 `dependencies`。
  - **机制决策后的用例改写（本轮）**：人工确认 SPEC-02 选机制 B（exports 保持字符串 + 同名 `.d.mts` 兄弟声明）后，SC-02 从机制 A 的清单断言（exports 条件对象带 types 条件）改写为反向守护用例「exports 保持字符串形态且同名兄弟声明齐全」——预期 1 固定 exports 字符串契约（防回退到与 lint 基建冲突的条件对象形态），预期 2 断言每个门面的同名 `.d.mts` 兄弟声明存在（TS 同名兄弟查找约定的解析依据），红灯由预期 2 提供；SC-04/SC-05 编译验证用例不依赖 exports 形态，保持不变。
- 执行命令（在条目工作区根目录执行）：
  - lint：`npm run lint`（当前 0 错误 0 警告）
  - 本单关联用例：`node --test scripts/tests/config/package.test.mjs scripts/tests/export/native-reference.test.mjs`
  - 当前红绿结果：SC-01～SC-05 全部红灯（断言失败，非加载错误、非环境阻塞——SC-01/SC-02/SC-03 声明文件或同名兄弟声明不存在，SC-04 导入报 TS7016 缺声明，SC-05 全样例仅缺声明类错误）；既有用例全绿。
- 未覆盖范围：
  - npm pack 真实打包验证：SC-03 只断言 `files` 白名单对声明路径的匹配关系，未跑真实 `npm pack` 核对包内产物（真实打包由发布流程覆盖）。
  - 声明与实现的逐成员一致性：由 SC-04 的全门面导入、SC-05 的错误用法抽查与人工评审共同保证，未做自动逐成员比对。

## 具体用例

### SPEC-01 声明文件覆盖面

规格原文：每个对外导出的 `lite-*.mjs` 门面都有对应的同名手写声明文件（`.d.mts` 或 `.d.ts` 家族），声明文件非空、含导出声明；默认导出与命名导出和实际实现逐一对齐（公共接口、`t_` 测试接口、`i_` 协作接口都按实际导出声明）；手写声明，不用宽泛 `any` 糊弄参数与返回值。声明文件不参与运行时，不改变任何 `.mjs` 的运行行为。

#### 正常流程

##### SC-01 每个对外导出的 lite-*.mjs 门面都有同名声明文件

- 对应规格：SPEC-01。
- 前置数据：无需播种；直接读取仓库真实 `package.json` 与 `scripts/` 目录。
- 入口与操作：真实清单的 `exports` 通配符键确认对外导出入口；枚举 `scripts/` 下全部 `lite-*.mjs`；逐一检查同名声明文件。
- 独立观测：文件系统存在性检查 + 声明文件内容（非空、含 `export` 声明）。
- 预期：每个门面入口有且只有一个同名声明文件（`.d.mts`/`.d.ts`）；文件非空且含导出声明，不是空壳占位。
- 当前状态：红灯——16 个门面均无声明文件，预期 1 的存在性断言失败。
- 实际文件/方法：`scripts/tests/config/package.test.mjs` / `test_每个导出门面都有同名声明文件`。

```code-ref-js
{
  "path": "scripts/tests/config/package.test.mjs",
  "method": "test_每个导出门面都有同名声明文件"
}
```

#### 异常流程

- 新增门面未配套声明文件：SC-01 对全集逐一断言，新门面缺失声明即失败（全集从磁盘枚举，不依赖手工清单）。
- 声明文件写成空壳占位：SC-01 预期 2 的非空与 `export` 内容断言失败。
- 声明用宽泛 `any` 糊弄参数与方法存在性：由 SC-05 的错误用法报错行为证明——`any` 放行一切时 SC-05 预期 1（编译必须失败）失败。

### SPEC-02 TS 项目解析与发布通道

规格原文（目标已确认，机制已定稿为 B）：`moduleResolution` 为 `node16` / `nodenext` / `bundler` 的 TypeScript 项目导入任一 `lite-*.mjs` 子路径都能真实解析到声明；npm 发布包安装后同样能解析（`files` 发布白名单覆盖全部声明文件）。实现机制：`exports` 保持字符串形态 `"./lite-*.mjs": "./scripts/lite-*.mjs"` 不动，仅提供与 `.mjs` 同目录同名的 `.d.mts` 兄弟声明文件（`.mjs` 的声明配对是 `.d.mts`，三种解析模式的同名兄弟查找都以此为准）；机制取舍记录见条目 README「SPEC-02 机制决策记录」。

#### 正常流程

##### SC-02 exports 保持字符串形态且每个门面的同名兄弟声明齐全（反向守护）

- 对应规格：SPEC-02（机制 B 的清单契约反向守护）。
- 前置数据：无需播种；读取真实 `package.json` 与 `scripts/` 目录。
- 入口与操作：断言 `exports["./lite-*.mjs"]` 严格等于字符串 `'./scripts/lite-*.mjs'`（不是条件对象、无 types 条件）；枚举全部门面，逐一检查同名 `.d.mts` 兄弟声明文件存在。
- 独立观测：清单字段形态的严格相等断言 + 文件系统存在性检查。
- 预期：1) `exports` 保持字符串形态（防回退到与 atb-eslint-plugin 包身份校验冲突的条件对象形态）；2) 每个门面的同名 `lite-*.d.mts` 兄弟声明真实存在。
- 当前状态：红灯——预期 1 当前为绿（exports 现为字符串），预期 2 失败：16 个门面均无同名 `.d.mts` 兄弟声明。
- 实际文件/方法：`scripts/tests/config/package.test.mjs` / `test_exports保持字符串且同名兄弟声明齐全`。

```code-ref-js
{
  "path": "scripts/tests/config/package.test.mjs",
  "method": "test_exports保持字符串且同名兄弟声明齐全"
}
```

##### SC-03 files 白名单覆盖每个门面的同名声明文件

- 对应规格：SPEC-02（npm 发布通道；机制 A/B 通用）。
- 前置数据：无需播种；读取真实 `package.json` 的 `files` 白名单。
- 入口与操作：对每个门面的同名声明文件（与 SC-01 同一存在性口径），用 minimatch 检查 `files` 白名单是否至少有一个条目匹配该路径。
- 独立观测：清单白名单匹配关系（声明文件不在白名单内时，npm 安装后 TS 消费方拿不到声明）。
- 预期：每个门面的同名声明文件存在，且路径被 `files` 白名单至少一个条目匹配。
- 当前状态：红灯——声明文件不存在（预期 1 失败），且 `files` 白名单（`scripts/*.mjs`、`scripts/*.cjs`、`scripts/lib/*.mjs`、`FEATURE.md`）无一匹配 `.d.mts`/`.d.ts`。
- 实际文件/方法：`scripts/tests/config/package.test.mjs` / `test_files白名单覆盖每个门面的同名声明文件`。

```code-ref-js
{
  "path": "scripts/tests/config/package.test.mjs",
  "method": "test_files白名单覆盖每个门面的同名声明文件"
}
```

##### SC-04 正确用法样例在三种解析模式下类型检查零错误

- 对应规格：SPEC-02（解析目标）与 SPEC-03（正确通过），主分组计于本组一次。
- 前置数据：夹具 `scripts/tests/fixtures/ts-consumer/correct-usage.ts`（导入全部 16 个门面的默认导出与命名导出，含最小类型化调用与「非 any」类型层检测）。
- 入口与操作：经 lite-child_process 未 mock 透传，以 `node_modules/typescript/bin/tsc` 分别按 `node16`、`nodenext`、`bundler` 三种解析模式对样例执行真实 `tsc --noEmit`（`--strict --skipLibCheck --types node`，子进程环境经 native-reference-env 固定）。
- 独立观测：编译器退出码与完整诊断输出。
- 预期：三种模式退出码均为 0 且无任何诊断输出。
- 当前状态：红灯——无声明可解析，`node16` 模式即以退出码 1 失败（TS7016 缺声明错误）。
- 实际文件/方法：`scripts/tests/export/native-reference.test.mjs` / `test_正确用法样例三种解析零错误`。

```code-ref-js
{
  "path": "scripts/tests/export/native-reference.test.mjs",
  "method": "test_正确用法样例三种解析零错误"
}
```

#### 异常流程

##### SC-05 错误用法样例报类型级错误且无缺声明类错误

- 对应规格：SPEC-03（错误报错），并反向证明 SPEC-01「不用宽泛 any 糊弄」。
- 前置数据：夹具 `scripts/tests/fixtures/ts-consumer/wrong-usage.ts`，五处故意错误行（W1 编码选项位置传 number、W2 调用不存在的 `t_mockEverything`、W3 定时器回调传字符串、W4 `ProcessExitError` 退出码传字符串、W5 导入不存在的命名导出）。
- 入口与操作：以 `bundler` 模式对样例执行真实 `tsc --noEmit`，解析 `--pretty false` 诊断的文件、行号与错误码。
- 独立观测：按行定位的错误码集合（错误行以行尾 `// W1`～`// W5` 标记静态定位）。
- 预期：1) 编译退出码非 0；2) 全样例无 TS2307/TS2792/TS7016 缺声明类错误；3) W1–W5 每个标记行分别报出对应类型级错误码（参数不匹配 TS2345/TS2769、成员不存在 TS2339/TS2551、命名导出不存在 TS2305/TS2614/TS2724）。
- 当前状态：红灯——样例仅报缺声明类错误（5 处 TS7016），预期 2 断言失败；预期 3 亦无类型级错误可匹配。
- 实际文件/方法：`scripts/tests/export/native-reference.test.mjs` / `test_错误用法报类型级错误`。

```code-ref-js
{
  "path": "scripts/tests/export/native-reference.test.mjs",
  "method": "test_错误用法报类型级错误"
}
```

### SPEC-04 typescript 开发依赖与 License 登记

豁免专用用例：依赖归类（devDependencies）、License 白名单与 licenses.md 登记属依赖清单与条目文档簿记；分析阶段已完成装配（`typescript@7.0.2`、`@types/node@26.6.12` 已在 devDependencies，licenses.md 已登记），对应断言只能写「已存在」，无法也不应红灯。由人工评审核对。

### SPEC-05 文档说明

豁免专用用例：README 与 FEATURES 的 TS 用法说明是面向使用者的纯文档产出（非 skills/commands/hooks 可测行为面），由开发阶段按 README 规格产出、人工评审核对。
