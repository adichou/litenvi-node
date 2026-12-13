# 测试报告 — BUG-20261213-001 内存 Git 的 diff --name-only 未返回两个提交的净差异

- 时间：2026-12-13T01:21:23.079Z
- 执行者：BUG-20261213-001
- 测试框架：Node.js node:test

## 开发自测

- 工作区：/Users/adichou/Documents/src/litenvi-node-worktrees/BUG-20261213-001
- 上报时工作区 HEAD：11fb32e7420686048f5158d7658c791a10dfe61f

内存 Git 比较两端提交快照，按路径输出净增删改；任一引用无效时返回非零并指出该引用。原生对照三项在修复前均按预期失败（66 通过，3 失败），修复后 npm test（含实际 lint）355 项全通过。引入来源未定位：Git 历史追溯到 60ff852，该提交没有关联条目编号。覆盖普通文件，无特殊路径编码、文件模式或其他参数组合的新增验证。

## 明细

（过程证据口径：「npm test」全量退出码 0 即为本单证据；覆盖率不在此自报，统一以
「npm run test:coverage」（node --test --experimental-test-coverage）内置报告与
「代码检视」页的实测报告为准，仅作报告不设套件内自证门槛；过程输出仅留存本地临时目录调试）

<!-- atb-closeout-verification -->

## 合回前验证

- 2026-12-13T01:34:41.257Z · /Users/adichou/Documents/src/litenvi-node-worktrees/BUG-20261213-001 · dd0a7d07604dce32576d6c80a7082d3435163e8e · `npm run lint` · 通过（退出码 0）

## 合回后复验

依赖清单和锁文件无变更，无需安装。

关联用例尚未运行。

完整命令和日志保存在 `/Users/adichou/Documents/src/litenvi-node/agent-team-board/runtime/commits/verification/BUG-20261213-001/1797125681049-ffc9ac51`。
