// 方法隔离：f_ 表示文件私有；i_ 表示仅包内协作；t_ 表示仅测试代码可引用或调用；无前缀的接口允许所有调用方使用。
// 包内工具执行：仅返回 i_ 内部协作方法，公开工具入口由 lite-ai-agent 定义；宿主字段分别保留；文件、进程和时钟由门面注入，不反向依赖库外模块。
// I/O 经注入的 lite 门面；未支持的交互能力明确拒绝。
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { i_applyAgentPatch, i_filePatch } from './i-ai-agent-patch.mjs';

// 私有：工具参数与未支持字段统一校验，避免默默忽略会影响执行含义的选项。
function f_input(input, allowed, required = []) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('工具参数须为对象');
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new TypeError(`尚不支持工具参数 ${key}`);
  for (const key of required) if (typeof input[key] !== 'string') throw new TypeError(`${key} 须为字符串`);
}

// 私有：收集子进程字节；close 后解码，保持中文跨分片完整。
function f_command(command, options, state, liteChildProcess) {
  const child = liteChildProcess.exec(command, { ...options, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
  state.child = child;
  child.stdin?.on('error', () => {});
  const decoders = { stdout: new StringDecoder('utf8'), stderr: new StringDecoder('utf8') };
  for (const stream of ['stdout', 'stderr']) child[stream].on('data', (chunk) => {
    state[stream].push(Buffer.from(chunk));
    state.output?.push(decoders[stream].write(Buffer.from(chunk)));
  });
  return liteChildProcess.waitForClose(child).then(({ code, signal }) => {
    for (const decoder of Object.values(decoders)) state.output?.push(decoder.end());
    return {
      stdout: Buffer.concat(state.stdout).toString('utf8'),
      stderr: Buffer.concat(state.stderr).toString('utf8'),
      code, signal,
    };
  });
}

// 私有：要求正数超时，错误参数不启动钩子或命令。
function f_timeout(value) {
  if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)) throw new TypeError('timeout 须为有限正数');
  return value;
}

// 私有：文件工具只接受绝对路径，避免与命令工作目录混淆。
function f_file(input) {
  if (!path.isAbsolute(input.file_path)) throw new TypeError('file_path 须为绝对路径');
  return input.file_path;
}

