// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// lite-ai-agent 类型声明：与 lite-ai-agent.mjs 逐一对齐——AI Agent 宿主工具与钩子模拟。
// 命名导出 initAdapter 为唯一公开入口（每次初始化返回独立实例）；默认导出仅承载 initAdapter。
// codex 协议暴露 exec_command/write_stdin/apply_patch；zcode 协议暴露 Bash/Read/Write/Edit/
// apply_patch。REQ-20261215-002。

// 钩子配置条目：matcher 非空；hooks 为 handler 数组（handler 形态与协议相关——command 型
// 含 command 字段等），命中时顺序执行。
type LiteHookEntry = {
    matcher: string;
    hooks: Array<Record<string, unknown>>;
};

// 补丁工具的文件变更结果（structuredPatch 为 diff 库 Hunk 数组；Delete 无 content）。
type LiteAgentPatchFile = {
    filePath: string;
    type: 'add' | 'delete' | 'move' | 'update';
    movePath?: string;
    content?: string;
    originalFile: string | null;
    structuredPatch: Array<import('diff').StructuredPatchHunk>;
    additions: number;
    deletions: number;
};

// zcode 协议适配器（Object.freeze）。
interface LiteZcodeAdapter {
    readonly protocol: 'zcode';
    Bash(input: { command: string; timeout?: number; description?: string; run_in_background?: boolean; dangerouslyDisableSandbox?: boolean }): Promise<{
        stdout: string;
        stderr: string;
        status: 'completed' | 'failed' | 'timed_out';
        exitCode?: number;
        signal?: NodeJS.Signals;
        timedOut: boolean;
        interrupted: boolean;
    }>;
    Read(input: { file_path: string; offset?: number; limit?: number }): Promise<{
        type: 'text';
        filePath: string;
        content: string;
        numLines: number;
        startLine: number;
        totalLines: number;
    }>;
    Write(input: { file_path: string; content: string }): Promise<{
        type: 'create' | 'update';
        filePath: string;
        content: string;
        structuredPatch: Array<import('diff').StructuredPatchHunk>;
        originalFile: string | null;
    }>;
    Edit(input: { file_path: string; old_string: string; new_string: string; replace_all?: boolean }): Promise<{
        filePath: string;
        oldString: string;
        newString: string;
        originalFile: string;
        structuredPatch: Array<import('diff').StructuredPatchHunk>;
        userModified: boolean;
        replaceAll: boolean;
    }>;
    apply_patch(input: { patch_text: string }): Promise<{
        files: LiteAgentPatchFile[];
        structuredPatch: Array<import('diff').StructuredPatchHunk>;
        summary: string;
    }>;
}

// codex 协议适配器（Object.freeze）。
interface LiteCodexAdapter {
    readonly protocol: 'codex';
    exec_command(input: { cmd: string; workdir?: string; yield_time_ms?: number; timeout_ms?: number }): Promise<{
        output: string;
        exit_code: number | null;
        wall_time_seconds: number;
        session_id?: string;
    }>;
    write_stdin(input: { session_id: string; chars?: string; yield_time_ms?: number; max_output_tokens?: number }): Promise<{
        output: string;
        exit_code: number | null;
        wall_time_seconds: number;
    }>;
    apply_patch(patch: string): Promise<{
        files: LiteAgentPatchFile[];
        structuredPatch: Array<import('diff').StructuredPatchHunk>;
        summary: string;
    }>;
}

// 初始化指定宿主的独立工具适配器：protocol 选协议（缺省 zcode），hooks 可省略（给出时接受
// 完整 { hooks: {事件: 条目数组} } 对象或 JSON 文件路径，初始化时快照配置），pluginRoot/env
// 注入钩子占位符变量（env 的值须为字符串），cwd 须为绝对路径。
export declare function initAdapter(options?: {
    protocol?: 'zcode' | 'codex';
    hooks?: string | { hooks: Record<string, LiteHookEntry[]> };
    pluginRoot?: string;
    cwd?: string;
    env?: Record<string, string>;
}): LiteZcodeAdapter | LiteCodexAdapter;

declare const liteAiAgent: {
    initAdapter: typeof initAdapter;
};
export default liteAiAgent;
