// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-cmd-os 类型声明：与 lite-cmd-os.mjs 逐一对齐——OS 内存命令集模块（open/ls/pwd/cwd/
// kill、mkdir/rm/cp/mv/cat/touch/test 与 cd/exit 内建），两个导出均为测试专用：
// t_commands() 返回命令登记表本体，t_install() 显式安装命令集（导入不登记）。
// REQ-20261215-002。

// 命令实现协议：i_run 服务异步 spawn，i_runSync 服务 spawnSync；ctx 为命令执行上下文。
type LiteOsCommandImpl = {
    i_run?(argv: string[], ctx: unknown, child: import('node:child_process').ChildProcess): unknown;
    i_runSync?(argv: string[], ctx: unknown): Record<string, unknown>;
    i_injectCheckpoint?(name: string, observer: (...args: unknown[]) => unknown): () => void;
};

// 命令登记表本体：完整路径 → 命令实现。生产代码禁止使用。
export declare function t_commands(): Record<string, LiteOsCommandImpl>;

// 显式安装 OS 命令集；重复调用保留已有钩子与故障配置。生产代码禁止使用。
export declare function t_install(): void;
