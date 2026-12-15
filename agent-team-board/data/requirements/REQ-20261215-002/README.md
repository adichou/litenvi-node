# REQ-20261215-002 为 lite-* 门面补 TypeScript 类型声明

- 状态：accepted（已接受，AI 分析完善中；SPEC-02 声明发布机制已由人工确认为机制 B，见「SPEC-02 机制决策记录」）
- 创建：2026-12-15T02:04:40.975Z

## 背景

litenvi-node 是一个 npm 包，对外只发布 `lite-*.mjs` 这一批门面文件（`package.json` 的 `exports` 用通配符 `"./lite-*.mjs": "./scripts/lite-*.mjs"` 映射，共 16 个门面）。包里没有任何 TypeScript 类型声明（`.d.ts` / `.d.mts`）文件，`typescript` 也不在依赖里。

TypeScript 项目（开启 `noImplicitAny`，这是 tsconfig `strict` 的默认行为）导入 `litenvi-node/lite-fs.mjs` 这类子路径时，TypeScript 编译器找不到声明文件，直接报错：

> error TS7016: Could not find a declaration file for module 'litenvi-node/lite-fs.mjs'. '…/scripts/lite-fs.mjs' implicitly has an 'any' type.

这条报错已经在真实环境复现（分析阶段用 typescript 编译器对包内消费方样例实测，三种 `moduleResolution` 模式同样报错）。也就是说 TS 项目目前无法正常使用本包，必须自己补 `declare module` 垫片或者放弃类型检查。

## 痛点

- TS 项目的使用方导入任何 lite-* 门面都拿不到类型：参数与返回值按隐式 `any` 处理，开启 `noImplicitAny` 时编译直接失败，等于把 TypeScript 用户挡在门外。
- 没有类型也意味着没有编译期约束：门面上写错的参数、调用不存在的方法，都要等运行时才暴露。
- 使用方各自手写 `declare module` 垫片是重复劳动，且和实际导出面容易脱节。

## 规格

规格按用户已确认的五条验收标准整理编号；每条规格的可执行验证见 `test-cases.md`（SC-01～SC-05，全部为红灯用例）。

### SPEC-01 声明文件覆盖面

每个对外导出的 `lite-*.mjs` 门面都有对应的同名手写声明文件（`.d.mts` 或 `.d.ts` 家族，放在 `scripts/` 下与实现同目录）：

- 声明文件非空、含导出声明，不是空壳占位。
- 默认导出与命名导出和实际实现逐一对齐：公共接口、`t_` 测试接口、`i_` 协作接口都按实际导出声明（消费方样例只使用公共接口与 `t_` 接口，`i_` 接口只为完整性与包内引用而声明，访问级别约束仍由 ESLint 规则负责）。
- 手写声明，不用宽泛 `any` 糊弄参数与返回值：这一条由 SPEC-03 的错误用法编译报错行为证明——若声明用 `any` 放行一切，错误用法将不再报错，用例随即失败；声明与实现的逐成员一致性同时由人工评审核对。
- 声明文件不参与运行时（TypeScript 类型擦除），不改变任何 `.mjs` 的运行行为，因此无需运行时用例。
- 适用条件与恢复方式：门面全集以 `scripts/lite-*.mjs` 磁盘文件为准（与 `exports` 通配符展开集一致）；新增或删除门面时本条随之增删声明文件。

### SPEC-02 TS 项目解析与发布通道（机制已确认：B）

目标（已确认）：`moduleResolution` 为 `node16` / `nodenext` / `bundler` 的 TypeScript 项目导入任一 `lite-*.mjs` 子路径，都能真实解析到声明；npm 发布包安装后同样能解析（`files` 发布白名单覆盖全部声明文件）。

实现机制（人工已确认选 B）：`exports` 保持现字符串形态 `"./lite-*.mjs": "./scripts/lite-*.mjs"` 不动，仅提供与 `.mjs` 同目录同名的 `.d.mts` 兄弟声明文件（如 `scripts/lite-fs.d.mts`）。TypeScript 在三种解析模式下都会查找同名兄弟声明（`.mjs` 的声明配对是 `.d.mts`），实测三种模式全部解析成功；不影响任何现有工具链。

