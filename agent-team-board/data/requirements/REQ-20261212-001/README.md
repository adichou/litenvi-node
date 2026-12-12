# REQ-20261212-001 内置 node 命令的测试运行支持 --test-reporter 与 --test-reporter-destination

- 状态：submitted（待人工接受）
- 创建：2026-12-12T14:50:25.913Z

## 背景

litenvi-node 是一个「测试环境门面」库：业务项目在测试里把文件系统、命令执行等环境切到内存世界（下称「内存世界」），代码照常运行，但不碰真实磁盘和网络。其中内置了一个虚拟的 `node` 命令（源码在 `scripts/lite-cmd-node.mjs`），`node --test <文件>` 不会启动操作系统子进程，而是在一个独立线程（Worker）里调用 Node 自带的测试运行器 `node:test`，把真实的测试结果和覆盖率算出来。

使用方 agent-team-board 的定时测试会执行项目自己的 `npm run test:coverage`，并在命令末尾追加四个参数：

```
--test-reporter=tap --test-reporter-destination=stdout
--test-reporter=<自定义报告器文件> --test-reporter-destination=<事件文件>
```

含义是：测试结果同时交给两个「报告器」（决定结果长什么样），并分别送到两个「目标」（送到哪里）。第一个是 Node 内置的 tap 报告器，输出送到标准输出；第二个是使用方自己写的报告器文件，负责把每条用例的名称与耗时写进一个事件文件，供后续统计。

当前内置 node 命令的测试运行已支持 `--test`、`--test-name-pattern`、`--experimental-test-coverage` 以及覆盖率范围旗标，但把 `--test-reporter` 系列当成「未实现参数」，一遇到就直接报错，测试根本没有运行。

来源：agent-team-board 的 BUG-20261212-008，在 litenvi-node 1.1.0 上复现；使用方已决定等上游支持，不在自己那边做例外。与本单无关的结论不要从中推导。

## 痛点

- 什么条件下出问题：业务项目在内存世界里执行带报告器参数的 `node --test`（直接执行，或经 `npm run <脚本> -- …` 追加）。
- 实际结果：命令立刻以「lite-cmd-node：测试运行参数未实现：--test-reporter=tap」失败，一条测试都没跑。
- 影响：使用方需要「真实执行并读到分支覆盖率」的验证做不了；而这个验证要测的正是真实执行，不能把 node 命令换成替身，所以只能等本库补上这项能力。
- 期望：这四个参数被识别并真正生效，行为与真实 node 一致，同时不破坏内存世界「不悄悄写真实磁盘」的约定。

接口怎么写（在测试运行分支里实现，还是提供让指定参数透传给真实运行的公开接口）留给开发阶段的设计文档决定，本单只约定外部可观察的行为。

## 规格

先说结论：带报告器参数的测试命令要能正常跑完，结果按「第 i 个报告器对应第 i 个目标」分别送达；用错了要像真实 node 一样明确报错；不带这些参数时一切照旧。

术语：
- 报告器（reporter）：把测试事件流渲染成文本的模块。内置的有 `tap`（逐行文本协议，形如 `ok 1 - 用例名`）、`spec`（人类可读样式，形如 `✔ 用例名`）；也可以给一个文件路径，使用自定义报告器（默认导出一个遍历事件流的异步生成器）。
- 目标（destination）：`stdout`、`stderr` 或一个文件路径。
- exclude：lite-fs 切到内存实现后，仍留在真实磁盘的目录白名单。测试文件、报告器文件这类要被 Node 原生加载的文件必须放在这里。

下列规格文字是机器核对用的唯一原文，用例文档逐字引用；每条写明前置环境、操作与预期。文中「真实 node」的行为均已在本机 Node 22.12.0 上实测。

### 正常流程

