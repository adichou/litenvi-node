# 测试用例 — REQ-20261212-001 内置 node 命令的测试运行支持 --test-reporter 与 --test-reporter-destination

> TDD 流程：先在这里列出用例并跑红，再实现代码跑绿。

用例已随开发阶段执行：新增用例的测试代码已写进测试文件，现有用例原样保留。下表的结果是 2026-12-12 在本单工作区执行 `node --test scripts/tests/export/lite-cmd-node.test.mjs` 的结果（49 个用例全部通过，其中本单相关 14 个）。

| # | 用例 | 优先级 | 结果 |
| -- | ---- | ---- | ---- |
| SC-01 | test_node_test_报告器_等号与空格写法均生效（新增用例） | 高 | 通过 |
| SC-02 | test_node_test_报告器_内置报告器按名称送到_stdout_或_stderr（新增用例） | 高 | 通过 |
| SC-03 | test_node_test_报告器_文件目标写入并可重读（新增用例） | 高 | 通过 |
| SC-04 | test_node_test_报告器_多报告器按出现顺序成对（新增用例） | 高 | 通过 |
| SC-05 | test_node_test_报告器_自定义报告器真实加载执行（新增用例） | 高 | 通过 |
| SC-06 | test_node_test_报告器_与覆盖率旗标共存（新增用例） | 高 | 通过 |
| SC-07 | test_node_test_报告器_文件目标遵守_lite_fs_门面（新增用例） | 高 | 通过 |
| SC-08 | test_node_test_真实断言_名称过滤_重复执行及覆盖率（现有用例） | 高 | 通过 |
| SC-08 | test_node_test_边界_非法参数_缺失源码与内存独有源码明确失败（现有用例） | 高 | 通过 |
| SC-09 | test_node_test_报告器_经_npm_run_追加参数生效（新增用例） | 高 | 通过 |
| SC-10 | test_node_test_报告器_数量不匹配明确失败（新增用例） | 中 | 通过 |
| SC-11 | test_node_test_报告器_取值缺失与原生一致（新增用例） | 中 | 通过 |
| SC-12 | test_node_test_报告器_加载失败与目标打不开明确失败（新增用例） | 中 | 通过 |
| SC-13 | test_node_test_报告器_加载失败与目标打不开明确失败（新增用例） | 中 | 通过 |
| SC-14 | test_node_test_报告器_终止时保留信号回执（新增用例） | 中 | 通过 |

## 用例统计

- 规格条数：14 条（正常流程 9 条，异常流程 5 条），每条规格都有用例说明块。
- 用例总数：14 个用例方法，共 15 处引用（SC-12 与 SC-13 共用同一个方法）。其中新增用例 12 个（已在开发阶段写出并通过）；现有用例 2 个（保留、不改断言）。
- 涉及的测试文件：`scripts/tests/export/lite-cmd-node.test.mjs`（内存世界语义，全部用例都在这里）。原生对照不新增用例文件：规格里的「与真实 node 一致」以本条目 README 记录的实测结果为准，开发阶段如需补对照，按仓库约定收口到 `scripts/tests/export/native-reference.test.mjs`。
- 用例影响：没有现有用例需要修改或删除。本单只放宽测试运行参数的识别，不带报告器参数的路径（SC-08）由两条现有用例守护，断言不动。
- 公共装配沿用该测试文件既有的 `f_setup`（安装 node 命令、lite-fs 与 lite-child_process 切内存实现，仓库测试目录列入 exclude）与 `f_writeFixture`（在 exclude 目录写真实测试文件）。
- 未覆盖范围：自定义报告器收到覆盖率事件后的表现取决于使用方的报告器，不在本库验证；真实 node 的退出码 9、7 是否对齐见待确认事项。

## 具体用例

每条规格下的「规格文字」与 README 规格清单逐字一致；其后是用例说明与用例引用（引用块登记测试文件与具名测试方法）。

### SC-01 识别报告器参数的两种写法，命令不再报「未实现」

