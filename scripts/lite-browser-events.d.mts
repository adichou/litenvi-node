// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-browser-events 类型声明：与 lite-browser-events.mjs 逐一对齐——浏览器端 window 事件
// 观察门面（只观察无替身：不改事件传播、不 preventDefault）。本模块全部接口都是 t_ 测试
// 专用方法：t_watch 开始观察一组事件类型，t_unwatch 摘除全部监听并清账本，t_calls 读快照，
// t_reset 清账本。REQ-20261215-002。

// 事件账本条目：记录时快照（type 为事件类型，defaultPrevented 为 window 冒泡阶段读到的
// 页面处理结果）。
type LiteEventCall = {
    type: string;
    defaultPrevented: boolean;
};

// 开始观察一组事件类型（须为非空字符串数组，去重）；重复调用换一组类型，已有账本保留；
// 观察从调用时起生效。返回门面自身。
export declare function t_watch(types: string[]): typeof liteBrowserEvents;
// 摘除全部监听、停止记录并清空调用账本（未观察时静默 no-op）
export declare function t_unwatch(): void;
// 调用账本快照（独立副本，按发生顺序）；须先 t_watch 过
export declare function t_calls(): LiteEventCall[];
// 清空账本（不影响观察状态）
export declare function t_reset(): void;

declare const liteBrowserEvents: {
    t_watch: typeof t_watch;
    t_unwatch: typeof t_unwatch;
    t_calls: typeof t_calls;
    t_reset: typeof t_reset;
};
export default liteBrowserEvents;
