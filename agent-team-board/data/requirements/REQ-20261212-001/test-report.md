# 测试报告 — REQ-20261212-001 内置 node 命令的测试运行支持 --test-reporter 与 --test-reporter-destination

- 时间：2026-12-12T15:41:51.929Z
- 执行者：worker-k7q2m9
- 测试框架：node:test

## 开发自测

- 工作区：/Users/adichou/Documents/src/litenvi-node-worktrees/REQ-20261212-001
- 上报时工作区 HEAD：be40002c577792f050480e1eed88a0055a7d0c71

内置 node --test 支持 --test-reporter 与 --test-reporter-destination：参数解析按出现顺序配对、个数不等报错；线程内把同一份事件流分发给各报告器（内置 tap/spec 或原生加载的自定义报告器）；文件目标由宿主经 lite-fs 落点（exclude 内真实磁盘、其余内存卷）。关联用例 49 通过 0 失败，全量 294 通过 0 失败。lint 与基线一致、无新增诊断（基线已有 84 个既有错误，全在本单范围外的测试文件，故 npm run lint 仍失败）。两处需人工知悉：1）失败退出码为 1，未对齐真实 node 的 7、9（规格只要求非 0）；2）SC-07 的原生读取在撤销内存实现后经 lite-fs 原生透传完成（仓库规则禁止该测试文件加载 node:fs），预期内容未变。

## 明细

（过程证据口径：「npm test」全量退出码 0 即为本单证据；覆盖率不在此自报，统一以
「npm run test:coverage」（node --test --experimental-test-coverage）内置报告与
「代码检视」页的实测报告为准，仅作报告不设套件内自证门槛；过程输出仅留存本地临时目录调试）

<!-- atb-closeout-verification -->

## 合回前验证

- 2026-12-13T00:56:46.675Z · /Users/adichou/Documents/src/litenvi-node-worktrees/REQ-20261212-001 · f3304de7fe53736acdcf67c7a5acb0cfca4da97c · `npm run lint` · 通过（退出码 0）
- 2026-12-13T00:56:57.935Z · /Users/adichou/Documents/src/litenvi-node-worktrees/REQ-20261212-001 · f3304de7fe53736acdcf67c7a5acb0cfca4da97c · `node --test --test-name-pattern ^(?:node --test 报告器：等号与空格写法均生效|node --test 报告器：内置报告器按名称送到 stdout 或 stderr|node --test 报告器：文件目标写入并可重读|node --test 报告器：多报告器按出现顺序成对|node --test 报告器：自定义报告器真实加载执行|node --test 报告器：与覆盖率旗标共存|node --test 报告器：文件目标遵守 lite-fs 门面|node --test：真实断言、名称过滤、重复执行及覆盖率|node --test 边界：非法参数、缺失源码与内存独有源码明确失败|node --test 报告器：经 npm run 追加参数生效|node --test 报告器：数量不匹配明确失败|node --test 报告器：取值缺失与原生一致|node --test 报告器：加载失败与目标打不开明确失败|node --test 报告器：终止时保留信号回执)$ scripts/tests/export/lite-cmd-node.test.mjs` · 通过（退出码 0）

````text
ok 1 - node --test：真实断言、名称过滤、重复执行及覆盖率
ok 2 - node --test 边界：非法参数、缺失源码与内存独有源码明确失败
ok 3 - node --test 报告器：等号与空格写法均生效
ok 4 - node --test 报告器：内置报告器按名称送到 stdout 或 stderr
ok 5 - node --test 报告器：文件目标写入并可重读
ok 6 - node --test 报告器：多报告器按出现顺序成对
ok 7 - node --test 报告器：自定义报告器真实加载执行
ok 8 - node --test 报告器：与覆盖率旗标共存
ok 9 - node --test 报告器：文件目标遵守 lite-fs 门面
ok 10 - node --test 报告器：经 npm run 追加参数生效
ok 11 - node --test 报告器：数量不匹配明确失败
ok 12 - node --test 报告器：取值缺失与原生一致
ok 13 - node --test 报告器：加载失败与目标打不开明确失败
ok 14 - node --test 报告器：终止时保留信号回执
````


## 合回后复验

依赖清单和锁文件无变更，无需安装。

- 2026-12-13T00:56:59.039Z · /Users/adichou/Documents/src/litenvi-node · 0ed35c909ca9d287617167159c58e48824525cd1 · `node --test --test-name-pattern ^(?:node --test 报告器：等号与空格写法均生效|node --test 报告器：内置报告器按名称送到 stdout 或 stderr|node --test 报告器：文件目标写入并可重读|node --test 报告器：多报告器按出现顺序成对|node --test 报告器：自定义报告器真实加载执行|node --test 报告器：与覆盖率旗标共存|node --test 报告器：文件目标遵守 lite-fs 门面|node --test：真实断言、名称过滤、重复执行及覆盖率|node --test 边界：非法参数、缺失源码与内存独有源码明确失败|node --test 报告器：经 npm run 追加参数生效|node --test 报告器：数量不匹配明确失败|node --test 报告器：取值缺失与原生一致|node --test 报告器：加载失败与目标打不开明确失败|node --test 报告器：终止时保留信号回执)$ scripts/tests/export/lite-cmd-node.test.mjs` · 通过（退出码 0）

````text
ok 1 - node --test：真实断言、名称过滤、重复执行及覆盖率
ok 2 - node --test 边界：非法参数、缺失源码与内存独有源码明确失败
ok 3 - node --test 报告器：等号与空格写法均生效
ok 4 - node --test 报告器：内置报告器按名称送到 stdout 或 stderr
ok 5 - node --test 报告器：文件目标写入并可重读
ok 6 - node --test 报告器：多报告器按出现顺序成对
ok 7 - node --test 报告器：自定义报告器真实加载执行
ok 8 - node --test 报告器：与覆盖率旗标共存
ok 9 - node --test 报告器：文件目标遵守 lite-fs 门面
ok 10 - node --test 报告器：经 npm run 追加参数生效
ok 11 - node --test 报告器：数量不匹配明确失败
ok 12 - node --test 报告器：取值缺失与原生一致
ok 13 - node --test 报告器：加载失败与目标打不开明确失败
ok 14 - node --test 报告器：终止时保留信号回执
````


完整命令和日志保存在 `/Users/adichou/Documents/src/litenvi-node/agent-team-board/runtime/commits/verification/REQ-20261212-001/1797123406487-ce06ba35`。
