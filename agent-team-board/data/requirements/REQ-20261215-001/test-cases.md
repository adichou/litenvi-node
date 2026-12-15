# 测试用例 — REQ-20261215-001 内存 Git 支持 commit --amend --no-edit

## 用例统计

- 总数：5 条，全部为登记给开发实现的本单新行为红灯用例（分析阶段行为未实现，预期真实断言红灯；绿灯、跳过、装配失败都不算达成）。
- SPEC-01 用暂存区内容替换 HEAD 提交：SC-01，共 1 条（scripts/tests/export/lite-cmd-git.test.mjs#test_amend_no_edit_用暂存区替换_HEAD_父提交不变且分支指向新提交）。
- SPEC-02 沿用说明、作者身份与作者时间：SC-02，共 1 条（同文件 test_amend_no_edit_沿用说明作者与作者时间_提交时间取当前时钟）。
- SPEC-03 只改写 HEAD 本身：SC-03，共 1 条（同文件 test_amend_detached_只改写_HEAD_子提交父引用不重排）。
- SPEC-04 unborn HEAD amend 报错：SC-04，共 1 条（同文件 test_amend_unborn_HEAD_报_nothing_to_amend_HEAD_保持未出生）。
- SPEC-05 空暂存区成功重建提交：SC-05，共 1 条（同文件 test_amend_no_edit_空暂存区_成功重建提交_跨秒生成新提交号）。

### 挂起决议（run-20261215-211438-e5db refine hold，人工已答 2026-12-15）

- q1（SPEC-05 方向）→ 选 A 按真实 Git：空暂存区 `commit --amend --no-edit` 成功重建提交（退出码 0）。原「暂存区为空时报错退出」验收标准作废，SPEC-05 改写为成功语义，新增 SC-05。
- q2（SPEC-04 是否纳入）→ 纳入本单：原文「报错退出」实指 unborn HEAD（无任何提交）场景（`fatal: You have nothing to amend.`，退出码 128）。补 SPEC-04 规格并新增 SC-04。

### 用例影响（既有用例反查）

- 本单为新增行为：`--amend` 参数此前不被 `f_cmdCommit` 识别（按缺 `-m` 报错收场），无既有用例覆盖该参数（全仓 `scripts/tests/` 检索 `amend` 零命中，本轮核实）。
- 按被改动入口 `f_cmdCommit`（分派 `case 'commit'`）反查全部调用它的测试文件：`scripts/tests/export/lite-cmd-git.test.mjs`（38 处 `['commit'…]` 调用）与 `scripts/tests/export/native-reference.test.mjs`（24 处），全部为普通提交形态（均不带 `--amend`），普通提交的说明、作者、单时间展示口径不变时不受影响——因此开发拆分作者/提交者时间字段时，必须保持普通提交 `%aI == %cI`、`%ct` 不变的既有口径（SC-02 预期 4 以原提交 `%ct` 断言锚定这一点）；两个文件内的既有用例本轮均不需修订。
- 本轮（挂起续跑）另修订 SC-02 三处断言字面量以对齐 `show --format` 的真实输出形态：`%B` 输出为原说明加结尾空行（`…正文说明第一段\n\n`，格式化终止换行所致）、`%ct` 输出带结尾换行（`<秒>\n`）——原字面量漏计换行，实现正确后也会误红；修订只改预期字面量，不弱化任何断言。SC-01/SC-03 断言已核对（`%P` 带终止换行、`log --format=%H` 逐行带换行），无需改动。

## 未覆盖范围

- 空暂存区但工作区有未暂存改动时的 amend：与 SC-05 走同一空暂存路径（按 HEAD 树重建），未暂存改动不入提交并保持未暂存状态；本单不单列用例。
- reflog 对 amend 的记录描述（真实 Git 记 `commit (amend)`，内存实现 reflog 不记操作描述）：既有实现口径不区分操作类型，超出本单范围，不在本轮声明新规格。
- 多工作树（worktree）下对独立工作树 HEAD 的 amend：走同一 `f_cmdCommit` 入口与既有 detached/分支更新逻辑，本轮不单列场景。

## 具体用例

