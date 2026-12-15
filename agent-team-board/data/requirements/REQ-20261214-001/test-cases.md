# 测试用例 — REQ-20261214-001 atb-eslint-plugin 依赖升级到 1.2.0

> 分析阶段（v2）产出红灯用例：下述 SC-01～SC-03 为本单新行为的红灯用例，实现（升级三面落地）后应转绿。另有一条不占编号的护栏条目（升级不引入 lint 新违规），无专用红灯用例，由 `npm test` 的 `pretest` 直接守护。

## 用例统计

- 规格条数：3 条（正常流程 3 条；异常流程并入各规格的判定条件与 README「异常流程」节，不单设规格编号）。每条规格都有用例说明块。
- 用例总数：3 条规格对应 3 个红灯用例方法（首轮分析新增；SC-03 于第二轮分析修订解析实现，方法名与断言口径不变）。当前红绿：升级三面落地后 4 例全绿（含既有守护用例，2026-12-15 第二轮分析在本单停放工作区实测）；红灯条件经多场景实测锚定（见下）。

| # | 规格 | 用例方法 | 文件 | 当前结果 |
| -- | ---- | ---- | ---- | ---- |
| SC-01 | 清单声明锁定 1.2.0 | test_清单开发依赖锁定_atb_eslint_plugin_1_2_0 | scripts/tests/config/package.test.mjs | 红灯（清单 1.1.0 时实测）→ 升级落地后绿 |
| SC-02 | 锁文件与清单一致锁定 1.2.0 | test_锁文件与清单一致锁定_atb_eslint_plugin_1_2_0 | scripts/tests/config/package.test.mjs | 红灯（清单 1.1.0 时实测）→ 升级落地后绿 |
| SC-03 | 安装面真实生效 | test_安装面解析到_atb_eslint_plugin_1_2_0 | scripts/tests/config/package.test.mjs | 红灯（清单 1.1.0 时实测）→ 修订解析实现后已转绿（见下） |

- 涉及的测试文件：`scripts/tests/config/package.test.mjs`（清单与锁文件守护，本单 3 个红灯用例都在这里追加，既有用例原样保留）。
- 执行命令（限本单范围）：`node --test scripts/tests/config/package.test.mjs`；lint：`npm run lint`（`eslint . --max-warnings 0`）。
- SC-03 修订记录（2026-12-15 第二轮分析，run-20261215-215335-2229）：原实现用 `import.meta.resolve('atb-eslint-plugin/package.json')` 解析安装清单，但插件 `exports` 不含 `./package.json` 子路径（1.1.0 与 1.2.0 经 `npm view` 两版与已装副本三方核对一致），该子路径对插件任何版本都必抛 `ERR_PACKAGE_PATH_NOT_EXPORTED`，绿灯条件不可达（run-20261215-004 开发实测后交回分析）。修订为解析插件主入口 `atb-eslint-plugin`（与 lint 实际加载的 `config.mjs` 同属一个安装副本）后从入口路径定位包根读取 `node_modules/atb-eslint-plugin/package.json`；断言口径不变（解析落在本仓 node_modules 内 + 安装版本与清单声明一致），SC-01/SC-02 不受影响保留。
- SC-03 修订后红灯实测（2026-12-15，本单停放工作区）：① 安装面停留在旧版（`npm install --no-save atb-eslint-plugin@1.1.0`，清单与锁文件保持 1.2.0）：SC-03 红灯于版本断言（`'1.1.0' !== '1.2.0'`，failureType 为 testCodeFailure），SC-01/SC-02 保持绿；② 本仓安装缺失（临时移走 `node_modules/atb-eslint-plugin`）：SC-03 红灯于解析落点守卫——解析经工作区软链兜底到主检出的 `node_modules`（其插件为 1.1.0），红灯诊断消息给出实际落点，证实「落到本仓外判不通过」真实可达；③ `npm ci` 恢复锁文件安装面（1.2.0）后 4 例全绿。红灯与绿灯条件均经实测锚定。
- 用例影响（新增/保留/修改/删除）：只新增上述 3 个用例，零修改、零删除。受影响面反查依据：全仓检索对 `atb-eslint-plugin` 版本号的引用仅 `package.json` 与 `package-lock.json` 两处，无任何测试或源码硬编码插件版本；触及插件加载链的既有用例仅 `scripts/tests/config/eslint.config.test.mjs`（导入真实根配置）——实测不受影响；其余既有用例运行时不触及该插件（它是 lint 时依赖，只在 `pretest` 加载）。
- 双工具链验证记录（2026-12-15，本单工作区）：① 实验性把安装面换装 1.2.0（`npm install --no-save atb-eslint-plugin@1.2.0`，清单与锁文件未动）：全量 `npm run lint` 退出码 0，新增用例文件 lint 0 错 0 警，`eslint.config.test.mjs` 与 `package.test.mjs` 既有用例通过——证明升级本身不破坏现状；② `npm ci` 恢复锁文件安装面（1.1.0）后：全量 lint 退出码 0，3 个红灯用例以真实断言失败转红（`'1.1.0' !== '1.2.0'`，failureType 为 testCodeFailure，非加载错误），既有清单守护用例保持通过。红灯与绿灯条件都经过实测锚定。
- 护栏条目（不占规格编号，无专用用例）：升级不引入新违规——全量 lint 升级后保持退出码 0。升级前后都应成立，不存在「先红后绿」的红灯断言，不登记用例；该性质由 `npm test` 的 `pretest` 直接守护（lint 不过测试不启动），并已由上述双工具链验证记录实测锚定。
- 未覆盖范围：1.2.0 可选规则 `atb/no-missing-exports-tests` 的采纳评估（需另建 `-tests.mjs` 证据文件集，见 README 待确认事项）；全量测试套件中 lite-browser 系用例在本工作区曾出现共享浏览器实例启动失败，属实验性安装偏离锁文件引发的环境现象（`npm ci` 后已消除诱因），与本单无关联，也不在本单验证范围内（v2 只跑 lint 与本单关联用例）。