// 包内：ZCode 4.0.0 的前台 Bash、文本 Read/Write/Edit 和 apply_patch。
export function i_createZcodeTools(host, { fs: liteFs, childProcess: liteChildProcess }) {
  const reads = new Map();
  const fileState = (filePath) => {
    const original = liteFs.readFileSync(filePath, 'utf8');
    if (!reads.has(filePath)) throw new Error('File has not been read yet. Read it first before writing to it.');
    if (reads.get(filePath) !== original) throw new Error('File has been modified since read. Read it again before attempting to write it.');
    return original;
  };
  return {
    async i_bash(input) {
      f_input(input, ['command', 'timeout', 'description', 'run_in_background', 'dangerouslyDisableSandbox'], ['command']);
      f_timeout(input.timeout);
      if (input.run_in_background) throw new Error('尚不支持 ZCode 后台 Bash');
      if (input.dangerouslyDisableSandbox) throw new Error('尚不支持关闭宿主沙箱');
      return host.invoke('Bash', input, async (effective) => {
        f_input(effective, ['command', 'timeout', 'description', 'run_in_background', 'dangerouslyDisableSandbox'], ['command']);
        f_timeout(effective.timeout);
        if (effective.run_in_background || effective.dangerouslyDisableSandbox) throw new Error('尚不支持后台执行或关闭沙箱');
        const result = await f_command(effective.command, { cwd: host.cwd, env: host.env, timeout: effective.timeout }, { stdout: [], stderr: [] }, liteChildProcess);
        const timedOut = effective.timeout !== undefined && result.signal === 'SIGTERM';
        return { stdout: result.stdout, stderr: result.stderr, status: timedOut ? 'timed_out' : result.code === 0 ? 'completed' : 'failed', ...(result.code === null ? {} : { exitCode: result.code }), ...(result.signal ? { signal: result.signal } : {}), timedOut, interrupted: result.signal !== null };
      });
    },
    async i_read(input) {
      f_input(input, ['file_path', 'offset', 'limit'], ['file_path']);
      for (const key of ['offset', 'limit']) if (input[key] !== undefined && (!Number.isSafeInteger(input[key]) || input[key] < 1)) throw new TypeError(`${key} 须为正整数`);
      return host.invoke('Read', input, (effective) => {
        f_input(effective, ['file_path', 'offset', 'limit'], ['file_path']);
        for (const key of ['offset', 'limit']) if (effective[key] !== undefined && (!Number.isSafeInteger(effective[key]) || effective[key] < 1)) throw new TypeError(`${key} 须为正整数`);
        f_file(effective);
        const content = liteFs.readFileSync(effective.file_path, 'utf8');
        if (content.includes('\u0000')) throw new Error('Read 尚不支持二进制文件');
        reads.set(effective.file_path, content);
        const lines = content.split('\n');
        if (lines.at(-1) === '') lines.pop();
        const startLine = effective.offset ?? 1;
        const selected = lines.slice(startLine - 1, effective.limit === undefined ? undefined : startLine - 1 + effective.limit);
        return { type: 'text', filePath: effective.file_path, content: selected.join('\n'), numLines: selected.length, startLine, totalLines: lines.length };
      });
    },
    async i_write(input) {
      f_input(input, ['file_path', 'content'], ['file_path', 'content']);
      return host.invoke('Write', input, (effective) => {
        f_input(effective, ['file_path', 'content'], ['file_path', 'content']);
        const filePath = f_file(effective);
        const originalFile = liteFs.existsSync(filePath) ? fileState(filePath) : null;
        liteFs.mkdirSync(path.dirname(filePath), { recursive: true });
        liteFs.writeFileSync(filePath, effective.content);
        reads.set(filePath, effective.content);
        return { type: originalFile === null ? 'create' : 'update', filePath, content: effective.content, structuredPatch: i_filePatch(filePath, originalFile ?? '', effective.content), originalFile };
      });
    },
    async i_edit(input) {
      f_input(input, ['file_path', 'old_string', 'new_string', 'replace_all'], ['file_path', 'old_string', 'new_string']);
      return host.invoke('Edit', input, (effective) => {
        f_input(effective, ['file_path', 'old_string', 'new_string', 'replace_all'], ['file_path', 'old_string', 'new_string']);
        const filePath = f_file(effective);
        const originalFile = fileState(filePath);
        const { old_string: oldString, new_string: newString, replace_all: replaceAll = false } = effective;
        if (typeof replaceAll !== 'boolean') throw new TypeError('replace_all 须为布尔值');
        if (!oldString || oldString === newString) throw new Error('Edit 须提供非空且不同的新旧文本');
        const count = originalFile.split(oldString).length - 1;
        if (!count) throw new Error('old_string not found');
        if (count > 1 && !replaceAll) throw new Error('old_string is not unique');
        const content = replaceAll ? originalFile.replaceAll(oldString, newString) : originalFile.replace(oldString, newString);
        liteFs.writeFileSync(filePath, content);
        reads.set(filePath, content);
        return { filePath, oldString, newString, originalFile, structuredPatch: i_filePatch(filePath, originalFile, content), userModified: false, replaceAll };
      });
    },
    async i_applyPatch(input) {
      f_input(input, ['patch_text'], ['patch_text']);
      return host.invoke('apply_patch', input, (effective) => {
        f_input(effective, ['patch_text'], ['patch_text']);
        const files = i_applyAgentPatch(effective.patch_text, host.cwd, liteFs);
        return { files, structuredPatch: files.flatMap((file) => file.structuredPatch), summary: files.map((file) => `${file.type}: ${file.filePath}`).join('\n') };
      });
    },
  };
}

