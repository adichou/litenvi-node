// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-browser-clipboard 类型声明：与 lite-browser-clipboard.mjs 逐一对齐——浏览器端剪贴板
// 门面（页面业务经本模块代替直接使用 navigator.clipboard）。无前缀的 writeText/readText 是
// 页面生产代码用的公共方法；t_mock/t_unmock/t_calls/t_reset/t_pendingWrites/t_releaseWrites
// 是仅测试代码可用的测试专用方法（默认透传原生，mock 后写内存并按发生顺序入账）。
// REQ-20261215-002。

// 调用账本条目：writeText 的 text 为尝试写入的文本；readText 的 text 为返回内容（注入
// readError 失败时缺省）。
type LiteClipboardCall = {
    method: 'writeText' | 'readText';
    text?: string;
};

// 写入剪贴板：未 mock 原样转给原生，mock 后写内存并按发生顺序入账，writeWait 闸门开启时
// 挂起在途（直到 t_releaseWrites() 放行）。
export declare function writeText(text: string): Promise<void>;
// 读取剪贴板：未 mock 原样转给原生，mock 后读内存并按发生顺序入账（不设挂起闸门）。
export declare function readText(): Promise<string>;
// 切到内存剪贴板（每次调用都是全新世界：不继承上一轮的预置、账本、注入与挂起）；
// writeError/readError 注入对应方向的失败（拒绝值原样透出，通常为 Error）；writeWait 为
// 写入 wait 闸门。返回门面自身。
export declare function t_mock(options?: { text?: string; writeError?: unknown; readError?: unknown; writeWait?: boolean }): typeof liteBrowserClipboard;
// 卸载内存实现，回到透传（挂起中的写入一律以 AbortError 明确结束）
export declare function t_unmock(): void;
// 调用账本快照（独立副本）；须先 t_mock()
export declare function t_calls(): LiteClipboardCall[];
// 清空调用账本与内存内容（失败注入与挂起中的写入保留）
export declare function t_reset(): void;
// 当前挂起写入条数（只读）；须先 t_mock()
export declare function t_pendingWrites(): number;
// 放行当前挂起批次，返回完成条数（无挂起时为 0）；放行后关闭闸门。须先 t_mock()
export declare function t_releaseWrites(): number;

declare const liteBrowserClipboard: {
    writeText: typeof writeText;
    readText: typeof readText;
    t_mock: typeof t_mock;
    t_unmock: typeof t_unmock;
    t_calls: typeof t_calls;
    t_reset: typeof t_reset;
    t_pendingWrites: typeof t_pendingWrites;
    t_releaseWrites: typeof t_releaseWrites;
};
export default liteBrowserClipboard;
