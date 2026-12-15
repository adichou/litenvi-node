# REQ-20261214-001 atb-eslint-plugin 依赖升级到 1.2.0

- 状态：submitted（待人工接受）
- 创建：2026-12-14T12:52:59.385Z

## 背景

litenvi-node 仓库自身的 ESLint 检查由 `atb-eslint-plugin` 提供：它是本仓的一个开发依赖（`package.json` 的 `devDependencies`，当前精确锁定 `1.1.0`），根配置 `eslint.config.mjs` 调用它的公共工厂 `createConfig` 产出全部规则；`npm test` 的前置脚本 `pretest` 会先跑完整 lint（`eslint . --max-warnings 0`），lint 不过则测试根本不启动。

插件在 2026-12-14 发布了 1.2.0，相对 1.1.0 对使用方可见的变化（依据插件仓库 CHANGELOG 与两版源码比对）：

- 新增规则 `atb/no-missing-bin-tests`：清单 `bin` 声明的每个命令都必须有用例实际调用它的入口文件；使用配置工厂时默认以 `error` 启用。本仓 `package.json` 没有 `bin` 字段，该规则对本仓不设任何要求。
- 新增规则 `atb/no-missing-exports-tests`：清单 `exports` 的每个公开入口的对外方法都必须有用例实际调用；**不随工厂默认启用**，需要项目手动注册。
- 统一入口测试命名 `<入口名>-<后缀>-tests.mjs`：入口相关规则与测试互导禁令同样识别这一命名（本仓现有用例均为 `<名>.test.mjs`，不受影响）。
- 移除配置工厂参数 `browserGlobalsInTest`：升级后传入会抛 `createConfig 不支持配置参数：browserGlobalsInTest`。需要浏览器全局的文件改为在项目自己的 `eslint.config.mjs` 里按文件追加全局声明——本仓正是这么做的（对 lite-browser 系列测试文件按文件声明 `document`/`window` 全局），且本仓从未传过该参数。
- 插件自身的运行时依赖 `litenvi-node` 从 1.1.0 升级到 1.2.0。

升级影响已在 2026-12-15 于本单工作区做过最小场景实测（把工作区 `node_modules` 里的插件换装 1.2.0，`package.json` 与锁文件保持 1.1.0 不动）：`npm run lint` 全量真实执行退出码 0，零错误零警告；`scripts/tests/config/eslint.config.test.mjs` 与 `package.test.mjs` 两条既有配置守护用例通过。即：升级本身不会给本仓引入任何新的 lint 违规，也不影响既有用例。

## 痛点

- 工具链滞留在 1.1.0：插件 1.2.0 新增的 bin/exports 测试覆盖守护、`-tests.mjs` 统一命名等能力都拿不到；本仓将来每次想用都要重新评估，滞留越久单次升级跨度与风险越大。
- 版本漂移：插件 1.2.0 的运行时依赖已切到 litenvi-node 1.2.0，本仓（litenvi-node 源仓库、插件的使用方）的开发工具链应跟上，避免生态内版本各说各话。
- 升级有「做了一半」的风险：依赖升级要三面同步才算完成——清单声明（`package.json`）、可复现记录（`package-lock.json`）、实际安装面（`node_modules`）。只改清单文本不更新锁文件、或更新了文本不重装，lint 仍然跑在旧版上，从表面看不出来。需要能机器核对的完成定义，而不是「改过了」一句口头声明。

## 规格

先说结论：把开发依赖 `atb-eslint-plugin` 从 1.1.0 升级到 1.2.0，清单、锁文件、安装面三处都落在 1.2.0 上；升级过程不引入新的 lint 违规；除此之外不改本仓任何行为。术语：

- 清单声明：`package.json` 的 `devDependencies['atb-eslint-plugin']` 字段（本仓全部依赖均为精确版本、不带 `^`/`~`，升级沿用精确锁定风格）。
- 锁文件：`package-lock.json`，其中 `packages['']` 是根清单的镜像记录，`packages['node_modules/atb-eslint-plugin']` 是安装记录；`npm ci` 按它精确复现安装面。
- 安装面：`node_modules/atb-eslint-plugin` 里实际安装的包，lint 真正加载的就是它。

下列规格文字是机器核对用的唯一原文，用例文档逐字引用；每条写明核对对象与预期。

### 正常流程

