// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-timer 类型声明：与 lite-timer.mjs 逐一对齐——定时器与时钟替身门面（遮蔽注入的时间
// 边界）。命名导出 setTimeout/clearTimeout/setInterval/clearInterval/Date 未 t_mock 时原样
// 转发原生，t_mock 后走虚拟时钟（定时器只在 t_advanceMs 推进时到期触发；Date.now() 与
// new Date() 返回虚拟当前时刻）；now() 取当前时刻（虚拟或真实）。REQ-20261215-002。

export declare function setTimeout<TArgs extends any[]>(callback: (...args: TArgs) => void, delay?: number, ...args: TArgs): NodeJS.Timeout;
export declare function clearTimeout(handle?: NodeJS.Timeout | string | number): void;
export declare function setInterval<TArgs extends any[]>(callback: (...args: TArgs) => void, delay?: number, ...args: TArgs): NodeJS.Timeout;
export declare function clearInterval(handle?: NodeJS.Timeout | string | number): void;
// Date 门面：静态 now 与无参构造/调用走虚拟时钟，其余静态面与原型链保持原生
export declare const Date: DateConstructor;
// 进入虚拟时钟世界：now 为起始纪元（数值毫秒或可解析时间字符串，缺省当前真实时刻）；
// 重复调用保留既有时钟与纪元。生产代码禁止使用。
export declare function t_mock(options?: { now?: number | string }): typeof liteTimer;
// 卸载虚拟时钟（未触发定时器随时钟丢弃、不补触发）；之后的绑定恢复原生透传。幂等。
export declare function t_unmock(): void;
// 推进虚拟时钟并派发到期回调（tickAsync 口径）；须先 t_mock()，毫秒须为非负有限数值。
export declare function t_advanceMs(milliseconds: number): Promise<void>;
// 挂起定时器只读计数：当前虚拟时钟上尚未触发的定时器总数。不推进时钟、不触发回调、不改变定时器
// 状态；未 t_mock 返回 0。setTimeout 到期触发或清除后减 1，setInterval 到期不减少、清除后减 1。
export declare function t_pendingCount(): number;
// 当前时刻（虚拟或真实），毫秒数值
export declare function now(): number;

declare const liteTimer: {
    t_mock: typeof t_mock;
    t_unmock: typeof t_unmock;
    t_advanceMs: typeof t_advanceMs;
    t_pendingCount: typeof t_pendingCount;
    now: typeof now;
    setTimeout: typeof setTimeout;
    clearTimeout: typeof clearTimeout;
    setInterval: typeof setInterval;
    clearInterval: typeof clearInterval;
    Date: DateConstructor;
};
export default liteTimer;
