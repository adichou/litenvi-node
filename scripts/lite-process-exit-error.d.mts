// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-process-exit-error 类型声明：与 lite-process-exit-error.mjs 逐一对齐——公开退出异常类型，
// 仅携带退出码，不记录退出、不终止宿主。REQ-20261215-002。
export declare class ProcessExitError extends Error {
    // exit 码：假世界 process.exit(code) 的记录值
    exitCode: number;
    constructor(code: number);
}