识别报告器参数的两种写法，命令不再报「未实现」：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test，带 --test-reporter=tap 与 --test-reporter-destination=stdout（等号写法），再用 --test-reporter tap 与 --test-reporter-destination stdout（空格写法）各运行一次同一测试文件；预期：两次都正常启动并跑完，退出码跟随测试结果（全部通过为 0，有失败为 1），stdout 含 TAP 输出（TAP version 13 与 ok 1 行），stderr 不再出现「测试运行参数未实现」。

#### 新增用例：test_node_test_报告器_等号与空格写法均生效

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_等号与空格写法均生效`
- 登记：新增用例

##### SC-01 用例说明：test_node_test_报告器_等号与空格写法均生效

夹具含一条必过用例 alpha（可经环境变量切换为必败）。输入：两种写法各跑一次。预期 1：两次退出码均为 0，stdout 匹配 /^TAP version 13$/m 与 /^ok 1 - alpha$/m。预期 2：两次 stderr 都不匹配 /测试运行参数未实现/。预期 3：把夹具切到必败再跑一次，退出码为 1 且 stdout 含 not ok 1 - alpha（报告器参数不影响失败判定）。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_等号与空格写法均生效"}
```

### SC-02 内置报告器按名称生效，输出送到 stdout 或 stderr

内置报告器按名称生效，输出送到 stdout 或 stderr：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test --test-reporter=spec --test-reporter-destination=stdout <文件>，再执行 --test-reporter=tap --test-reporter-destination=stderr <文件>；预期：spec 的输出（✔ 用例名、ℹ tests 汇总）出现在 stdout 且不含 TAP version 13；tap 的输出出现在 stderr，stdout 为空（夹具自身不打印时）；两次退出码均为 0。

#### 新增用例：test_node_test_报告器_内置报告器按名称送到_stdout_或_stderr

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_内置报告器按名称送到_stdout_或_stderr`
- 登记：新增用例

##### SC-02 用例说明：test_node_test_报告器_内置报告器按名称送到_stdout_或_stderr

夹具只含必过用例 alpha，方法体不打印。输入：spec→stdout、tap→stderr 各跑一次。预期 1：spec 运行 stdout 匹配 /✔ alpha/ 与 /ℹ tests 1/，不匹配 /TAP version 13/。预期 2：tap 运行 stderr 匹配 /^TAP version 13$/m 与 /^ok 1 - alpha$/m，stdout 严格等于空串。预期 3：两次退出码均为 0。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_内置报告器按名称送到_stdout_或_stderr"}
```

### SC-03 目标是文件路径时，报告写进该文件

目标是文件路径时，报告写进该文件：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test --test-reporter=tap --test-reporter-destination=<路径> <文件>，路径分别用绝对路径和相对路径（相对虚拟命令的工作目录）；预期：命令结束后该路径上存在报告文件，内容是这个报告器的真实输出（TAP version 13、ok 1 行与 # tests 汇总），stdout 不再出现这份报告；目标文件事先存在时被覆盖而不是追加；退出码跟随测试结果。

#### 新增用例：test_node_test_报告器_文件目标写入并可重读

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_文件目标写入并可重读`
- 登记：新增用例

##### SC-03 用例说明：test_node_test_报告器_文件目标写入并可重读

夹具只含必过用例 alpha。输入：目标分别为绝对路径、相对工作目录的路径（spawn 时指定 cwd）、以及事先写入 old 内容的同名文件。预期 1：三次运行后各目标路径都能读到报告，内容匹配 /^TAP version 13$/m、/^ok 1 - alpha$/m 与 /# tests 1/。预期 2：三次运行的 stdout 都不含 # tests 1。预期 3：预置旧文件的运行结束后，文件内容不包含 old（是覆盖而非追加）。预期 4：退出码均为 0。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_文件目标写入并可重读"}
```

### SC-04 两个参数可重复，按出现顺序一一对应

两个参数可重复，按出现顺序一一对应：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：同一条命令里写多组 --test-reporter 与 --test-reporter-destination，例如 tap→stdout 加自定义报告器→文件，或两组自定义报告器分别写到两个文件（第二组输出带不同前缀以便区分）；预期：第 i 个目标收到的就是第 i 个报告器的输出，顺序不串；每一处都有内容且各自正确（stdout 是 TAP，文件里是对应自定义报告器的输出）；测试只执行一遍，不因报告器数量变多而重复。