- **SC-01 识别报告器参数的两种写法，命令不再报「未实现」**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test，带 --test-reporter=tap 与 --test-reporter-destination=stdout（等号写法），再用 --test-reporter tap 与 --test-reporter-destination stdout（空格写法）各运行一次同一测试文件；预期：两次都正常启动并跑完，退出码跟随测试结果（全部通过为 0，有失败为 1），stdout 含 TAP 输出（TAP version 13 与 ok 1 行），stderr 不再出现「测试运行参数未实现」。
- **SC-02 内置报告器按名称生效，输出送到 stdout 或 stderr**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test --test-reporter=spec --test-reporter-destination=stdout <文件>，再执行 --test-reporter=tap --test-reporter-destination=stderr <文件>；预期：spec 的输出（✔ 用例名、ℹ tests 汇总）出现在 stdout 且不含 TAP version 13；tap 的输出出现在 stderr，stdout 为空（夹具自身不打印时）；两次退出码均为 0。
- **SC-03 目标是文件路径时，报告写进该文件**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test --test-reporter=tap --test-reporter-destination=<路径> <文件>，路径分别用绝对路径和相对路径（相对虚拟命令的工作目录）；预期：命令结束后该路径上存在报告文件，内容是这个报告器的真实输出（TAP version 13、ok 1 行与 # tests 汇总），stdout 不再出现这份报告；目标文件事先存在时被覆盖而不是追加；退出码跟随测试结果。
- **SC-04 两个参数可重复，按出现顺序一一对应**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：同一条命令里写多组 --test-reporter 与 --test-reporter-destination，例如 tap→stdout 加自定义报告器→文件，或两组自定义报告器分别写到两个文件（第二组输出带不同前缀以便区分）；预期：第 i 个目标收到的就是第 i 个报告器的输出，顺序不串；每一处都有内容且各自正确（stdout 是 TAP，文件里是对应自定义报告器的输出）；测试只执行一遍，不因报告器数量变多而重复。
- **SC-05 自定义报告器的文件路径原样交给真实运行，由它真实加载并执行**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude），另有一个真实磁盘上的自定义报告器文件（默认导出一个遍历测试事件流的异步生成器，例如把每条通过、失败事件写成一行）；操作：执行 node --test --test-reporter=./<报告器文件> --test-reporter-destination=<文件> <测试文件>；预期：报告器文件被真实加载，它的实际产出写进目标文件（通过的事件一行、失败的事件一行，顺序与真实执行一致），文件里能看到的行来自报告器方法体而非库内置的 TAP；带 ./ 的相对路径相对工作目录解析；只存在于内存卷、不在真实磁盘上的报告器文件明确失败（退出码非 0），不静默改用别的报告器。
- **SC-06 与覆盖率旗标同时使用互不影响**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：执行 node --test --experimental-test-coverage --test-reporter=tap --test-reporter-destination=stdout --test-reporter=<自定义报告器> --test-reporter-destination=<文件> <测试文件>，另跑一次带 --test-coverage-include 或 --test-coverage-exclude 的同类命令；预期：覆盖率报告照常出现在第一个内置报告器的输出里（stdout 含 line %、branch %、funcs % 表头与夹具文件名，样式随该报告器），覆盖率范围旗标照常生效；自定义报告器的文件内容正确（与 SC-05 相同）；有失败用例时退出码仍为 1。
- **SC-07 报告文件的落点遵守文件门面，不绕过内存世界**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：把报告目标分别设为真实磁盘目录（已列入 exclude）下的路径和内存卷路径（如 /mock 下的文件，目录事先在内存卷建好）；预期：exclude 内的目标成为真实磁盘文件，用原生文件系统也能读到；内存卷路径的目标只存在于内存卷，用 lite-fs 能读到完整报告，而真实磁盘上没有这个文件；两种情况命令都成功结束。依据：本库契约「内存实现不静默落真实磁盘」。
- **SC-08 不带报告器参数时行为完全不变**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：不带任何 --test-reporter 或 --test-reporter-destination，按原有方式执行 node --test（可带 --test-name-pattern、--experimental-test-coverage、覆盖率范围旗标、-- 后的字面文件路径）；预期：输出仍是 TAP、覆盖率与退出码口径与改动前一致；其他未支持的测试参数（如 --unsupported）仍报「lite-cmd-node：测试运行参数未实现」并以退出码 1 结束；现有用例全部照常通过。
- **SC-09 经 npm run 追加的报告器参数同样生效（使用方的真实调用链）**：前置环境：内存世界已有一个带 package.json 的真实项目目录（列入 exclude），其中脚本写成 node --test <测试文件>；操作：执行 npm run <脚本> -- --test-reporter=tap --test-reporter-destination=stdout --test-reporter=<自定义报告器文件> --test-reporter-destination=<事件文件>（即 agent-team-board 定时测试的写法）；预期：npm 把 -- 之后的四个参数原样接到脚本命令后，内置 node 命令识别并生效：stdout 依次是 npm 的 banner 与 TAP（含 # tests 汇总），事件文件存在且内容是自定义报告器的输出，退出码跟随测试结果。

### 异常流程

