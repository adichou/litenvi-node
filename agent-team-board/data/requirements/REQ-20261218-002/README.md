# REQ-20261218-002 在 package.json 显式声明 ATB 项目语言为 JS

- 状态：submitted（待人工接受）
- 创建：2026-12-18T08:24:44.736Z

## 描述

## 背景

本库的项目测试使用 .mjs，同时支持 JavaScript 和 TypeScript 调用方或输入。ATB 的项目语言关系到分析与开发提示中的文件生成约定。

## 痛点

依赖或工具链信号可能把本仓库识别成 TypeScript 项目，使新增 .test.ts 文件脱离现有测试收集范围。

## 规格

- 在支持该配置的 ATB 版本可用后，在根 package.json 声明 `"atb": { "language": "js" }`。
- 验收时用支持该字段的 ATB 生成分析和开发提示，确认项目走 JS 路由，新增测试按仓库现有 .mjs 约定可由 npm test 收集。
- 保留现有 TypeScript 支持、依赖和测试入口。上游依赖为 agent-team-board 的 REQ-20261218-014。

## 验收标准

- [ ] （待补充）
