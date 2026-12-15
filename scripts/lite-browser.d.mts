// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-browser 类型声明：与 lite-browser.mjs 逐一对齐——Playwright 无头页承载（进程级共享
// 单例浏览器与页面）。本模块全部接口都是 t_ 测试专用接口：承载入口 t_open/t_page/t_context/
// t_close，页面端门面驱动子对象 t_clipboard/t_events（在页面内调用页面端 lite-browser-*
// 门面的同名方法，入参原样透传）。REQ-20261215-002。

// t_open 返回的共享实例快照（browser/context/page 与当前无头模式标记）。
type LiteBrowserShared = {
    browser: import('playwright').Browser;
    context: import('playwright').BrowserContext;
    page: import('playwright').Page;
    headless: boolean;
};

// 页面端剪贴板门面驱动：与 lite-browser-clipboard 同名接口对应（页面端返回门面自身的方法
// 在 Node 侧收敛为 undefined）。
type LiteClipboardDriver = {
    t_readText(): Promise<string>;
    t_writeText(text: string): Promise<void>;
    t_mock(options?: { text?: string; writeError?: unknown; readError?: unknown; writeWait?: boolean }): Promise<void>;
    t_unmock(): Promise<void>;
    t_calls(): Promise<Array<{ method: string; text?: string }>>;
    t_reset(): Promise<void>;
    t_pendingWrites(): Promise<number>;
    t_releaseWrites(): Promise<number>;
};

// 页面端事件观察门面驱动：与 lite-browser-events 同名接口对应。
type LiteEventsDriver = {
    t_watch(types: string[]): Promise<void>;
    t_unwatch(): Promise<void>;
    t_calls(): Promise<Array<{ type: string; defaultPrevented: boolean }>>;
    t_reset(): Promise<void>;
};

// 启动或复用共享浏览器：locale 透传 newContext；headless 显式传 false 启用有头；幂等，
// 显式异模式请求重启换实例。返回共享实例快照。
export declare function t_open(options?: { locale?: string; permissions?: string[]; headless?: boolean }): Promise<LiteBrowserShared>;
// 共享页（进程级单例）；未 t_open 时报错
export declare function t_page(): import('playwright').Page;
// 共享浏览器上下文
export declare function t_context(): import('playwright').BrowserContext;
// 关停共享浏览器并清空单例（未启动时静默）
export declare function t_close(): Promise<void>;

declare const liteBrowser: {
    t_open: typeof t_open;
    t_page: typeof t_page;
    t_context: typeof t_context;
    t_close: typeof t_close;
    t_clipboard: LiteClipboardDriver;
    t_events: LiteEventsDriver;
};
export default liteBrowser;
