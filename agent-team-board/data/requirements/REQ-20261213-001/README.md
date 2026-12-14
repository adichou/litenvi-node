# REQ-20261213-001 接入未声明环境变量检查，登记本仓环境变量

- 状态：submitted（待人工接受）
- 创建：2026-12-13T14:36:17.644Z

## 描述

## 背景与痛点

本仓生产代码读取的环境变量有 4 个，都在 `scripts/lite-cmd-git.mjs`：`GIT_AUTHOR_EMAIL`、`GIT_AUTHOR_NAME`、`USER`、`USERNAME`。`scripts/lite-process.mjs` 还会把 `process.env` 整体作为子进程环境传递。测试文件里 `process.env.X` 的字面写法涉及至少 18 个变量名，有的是测试代码自己的读写（如 `LITENVI_HEADLESS`、`PATH`），有的写在夹具源码字符串里（如 `MARK`）。新增环境变量没有任何检查约束。

atb-eslint-plugin 仓库将新增「未声明环境变量」检查（该仓库的 REQ-20261213-001），要求先声明再使用。本单在本仓接入这条检查：用到的环境变量全部登记，之后新增环境变量必须先声明，不允许私自增加。

## 规格

1. 升级 atb-eslint-plugin 到包含该规则的版本，在本仓 `eslint.config.mjs` 经配置工厂接入规则，严重级别 `error`。声明清单的形式以 atb-eslint-plugin 仓库 REQ-20261213-001 的定案为准。
2. 清点并登记本仓现有的全部环境变量，范围含生产与测试代码。除了 `process.env.X` 的字面写法，还要核对把 `process.env` 整体传给子进程（`scripts/lite-process.mjs`）这类写法实际用到的变量名；夹具源码字符串里的变量名是否受检查，以规则实现为准，并在清点结果里注明。
3. 登记后 `npm run lint` 与 `npm test` 通过，不新增忽略项，不放宽现有规则。
4. 如果声明清单不是 `eslint.config.mjs` 本身（例如独立的声明文件），在本仓 AGENTS.md 里写明「新增环境变量必须先声明，Agent 不得自行增加」。
5. 本单依赖 atb-eslint-plugin 仓库 REQ-20261213-001 完成并发布，排在它之后。

## 验收标准

- [ ] 本仓现有的环境变量使用全部已登记，`npm run lint` 与 `npm test` 通过。
- [ ] 在任一受管文件读写一个未声明的环境变量时，`npm run lint` 失败，并指出变量名与位置。
- [ ] 把该变量加入声明清单后，同一处代码 lint 通过。
- [ ] 没有新增忽略项，没有放宽现有规则。
- [ ] 如声明清单是独立文件：AGENTS.md 已写明「新增环境变量必须先声明，Agent 不得自行增加」。
