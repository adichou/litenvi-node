// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-server 类型声明：与 lite-server.mjs 逐一对齐——默认导出为 node:http 服务端面
//（createServer 同签名；未 mock 透传原生，mock 后支持多个隔离服务，listen 真实绑定
// 127.0.0.1，浏览器等真实客户端经真实 loopback socket 到达），附加 mock 装配、服务端故障
// 注入与请求观测接口。REQ-20261215-002。

// 服务端故障配置（回包阶段：handler 已执行后生效）：operation 'close' 仅为关停闸门（仅支持
// wait/once）；其余按 url/method/path（字符串精确或正则）/query 匹配，status 须为 400–599
// 整数或 wait 为 Promise 闸门（二者必有其一，不允许成功回包替换）；once 命中即自毁；
// 返回移除函数。
type LiteServerFault = {
    operation?: 'close';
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

// t_requests 请求快照条目：path 不含查询串（query 单列）、body 为请求体文本（无请求体为
// null）；response 为最终送达回包（故障或真实），serverResponse 仅真实路由产物（尚未送达时
// 两项缺省）。
type LiteServerRequestRecord = {
    method: string;
    path: string;
    query: string;
    body: string | null;
    status: number;
    aborted: boolean;
    finished: boolean;
    response?: { status: number; json: unknown; headers: Record<string, string>; text?: string };
    serverResponse?: { status: number; json: unknown; headers: Record<string, string>; text?: string };
};

declare const liteServer: {
    createServer: typeof import('node:http').createServer;
    // 启用内存服务端（幂等）；返回门面自身
    t_mock(): typeof liteServer;
    // 移除内存实现，回到真实 createServer（服务登记、故障与真实 socket 随实例一并关停丢弃）
    t_unmock(): void;
    // 查询内存实现是否已设置
    isMocked(): boolean;
    // 首个在监听的回环服务端口（未 mock / 无回环服务为 null）
    t_port(): number | null;
    // 注入服务端故障（回包阶段；须先 t_mock()），返回移除函数
    t_inject(fault: LiteServerFault): () => void;
    // socket 前端观测账本快照（独立副本）；未 mock 时空集
    t_requests(): LiteServerRequestRecord[];
    // 清空观测账本（不影响服务登记与故障配置）
    t_resetRequests(): void;
};
export default liteServer;