#### 新增用例：test_node_test_报告器_多报告器按出现顺序成对

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_多报告器按出现顺序成对`
- 登记：新增用例

##### SC-04 用例说明：test_node_test_报告器_多报告器按出现顺序成对

夹具含必过 alpha 与必败 beta 两条用例；另备两个真实磁盘上的自定义报告器 rep-a.mjs、rep-b.mjs（分别输出 A:通过/失败事件、B:通过/失败事件，并在加载时向各自标记文件写一行）。输入一：tap→stdout 加 rep-a→文件 f1。预期 1：stdout 匹配 /^ok 1 - alpha$/m 与 /^not ok 2 - beta$/m。预期 2：f1 内容恰为 A:PASS alpha 与 A:FAIL beta 两行。预期 3：退出码为 1。输入二：rep-b→f2 在前、rep-a→f1 在后。预期 4：f2 内容以 B: 开头、f1 内容以 A: 开头（顺序不串）。预期 5：夹具里的用例计数标记（方法体每执行一次追加一行）总共恰好两行，证明测试只跑一遍。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_多报告器按出现顺序成对"}
```

### SC-05 自定义报告器的文件路径原样交给真实运行，由它真实加载并执行

自定义报告器的文件路径原样交给真实运行，由它真实加载并执行：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude），另有一个真实磁盘上的自定义报告器文件（默认导出一个遍历测试事件流的异步生成器，例如把每条通过、失败事件写成一行）；操作：执行 node --test --test-reporter=./<报告器文件> --test-reporter-destination=<文件> <测试文件>；预期：报告器文件被真实加载，它的实际产出写进目标文件（通过的事件一行、失败的事件一行，顺序与真实执行一致），文件里能看到的行来自报告器方法体而非库内置的 TAP；带 ./ 的相对路径相对工作目录解析；只存在于内存卷、不在真实磁盘上的报告器文件明确失败（退出码非 0），不静默改用别的报告器。

#### 新增用例：test_node_test_报告器_自定义报告器真实加载执行

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_自定义报告器真实加载执行`
- 登记：新增用例

##### SC-05 用例说明：test_node_test_报告器_自定义报告器真实加载执行

夹具含必过 alpha 与必败 beta。自定义报告器 rep.mjs 为真实磁盘文件：加载即写一行 loaded 标记，并把通过、失败事件各输出一行。输入一：--test-reporter=<rep 绝对路径> --test-reporter-destination=<内存卷文件>。预期 1：目标文件内容恰为 PASS alpha、FAIL beta 两行。预期 2：加载标记文件存在（报告器被真实加载）。预期 3：退出码为 1（失败照常传递）。输入二：cwd 设为 rep 所在目录，--test-reporter=./rep.mjs。预期 4：结果同输入一。输入三：把同名报告器只写进内存卷路径 /mock/rep-only-memory.mjs 后引用它。预期 5：退出码非 0、输出含错误信息，且不出现任何 PASS 行。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_自定义报告器真实加载执行"}
```

### SC-06 与覆盖率旗标同时使用互不影响

与覆盖率旗标同时使用互不影响：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test --experimental-test-coverage --test-reporter=tap --test-reporter-destination=stdout --test-reporter=<自定义报告器> --test-reporter-destination=<文件> <测试文件>，另跑一次带 --test-coverage-include 或 --test-coverage-exclude 的同类命令；预期：覆盖率报告照常出现在第一个内置报告器的输出里（stdout 含 line %、branch %、funcs % 表头与夹具文件名，样式随该报告器），覆盖率范围旗标照常生效；自定义报告器的文件内容正确（与 SC-05 相同）；有失败用例时退出码仍为 1。