### SPEC-01 用暂存区内容替换 HEAD 提交

规格原文：仓库已有 HEAD 提交、暂存区相对 HEAD 有改动时，`git commit --amend --no-edit` 成功（退出码 0，非 quiet 输出 `[<分支> <新提交号前 7 位>] <原说明首行>`）；新提交树取当前暂存区且提交后工作区干净；新提交父提交等于原 HEAD 的父提交；生成新提交号并更新当前分支与 HEAD；原提交号对象仍在但不再是分支头。

#### 正常流程

##### SC-01 amend 后父提交不变、分支指向新提交、内容取暂存区

- 对应规格：SPEC-01。
- 前置数据：内存卷仓库 main 分支两次普通提交（根提交 base → 待改写提交 old），随后修改 doc.md、新增 added.txt 并全部暂存。
- 真实入口操作：`liteChildProcess.spawnSync('git', ['commit', '--amend', '--no-edit'])`（经 lite-cmd-git 内置 mini-git 语义，同文件既有 commit 用例同一装配）。
- 预期（独立观测，不只看退出码）：退出码 0 且 stdout 精确等于 `[main <新号前 7 位>] feat: 待改写提交\n`；`rev-parse HEAD` 新号 ≠ old、`rev-parse refs/heads/main` 等于新号；`show --format=%P HEAD` 等于 base（父不变）；`show HEAD:doc.md` 为修改后内容、`show HEAD:added.txt` 为新增内容、`show HEAD:kept.txt` 原样；`status --porcelain` 为空；`rev-parse <old>` 仍解析（对象还在）、`log --format=%H` 不含 old（不再是分支头）。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-cmd-git.test.mjs",
  "method": "test_amend_no_edit_用暂存区替换_HEAD_父提交不变且分支指向新提交"
}
```

### SPEC-02 沿用提交说明、作者身份与作者时间；提交者身份与提交时间取当前

规格原文：`--no-edit` 保留原提交的完整提交说明（含多行正文）；作者（%an/%ae）与作者时间（%aI）沿用原提交；提交者（%cn/%ce）取当前身份、提交时间取 lite-timer 当前时钟（%ct/%cI），amend 后作者时间与提交时间可以不同。

#### 正常流程

##### SC-02 说明与作者沿用、提交时间取虚拟时钟当前值

- 对应规格：SPEC-02。
- 前置数据：lite-timer 虚拟时钟固定 T1；以 `-c user.name=原作者 -c user.email=orig@example.com` 创建带多行说明（`-m` 两次）的基线提交；时钟推进 3 天后修改并暂存 doc.md。
- 真实入口操作：`spawnSync('git', ['commit', '--amend', '--no-edit', '-c', 'user.name=新作者', '-c', 'user.email=new@example.com'])`。
- 预期（独立观测）：退出码 0；`show --format=%B HEAD` 精确等于 `fix: 待改写提交\n\n正文说明第一段\n`（说明完整保留）；`%an`/`%ae` 仍为原作者/orig@example.com（不取当前身份）；`%aI` 与基线提交的 `%aI` 相同（作者时间沿用，不随时钟变化）；`%cn`/`%ce` 为新作者/new@example.com（提交者取当前身份）；`%ct` 精确等于 T2 的 Unix 秒（提交时间取 lite-timer 当前时钟）；原提交 `%ct` 仍为 T1 秒（普通提交口径不被改写）。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-cmd-git.test.mjs",
  "method": "test_amend_no_edit_沿用说明作者与作者时间_提交时间取当前时钟"
}
```

### SPEC-03 只改写 HEAD 本身，子提交父引用不重排

规格原文：HEAD 分离指向历史提交 B（父为 A）、B 之上有子提交 C（main 指向 C）时，分离态暂存改动后 `git commit --amend --no-edit` 只改写 B 为 B'（父仍为 A），分离 HEAD 指向 B' 且内容取暂存区；子提交 C 的父引用不自动重排（仍指向旧 B），分支 main 仍指向 C。

#### 正常流程

##### SC-03 detached HEAD 上 amend 不波及子提交与分支