## 具体用例

### SC-01 清单声明锁定 1.2.0

清单声明锁定 1.2.0：核对对象：本仓 `package.json`；预期：`devDependencies` 中 `atb-eslint-plugin` 的值精确等于字符串 `1.2.0`（不带 `^`、`~` 或其他范围记号）。

##### SC-01 用例说明：test_清单开发依赖锁定_atb_eslint_plugin_1_2_0

前置：lite-fs 排除仓库根后透传（真实清单经门面读取，守护测试不豁免 mock 装配纪律）。操作：读取真实 `package.json` 并解析。预期 1：`devDependencies['atb-eslint-plugin']` 精确等于 `'1.2.0'`（断言消息「清单应精确锁定 1.2.0（升级三面之清单声明）」）。当前该断言红灯：实际值 `'1.1.0' !== '1.2.0'`；开发把清单升级到 1.2.0 后转绿。

```code-ref-js
{"path":"scripts/tests/config/package.test.mjs","method":"test_清单开发依赖锁定_atb_eslint_plugin_1_2_0"}
```

### SC-02 锁文件与清单一致锁定 1.2.0

锁文件与清单一致锁定 1.2.0：核对对象：本仓 `package-lock.json`；预期：`packages[''].devDependencies['atb-eslint-plugin']` 为 `1.2.0`，且 `packages['node_modules/atb-eslint-plugin'].version` 为 `1.2.0`——根清单记录与安装记录同版本，`npm ci` 能精确复现 1.2.0 的安装面；两处任一不是 `1.2.0` 都判不通过。

##### SC-02 用例说明：test_锁文件与清单一致锁定_atb_eslint_plugin_1_2_0

前置：同 SC-01 的透传装配。操作：读取真实 `package.json` 与 `package-lock.json` 并解析，以清单声明为基准核对锁文件。预期 1：清单声明为 `'1.2.0'`。预期 2：锁文件 `packages[''].devDependencies['atb-eslint-plugin']` 与清单声明一致（只改清单不更新锁文件在此红灯）。预期 3：锁文件 `packages['node_modules/atb-eslint-plugin'].version` 为 `'1.2.0'`。当前红灯于预期 1：实际值 `'1.1.0' !== '1.2.0'`。

```code-ref-js
{"path":"scripts/tests/config/package.test.mjs","method":"test_锁文件与清单一致锁定_atb_eslint_plugin_1_2_0"}
```

### SC-03 安装面真实生效

安装面真实生效：核对对象：从本仓测试模块出发按 Node 解析规则实际解析到的插件主入口所定位的安装包清单（插件 `exports` 不含 `./package.json` 子路径，1.1.0 与 1.2.0 一致，直接解析该子路径必抛 `ERR_PACKAGE_PATH_NOT_EXPORTED`；按主入口 `atb-eslint-plugin` 解析后定位包根读取 `node_modules/atb-eslint-plugin/package.json`，主入口与 lint 实际加载的 `config.mjs` 同属一个安装副本）；预期：解析结果落在本仓 `node_modules` 内（而不是本仓外的兜底安装——实测形态：本仓安装缺失时经工作区软链兜底到主检出的 `node_modules`），其 `version` 字段为 `1.2.0`——lint 实际加载的插件已是升级后的版本；解析不到、落到本仓外或版本不是 `1.2.0` 都判不通过。

##### SC-03 用例说明：test_安装面解析到_atb_eslint_plugin_1_2_0

前置：同 SC-01 的透传装配。操作：从清单读出声明版本作为基准；用 `import.meta.resolve` 实际解析插件主入口 `atb-eslint-plugin`（插件 exports 不含 `./package.json` 子路径，直接解析该子路径必抛 ERR_PACKAGE_PATH_NOT_EXPORTED，第二轮分析修订为按主入口解析后定位包根读取 `node_modules/atb-eslint-plugin/package.json`）；读取包根的真实安装包清单。预期 1：清单声明为 `'1.2.0'`（安装面一致性以清单为基准）。预期 2：解析路径落在本仓 `node_modules` 内且位于 `node_modules/atb-eslint-plugin` 包目录，不由本仓外兜底（断言带解析路径的诊断消息；实测本仓安装缺失时经上层软链兜底到主检出 node_modules，在此红灯）。预期 3：实际安装版本与清单声明一致（更新了文本但不重装在此红灯，实测 1.1.0 安装面红灯于本断言）。升级三面落地后本用例转绿（4 例全绿实测）。

```code-ref-js
{"path":"scripts/tests/config/package.test.mjs","method":"test_安装面解析到_atb_eslint_plugin_1_2_0"}
```
