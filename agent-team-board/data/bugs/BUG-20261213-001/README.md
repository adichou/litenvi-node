# BUG-20261213-001 内存 Git 的 diff --name-only 未返回两个提交的净差异

- 状态：submitted（待人工接受）
- 归属：独立 Bug（引入来源见 design.md）
- 创建：2026-12-13T01:03:40.970Z

## 现象

## 问题现象
ATB 收口验收 011 SC-03 使用 litenvi-node 1.2.0 时，git diff --name-only --no-renames <base> HEAD 返回空，无法核对现场遗漏的 src/fix.js。

## 复现步骤
在内存 Git 中建立基线提交，后续提交修改 src/fix.js，并新增一个随后在 HEAD 前删除的临时文件。执行 git diff --name-only --no-renames <base> HEAD。

## 预期行为
- 按两个提交的最终快照比较，输出实际变化的普通文件路径，包含 src/fix.js。
- 基线和 HEAD 都不存在的临时文件不应出现在结果中。
- 经内存 Git 命令入口验证，并与原生 Git 对照。

## 复现步骤

1.

## 期望行为
