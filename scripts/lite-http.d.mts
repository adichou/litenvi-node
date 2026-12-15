// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-http 类型声明：与 lite-http.mjs 逐一对齐——默认导出为 node:http / node:https 客户端门面
//（request/get 与 httpsRequest/httpsGet 同签名；未 mock 透传原生，mock 后走内存传输，
// req/res 形状对齐原生常用消费面），附加 mock 装配与传输层故障注入接口。REQ-20261215-002。

// 传输层故障配置：按 url/method/path（字符串精确或正则）/query 匹配，请求未达 handler 即被
// 拦截；status 须为 400–599 整数或 wait 为 Promise 闸门（二者必有其一，不允许成功回包替换）；
// once 命中即自毁；返回移除函数。
type LiteHttpFault = {
    url?: string;
    method?: string;
    path?: string | RegExp;
    query?: Record<string, string>;
    status?: number;
    body?: unknown;
    error?: string | Error;
    wait?: Promise<unknown>;
    once?: boolean;
};

declare const liteHttp: {
    request: typeof import('node:http').request;
    get: typeof import('node:http').get;
    // https 客户端面：未 mock 透传 node:https（对象形态 options 缺省补 protocol 'https:'）；
    // mock 后走同一内存传输
    httpsRequest: typeof import('node:https').request;
    httpsGet: typeof import('node:https').get;
    // 启用内存 http 实现（幂等）；返回门面自身，内存世界不真实外联
    t_mock(): typeof liteHttp;
    // 移除内存实现，回到真实 node:http（注入规则随实例一并丢弃）
    t_unmock(): void;
    // 查询内存实现是否已设置
    isMocked(): boolean;
    // 注入传输层故障（须先 t_mock()），返回移除函数
    t_inject(fault: LiteHttpFault): () => void;
};
export default liteHttp;
