// lite-ai-agent 用例的钩子样本（真实磁盘——虚拟 node 只能加载真实文件；内存世界与真实子进程共用
// 同一份脚本）。读宿主载荷，把执行痕迹追加到 argv[3] 指定的 trace 文件（未给出则不记录）；退出码由
// tool_input 决定：deny 等于本钩子名（argv[2]）→ 2（stderr 给原因）、crash 等于本钩子名 → 1、其余 → 0。
import path from 'node:path';
import liteFs from 'litenvi-node/lite-fs.mjs';

const payload = JSON.parse(liteFs.readFileSync(0, 'utf8'));
const name = process.argv[2] ?? 'guard';
const traceFile = process.argv[3];
if (traceFile) {
  liteFs.mkdirSync(path.dirname(traceFile), { recursive: true });
  liteFs.appendFileSync(traceFile, JSON.stringify({
    name,
    event: payload.hook_event_name,
    tool: payload.tool_name,
    payloadCwd: payload.cwd,
    input: payload.tool_input,
    response: payload.tool_response,
    error: payload.error,
    processCwd: process.cwd(),
    pluginRoot: process.env.PLUGIN_ROOT ?? null,
    zcodeRoot: process.env.ZCODE_PLUGIN_ROOT ?? null,
    mark: process.env.HOOK_MARK ?? null,
  }) + '\n');
}
if (payload.tool_input?.deny === name || process.env.HOOK_DENY === name) {
  process.stderr.write(`blocked by ${name}\n`);
  process.exit(2);
}
if (payload.tool_input?.crash === name || process.env.HOOK_CRASH === name) {
  process.stderr.write(`crashed in ${name}\n`);
  process.exit(1);
}

if (process.env.HOOK_OUTPUT) process.stdout.write(process.env.HOOK_OUTPUT);
