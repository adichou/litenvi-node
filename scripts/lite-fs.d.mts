// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-fs 类型声明：与 lite-fs.mjs 逐一对齐——默认导出为 node:fs 全量门面（未 mock 透传原生，
// mock 后同签名内存卷），附加 mock 装配、作用域自省、故障注入与持久根登记接口。
// 声明文件不参与运行时（TypeScript 类型擦除），REQ-20261215-002。

// 故障注入配置（lite-fs.t_inject）：op/path/matches 圈定命中操作，code（fs 错误码，如 EACCES）、
// error（预制错误实例）、wait（Promise 闸门）三选一描述失败方式；返回移除函数。
type LiteFsFault = {
    op?: string;
    path?: string;
    matches?: (target: string) => boolean;
    code?: string;
    error?: Error;
    wait?: Promise<unknown>;
};

declare const facade: typeof import('node:fs') & {
    // 进入内存卷世界：exclude 为非空排除目录数组（系统本体留在真实 fs，其余全落内存卷）；
    // 重复调用返回门面自身
    t_mock(options: { exclude: string[] }): typeof facade;
    // 卸载内存卷，回到真实 node:fs（持久根子树快照跨卷复位存活）
    t_unmock(): void;
    // 内存卷生效期注入故障（如 EACCES 模拟写入失败），返回移除函数；须先 t_mock()
    t_inject(fault: LiteFsFault): () => void;
    // 查询路径当前是否落在真实磁盘透传域（未 mock 时全量真实；mock 后仅排除目录及其子路径）
    t_isPassthrough(target: string): boolean;
    // 查询内存卷是否已设置
    isMocked(): boolean;
    // 登记跨卷复位存活的持久根子树（lite-fs 不认识具体根，如 lite-cmd-mgr 的 /mock-cmd）
    markPersistent(root: string): void;
};
export default facade;

// 包内协作：登记 fd 0 在途作用域解析器（lite-cmd-node 导入时经 i_bindStdinScope 登记；
// 解析器在 fd 0 读面被调用，返回当前在途命令的运行令牌，无在途命令时返回 undefined），
// 传 null 注销。
export declare function i_bindStdinScope(resolve: (() => unknown) | null): void;

// 包内协作：把 spawn 输入暂存为 fd 0（data 为输入字节或字符串；scope 为命令运行令牌，
// 省略时写全局测试槽位）；未 mock 时为 no-op。
export declare function i_stageStdin(data?: string | Uint8Array, scope?: unknown): void;

// 包内协作：释放 fd 0 暂存（scope 为命令运行令牌，省略时清全局测试槽位）；未 mock 时为 no-op。
export declare function i_releaseStdin(scope?: unknown): void;

// 测试协作面：装配虚拟命令的 fd 0 输入（不带令牌，写全局槽位）；生产代码禁止使用。
export declare function t_stageStdin(data?: string | Uint8Array): void;

// 测试协作面：复位 fd 0 全局暂存；生产代码禁止使用。
export declare function t_releaseStdin(): void;

// 包内协作：目标路径当前是否落在内存卷（mock 生效期且不在排除目录内）。
export declare function i_isMemoryPath(target: string): boolean;

// 包内协作：当前内存卷的不透明身份标识（供安装入口随卷失效判断），业务不操作此值。
export declare function i_memoryToken(): unknown;