#### 新增用例：test_node_test_报告器_与覆盖率旗标共存

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_与覆盖率旗标共存`
- 登记：新增用例

##### SC-06 用例说明：test_node_test_报告器_与覆盖率旗标共存

沿用「真实 vs 内存」覆盖率对照的夹具思路：测试文件导入一个范围外的真实模块 foreign.mjs；夹具含必过 alpha 与必败 beta；自定义报告器 rep.mjs 只输出通过、失败事件。输入：命令同时带 --experimental-test-coverage、tap→stdout、rep→文件。预期 1：stdout 匹配 /# start of coverage report/、/line %.*branch %.*funcs %/ 与夹具文件名。预期 2：stdout 匹配 /^not ok 2 - beta$/m，退出码为 1。预期 3：报告文件内容恰为 PASS alpha、FAIL beta 两行。输入二：再加 --test-coverage-include=<夹具目录>/**。预期 4：stdout 不再出现 foreign.mjs，仍出现夹具文件名。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_与覆盖率旗标共存"}
```

### SC-07 报告文件的落点遵守文件门面，不绕过内存世界

报告文件的落点遵守文件门面，不绕过内存世界：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：把报告目标分别设为真实磁盘目录（已列入 exclude）下的路径和内存卷路径（如 /mock 下的文件，目录事先在内存卷建好）；预期：exclude 内的目标成为真实磁盘文件，用原生文件系统也能读到；内存卷路径的目标只存在于内存卷，用 lite-fs 能读到完整报告，而真实磁盘上没有这个文件；两种情况命令都成功结束。依据：本库契约「内存实现不静默落真实磁盘」。

#### 新增用例：test_node_test_报告器_文件目标遵守_lite_fs_门面

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_文件目标遵守_lite_fs_门面`
- 登记：新增用例

##### SC-07 用例说明：test_node_test_报告器_文件目标遵守_lite_fs_门面

夹具只含必过 alpha。输入一：目标为 exclude 目录下的 report-real.tap。预期 1：运行后 liteFs.readFileSync 与原生 fs.readFileSync 读到的内容相同，且匹配 /^ok 1 - alpha$/m。输入二：目标为内存卷 /mock/report-memory.tap。预期 2：liteFs.readFileSync('/mock/report-memory.tap') 匹配 /^TAP version 13$/m 与 /^ok 1 - alpha$/m。预期 3：原生 fs.existsSync 对同一真实路径返回 false（没有穿透到真实磁盘）。预期 4：两次退出码均为 0。

实现说明：该测试文件按仓库规则不直接加载 node:fs，「原生读取」在撤销内存实现后经 lite-fs 的原生透传完成（此时内存卷已丢弃，读得到的就是真实磁盘上的文件），预期内容不变。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_文件目标遵守_lite_fs_门面"}
```

### SC-08 不带报告器参数时行为完全不变

不带报告器参数时行为完全不变：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：不带任何 --test-reporter 或 --test-reporter-destination，按原有方式执行 node --test（可带 --test-name-pattern、--experimental-test-coverage、覆盖率范围旗标、-- 后的字面文件路径）；预期：输出仍是 TAP、覆盖率与退出码口径与改动前一致；其他未支持的测试参数（如 --unsupported）仍报「lite-cmd-node：测试运行参数未实现」并以退出码 1 结束；现有用例全部照常通过。

#### 现有用例：test_node_test_真实断言_名称过滤_重复执行及覆盖率

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_真实断言_名称过滤_重复执行及覆盖率`
- 登记：现有用例（保留，不改断言）

##### SC-08 用例说明：test_node_test_真实断言_名称过滤_重复执行及覆盖率

已覆盖不带报告器参数时的名称筛选、重复执行、失败退出码与覆盖率输出。改动后原样执行，全部断言应继续通过。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_真实断言_名称过滤_重复执行及覆盖率"}
```

#### 现有用例：test_node_test_边界_非法参数_缺失源码与内存独有源码明确失败

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_边界_非法参数_缺失源码与内存独有源码明确失败`
- 登记：现有用例（保留，不改断言）

##### SC-08 用例说明：test_node_test_边界_非法参数_缺失源码与内存独有源码明确失败

已覆盖 --unsupported 仍报「测试运行参数未实现」、缺文件、内存独有源码等边界。改动后原样执行，全部断言应继续通过。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_边界_非法参数_缺失源码与内存独有源码明确失败"}
```

### SC-09 经 npm run 追加的报告器参数同样生效（使用方的真实调用链）