- 对应规格：SPEC-03。
- 前置数据：main 上三次提交 A→B→C（f.txt 逐版变化），`checkout HEAD~1` 分离检出 B，修改 f.txt 并暂存。
- 真实入口操作：`spawnSync('git', ['commit', '--amend', '--no-edit'])`。
- 预期（独立观测）：退出码 0；`rev-parse HEAD` 新号 ≠ 旧 B；`show --format=%P HEAD` 等于 A（改写提交父不变）；`rev-parse refs/heads/main` 仍为 C（分支不移动）；`show --format=%P main` 仍为旧 B（子提交父引用不重排）；`show HEAD:f.txt` 为暂存后版本；`log --format=%H` 恰为 `[新 B, A]`（不含旧 B）。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-cmd-git.test.mjs",
  "method": "test_amend_detached_只改写_HEAD_子提交父引用不重排"
}
```

### SPEC-04 无任何提交（unborn HEAD）时 amend 报错

规格原文：仓库已 `init` 但没有任何提交（HEAD 未出生）时执行 `git commit --amend --no-edit`，命令失败：退出码 128，stderr 为 `fatal: You have nothing to amend.`，stdout 无输出；HEAD 保持未出生——分支引用仍不存在，当前分支名不变，仓库不产生任何提交对象。

#### 异常流程

##### SC-04 unborn HEAD 上 amend 以 128 fatal 收场且不产生提交

- 对应规格：SPEC-04。
- 前置数据：内存卷仓库仅 `init -b main`，无任何提交。
- 真实入口操作：`liteChildProcess.spawnSync('git', ['commit', '--amend', '--no-edit'])`（经 lite-cmd-git 内置 mini-git 语义，同文件既有 commit 用例同一装配）。
- 预期（独立观测）：退出码 128 且 stderr 精确等于 `fatal: You have nothing to amend.\n`、stdout 为空；`rev-parse --verify --quiet refs/heads/main` 以非零退出（分支引用仍未出生）；`branch --show-current` 仍为 `main`；`rev-list --count HEAD` 以 128 失败（HEAD 无可达提交）。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-cmd-git.test.mjs",
  "method": "test_amend_unborn_HEAD_报_nothing_to_amend_HEAD_保持未出生"
}
```

### SPEC-05 暂存区为空（无改动）时 amend 成功重建提交

规格原文：仓库已有 HEAD 提交且暂存区与工作区相对 HEAD 均无改动时，`git commit --amend --no-edit` 成功（退出码 0，非 quiet 输出 `[<分支> <提交号前 7 位>] <原说明首行>`，不按「无变更提交」报错）；按原内容重建提交，树、提交说明、作者身份与作者时间、父提交关系沿用原提交，提交者身份与提交时间取当前（同 SPEC-02 口径）；同一秒内重建提交号与原相同，跨秒重建生成新提交号并更新分支引用与 HEAD。

#### 正常流程

##### SC-05 空暂存区 amend 成功重建，跨秒生成新提交号

- 对应规格：SPEC-05。
- 前置数据：lite-timer 虚拟时钟固定 T1；单提交仓库（根提交 doc.md 第一版），提交后不做任何改动（暂存区与工作区干净）。
- 真实入口操作：时钟推进一天（跨秒）后 `spawnSync('git', ['commit', '--amend', '--no-edit'])`。
- 预期（独立观测）：退出码 0；stdout 精确等于 `[main <新号前 7 位>] feat: 基线提交\n`；`rev-parse HEAD` ≠ 原提交号（跨秒重建生成新号，依据 `%ct` 精确等于 T2 的 Unix 秒——提交时间取当前时钟）；`show --format=%B HEAD` 精确等于 `feat: 基线提交\n\n`（说明沿用）；`show HEAD:doc.md` 仍为第一版（树沿用）；`rev-list --count HEAD` 仍为 1（根提交保持无父）；`status --porcelain` 为空（工作区保持干净）。
- 实际文件/方法：

```code-ref-js
{
  "path": "scripts/tests/export/lite-cmd-git.test.mjs",
  "method": "test_amend_no_edit_空暂存区_成功重建提交_跨秒生成新提交号"
}
```