- **SC-01 清单声明锁定 1.2.0**：核对对象：本仓 `package.json`；预期：`devDependencies` 中 `atb-eslint-plugin` 的值精确等于字符串 `1.2.0`（不带 `^`、`~` 或其他范围记号）。
- **SC-02 锁文件与清单一致锁定 1.2.0**：核对对象：本仓 `package-lock.json`；预期：`packages[''].devDependencies['atb-eslint-plugin']` 为 `1.2.0`，且 `packages['node_modules/atb-eslint-plugin'].version` 为 `1.2.0`——根清单记录与安装记录同版本，`npm ci` 能精确复现 1.2.0 的安装面；两处任一不是 `1.2.0` 都判不通过。
- **SC-03 安装面真实生效**：核对对象：从本仓测试模块出发按 Node 解析规则实际解析到的插件主入口所定位的安装包清单（插件 `exports` 不含 `./package.json` 子路径，1.1.0 与 1.2.0 一致，直接解析该子路径必抛 `ERR_PACKAGE_PATH_NOT_EXPORTED`；按主入口 `atb-eslint-plugin` 解析后定位包根读取 `node_modules/atb-eslint-plugin/package.json`，主入口与 lint 实际加载的 `config.mjs` 同属一个安装副本）；预期：解析结果落在本仓 `node_modules` 内（而不是本仓外的兜底安装——实测形态：本仓安装缺失时经工作区软链兜底到主检出的 `node_modules`），其 `version` 字段为 `1.2.0`——lint 实际加载的插件已是升级后的版本；解析不到、落到本仓外或版本不是 `1.2.0` 都判不通过。

护栏（不占规格编号）：升级不引入新违规——本仓全量 lint（`eslint . --max-warnings 0`）升级后仍退出码 0，零错误零警告。1.2.0 默认规则面相对 1.1.0 的新增（`no-missing-bin-tests`）对本仓无 `bin` 清单不设要求，参数面变化（移除 `browserGlobalsInTest`）不涉及本仓配置；该性质升级前后都应成立，由 `npm test` 的 `pretest` 直接守护。

### 异常流程

升级不完整的形态由 SC-01/SC-02/SC-03 分别拦截，不满足时对应用例红灯，不得在半升级状态下宣称完成：只改清单不更新锁文件，SC-02 红灯；更新了文本但安装面仍是旧版，SC-03 红灯；解析落到本仓 `node_modules` 之外（本仓安装缺失、靠上层目录兜底），SC-03 红灯。升级本身引入新 lint 违规时护栏判定不通过（见上文护栏条目）。清单或锁文件被改成非精确范围（`^1.2.0` 等）时 SC-01 判不通过。

## 影响面与开发阶段要注意的事实（不属于规格，供设计参考）

- 本仓 `package.json` 无 `bin` 字段：1.2.0 工厂默认启用的 `no-missing-bin-tests` 对本仓不设要求（实测 lint 全绿佐证）。
- 本仓 `eslint.config.mjs` 未传 `browserGlobalsInTest`，该参数移除不影响本仓配置加载；本仓浏览器全局已采用 1.2.0 推荐的按文件 globals 声明形态，无需改动。
- 插件是 lint 时依赖：只在 `pretest` 的 lint 阶段加载，不参与任何用例运行时，既有用例的行为不因升级改变（实测：1.2.0 安装面下全量 lint 绿 + 唯一触及插件链的两条配置守护用例通过）。
- 全仓检索确认除 `package.json` 与 `package-lock.json` 外无任何对插件版本号的硬编码引用，升级不涉及其他文件。
- 本单不改任何模块的行为，无需同步模块头注释与 FEATURE.md；`eslint.config.mjs` 头注释里对模板规则面的描述性文字是否随升级顺手核对更新，由开发阶段酌情处理（纯注释，不影响行为）。
- 1.2.0 新增的可选规则 `no-missing-exports-tests` 不随工厂默认启用，本单**不采纳**（见待确认事项）。

## 待确认事项

1. 是否采纳 1.2.0 新增的可选规则 `atb/no-missing-exports-tests`（核对清单 `exports` 每个公开入口的方法都有用例实际调用）。实测本仓现有 export 分区用例均为 `<名>.test.mjs` 命名，不构成该规则要求的证据形态（须 `<入口名>-<后缀>-tests.mjs`），采纳需为本仓全部 lite-* 门面新建一套证据文件或调整测试分区命名，规模远超本单；这是范围取舍，交人工决定，不并入本单升级规格。若后续采纳，建议另立新单。
2. 升级后是否继续保留 `npm run lint` 作为 `pretest` 前置（现状不变即保留，本单按现状处理）。

## 验收标准

- [ ] SC-01：`package.json` 的 `devDependencies['atb-eslint-plugin']` 精确等于 `1.2.0`。
- [ ] SC-02：`package-lock.json` 中根清单 `devDependencies` 记录与 `node_modules/atb-eslint-plugin` 安装记录均为 `1.2.0`。
- [ ] SC-03：本仓模块解析实际落到 `node_modules/atb-eslint-plugin`，其 `version` 为 `1.2.0`。
- [ ] 护栏：升级后 `npm run lint`（`eslint . --max-warnings 0`）退出码 0，零错误零警告。
- [ ] 既有用例零修改零删除；按 v2 验证范围只跑 lint 与本单关联用例。
- [ ] 确认本单不改模块行为，无需同步模块头注释与 FEATURE.md。