经 npm run 追加的报告器参数同样生效（使用方的真实调用链）：前置环境：内存世界已有一个带 package.json 的真实项目目录（列入 exclude），其中脚本写成 node --test <测试文件>；操作：执行 npm run <脚本> -- --test-reporter=tap --test-reporter-destination=stdout --test-reporter=<自定义报告器文件> --test-reporter-destination=<事件文件>（即 agent-team-board 定时测试的写法）；预期：npm 把 -- 之后的四个参数原样接到脚本命令后，内置 node 命令识别并生效：stdout 依次是 npm 的 banner 与 TAP（含 # tests 汇总），事件文件存在且内容是自定义报告器的输出，退出码跟随测试结果。

#### 新增用例：test_node_test_报告器_经_npm_run_追加参数生效

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_经_npm_run_追加参数生效`
- 登记：新增用例

##### SC-09 用例说明：test_node_test_报告器_经_npm_run_追加参数生效

在 exclude 目录下建项目：package.json 的 scripts.cover 为 node --test sample.test.mjs，sample.test.mjs 含必过 alpha，自定义报告器 rep.mjs 输出通过、失败事件。输入：npm run cover -- --test-reporter=tap --test-reporter-destination=stdout --test-reporter=<rep 路径> --test-reporter-destination=<事件文件路径>。预期 1：stdout 开头是 npm banner（> <包名>@<版本> cover），其后匹配 /^TAP version 13$/m、/^ok 1 - alpha$/m 与 /# tests 1/。预期 2：事件文件内容恰为 PASS alpha 一行。预期 3：退出码为 0。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_经_npm_run_追加参数生效"}
```

### SC-10 报告器与目标数量不一致时明确失败，与真实 node 一致

报告器与目标数量不一致时明确失败，与真实 node 一致：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：报告器个数与目标个数不等，例如只给 --test-reporter-destination=stdout，或给了两个目标却只有一个报告器，或给了两个报告器却没有目标；预期：不运行任何测试，退出码 1，stderr 含与真实 node 相同的报错关键文字（The argument '--test-reporter' must match the number of specified '--test-reporter-destination'），stdout 不含任何 ok 行；该检查先于测试文件是否存在。

#### 新增用例：test_node_test_报告器_数量不匹配明确失败

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_数量不匹配明确失败`
- 登记：新增用例

##### SC-10 用例说明：test_node_test_报告器_数量不匹配明确失败

输入：三种数量不等的参数组合，各跑一次；再以只给目标、不给报告器并指向不存在的测试文件跑一次。预期 1：四次退出码均为 1。预期 2：四次 stderr 都匹配 /'--test-reporter' must match the number of specified '--test-reporter-destination'/。预期 3：四次输出都不匹配 /^ok \d+ -/m（测试没有运行）。预期 4：文件不存在的那次同样报数量不匹配（检查在前）。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_数量不匹配明确失败"}
```

### SC-11 取值位置缺值时不报内存实现自有的错误，结果与真实 node 一致

取值位置缺值时不报内存实现自有的错误，结果与真实 node 一致：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：参数末尾没有取值——node --test <文件> --test-reporter-destination（末尾缺值），以及 --test-reporter 后面紧跟另一个选项（如 --test-reporter --test-reporter-destination=stdout <文件>）；预期：不出现内存实现自有的「缺少取值」报错；末尾缺值按「没给这个参数」处理，测试照常运行、退出码跟随测试结果；后一种情况真实 node 把紧随的选项当成报告器名称并因找不到对应文件而失败（退出码 9），内存实现至少做到退出码非 0 且不输出 ok 行，退出码数值是否对齐 9 待确认。

#### 新增用例：test_node_test_报告器_取值缺失与原生一致

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_取值缺失与原生一致`
- 登记：新增用例

##### SC-11 用例说明：test_node_test_报告器_取值缺失与原生一致

夹具只含必过 alpha。输入一：['--test', 夹具, '--test-reporter-destination']。预期 1：退出码 0，stdout 匹配 /^ok 1 - alpha$/m（当作没给该参数）。输入二：['--test', '--test-reporter', '--test-reporter-destination=stdout', 夹具]。预期 2：退出码非 0，输出不匹配 /^ok \d+ -/m。预期 3：两次输出都不匹配 /缺少/（没有内存实现自有的缺值报错）。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_取值缺失与原生一致"}
```

