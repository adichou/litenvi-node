// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-process 类型声明：与 lite-process.mjs 逐一对齐——命名导出 liteProcess 为 process 进程面
// 替身（cwd/chdir/argv/env/pid/platform/version/execPath/exit/kill；未 mock 透传真实），
// 附加假世界装配与退出码观测接口；命名导出 i_commandContext 为命令执行上下文工厂
//（lite-child_process 派遣命令实现时传入的进程面能力）。REQ-20261215-002。

// 命令执行上下文（ctx）：cwd 按分派 options 解析（未给时为门面当前目录）、env/execPath/argv
// 安装与退出记录随世界开闭切换。
type LiteCommandContext = {
    options: { cwd?: string; env?: NodeJS.ProcessEnv; argv?: string[] };
    cwd(): string;
    // 仅假世界提供（真实进程 cwd 不经命令面改写）；未 mock 时为 undefined
    setCwd: ((dir: string) => void) | undefined;
    env: NodeJS.ProcessEnv;
    readonly execPath: string;
    installArgv(argv: string[]): void;
    recordExit(code: number): void;
};

export declare const i_commandContext: (options?: { cwd?: string; env?: NodeJS.ProcessEnv; argv?: string[] }) => LiteCommandContext;

export declare const liteProcess: Pick<NodeJS.Process, 'cwd' | 'chdir' | 'argv' | 'env' | 'pid' | 'platform' | 'version' | 'execPath' | 'exit' | 'kill'> & {
    // 测试专用：假世界的退出码记录（按发生顺序）；未 mock 时恒为空数组
    t_exitCodes(): number[];
    // 进入假世界：cwd 必填（初始当前目录绝对路径），argv/env/pid 可选（缺省取原生）；
    // 重复调用保留既有配置并返回门面自身
    t_mock(options: { cwd: string; argv?: string[]; env?: NodeJS.ProcessEnv; pid?: number }): typeof liteProcess;
    // 卸载假世界，回真实透传（原生 argv 恢复）
    t_unmock(): void;
};
