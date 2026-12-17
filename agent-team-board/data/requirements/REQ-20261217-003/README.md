# REQ-20261217-003 升级开发依赖 atb-eslint-plugin 到带全局定时器检查的版本

- 状态：submitted（待人工接受）
- 创建：2026-12-17T07:55:13.036Z

## 描述

背景：本仓库的开发依赖 atb-eslint-plugin 当前是 1.2.0（精确版本）。插件仓库的 REQ-20261211-001 已合入其 dev、尚未发版：规则 atb/no-blacklist-module-imports 新增「检出对全局定时器的直接调用」——裸名调用 setTimeout / setInterval / setImmediate 及对应 clear，或经 globalThis / global 调用它们，都会报错，要求从 litenvi-node/lite-timer.mjs 导入同名函数。

目标：插件发版后把本仓库的开发依赖升上去，让新规则在本仓库生效，防止源码里再出现绕过 lite-timer 的定时器写法。

要求：
1. atb-eslint-plugin 升到包含 REQ-20261211-001 的已发布版本（版本号以发版为准，分析时填写）；只升它，不顺带升级其它依赖。
2. package.json 与 package-lock.json 同步更新。
3. 前置条件：插件已发版到 npm。
4. 升级后 npm run lint 0 错误 0 警告；全量测试通过。

需要先核对的风险（分析阶段必须查清）：本仓库的 scripts/lite-timer.mjs 是 lite-timer 的提供方，它故意在模块加载时抓取原生定时器（形如 globalThis.setTimeout.bind(globalThis)），再在没冻结时钟时原样转给原生。按新规则的判定口径，「经 globalThis 调用定时器」会被报错。可能出现三种结果，分析时确认是哪一种并写进 design：
- 规则对这种写法不报错，升级后 lint 直接通过；
- 报错，但规则提供正当的豁免方式（例如行内豁免并写明理由），在本仓库按该方式处理；
- 报错且没有合适的豁免方式——这说明规则对「定时器门面自身」这种正当场景缺少出口，需要先在插件仓库登记需求补规则，本单等它发版后再做。
不要为了让 lint 通过去改写 lite-timer.mjs 的实现，它的线上行为不能变。

不在本单范围：litenvi-node 自身的发版；agent-team-board 升级依赖。

关联：atb-eslint-plugin 仓库的 REQ-20261211-001；agent-team-board 仓库的 REQ-20261212-004。

## 验收标准

- [ ] （待补充）