### SC-12 报告器找不到时明确失败

报告器找不到时明确失败：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：--test-reporter 给的名称既不是内置报告器、也解析不到模块，例如 --test-reporter=nope 或 --test-reporter=./missing.mjs，并配一个目标；预期：测试不被当作成功，退出码非 0（真实 node 为 7，内存实现是否对齐数值待确认），stderr 含 ERR_MODULE_NOT_FOUND 与该名称或路径，输出不含 ok 1 行。

#### 新增用例：test_node_test_报告器_加载失败与目标打不开明确失败

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_加载失败与目标打不开明确失败`
- 登记：新增用例

##### SC-12 用例说明：test_node_test_报告器_加载失败与目标打不开明确失败

输入一：--test-reporter=nope --test-reporter-destination=stdout <夹具>；输入二：--test-reporter=./missing.mjs --test-reporter-destination=stdout <夹具>（cwd 设为临时目录）。预期 1：两次退出码均非 0。预期 2：两次 stderr 都匹配 /ERR_MODULE_NOT_FOUND/，并分别含 nope 与 missing.mjs。预期 3：两次输出都不匹配 /^ok 1 - alpha$/m。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_加载失败与目标打不开明确失败"}
```

### SC-13 目标文件打不开时明确失败

目标文件打不开时明确失败：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：--test-reporter-destination 指向一个上级目录不存在的路径（如 nodir/x.out）；预期：命令以非 0 退出码结束（真实 node 为 7，内存实现是否对齐数值待确认），stderr 含 ENOENT 与该路径，不留下内容完整的成功报告，也不悄悄改成写到 stdout。

#### 新增用例：test_node_test_报告器_加载失败与目标打不开明确失败

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_加载失败与目标打不开明确失败`
- 登记：新增用例

##### SC-13 用例说明：test_node_test_报告器_加载失败与目标打不开明确失败

输入三：--test-reporter=tap --test-reporter-destination=nodir/x.out <夹具>（cwd 设为不含 nodir 的目录）。预期 4：退出码非 0。预期 5：stderr 匹配 /ENOENT/ 并含 nodir/x.out。预期 6：cwd 下的 stdout 不含完整的 # tests 1 汇总（没有悄悄改写到 stdout）。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_加载失败与目标打不开明确失败"}
```

### SC-14 运行中途被终止时保留信号回执，不伪造成功

运行中途被终止时保留信号回执，不伪造成功：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude），夹具里有一条会一直等待的用例；操作：带 tap→stdout 启动后，等它开始等待再发送终止信号；预期：退出回执保留信号（code 为 null、signal 为所发信号），与不带报告器参数时相同；负责运行测试的线程被回收，后续命令照常可用；已写的报告文件保持不完整状态，不补出成功汇总。

#### 新增用例：test_node_test_报告器_终止时保留信号回执

- 文件与方法：`scripts/tests/export/lite-cmd-node.test.mjs` 的 `test_node_test_报告器_终止时保留信号回执`
- 登记：新增用例

##### SC-14 用例说明：test_node_test_报告器_终止时保留信号回执

夹具用例 blocked 执行到等待处打印 waiting-for-signal 后不再结束。输入：--test-reporter=tap --test-reporter-destination=<内存卷文件> 启动，读到 waiting-for-signal 后 kill('SIGTERM')。预期 1：关闭回执为 { code: null, signal: 'SIGTERM' }。预期 2：报告文件若存在，不包含 # tests 汇总行。预期 3：随后 spawnSync('npm', ['-v']) 仍返回 10.9.0。

```code-ref-js
{"path":"scripts/tests/export/lite-cmd-node.test.mjs","method":"test_node_test_报告器_终止时保留信号回执"}
```

## 执行命令（开发阶段使用）

- 关联用例：`node --test scripts/tests/export/lite-cmd-node.test.mjs`
- 静态检查：`npm run lint`
- 全量回归：`npm test`