- **SC-10 报告器与目标数量不一致时明确失败，与真实 node 一致**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：报告器个数与目标个数不等，例如只给 --test-reporter-destination=stdout，或给了两个目标却只有一个报告器，或给了两个报告器却没有目标；预期：不运行任何测试，退出码 1，stderr 含与真实 node 相同的报错关键文字（The argument '--test-reporter' must match the number of specified '--test-reporter-destination'），stdout 不含任何 ok 行；该检查先于测试文件是否存在。
- **SC-11 取值位置缺值时不报内存实现自有的错误，结果与真实 node 一致**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：参数末尾没有取值——node --test <文件> --test-reporter-destination（末尾缺值），以及 --test-reporter 后面紧跟另一个选项（如 --test-reporter --test-reporter-destination=stdout <文件>）；预期：不出现内存实现自有的「缺少取值」报错；末尾缺值按「没给这个参数」处理，测试照常运行、退出码跟随测试结果；后一种情况真实 node 把紧随的选项当成报告器名称并因找不到对应文件而失败（退出码 9），内存实现至少做到退出码非 0 且不输出 ok 行，退出码数值是否对齐 9 待确认。
- **SC-12 报告器找不到时明确失败**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：--test-reporter 给的名称既不是内置报告器、也解析不到模块，例如 --test-reporter=nope 或 --test-reporter=./missing.mjs，并配一个目标；预期：测试不被当作成功，退出码非 0（真实 node 为 7，内存实现是否对齐数值待确认），stderr 含 ERR_MODULE_NOT_FOUND 与该名称或路径，输出不含 ok 1 行。
- **SC-13 目标文件打不开时明确失败**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude）；操作：--test-reporter-destination 指向一个上级目录不存在的路径（如 nodir/x.out）；预期：命令以非 0 退出码结束（真实 node 为 7，内存实现是否对齐数值待确认），stderr 含 ENOENT 与该路径，不留下内容完整的成功报告，也不悄悄改成写到 stdout。
- **SC-14 运行中途被终止时保留信号回执，不伪造成功**：前置环境：测试世界已装配（lite-cmd-node 的 node 命令已安装，lite-fs 与 lite-child_process 已切到内存实现；被测测试文件是真实磁盘上的文件并已列入 lite-fs 的 exclude），夹具里有一条会一直等待的用例；操作：带 tap→stdout 启动后，等它开始等待再发送终止信号；预期：退出回执保留信号（code 为 null、signal 为所发信号），与不带报告器参数时相同；负责运行测试的线程被回收，后续命令照常可用；已写的报告文件保持不完整状态，不补出成功汇总。

## 影响面与开发阶段要注意的事实（不属于规格，供设计参考）

- 落点在 `scripts/lite-cmd-node.mjs` 的测试参数解析（`f_testInvocation`）、测试线程入口（`f_runTestWorker`）与线程启动（`f_runTests`）；当前线程入口固定用 tap 报告器写到自己的 stdout。
- 真实 node 中，覆盖率报告由每个内置报告器各自渲染并输出；自定义报告器会额外收到 `test:coverage` 事件。使用方的自定义报告器如何处理这类事件待确认（在本库之外）。
- 真实 node 加载相对路径的自定义报告器时，不带 `./` 的名字（如 `rep.mjs`）会按包名解析而失败，带 `./` 才按路径解析；本单只约定带 `./` 与绝对路径两种写法。
- 按仓库约定，行为变更要同步模块头注释与 `FEATURE.md` 的 lite-cmd-node 章节。
- 本单不涉及界面：内置 node 命令只有数据输出，没有交互界面，所以不提供 ui-demo.html。

## 待确认事项

1. 报告文件写到内存卷路径时的实现方式：规格 SC-07 只约定可观察结果（exclude 内落真实磁盘、其余落内存卷），由设计阶段决定如何在独立线程里做到。
2. SC-11、SC-12、SC-13 的失败退出码是否要与真实 node 的数值（9 或 7）完全对齐；规格目前只要求非 0。
3. 只存在于内存卷的自定义报告器文件，是否需要比「明确失败」更进一步的支持（例如从内存卷加载）。
4. 自定义报告器在内存世界中如何被加载（独立线程里用原生 import，意味着报告器文件必须是真实磁盘文件），由设计阶段确认。

## 验收标准

- [ ] SC-01：带 `--test-reporter` / `--test-reporter-destination`（等号、空格两种写法）运行 `node --test` 正常启动并结束，不再报「测试运行参数未实现」。
- [ ] SC-02：内置报告器 tap、spec 按名称生效，输出送到 stdout 或 stderr。
- [ ] SC-03：目标是文件路径时该文件存在，内容是对应报告器的真实输出。
- [ ] SC-04：两个参数可重复、按出现顺序成对，同一条命令同时带 tap 到 stdout 与自定义报告器到文件时两处输出各自正确。
- [ ] SC-05：自定义报告器的文件路径原样交给真实运行，报告器被真实加载执行。
- [ ] SC-06：与 `--experimental-test-coverage` 及覆盖率范围旗标同时使用时互不影响，覆盖率照常可读。
- [ ] SC-07：报告文件落点遵守 lite-fs 门面，内存卷路径不穿透到真实磁盘。
- [ ] SC-08：不带这些参数的现有行为不变，现有用例全部通过。
- [ ] SC-09：经 `npm run <脚本> -- …` 追加的报告器参数同样生效。
- [ ] SC-10：报告器与目标数量不匹配时报错与真实 node 一致。
- [ ] SC-11：取值位置缺值时不报内存实现自有的错误，结果与真实 node 一致。
- [ ] SC-12、SC-13：报告器找不到、目标文件打不开时明确失败。
- [ ] SC-14：运行中途被终止时保留信号回执，不伪造成功。
- [ ] 模块头注释与 `FEATURE.md` 的 lite-cmd-node 章节已同步。
- [ ] `npm run lint` 与关联用例通过。
