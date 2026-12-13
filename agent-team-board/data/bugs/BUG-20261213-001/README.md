# BUG-20261213-001 内存 Git 的 diff --name-only 未返回两个提交的净差异

- 状态：submitted（待人工接受）
- 归属：独立 Bug
- 引入来源：未定位（用 Git 历史追溯到提交 60ff852，该提交没有关联条目编号）
- 创建：2026-12-13T01:03:40.970Z

## 问题现象

ATB 收口验收 011 SC-03 使用 litenvi-node 1.2.0 时，内存 Git 的 `git diff --name-only --no-renames <base> HEAD` 成功退出却返回空清单。收口程序因此无法从清单核对遗漏的 `src/fix.js`。条目原有排查记录已通过内存命令入口复现这一行为。

## 复现步骤

1. 使用 litenvi-node 1.2.0，开启内存文件系统和进程门面，显式安装 Git 命令集。经 `lite-child_process.spawnSync` 在内存仓库执行 Git 命令，设置仓库根为 `cwd`，输出编码设为 UTF-8。
2. 初始化仓库，建立包含 `src/fix.js` 的基线提交，用 `git rev-parse HEAD` 记录提交号作为 `<base>`。
3. 修改 `src/fix.js`，同时新增 `tmp.txt`，暂存并提交。再用 `git rm tmp.txt` 删除临时文件并提交。
4. 执行 `git diff --name-only --no-renames <base> HEAD`。当前内存实现返回退出码 0，标准输出为空。使用原生 Git 在独立临时仓库重复相同操作，按预期应得到一行 `src/fix.js`。

## 预期行为

### EXPECT-01 输出两个提交的文件净差异

`git diff --name-only --no-renames <base> HEAD` 比较两个提交最终快照，输出内容变化、仅在基线存在或仅在 HEAD 存在的普通文件路径，每行一个。两端都没有的临时文件和内容相同的路径不输出。暂存区和工作区后续改动不参与比较。成功退出码为 0，无净差异时标准输出为空。以上场景通过内存 Git 命令入口验证，并按原生 Git 对照退出码和输出。

### EXPECT-02 无效提交明确报错

任一提交引用无法解析时，命令以非零退出码结束，标准输出无对比结果，标准错误指出无法解析的引用。
