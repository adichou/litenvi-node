# 设计 — REQ-20261214-001 atb-eslint-plugin 依赖升级到 1.2.0

> 由 Agent 在 /dev 开发前补充，人可随时批注。

## 背景

litenvi-node 仓库的 ESLint 工具链依赖 `atb-eslint-plugin`（devDependencies 精确锁定 1.1.0）。本单把清单声明、锁文件、安装面三处同步升级到 1.2.0。

## 方案

（技术选型、接口设计、影响面）

**开源选型（REQ-20260909-015）**：动手自研前先评估是否有成熟、维护中的开源库，优先复用——以依赖方式引入
（Node/Web 项目走 npm，Apple 平台走 SPM / CocoaPods），禁止复制开源库源码进项目仓库；仅当库无包分发渠道
且确需使用时才允许 vendor（内嵌源码），须在 licenses.md 标注复制范围与原因。License 只用开源友好白名单：
MIT / Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / 0BSD / Unlicense；GPL / LGPL / AGPL / SSPL 等
强传染许可及 License 不明的库禁止引入。自研须写明理由（三选一）：引用了哪些库 / 无合适库的原因 /
引入成本高于自研的原因。引入开源库须在条目目录维护 licenses.md（库名 / 版本 / 引入方式 / License / 仓库地址），
未使用开源库的条目不创建该文件。本单是既有开发依赖的版本升级，不引入新开源库，不创建 licenses.md。

## 实施记录（2026-12-15，run-20261215-004）

1. `package.json` devDependencies：`"atb-eslint-plugin": "1.1.0"` → `"1.2.0"`（精确锁定风格不变）。
2. `npm install` 同步锁文件与安装面：`package-lock.json` 根清单记录与 `node_modules/atb-eslint-plugin` 安装记录均落 1.2.0（changed 2 packages，含插件自身的 litenvi-node 运行时依赖）。改动仅 `package.json` 与 `package-lock.json` 两文件。
3. 验证：全量 `npm run lint`（`eslint . --max-warnings 0`）退出码 0，零错误零警告；`node --test scripts/tests/config/package.test.mjs` 4 例中 3 绿（SC-01、SC-02、既有清单守护用例）1 红（SC-03，见下）。
4. **SC-03 无法转绿，属已确认用例本身问题，按 worker 规范交回分析**：用例第 62 行 `import.meta.resolve('atb-eslint-plugin/package.json')` 抛 `ERR_PACKAGE_PATH_NOT_EXPORTED`——插件 1.1.0 与 1.2.0 的 `exports` 字段完全一致（`npm view` 两版 + 本仓已装副本三方核对），均不含 `./package.json` 子路径，该解析写法对插件任何版本都必然抛错。分析阶段红灯实测（清单 1.1.0）红灯落在第 61 行首个断言，未走到解析步骤，绿灯条件当时无法实测。无本仓侧合法实现可使其转绿（改 node_modules 内容或给上游包打补丁均属越界）。可行修法方向：解析主入口 `import.meta.resolve('atb-eslint-plugin')` 后向上一级取包根读版本，同样满足规格「解析落在本仓 node_modules 内 + 实际安装版本与清单一致」的意图。完整证据见 run 账本 `runtime/dispatch/runs/run-20261215-004/returned-evidence-sc03.md`。

## 分析修订记录（2026-12-15，run-20261215-215335-2229）

1. 核对确认 SC-03 交回原因属实：插件 `exports` 不含 `./package.json` 子路径（1.1.0 与 1.2.0 经 `npm view` 两版与已装副本三方核对一致），`import.meta.resolve('atb-eslint-plugin/package.json')` 对插件任何版本都必抛 `ERR_PACKAGE_PATH_NOT_EXPORTED`（本仓实测复现）。原用例的解析写法不可达，属已确认用例的实现方式问题；验收口径（安装面守护：解析落在本仓 node_modules 内、锁定 1.2.0）本身合理，予以保留。
2. 修订 SC-03 用例（`scripts/tests/config/package.test.mjs`，方法名与引用块不变）：改解析插件主入口 `atb-eslint-plugin`（exports `.` → `./scripts/plugin.mjs`，与 lint 实际加载的 `config.mjs` 同属一个安装副本），从入口路径定位 `node_modules/atb-eslint-plugin` 包根读取安装清单；断言口径不变：解析落在本仓 node_modules 内（startsWith 守卫 + 包目录定位守卫）+ 安装版本与清单声明一致。README SC-03 规格文字与 test-cases.md 同步修订，验收标准未变。
3. 红灯实测（停放工作区）：① 安装面停留 1.1.0（`npm install --no-save`，清单/锁文件保持 1.2.0）→ SC-03 红灯于版本断言（testCodeFailure，`'1.1.0' !== '1.2.0'`），SC-01/SC-02 保持绿；② 本仓安装缺失（移走插件目录）→ SC-03 红灯于解析落点守卫，实测解析经工作区软链（`litenvi-node-worktrees/node_modules` → 主检出 node_modules）兜底到主检出的插件 1.1.0，诊断消息给出实际落点；③ `npm ci` 恢复锁文件安装面（1.2.0）。
4. 绿灯与 lint：升级三面 1.2.0 下 `node --test scripts/tests/config/package.test.mjs` 4 例全绿；全量 `npm run lint`（`eslint . --max-warnings 0`）退出码 0，零错误零警告。

## 风险与边界
