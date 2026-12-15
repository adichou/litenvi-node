// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-child_process 类型声明：与 lite-child_process.mjs 逐一对齐——默认导出门面六个执行入口
// 与原生 child_process 同签名（未 mock 透传真实；mock 后经内存命令分派），附加 mock 装配、
// 调用账本与 close 等待接口。REQ-20261215-002。

// t_calls 调用账本条目：spawn/spawnSync 等按发生顺序入账（含派发失败未执行的调用）。
type LiteChildCall = {
    command: string;
    args: string[];
    options: Record<string, unknown>;
};

// t_mock 的可选项：仅控制子进程 timeout 的独立时钟（node:timers 的 setTimeout/clearTimeout
// 形态），缺省原生，不修改宿主全局。
declare const liteChildProcess: {
    spawn: typeof import('node:child_process').spawn;
    spawnSync: typeof import('node:child_process').spawnSync;
    exec: typeof import('node:child_process').exec;
    execSync: typeof import('node:child_process').execSync;
    execFile: typeof import('node:child_process').execFile;
    execFileSync: typeof import('node:child_process').execFileSync;
    // 进入内存命令世界；返回门面自身，不暴露私有运行态
    t_mock(options?: { timers?: Pick<typeof import('node:timers'), 'setTimeout' | 'clearTimeout'> }): typeof liteChildProcess;
    // 移除内存实现，回到真实 child_process（调用记录与在册子进程随实例一并丢弃）
    t_unmock(): void;
    // 等待子进程 close 并取终态；spawn 失败（error 事件）按拒绝收场
    waitForClose(child: import('node:child_process').ChildProcess): Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
    // 包内协作：按 pid 向在册内存子进程发信号（kill 命令与 liteProcess.kill 经此投递）；
    // 须先 t_mock()，返回是否送达
    i_signal(pid: number, signal?: NodeJS.Signals | number): boolean;
    // 调用历史（非执行历史）快照：独立副本，改写不影响账本；须先 t_mock()
    t_calls(): LiteChildCall[];
    // 清空调用账本（命令配置、在册子进程与 PID 序列均保留）；须先 t_mock()
    t_reset(): void;
};
export default liteChildProcess;
