// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-cmd-mgr 类型声明：与 lite-cmd-mgr.mjs 逐一对齐——命令模拟内核（/mock-cmd/ 命名空间
// 下的命令登记、系统卷安装、PATH 解析与统一故障注入；无 mock/unmock，世界开闭由各门面
// 自理）。默认导出 mgr：配置/转调寻址 command()、用户级临时命令登记 t_defineUserCommand()
// 与包内登记/寻址/当前执行 argv 协作接口。REQ-20261215-002。

// 命令实现协议：i_run 服务异步 spawn（驱动子进程事件面），i_runSync 服务 spawnSync（返回
// 同步结果对象面）；i_injectCheckpoint 为命令实现提供的检查点扫描（如 git 的 status-scan）。
interface LiteCommandImpl {
    i_run?(argv: string[], ctx: LiteCommandContext, child: import('node:child_process').ChildProcess): unknown;
    i_runSync?(argv: string[], ctx: LiteCommandContext): Record<string, unknown>;
    i_injectCheckpoint?(name: string, observer: (...args: unknown[]) => unknown): () => void;
}

// 命令执行上下文（ctx）：lite-child_process 派遣命令实现时传入的进程面能力。
type LiteCommandContext = {
    options: { cwd?: string; env?: NodeJS.ProcessEnv; argv?: string[] };
    cwd(): string;
    setCwd: ((dir: string) => void) | undefined;
    env: NodeJS.ProcessEnv;
    readonly execPath: string;
    installArgv(argv: string[]): void;
    recordExit(code: number): void;
};

// 命令故障配置：exit 须为 ≥1 整数或 wait 为 Promise 闸门（二者必有其一）；stderr 附随失败包；
// once 命中即毁；subcommand 仅 git 命令按子命令过滤；checkpoint/onHit 为检查点扫描形态。
type LiteCommandFault = {
    exit?: number;
    stderr?: string;
    wait?: Promise<unknown>;
    once?: boolean;
    subcommand?: string;
    checkpoint?: string;
    onHit?: (...args: unknown[]) => unknown;
};

// t_onRun 的世界脚本钩子：call 为 { argv, options }；runBuiltin() 惰性执行内置实现并取回包
//（异步实现返回 Promise），钩子可包裹改写、整体替换或返回 undefined 回落内置。
type LiteCommandCall = {
    argv: string[];
    options: Record<string, unknown>;
};

// 命令条目：通用接口 execPath（注册路径即执行体所在）；t_inject/t_onRun/t_impl 仅供测试；
// i_takeFault/i_runSync 供包内协作。
interface LiteCommandEntry {
    readonly path: string;
    readonly execPath: string;
    readonly i_impl: LiteCommandImpl;
    t_inject(fault: LiteCommandFault): () => void;
    t_onRun(handler: (call: LiteCommandCall, runBuiltin: () => unknown) => unknown): void;
    t_impl(): LiteCommandImpl;
    i_takeFault(argv: string[]): LiteCommandFault | null | undefined;
    i_runSync(argv: string[], ctx: LiteCommandContext, fault?: LiteCommandFault | null): Record<string, unknown>;
    i_script: ((call: LiteCommandCall, runBuiltin: () => unknown) => unknown) | null;
}

declare const liteCmdMgr: {
    // 包内协作：登记系统命令（命令集 t_install 经此安装）
    i_defineCommand(commandPath: string, impl: LiteCommandImpl): LiteCommandEntry;
    // 包内协作：登记本地安装入口（入口必须是持久系统卷之外的内存目录符号链接）
    i_defineLocalCommand(commandPath: string, script: string, impl: LiteCommandImpl): LiteCommandEntry;
    // 包内协作：仅移除本地安装入口登记（文件清理由安装方负责）
    i_removeLocalCommand(commandPath: string): void;
    // 用户级临时命令注册：落 /mock/bin（PATH 序在系统命令之前，可遮蔽），卷复位即清；
    // 须先 mock lite-fs。生产代码禁止使用。
    t_defineUserCommand(name: string, impl: LiteCommandImpl): LiteCommandEntry;
    // 包内协作：执行寻址（注册表命中且文件已在卷内安装；未命中惰性安装后重试一次）；
    // 未命中返回 null
    i_resolve(command: string, options?: { cwd?: string; env?: { PATH?: string } }): LiteCommandEntry | null;
    // 包内协作：在当前命令执行环境内运行（嵌套分派内层生效，异步续体继承）
    i_runAsCurrent<T>(entry: LiteCommandEntry, args: string[], run: () => T): T;
    // 包内协作：当前命令执行的规范化 argv 视图；不在任何命令执行内时返回 undefined
    i_currentArgv(): string[] | undefined;
    // 包内协作：细化当前执行的 argv 视图；不在任何命令执行内时为 no-op
    i_setCurrentArgv(argv: string[]): void;
    // 配置/转调寻址：注册表命中即可，不要求文件已装（世界建立前可配置 onRun/inject）；
    // 未命中返回 null
    command(commandName: string): LiteCommandEntry | null;
    // 注册表自省：已定义命令的完整路径清单（有序）。生产代码禁止使用。
    t_defined(): string[];
};
export default liteCmdMgr;