### SPEC-02 机制决策记录（2026-12-15 人工确认）

原验收标准第 2 条（机制 A）要求 `exports` 每个子路径改为条件对象映射并带 `types` 条件。分析阶段实测发现它与本仓库 lint 基建硬冲突：

- atb-eslint-plugin（npm 最新版 1.2.0，本仓当前 1.1.0）用包身份校验识别「本仓库真身」，校验条件是硬编码的 `exports['./lite-*.mjs'] === './scripts/lite-*.mjs'`（严格字符串相等）。改为对象形态后校验失败，插件内置的底层权限全部失效：全仓 `npm run lint` 实测爆出 106 个错误。
- 该插件的例外清单「不向消费项目开放配置入口」，本仓库无法自行配置豁免；要保留机制 A，必须先在 agent-team-board 上游发版支持。

人工决定：**选机制 B，不挂死本单**——机制 A 依赖的上游支持（atb-eslint-plugin 对象形态身份校验）应作为独立需求另行登记；本单按机制 B 落地，验收口径不变（三种 moduleResolution 真实解析到声明）。机制 B 是 TypeScript 官方支持的合法形态（同名兄弟声明查找约定），零外部依赖、对现有使用方零破坏。

### SPEC-03 类型检查样例（正确通过、错误报错）

用 TypeScript 编译器对一个真实的 TS 消费方样例做类型检查（夹具在 `scripts/tests/fixtures/ts-consumer/`）：

- 正确用法样例：导入全部 16 个对外导出门面的默认导出与命名导出（公共接口与 `t_` 接口），并做最小类型化调用（如 `readFileSync` 返回值赋给 `string`、`homedir()` 返回值赋给 `string`）与「非 any」类型层检测。在 `node16` / `nodenext` / `bundler` 三种解析模式下编译零错误、无诊断输出。
- 错误用法样例：五处故意错误——参数类型不对、调用不存在的方法、定时器回调传非函数、`ProcessExitError` 退出码传字符串、导入不存在的命名导出——必须各报出对应的类型级错误，且全样例不得出现「缺声明」类错误（TS2307 / TS2792 / TS7016）。若声明缺失或宽泛到放行一切，该样例的断言失败，用例红灯。

### SPEC-04 typescript 开发依赖与 License 登记

`typescript` 只作为 devDependencies 引入（不进 `dependencies`），License 在开源白名单内（Apache-2.0），按开源选型规则在条目目录登记 `licenses.md`。

分析阶段已完成装配（属于本单允许的测试环境装配范围）：`typescript@7.0.2`（Apache-2.0）与 `@types/node@26.6.12`（MIT，声明引用 node 类型时编译所需）已写入 `package.json` 的 devDependencies 并更新 `package-lock.json`，`licenses.md` 已登记。开发阶段直接使用，无需再次安装。

### SPEC-05 文档说明

README 与 FEATURES 补充 TS 项目的用法说明（如何导入、能获得什么类型、开发依赖里的 typescript 只是本仓库类型检查工具、消费方无需依赖它）。此条为文档产出，由开发阶段完成，人工评审核对。

### 验收条件

- [ ] SPEC-01 每个对外导出的 lite-*.mjs 门面都有同名手写声明文件，导出面与实现逐一对齐，不用宽泛 any 糊弄（SC-01 红灯转绿；「不用 any 糊弄」另由 SC-05 的错误用法报错行为证明）
- [ ] SPEC-02 TS 项目在 node16 / nodenext / bundler 三种解析模式下真实解析到声明，npm 发布白名单覆盖声明文件（SC-02、SC-03、SC-04 红灯转绿；机制已确认为 B：exports 保持字符串 + 同名 .d.mts 兄弟声明，见「SPEC-02 机制决策记录」）
- [ ] SPEC-03 正确用法样例三种解析模式零错误，错误用法样例报类型级错误且无缺声明类错误（SC-04、SC-05 红灯转绿）
- [ ] SPEC-04 typescript 仅 devDependencies、License 白名单内、licenses.md 已登记（分析阶段已完成装配与登记，人工评审核对）
- [ ] SPEC-05 README 与 FEATURES 说明 TS 用法（开发阶段产出，人工评审核对）
