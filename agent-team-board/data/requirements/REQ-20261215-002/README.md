# REQ-20261215-002 为 lite-* 门面补 TypeScript 类型声明

- 状态：submitted（待人工接受）
- 创建：2026-12-15T02:04:40.975Z

## 描述

背景：litenvi-node 目前只导出 lite-*.mjs，没有任何 TypeScript 类型声明。TypeScript 项目导入 lite-fs 等门面时拿不到类型，参数与返回值都按隐式 any 处理，开启 noImplicitAny 时直接报错，等于 TS 项目无法正常使用本包。

目标：为每个对外导出的 lite-*.mjs 提供手写的类型声明文件（同名 .d.ts），并在 package.json 的 exports 里补上 types 条件，让 TS 项目导入时能获得准确的类型。

验收标准
1. 每个对外导出的 lite-*.mjs 都有对应的 .d.ts，默认导出与命名导出和实际实现逐一对齐；声明是手写的，不用宽泛的 any 糊弄参数和返回值。
2. exports 的每个子路径都带 types 条件，moduleResolution 为 node16 / nodenext / bundler 的项目都能解析到声明。
3. 用 typescript 编译器对一个真实的 TS 消费方样例做类型检查：正确用法通过，故意写错的用法（参数类型不对、调用不存在的方法）报错。
4. typescript 只作为开发依赖引入，License 在白名单内，按开源选型规则在条目目录登记 licenses.md。
5. README 与 FEATURES 说明 TS 项目的用法。

说明
- 公共接口、t_ 测试接口、i_ 协作接口都按实际导出声明，访问级别约束仍由 ESLint 规则负责。
- .d.ts 目前不在 atb-eslint-plugin 的检查范围内（插件只管 js/mjs/cjs），声明文件与实现是否一致暂时靠第 3 条的类型检查用例保证。

## 验收标准

- [ ] （待补充）
