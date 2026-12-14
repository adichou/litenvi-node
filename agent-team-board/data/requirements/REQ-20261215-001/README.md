# REQ-20261215-001 内存 Git 支持 commit --amend --no-edit

- 状态：submitted（待人工接受）
- 创建：2026-12-14T22:38:27.125Z

## 描述

lite-cmd-git 的内存 Git 目前不支持 git commit --amend --no-edit（在 1.2.0 的源码与文档里检索不到 amend）。真实 Git 有这个用法，使用方在内存 Git 里调用时行为对不上。已知的使用方：agent-team-board 的挑选合并在对「代码 + 托管文档」混合提交重放成功后，会把托管文档恢复为合并前版本并执行 git commit --amend --no-edit（scripts/lib/build-git.mjs）。在测试环境里这条恢复路径的结果因此无法观察，相关用例只能换一种形态间接守护同一规则（agent-team-board 的 BUG-20261215-005 分析记录在其 test-cases.md 未覆盖范围 UC-07）。

范围：
- commit --amend --no-edit：用当前暂存区内容替换 HEAD 提交的内容，沿用原提交的作者、作者时间与提交说明，提交时间取 lite-timer 时钟，生成新的提交号并更新当前分支与 HEAD。
- 提交说明、作者信息的读写与真实 Git 口径一致：--no-edit 保留原说明；暂存区为空时沿用真实 Git 的行为（报错退出、非零退出码，HEAD 不变）。
- 其他 --amend 形态（带 -m、交互编辑）不在范围。

不在范围：
- 不改磁盘格式，不涉及 rebase 等其他改写历史的命令。

验收标准：
- 提交后修改文件并暂存，执行 commit --amend --no-edit，新 HEAD 的父提交等于原 HEAD 的父提交，说明与作者、作者时间与原提交相同，内容为暂存后的版本，原提交号不再是分支头。
- 暂存区没有改动时执行，命令以非零退出码失败并给出与真实 Git 一致的提示，HEAD 不变。
- 有子提交时 --amend 只改写 HEAD 本身，子提交的父引用不自动重排（与真实 Git 一致，如实描述即可）。

## 验收标准

- [ ] （待补充）
