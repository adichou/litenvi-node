# Licenses — REQ-20261215-002

本单引入的开源依赖登记（引入方式均为 npm devDependencies，仅用于本仓库自身的类型检查与测试装配，不进入发布依赖）。

| 库名 | 版本 | 引入方式 | License | 仓库地址 |
| --- | --- | --- | --- | --- |
| typescript | 7.0.2 | devDependencies | Apache-2.0 | https://github.com/microsoft/TypeScript |
| @types/node | 26.6.12 | devDependencies | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |

说明：

- typescript 是本单验收标准第 3 条要求的真实类型检查工具（对 TS 消费方样例做编译检查），也是 SPEC-01/02 声明文件的编写校验工具；经 `node_modules/typescript/bin/tsc` 调用。
- @types/node 是声明文件引用 node 类型（`node:fs`、`Buffer` 等）时编译解析所需，仅测试与声明检查消费，不影响包的运行时依赖。
- 两者 License 均在开源友好白名单（Apache-2.0 / MIT）内；版本以 package-lock.json 锁定的实际版本为准。
