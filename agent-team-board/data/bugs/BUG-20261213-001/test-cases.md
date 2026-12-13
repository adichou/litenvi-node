# BUG-20261213-001 验收用例

## 用例统计

共设计 3 个用例，EXPECT-01 对应 SC-01、SC-02，EXPECT-02 对应 SC-03。

现有回归用例引用

- [diff 家族：HEAD 差异/--cached 退出码/diff-tree/ls-tree](../../../../scripts/tests/export/lite-cmd-git.test.mjs#L908) 校验工作树 diff、暂存区 quiet、未合并路径以及 diff-tree、ls-tree 的输出。
- [真实 Git 对照：log 格式引擎、只读引用族与忽略模型](../../../../scripts/tests/export/native-reference.test.mjs#L1908) 对照原生与内存 Git 的只读命令结果，其中 [diff 断言相关命令](../../../../scripts/tests/export/native-reference.test.mjs#L1970) 覆盖工作树和暂存区的 quiet 退出码。

SC-01 至 SC-03 是本单拟新增的两提交回归场景，当前尚无对应的源码行。

下列用例拟在 `scripts/tests/export/native-reference.test.mjs` 新增具名用例，名称待实现。沿用 `native-reference-env.mjs` 的原生子进程环境约定，经 `lite-child_process.spawnSync` 分别在原生和内存仓库运行同一操作，并以仓库各自生成的引用作参数。使用项目已有 Node.js 测试框架。此轮为 v1 文档分析，`npm run lint` 已通过。开发阶段先补用例并运行 `node --test scripts/tests/export/native-reference.test.mjs` 观察红灯，再按项目要求运行 `npm test`。本轮无可执行回归红绿结果。

未覆盖范围为其他 diff 参数组合、路径编码与特殊文件模式。本单只覆盖 ATB 收口所用的两提交普通文件路径查询，不扩展其他命令模式。

## 具体用例

### EXPECT-01 输出两个提交的文件净差异

##### SC-01 中间出现的临时文件不进入净差异

按 README 的复现历史建立两个仓库。再在 HEAD 提交后暂存一个新文件，并在工作区修改另一份原本未变的已跟踪文件。执行两提交命令，分别断言退出码 0、标准错误为空、标准输出严格等于 `src/fix.js
`，并比较原生与内存的结果。使用完整输出断言覆盖遗漏修改和误报临时、暂存、工作区路径。

##### SC-02 增删路径与无净差异

在新仓库的基线跟踪 `src/old.js`，后续移除它并提交一个内容相同的 `src/new.js`。执行同一命令，原生与内存都应退出 0，输出两条路径 `src/new.js
src/old.js
`。再将两端都设为 HEAD，分别断言退出 0 且标准输出为空。

### EXPECT-02 无效提交明确报错

##### SC-03 任一端引用无效

准备至少一个提交，分别以不存在且不会与文件重名的引用替换基线和目标。确认原生与内存均返回非零退出码，标准输出为空，标准错误包含各自无效的引用。错误原文可因实现而异。
