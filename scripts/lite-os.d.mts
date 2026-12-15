// 方法隔离：f_ 表示文件私有；i_ 表示仅同包协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-os 类型声明：与 lite-os.mjs 逐一对齐——默认导出为 node:os 路径锚点与只读标识门面
//（未 mock 透传真实；t_mock 按键覆盖 homedir/tmpdir/platform/arch/hostname，未给键与本机同源），
// EOL 为静态字符串常量原样透传。REQ-20261215-002。

declare const liteOs: {
    homedir(): string;
    tmpdir(): string;
    platform(): NodeJS.Platform;
    arch(): string;
    hostname(): string;
    // 行分隔符常量：与原生同源（无覆盖面）
    readonly EOL: string;
    // 按键覆盖（已设置时合并既有覆盖）；返回门面自身，不暴露私有运行态
    t_mock(overrides?: { homedir?: string; tmpdir?: string; platform?: string; arch?: string; hostname?: string }): typeof liteOs;
    // 移除内存覆盖，回到真实 node:os
    t_unmock(): void;
    // 查询内存覆盖是否已设置
    isMocked(): boolean;
};
export default liteOs;
