# 设计 — REQ-20261215-001 内存 Git 支持 commit --amend --no-edit

> 由 Agent 在 /dev 开发前补充，人可随时批注。

## 背景

lite-cmd-git 的内置 mini-git 此前不识别 `--amend` 参数（落入选项忽略分支后按缺 `-m` 报 `fatal: no commit message given` 收场），提交对象也只有单一时间字段 `at`（作者/提交者时间同源展示）。使用方（agent-team-board 挑选合并的恢复路径 `git commit --amend --no-edit`）在内存 Git 下无法完成改写历史。

## 方案

（技术选型、接口设计、影响面）

**开源选型（REQ-20260909-015）**：动手自研前先评估是否有成熟、维护中的开源库，优先复用——以依赖方式引入
（Node/Web 项目走 npm，Apple 平台走 SPM / CocoaPods），禁止复制开源库源码进项目仓库；仅当库无包分发渠道
且确需使用时才允许 vendor（内嵌源码），须在 licenses.md 标注复制范围与原因。License 只用开源友好白名单：
MIT / Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / 0BSD / Unlicense；GPL / LGPL / AGPL / SSPL 等
强传染许可及 License 不明的库禁止引入。自研须写明理由（三选一）：引用了哪些库 / 无合适库的原因 /
引入成本高于自研的原因。引入开源库须在条目目录维护 licenses.md（库名 / 版本 / 引入方式 / License / 仓库地址），
未使用开源库的条目不创建该文件。

**选型结论**：本单是既有内置 mini-git 的行为补齐（约 30 行改动），无现成 npm 库可替换单条命令语义（isomorphic-git 等整套换库属重构且不满足既有私有格式/输出口径），自研理由：无合适库、引入成本高于自研。未引入开源库，不创建 licenses.md。

## 实施记录（2026-12-15，v2 按已确认用例 SC-01~05 实现）

改动仅 `scripts/lite-cmd-git.mjs`（实现 + 头注释规格同步）与 `FEATURE.md`（lite-cmd-git 章节补一条使用说明），未新增用例（5 条红灯用例由分析阶段登记，开发实现后全绿）：

1. **`f_cmdCommit` 解析 `--amend` / `--no-edit`**：`--amend` 置位；`--no-edit` 视为「不另给说明」。
2. **unborn HEAD 先判（SPEC-04）**：读出 HEAD 提交对象后，`--amend` 且无可改写提交时返回 `f_fatal('You have nothing to amend.')`（退出码 128、stderr 同文、stdout 空），仓库状态零改动——分支引用、HEAD、提交对象均不产生。
3. **说明来源**：`-m` 显式给出时优先（`--amend -m` 属范围外但按真实 Git 语义自然支持）；`--amend` 缺省沿用原提交完整说明（`--no-edit` 口径）；普通提交仍必须给 `-m`。
4. **树构建复用既有逻辑**（显式路径按 pathspec 取工作树 / 整体场景用暂存区整体替换 HEAD 树），仅「无变更早退」加 `&& !amend`——空暂存区 amend 不报 nothing to commit，按原内容重建（SPEC-05）；同秒重建因对象内容寻址去重自然得到同一提交号，跨秒因提交时间变化生成新号。
5. **提交对象拆分时间字段（SPEC-02）**：新增 `authoredAt`（作者时间）与既有 `at`（提交者时间）；amend 时 `parents` 沿用原提交的父、`author`/`authoredAt` 沿用原提交，`committer` 取当前 `-c` 身份或默认身份、`at` 取 lite-timer 当前时钟；普通提交（含 `f_commitTree`——cherry-pick/revert/merge 共享出口）两者同值，既有口径不变。
6. **格式化口径**：`%aI` 与 `show` 默认 `Date:` 行取作者时间（对齐真实 git show 的 AuthorDate）；`%ct`/`%cI` 仍取提交者时间字段 `at`；`log` 排序等其余 `at` 消费点语义不变。

## 风险与边界

- 交互式编辑器形态不支持：`--amend` 未给 `-m` 时等同沿用原说明（头注释已如实声明），不新设报错面。
- reflog 不记 `commit (amend)` 操作描述：既有 reflog 实现口径不区分操作类型，test-cases.md「未覆盖范围」已声明超出本单。
- 内部存储提交对象 JSON 新增 `authoredAt` 键：私有格式（头注释与 FEATURE.md 已声明不是原生 Git 磁盘格式），旧提交对象缺该键时按 `authoredAt ?? at` 回落读取，兼容无损。