// 私有：等待命令完成或本次收集窗口结束；计时器来自 lite-timer，不安装全局假时钟。
async function f_collect(session, milliseconds, liteTimer) {
  let timer;
  const started = liteTimer.Date.now();
  try {
    await Promise.race([session.done, new Promise((resolve) => { timer = liteTimer.setTimeout(resolve, milliseconds); })]);
  } finally { if (timer !== undefined) liteTimer.clearTimeout(timer); }
  if (session.error) throw session.error;
  const output = session.output.slice(session.outputRead ?? 0).join('');
  session.outputRead = session.output.length;
  return { output, exit_code: session.result?.code ?? null, wall_time_seconds: Math.max(0, (liteTimer.Date.now() - started) / 1000), ...(session.result ? {} : { session_id: session.id }) };
}

// 包内：Codex 的 exec_command/write_stdin 会话及 freeform apply_patch；hooks 中终端规范名是 Bash。
export function i_createCodexTools(host, { fs: liteFs, childProcess: liteChildProcess, timers: liteTimer }) {
  const sessions = new Map();
  let nextId = 1;
  const collect = async (session, milliseconds) => {
    try { return await f_collect(session, milliseconds, liteTimer); }
    finally { if (session.finished) sessions.delete(session.id); }
  };
  return {
    async i_execCommand(input) {
      f_input(input, ['cmd', 'workdir', 'yield_time_ms', 'max_output_tokens', 'tty', 'shell', 'login'], ['cmd']);
      if (input.tty) throw new Error('尚不支持 Codex PTY');
      if (input.shell !== undefined || input.login !== undefined) throw new Error('尚不支持指定 shell 或 login 模式');
      if (input.max_output_tokens !== undefined) throw new Error('尚不支持按模型 token 截断输出');
      const wait = input.yield_time_ms ?? 1000;
      if (!Number.isFinite(wait) || wait < 0) throw new TypeError('yield_time_ms 须为非负数');
      const cwd = input.workdir ?? host.cwd;
      if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) throw new TypeError('workdir 须为绝对路径');
      const session = { id: nextId++, stdout: [], stderr: [], output: [], started: liteTimer.Date.now(), finished: false };
      sessions.set(session.id, session);
      session.done = host.invoke('Bash', { command: input.cmd }, async (effective) => {
        f_input(effective, ['command'], ['command']);
        const result = await f_command(effective.command, { cwd, env: host.env }, session, liteChildProcess);
        return { output: session.output.join(''), exit_code: result.code, wall_time_seconds: Math.max(0, (liteTimer.Date.now() - session.started) / 1000) };
      }, { cwd }).then((result) => { session.result = { code: result.exit_code }; }, (error) => { session.error = error; }).finally(() => { session.finished = true; });
      return collect(session, wait);
    },
    async i_writeStdin(input) {
      f_input(input, ['session_id', 'chars', 'yield_time_ms', 'max_output_tokens']);
      if (input.max_output_tokens !== undefined) throw new Error('尚不支持按模型 token 截断输出');
      const session = sessions.get(input.session_id);
      if (!session) throw new Error(`未知执行会话 ${input.session_id}`);
      const wait = input.yield_time_ms ?? 1000;
      if (!Number.isFinite(wait) || wait < 0) throw new TypeError('yield_time_ms 须为非负数');
      if (input.chars !== undefined && typeof input.chars !== 'string') throw new TypeError('chars 须为字符串');
      if (input.chars) {
        if (!session.child || session.finished) throw new Error('执行会话当前不可写');
        if (input.chars === '\u0003') session.child.kill('SIGINT');
        else session.child.stdin.write(input.chars);
      }
      return collect(session, wait);
    },
    async i_applyPatch(patch) {
      if (typeof patch !== 'string') throw new TypeError('Codex apply_patch 接受补丁字符串');
      return host.invoke('apply_patch', { command: patch }, (effective) => {
        f_input(effective, ['command'], ['command']);
        const files = i_applyAgentPatch(effective.command, host.cwd, liteFs);
        return `Success. Updated the following files:\n${files.map((file) => `${file.type === 'add' ? 'A' : file.type === 'delete' ? 'D' : 'M'} ${file.movePath ?? file.filePath}`).join('\n')}\n`;
      }, { aliases: ['Edit', 'Write'] });
    },
  };
}
