# 设计概览

[中文](./DESIGN.md) | [English](./DESIGN_en.md)

应用通过公开的 `lite-*.mjs` 门面访问环境。门面默认调用原生实现，测试可显式切换到内存环境，生产业务代码仍从同一个入口运行。测试结束后恢复门面状态。

内存 Git、命令分派、HTTP 路由和虚拟定时器各由对应门面管理。公开门面随包附带 TypeScript 声明。接口与边界见 [FEATURE.md](FEATURE.md)。
