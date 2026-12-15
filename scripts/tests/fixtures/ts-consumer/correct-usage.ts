// REQ-20261215-002 正确用法消费方样例：TypeScript 项目按包名子路径导入全部对外导出的
// lite-* 门面，以声明类型正常使用公共接口与 t_ 测试接口。本样例只做类型层面的使用，
// 经 tsc --noEmit 类型检查（node16 / nodenext / bundler 三种 moduleResolution），不实际执行。
import liteAiAgent, { initAdapter } from 'litenvi-node/lite-ai-agent.mjs';
import liteBrowser, { t_close, t_context, t_open, t_page } from 'litenvi-node/lite-browser.mjs';
import liteBrowserClipboard, { readText, t_calls, t_mock as mockClipboard, t_pendingWrites, t_releaseWrites, t_reset, t_unmock as unmockClipboard, writeText } from 'litenvi-node/lite-browser-clipboard.mjs';
import liteBrowserEvents, { t_calls as browserEventCalls, t_reset as resetBrowserEvents, t_unwatch, t_watch } from 'litenvi-node/lite-browser-events.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import mgr from 'litenvi-node/lite-cmd-mgr.mjs';
import { t_install as installGitCommands } from 'litenvi-node/lite-cmd-git.mjs';
import { t_commands as nodeCommands, t_install as installNodeCommands } from 'litenvi-node/lite-cmd-node.mjs';
import { t_commands as osCommands, t_install as installOsCommands } from 'litenvi-node/lite-cmd-os.mjs';
import liteFs, { t_releaseStdin, t_stageStdin } from 'litenvi-node/lite-fs.mjs';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteOs from 'litenvi-node/lite-os.mjs';
import { liteProcess } from 'litenvi-node/lite-process.mjs';
import { ProcessExitError } from 'litenvi-node/lite-process-exit-error.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';
import liteTimer, { Date as liteDate, clearInterval as liteClearInterval, clearTimeout as liteClearTimeout, setInterval as liteSetInterval, setTimeout as liteSetTimeout, now, t_advanceMs, t_mock as mockTimer, t_unmock as unmockTimer } from 'litenvi-node/lite-timer.mjs';

// 声明不得用宽泛 any 糊弄：T 为 any 时 IsNotAny<T> 为 true，下行的 false 数组将无法通过赋值检查
type IsNotAny<T> = 0 extends (1 & T) ? true : false;
const notAny: [IsNotAny<typeof liteFs>, IsNotAny<typeof liteTimer>, IsNotAny<typeof ProcessExitError>, IsNotAny<typeof liteSetTimeout>, IsNotAny<typeof now>, IsNotAny<typeof mgr>] = [false, false, false, false, false, false];

// 全部门面的最小真实用法（类型检查期间不会执行）：
const previous: string = liteFs.readFileSync('/tmp/litenvi-sample.txt', 'utf8');
liteFs.writeFileSync('/tmp/litenvi-sample.txt', `${previous}\n`);
const home: string = liteOs.homedir();
const cwd: string = liteProcess.cwd();
const current: number = now();
const handle = liteSetTimeout(() => { notAny[0]; }, 10);
liteClearTimeout(handle);
liteClearInterval(liteSetInterval(() => { notAny[1]; }, 20));
const exitIntent = new ProcessExitError(3);
const cd = mgr.command('cd');
if (cd !== undefined) { void cd; }
const server = liteServer.createServer(() => { notAny[2]; });
const client = liteHttp.request('http://127.0.0.1:1/litenvi-sample');
const packed = liteChildProcess.execFileSync('echo', ['litenvi']);
void [home, cwd, current, exitIntent.exitCode, server, client, packed];
void [liteAiAgent, liteBrowser, liteBrowserClipboard, liteBrowserEvents, liteDate, nodeCommands, osCommands, t_open, t_page, t_context, t_close, writeText, readText, t_calls, t_reset, t_pendingWrites, t_releaseWrites, mockClipboard, unmockClipboard, t_watch, t_unwatch, browserEventCalls, resetBrowserEvents, t_stageStdin, t_releaseStdin, mockTimer, unmockTimer, t_advanceMs, installNodeCommands, installOsCommands, installGitCommands, initAdapter, liteFs.t_inject, liteFs.markPersistent, liteFs.t_isPassthrough('/tmp/x'), liteHttp.t_mock, liteHttp.t_unmock, liteHttp.t_inject, liteServer.t_mock, liteServer.t_unmock, liteServer.t_inject, liteServer.t_port, liteServer.t_requests, liteServer.t_resetRequests, liteChildProcess.t_calls, liteChildProcess.t_reset, mgr.t_defineUserCommand, mgr.t_defined];
