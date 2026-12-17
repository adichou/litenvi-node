# litenvi-node User Guide

[中文](./GUIDE.md) | [English](./GUIDE_en.md)

> Aimed at two audiences: engineers who assemble test environments with litenvi-node in business projects, and AI Agents that help write tests.
> The single source of truth for behavior specs is [FEATURE.md](FEATURE.md) plus each module's header comments; this guide only covers "how to use it". Except for the parts marked "requires a real browser", **every demo code block can be copied whole into a file and run directly with `node <file>`** (the repository self-references via `exports`, so in business projects it is equally runnable once installed via npm).
> For usage added in this release (1.2.0), see 3.2 (test reporters and output destinations) and the end of 3.3 (the file change list between two commits); for what changed in each release, see [CHANGELOG.md](CHANGELOG_en.md).

## 1. Installation

What to do: install litenvi-node into your business project. It is a pure ESM package, used as `import … from 'litenvi-node/lite-*.mjs'`. The library is verified on Node.js 22.12.0; other versions have not been verified one by one.

1. Run the following at the project root:

   ```sh
   npm install litenvi-node
   ```

2. You should see: `"litenvi-node"` appear under `dependencies` in `package.json`, and the `node_modules/litenvi-node/` directory exist.
3. Verify that the facade can be loaded:

   ```sh
   node -e "import('litenvi-node/lite-fs.mjs').then(m => console.log(typeof m.default.t_mock))"
   ```

   Seeing `function` means the installation succeeded (`t_mock` is the switch that opens the in-memory world in tests).

## 2. First Use

### 2.1 Understand the Model First

Business code uniformly imports `litenvi-node/lite-*.mjs` (instead of `node:fs`, `node:child_process`, `node:http`, `process`, etc.). **When not mocked, the native implementation is passed through verbatim and production behavior stays unchanged**; in tests, `t_mock()` switches into the in-memory world (in-memory file system, in-memory command dispatch, virtual servers, virtual clock), and `t_unmock()` returns to the real one. Business logic and routes always run the complete production source code — only the environment boundary is switched.

| Facade | Native surface replaced | World after the switch |
|---|---|---|
| `lite-fs` | `node:fs` | Blacklist-based in-memory volume (everything outside `exclude` is in-memory; out-of-bounds writes never reach the real disk) |
| `lite-child_process` | `node:child_process` | In-memory command dispatch (node/npm/git/system commands); no OS subprocess is started |
| `lite-cmd-git` | — (command set) | In-memory Git |
| `lite-cmd-mgr` | — (command kernel) | Command registry and fault injection; no switch |
| `lite-process` | `process` | A fake cwd/argv/env/pid world; `exit()` records the exit intent |
| `lite-os` | `node:os` | Key-wise overrides of path anchors such as homedir/tmpdir and read-only identifiers |
| `lite-http` | `node:http` / `node:https` client | In-memory transport: no outbound network; answers follow the injected rules |
| `lite-server` | `http.createServer` server side | In-memory listen for multiple services (including virtual host/port) |
| `lite-timer` | Timers and `Date` (shadow-injected per module) | Frozen clock; dispatches only when advanced via `t_advanceMs`; `t_pendingCount` queries the pending timer count |
| `lite-browser` | Playwright browser | Shared singleton browser; the page clock is controlled with `page.clock` |

### 2.2 Three Iron Rules (Memorize Before You Start)

1. **The `t_` prefix belongs to test code only**. Test-only interfaces such as `t_mock/t_unmock/t_inject` may appear only in tests and test fixtures; production code must not import, read, or call them.
2. **Every test case restores all mocked facades in `try/finally`**. Facade state is a process-level singleton; missing a restore leaks it into later cases. Start each case by resetting with `t_unmock()` before `t_mock()`, guarding against leftovers from the previous round.
3. **Singletons are shared only when imported through the same specifier**. `'litenvi-node/lite-fs.mjs'` and `'../lite-fs.mjs'` are two different instances; the specifier of a dynamic `import()` must match too.

Method prefix cheat sheet: no prefix = public interface (usable in production and tests alike); `t_` = tests only; `i_` = in-package collaboration only; `f_` = file-private. For each module's interfaces, examples, and behavior boundaries, see [FEATURE.md](FEATURE.md).

### 2.3 Run the First Example: In-Memory File System

What to do: write a minimal script that reads and writes files without touching the real disk.

1. Save the whole block below as `first-step.mjs` in your project.
2. Run `node first-step.mjs`.
3. You should see `内存文件系统示例通过` ("the in-memory file system example passed"), and no `/app` directory should appear on the real disk.

`lite-fs` is blacklist-based: `t_mock({ exclude })` registers the directories that stay on the real disk (business source code, static assets); **every path outside `exclude` lands in the in-memory volume** — out-of-bounds writes from the test world cannot reach the real disk. Error codes match the real fs (ENOENT/EEXIST/EISDIR…).

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';

// Reset first (facade state is a process-level singleton; a previous case may have left leftovers)
liteFs.t_unmock();
// exclude is the blacklist: register the real source directory; every other path lands in the in-memory volume
liteFs.t_mock({ exclude: [path.dirname(fileURLToPath(import.meta.url))] });
try {
  liteFs.mkdirSync('/app/data', { recursive: true });
  liteFs.writeFileSync('/app/data/config.json', JSON.stringify({ env: 'test' }));

  // Business code reads and writes with ordinary fs semantics; error codes match the real fs
  const config = JSON.parse(liteFs.readFileSync('/app/data/config.json', 'utf8'));
  assert.equal(config.env, 'test', '内存卷应原样读回写入内容');
  assert.throws(() => liteFs.readFileSync('/app/missing.txt'), error => error.code === 'ENOENT', '缺失路径应按真实 fs 口径报 ENOENT');

  // Fault injection: simulate a disk write failure; returns a remove function
  const remove = liteFs.t_inject({ op: 'writeFileSync', path: '/app/data/config.json', code: 'EACCES' });
  try {
    assert.throws(() => liteFs.writeFileSync('/app/data/config.json', '{}'), error => error.code === 'EACCES', '注入后写入应按 EACCES 失败');
  } finally {
    remove(); // Must be removed after use so other cases are not affected
  }
  assert.doesNotThrow(() => liteFs.writeFileSync('/app/data/config.json', '{}'), '移除注入后应恢复正常写入');
} finally {
  liteFs.t_unmock(); // Restore: the in-memory volume and injection rules are discarded with the instance
}
console.log('内存文件系统示例通过');
```

## 3. Common Tasks

Each subsection below covers one class of common task; the heading is the task itself. The pattern is always "assemble the in-memory world → execute → assert → restore".

### 3.1 Run a Business Script in the In-Memory World

The typical assembly is "real entry point + in-memory data": the script under test is business source code on the real disk (listed in `exclude`), and the script explicitly imports `lite-fs` to read and write the in-memory volume; after `lite-child_process.t_mock()`, `spawn('node', …)` executes the script in-process through in-memory command dispatch, with stdout, argv, env, and exit codes all following subprocess semantics.

Steps: save the whole block below as `collector-demo.mjs` (the example temporarily generates the script under test, `collector.mjs`, and deletes it when done), then run `node collector-demo.mjs`. You should see: no output at all, exit code 0 (`echo $?` prints `0`), and no leftover `collector.mjs` on the real disk.

```js
import assert from 'node:assert/strict';
import realFs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install } from 'litenvi-node/lite-cmd-node.mjs';

// The real entry script goes on the real disk (this directory, listed in exclude below); business data stays in the in-memory volume
const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'collector.mjs');
realFs.writeFileSync(script, `
  import liteFs from 'litenvi-node/lite-fs.mjs';
  const input = JSON.parse(liteFs.readFileSync('/mock/job/input.json', 'utf8'));
  liteFs.writeFileSync('/mock/job/output.json', JSON.stringify({ doubled: input.value * 2 }));
  console.log('saved');
`);

// Final assembly: exclude registers the real entry directory, everything else lands in the in-memory volume; the spawn boundary switches to in-memory command dispatch
liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] });
liteChildProcess.t_mock();
t_install(); // The node command must be installed explicitly: merely importing the module does not register it
try {
  liteFs.mkdirSync('/mock/job', { recursive: true });
  liteFs.writeFileSync('/mock/job/input.json', '{"value":6}');

  const child = liteChildProcess.spawn('node', [script]);
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  assert.deepEqual(await liteChildProcess.waitForClose(child), { code: 0, signal: null }, '脚本应正常退出');
  assert.equal(stdout, 'saved\n', '入口成功写入后应报告 saved');

  // The script computes for real through lite-fs, and the result lands in the in-memory volume
  assert.deepEqual(JSON.parse(liteFs.readFileSync('/mock/job/output.json', 'utf8')), { doubled: 12 }, '脚本应根据内存输入真实计算');

  // All calls go into one ledger for asserting the execution trail
  const calls = liteChildProcess.t_calls();
  assert.equal(calls.length, 1, 'spawn 调用应入账');
  assert.equal(calls[0].args[0], script, '账本应记录执行的脚本路径');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  realFs.rmSync(script, { force: true });
}
```

In a real project the entry point is your existing business source code — no need to generate it on the fly; just list its directory in `exclude`. Key points:

- The native `fs` is not replaced automatically: to see the in-memory volume, the script must import `lite-fs` explicitly; stdin input for `spawn` can be read synchronously with `liteFs.readFileSync(0, 'utf8')`.
- Node scripts **have only an async execution surface**: `spawnSync('node', <script>)` supports version probing only; always run scripts with `spawn` + `waitForClose`.
- `t_calls()` keeps the ledger of all in-memory command calls; `t_reset()` clears the ledger only.

### 3.2 Run `node --test` in the In-Memory World and Produce Multiple Reports

What to do: run a real test file inside the in-memory world while printing the TAP result to stdout and writing each test case's result into a report file — for example, "the summary on screen, a per-case record in a file". This capability is new in this release (1.2.0); previously, passing reporter arguments failed outright with 「测试运行参数未实现」 ("test run arguments not implemented").

First memorize three rules:

- `--test-reporter` (the reporter) and `--test-reporter-destination` (where its output goes) can each be written multiple times, pairing one-to-one in order of appearance — the i-th reporter's output goes to the i-th destination. When the counts are not equal, the command fails outright and does not run the tests.
- A reporter can be the built-in `tap` or `spec`, or the path to a custom reporter file (`./events.mjs` or an absolute path). Both the test file and the custom reporter must be loaded natively by Node, so **they must be real files on disk**, and their directory must be listed in `exclude`.
- A destination can be `stdout`, `stderr`, or a file path. Where a report file lands is decided by `lite-fs`: a path inside an `exclude` directory is a real disk file; otherwise it is written only into the in-memory volume. The tests run exactly once, and the results are handed to all reporters at the same time.

Steps: save the whole block below as `reporter-demo.mjs` and run `node reporter-demo.mjs`. The example temporarily generates two files, `sample.test.mjs` and `events.mjs`, and deletes them when done.

```js
import assert from 'node:assert/strict';
import realFs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install } from 'litenvi-node/lite-cmd-node.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// The test file under test and the custom reporter must be real disk files (Node loads them natively)
const sample = path.join(here, 'sample.test.mjs');
const reporter = path.join(here, 'events.mjs');
realFs.writeFileSync(sample, `
  import { test } from 'node:test';
  import assert from 'node:assert/strict';
  test('加法', () => { assert.equal(1 + 1, 2); });
`);
// Custom reporter: default-exports an async generator that walks the test events, printing one line per pass / failure
realFs.writeFileSync(reporter, `
  export default async function* (source) {
    for await (const event of source) {
      if (event.type === 'test:pass') yield 'PASS ' + event.data.name + '\\n';
      if (event.type === 'test:fail') yield 'FAIL ' + event.data.name + '\\n';
    }
  }
`);

liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [here] }); // The directory holding the test file and the reporter stays on the real disk
liteChildProcess.t_mock();
t_install(); // The node command must be installed explicitly: merely importing the module does not register it
try {
  liteFs.mkdirSync('/mock/report', { recursive: true }); // The report files land in the in-memory volume

  // Group 1: tap → stdout; group 2: custom reporter → in-memory volume file
  const child = liteChildProcess.spawn('node', [
    '--test',
    '--test-reporter=tap', '--test-reporter-destination=stdout',
    `--test-reporter=${reporter}`, '--test-reporter-destination=/mock/report/events.txt',
    sample,
  ]);
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  const closed = await liteChildProcess.waitForClose(child);

  assert.deepEqual(closed, { code: 0, signal: null }, '测试全部通过应退出 0');
  assert.match(stdout, /^TAP version 13$/m, 'stdout 应收到 TAP 报告');
  assert.match(stdout, /^ok 1 - 加法$/m, 'stdout 应有用例通过行');
  assert.equal(liteFs.readFileSync('/mock/report/events.txt', 'utf8'), 'PASS 加法\n', '内存卷应收到自定义报告器的输出');
  assert.equal(realFs.existsSync('/mock/report/events.txt'), false, '内存卷路径不穿透真实磁盘');

  // Reporter and destination counts differ: no tests run, exit code 1, error text matches real node
  const mismatch = liteChildProcess.spawnSync('node', ['--test', '--test-reporter-destination=stdout', sample], { encoding: 'utf8' });
  assert.equal(mismatch.status, 1, '个数不匹配应以 1 失败');
  assert.match(mismatch.stderr, /'--test-reporter' must match the number of specified '--test-reporter-destination'/, '应报数量不匹配');
  assert.equal(mismatch.stdout, '', '失败时不应输出任何测试结果');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
  realFs.rmSync(sample, { force: true });
  realFs.rmSync(reporter, { force: true });
}
console.log('报告器示例通过');
```

You should see: `报告器示例通过` ("the reporter example passed") printed at the end of stdout. While the script runs, the virtual `node --test` command itself also writes TAP into the host's stdout (starting with `TAP version 13` and containing `ok 1 - 加法` plus the `# tests 1` summary) — this is expected behavior and shows the first reporter group took effect; the second group's result is written to `/mock/report/events.txt` in the in-memory volume, with the content `PASS 加法`.

A few common variations:

- For a human-readable style: swap `tap` for `spec`; the output looks like `✔ 加法`.
- Appending via `npm run` works the same: `npm run <script> -- --test-reporter=tap --test-reporter-destination=stdout`; arguments after `--` are appended verbatim after the script command.
- To land the report file on the real disk: put the destination path under an `exclude` directory.
- Using it together with coverage: add `--experimental-test-coverage`; each built-in reporter emits its own coverage report, and the custom reporter additionally receives coverage events.

Differences from real node: for the three failures — a reporter that cannot be found, a destination file that cannot be opened, and a value position immediately followed by another option — real node exits with 7 or 9, here it is 1; the error text still shows `ERR_MODULE_NOT_FOUND`, `ENOENT`, and the paths. Without reporter arguments, the output is still fixed TAP to stdout.

### 3.3 In-Memory Git and Fault Injection

The Git command set must be installed with an explicit `t_install()` — merely importing the module does not register it, and execution returns `ENOENT`. The calling convention is exactly the same as real Git (public subprocess entry), supporting common subcommands such as init/add/commit/status/show/log/branch/diff.

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import mgr from 'litenvi-node/lite-cmd-mgr.mjs';
import { t_install } from 'litenvi-node/lite-cmd-git.mjs';

liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [path.dirname(fileURLToPath(import.meta.url))] });
liteChildProcess.t_mock();
t_install(); // Git must be installed explicitly: merely importing does not register it, and execution returns ENOENT
try {
  liteFs.mkdirSync('/repo', { recursive: true });
  liteFs.writeFileSync('/repo/README.md', 'hello\n');

  // Execute through the public subprocess entry, matching the real Git calling convention
  const git = (...args) => liteChildProcess.execFileSync('git', args, { cwd: '/repo', encoding: 'utf8' });
  git('init');
  git('add', '.');
  git('-c', 'user.name=Tester', '-c', 'user.email=t@example.com', 'commit', '-m', 'init');
  assert.equal(git('status', '--porcelain'), '', '提交后工作树应干净');
  assert.match(git('show', 'HEAD:README.md'), /^hello$/m, '提交内容应可核验');

  // Fault injection: simulate index.lock contention, matching only the commit subcommand; once hit, it removes itself
  const remove = mgr.command('git').t_inject({ subcommand: 'commit', exit: 128, stderr: 'fatal: Unable to create index.lock', once: true });
  try {
    assert.throws(
      () => git('commit', '-m', 'second'),
      error => error.status === 128 && error.stderr.includes('index.lock'),
      '注入后 commit 应按 128 失败并带 stderr',
    );
  } finally {
    remove();
  }
  // The injection is removed; commits work normally again (create a new change first, otherwise there is nothing to commit)
  liteFs.writeFileSync('/repo/NOTES.md', 'note\n');
  git('add', '.');
  git('-c', 'user.name=Tester', '-c', 'user.email=t@example.com', 'commit', '-m', 'second');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
```

Fault semantics: `exit` must be an integer ≥ 1 ("success-response replacement" is not allowed), or a `wait` Promise gate (once hit, the call hangs and returns the failure response only after being released); `once` is consumed only on a complete match; Git can match by `subcommand`. `t_inject` returns a remove function that must be called once you are done.

**Which files changed between two commits** (fixed in this release, 1.2.0): `git diff --name-only --no-renames <base> <target>` compares the final snapshots of the two commits and prints, line by line, the paths of files that were added, deleted, or changed in content. Previously this command exited successfully but returned an empty list; the result now matches real Git — a file added and then deleted along the way does not count, and uncommitted changes in the staging area or the working tree are not included either. Steps: in the example above, append the block below right after the second commit (before the `finally`); run the script and see one line, `src/fix.js`, printed to stdout.

```js
  const base = git('rev-parse', 'HEAD').trim(); // baseline: the current commit

  // Fix one file while also adding a temp file and committing; then delete the temp file and commit again
  liteFs.mkdirSync('/repo/src', { recursive: true });
  liteFs.writeFileSync('/repo/src/fix.js', 'fix\n');
  liteFs.writeFileSync('/repo/tmp.txt', '临时\n');
  git('add', '.');
  git('-c', 'user.name=Tester', '-c', 'user.email=t@example.com', 'commit', '-m', '修复与临时文件');
  git('rm', 'tmp.txt');
  git('-c', 'user.name=Tester', '-c', 'user.email=t@example.com', 'commit', '-m', '删除临时文件');

  // The net diff is only src/fix.js: tmp.txt exists on neither side, so it is not listed
  const changed = git('diff', '--name-only', '--no-renames', base, 'HEAD');
  assert.equal(changed, 'src/fix.js\n', '两个提交的净差异应只有 src/fix.js');
  console.log(changed.trim());
```

When a commit reference is wrong, the command exits non-zero and stderr names the reference it failed to resolve; an empty result is never mistaken for "no differences". For finer Git usage, see [the lite-cmd-git section of FEATURE.md](FEATURE.md#lite-cmd-git).

### 3.4 Custom Commands

User-level temporary commands land in `/mock/bin` (ordered before system commands in PATH, so they can shadow system commands) and are wiped when the volume resets; the implementation object declares `i_run` (async spawn) / `i_runSync` (spawnSync).

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import mgr from 'litenvi-node/lite-cmd-mgr.mjs';

liteFs.t_unmock();
liteChildProcess.t_unmock();
liteFs.t_mock({ exclude: [path.dirname(fileURLToPath(import.meta.url))] });
liteChildProcess.t_mock();

// User-level temporary command: lands in /mock/bin (ordered before system commands in PATH, so it can shadow system commands); wiped when the volume resets
mgr.t_defineUserCommand('backup', {
  i_runSync(argv, ctx) {
    const target = argv[0];
    const data = liteFs.readFileSync(target);
    liteFs.writeFileSync(`${target}.bak`, data);
    return { status: 0, stdout: `backed up ${target}\n`, stderr: '' };
  },
});
try {
  liteFs.mkdirSync('/app', { recursive: true });
  liteFs.writeFileSync('/app/data.txt', 'payload');
  const result = liteChildProcess.spawnSync('backup', ['/app/data.txt'], { encoding: 'utf8' });
  assert.equal(result.status, 0, '用户命令应成功执行');
  assert.equal(result.stdout, 'backed up /app/data.txt\n', '输出应来自命令实现');
  assert.equal(liteFs.readFileSync('/app/data.txt.bak', 'utf8'), 'payload', '备份应写入内存卷');
} finally {
  liteChildProcess.t_unmock();
  liteFs.t_unmock();
}
```

You can also attach behavior hooks to registered commands: `mgr.command('git').t_onRun(handler)` (`(call, runBuiltin) => result`, pass `null` to remove), wrapping an extra test-side script around the real command implementation.

### 3.5 Virtual HTTP Services and Injection

With `lite-http` (client) plus `lite-server` (server) working together, the process never touches the network. Both facades connect to the package's HTTP transport pipeline automatically; users do not need to import or configure `i-http-transport.mjs`. To simulate an external service, `listen({ host, port, virtual: true })` registers the host and port in memory only, without binding a socket; a service bound to a real loopback port (`listen(0)`) can be visited by a browser, and `liteServer.t_port()` returns the port.

Injection comes in two layers: `liteHttp.t_inject` intercepts at the **transport layer** (the request never reaches the handler); `liteServer.t_inject` acts at the **response stage** (the handler has already run). Match conditions are identical: `url/method/path/query` — when several are given, all must be satisfied.

```js
import assert from 'node:assert/strict';
import liteHttp from 'litenvi-node/lite-http.mjs';
import liteServer from 'litenvi-node/lite-server.mjs';

liteHttp.t_unmock();
liteServer.t_unmock();
liteHttp.t_mock();
liteServer.t_mock();
try {
  // Virtual external service: registers the host and port in memory only, binds no socket, never dials out
  await new Promise(resolve => liteServer.createServer((req, res) => {
    if (req.url.split('?')[0] === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    } else {
      res.writeHead(404);
      res.end('not found');
    }
  }).listen({ host: 'api.example.test', port: 443, virtual: true }, resolve));

  const ask = url => new Promise((resolve, reject) => liteHttp.get(url, res => {
    let body = '';
    res.on('data', chunk => { body += chunk; });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  }).on('error', reject));

  // Transport-layer injection: the request is answered 503 before reaching the handler; once hit, it removes itself
  liteHttp.t_inject({ url: 'https://api.example.test/api/health?full=1', status: 503, once: true });
  const first = await ask('https://api.example.test/api/health?full=1');
  assert.equal(first.status, 503, '命中注入应按 503 应答');

  // The injection is consumed; the second request reaches the real handler and gets the business response
  const second = await ask('https://api.example.test/api/health?full=1');
  assert.deepEqual({ status: second.status, body: second.body }, { status: 200, body: '{"ok":true}' }, '未命中应走真实 handler');

  // An unlistened host is refused with ECONNREFUSED; no real outbound connection happens
  await assert.rejects(ask('https://other.example.test/'), error => error.code === 'ECONNREFUSED', '无服务域名应拒连');
} finally {
  liteServer.t_unmock();
  liteHttp.t_unmock();
}
```

Keep the URL matching semantics firmly in mind: `url` accepts a string or a `URL` object, and the query string is compared **exactly, in full order** — a different parameter order or one extra parameter means no match; use `path` to ignore the query string, and `query` for partial matching. The callback-style `request/get` is compatible with the real `ClientRequest` consumption surface (statusCode/data/end/error events).

### 3.6 Virtual Clock (lite-timer)

Built around "shadow injection per module": test assembly (a `node:module` register hook) injects `import { setTimeout, clearTimeout, setInterval, clearInterval, Date } from 'litenvi-node/lite-timer.mjs'` at the top of the module under test's source, so only the injected module runs on the virtual clock and the host process is unaffected. This example demonstrates the facade itself directly:

```js
import assert from 'node:assert/strict';
// Business modules import these bindings via shadow injection (node:module register hook); this example demonstrates the facade itself
import { setTimeout, Date } from 'litenvi-node/lite-timer.mjs';
import timer from 'litenvi-node/lite-timer.mjs';

timer.t_unmock();
timer.t_mock({ now: '2026-01-01T00:00:00.000Z' }); // Frozen world: timers advance only via t_advanceMs
try {
  assert.equal(Date.now(), Date.parse('2026-01-01T00:00:00.000Z'), 'mock 后 Date 应返回虚拟纪元');

  let fired = 0;
  setTimeout(() => { fired += 1; }, 60_000);
  assert.equal(timer.t_pendingCount(), 1, '登记后挂起计数应为 1');

  // Passing real time does not trigger; the callback dispatches only once advanced far enough
  await timer.t_advanceMs(59_999);
  assert.equal(fired, 0, '未推进到位不得派发');
  await timer.t_advanceMs(1);
  assert.equal(fired, 1, '推进过时限应派发回调');
  assert.equal(timer.t_pendingCount(), 0, '触发后挂起计数应归 0');
  assert.equal(Date.now(), Date.parse('2026-01-01T00:01:00.000Z'), '虚拟时刻应随推进累计');
} finally {
  timer.t_unmock(); // Discard in-flight timers and restore native
}
```

For scenarios where the code under test first does real work and then parks on a virtual timer, use `t_pendingCount()` as the advance signal: it read-only returns the number of currently pending timers (`0` when not mocked; a fired or cleared `setTimeout` decrements it, a fired `setInterval` stays and only clearing decrements it), without advancing the clock or firing callbacks. Advance with `t_advanceMs` once the count is above zero instead of blind-stepping a fixed number of ticks.

Not covered (do not rely on it): `process.hrtime`, `performance`, `queueMicrotask`, and real I/O arrival times do not go through this facade; `setInterval` likewise advances only via `t_advanceMs`.

### 3.7 Process Environment and os Anchors

`lite-process` governs cwd/argv/env/pid/exit, and `lite-os` governs path anchors such as homedir/tmpdir — stacking the two lets "`<home>/.…` config paths" fall into the test world as a whole. Note that `chdir/exit/kill` delegate to os command implementations, so the user must import `lite-cmd-os`.

```js
import assert from 'node:assert/strict';
import { liteProcess } from 'litenvi-node/lite-process.mjs';
import { ProcessExitError } from 'litenvi-node/lite-process-exit-error.mjs';
import 'litenvi-node/lite-cmd-os.mjs'; // chdir/exit/kill delegate to os command implementations; the user must import it
import { t_install as installOsCommands } from 'litenvi-node/lite-cmd-os.mjs';
import liteOs from 'litenvi-node/lite-os.mjs';

installOsCommands(); // Commands such as exit must be installed explicitly: merely importing the module does not register them
liteProcess.t_unmock();
liteOs.t_unmock();
liteOs.t_mock({ homedir: '/home/alice' });
liteProcess.t_mock({ cwd: '/app', env: { APP_MODE: 'test' }, pid: 4242 });
try {
  assert.equal(liteProcess.cwd(), '/app', 'cwd 应来自假世界');
  assert.equal(liteProcess.env.APP_MODE, 'test', 'env 应来自假世界');
  assert.equal(liteProcess.pid, 4242, 'pid 应为装配值');
  // The home directory anchor falls into the test world together with lite-os: `<home>/.…` paths become predictable as a whole
  assert.equal(`${liteOs.homedir()}/.myapp`, '/home/alice/.myapp', 'homedir 锚点应落入装配的世界');

  // exit() does not end the host process: the exit intent is recorded and thrown, and the caller wraps up
  assert.throws(() => liteProcess.exit(3), ProcessExitError, '假世界 exit 应抛 ProcessExitError');
  assert.deepEqual(liteProcess.t_exitCodes(), [3], '退出意图应记录在案');
} finally {
  liteProcess.t_unmock();
  liteOs.t_unmock();
}
```

### 3.8 ESLint Rule and Config Testing

A single in-house rule is validated against valid and violating code with the official ESLint `RuleTester`; a config factory passes the actually produced config to `Linter.verify()` or `ESLint.lintText()` and checks whether file scoping, options, and rules really take effect. The text under check can be passed directly as a string — no need to create config fixtures or mock commands.

The example below uses the ESLint dev dependency already present in the repository and checks strings directly:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { Linter } from 'eslint';

const linter = new Linter();
const config = [{ rules: { 'no-debugger': 'error' } }];
const filename = path.resolve('scripts/example.mjs');
const messages = linter.verify('debugger;\n', config, { filename });
assert.equal(messages.length, 1, '违规样例应产生一条诊断');
assert.equal(messages[0].ruleId, 'no-debugger', '应执行真实 ESLint 规则');
assert.deepEqual(linter.verify('console.log(1);\n', config, { filename }), [], '合法样例应放行');
```

When a rule needs to read project files, assemble the data with lite-fs and reset after the test finishes. Config file loading and CLI exit codes are verified with a small set of real integration tests; the project's `npm run lint` still runs the real ESLint directly.

### 3.9 Complete Test Case Template

Put the assembly discipline above into `node:test`: a scenario comment, Chinese assertion messages, a reset at the start, and a `try/finally` wrap-up. The entry under test, `report.mjs`, is real business source code.

Steps: save the two code blocks as `report.mjs` and `report.test.mjs` respectively, then run `node --test report.test.mjs`. You should see `ok 1 - 报告器：读取内存任务并输出汇总` ("reporter: reads the in-memory task list and prints a summary").

```js
// report.mjs —— business source example: reads the task list via lite-fs and prints a summary
import liteFs from 'litenvi-node/lite-fs.mjs';

try {
  const tasks = JSON.parse(liteFs.readFileSync('/mock/task/list.json', 'utf8'));
  console.log(`done ${tasks.filter(task => task.done).length}/${tasks.length}`);
} catch (error) {
  if (error.code === 'EACCES') {
    console.error('cannot read task list');
    process.exitCode = 3;
  } else {
    throw error;
  }
}
```

```js
// report.test.mjs —— run with node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';
import liteChildProcess from 'litenvi-node/lite-child_process.mjs';
import { t_install } from 'litenvi-node/lite-cmd-node.mjs';

// The entry under test is real business source code (this directory) and must be registered in exclude
const report = fileURLToPath(new URL('./report.mjs', import.meta.url));

/** 场景：报告器从内存卷读取任务列表，输出完成数汇总。 */
test('报告器：读取内存任务并输出汇总', async () => {
  liteFs.t_unmock();
  liteChildProcess.t_unmock();
  liteFs.t_mock({ exclude: [new URL('.', import.meta.url).pathname] });
  liteChildProcess.t_mock();
  t_install(); // The node command must be installed explicitly: merely importing the module does not register it
  let remove;
  try {
    // Input: seed the business data into the in-memory volume
    liteFs.mkdirSync('/mock/task', { recursive: true });
    liteFs.writeFileSync('/mock/task/list.json', JSON.stringify([
      { title: 'a', done: true },
      { title: 'b', done: false },
    ]));

    // Node scripts have only an async execution surface: spawn + waitForClose collects output and exit code
    const run = async () => {
      const child = liteChildProcess.spawn('node', [report], { cwd: '/mock/task' });
      let stdout = '', stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      const { code } = await liteChildProcess.waitForClose(child);
      return { code, stdout, stderr };
    };

    // Inject a read-failure fault to verify the business fallback path
    remove = liteFs.t_inject({ op: 'readFileSync', path: '/mock/task/list.json', code: 'EACCES' });
    const damaged = await run();
    remove();
    remove = undefined;
    // Expectation 1: a read failure exits 3 per the business convention, never faking success
    assert.equal(damaged.code, 3, '读失败应按业务约定退出 3');
    assert.equal(damaged.stderr, 'cannot read task list\n', '应向 stderr 报告业务诊断');

    // Expectation 2: after removing the injection, the same entry computes for real and prints the summary
    const good = await run();
    assert.equal(good.code, 0, '正常路径应成功退出');
    assert.equal(good.stdout, 'done 1/2\n', '汇总应来自真实计算');
  } finally {
    remove?.();
    liteChildProcess.t_unmock();
    liteFs.t_unmock();
  }
});
```

### 3.10 The Browser Surface (Requires a Real Browser — Example Exception)

`lite-browser` uses the Playwright browser API directly (shared singleton, headless by default). The example in this section needs a real browser to run; it is the only exception to the "example blocks are executable" convention:

```js
import browser from 'litenvi-node/lite-browser.mjs';

await browser.open(); // Start or reuse the shared browser; { headless: false } for explicit headed mode
try {
  await browser.page().goto('http://127.0.0.1:8888/'); // Pair with a loopback port from lite-server.t_port()
} finally {
  await browser.close();
}
```

Page code uses native timers. Before the page's timers start, a browser test calls `await page.clock.install()`, then advances the page clock with `await page.clock.runFor(ms)`.

## 4. Notes for Agents

Agents writing tests for business projects should build their bearings in the following order — do not guess APIs from intuition:

1. **Read the specs**: the target module's header comment (behavior spec) → the corresponding section of [FEATURE.md](FEATURE.md) → existing cases in `scripts/tests/` (writing exemplars).
2. **Black-box discipline**: go through public interfaces and `t_` interfaces only. Configure behavior with `mgr.command(...).t_onRun/t_inject`, inspect the execution trail with `t_calls()`, and never detour into the `i_` internal collaboration surface.
3. **Scope discipline**: code you can maintain explicitly uses lite components; third-party dependencies you cannot control are invoked through the consuming project's own proxies — do not move business-specific proxies or fake responses into litenvi-node.
4. **Example block discipline**: js example blocks are written to a genuinely executable standard — inside the block use only the `'litenvi-node/…'` package self-reference specifier, with restore built in (try/finally + `t_unmock`); examples needing a real browser/external service are explicitly marked as exceptions.
5. When **modifying this repository itself** (lite-* source, command sets, `scripts/tests/` cases, FEATURE.md specs), switch to the **`litenvi-node-dev`** skill; for assembling test environments in business projects, see the **`litenvi-node-use`** skill.

## 5. Common Pitfalls at a Glance

- **`node --test` with reporter arguments reports 「测试运行参数未实现」 ("test run arguments not implemented")** → you are on a version older than 1.2.0; after upgrading, both arguments can repeat and pair one-to-one in order.
- **The numbers of reporters and destinations are not equal** → the command fails with 1 and does not run the tests; every `--test-reporter` needs a matching `--test-reporter-destination`.
- **Custom reporter fails to load (`ERR_MODULE_NOT_FOUND`)** → the reporter and the test file must be real files on disk, and relative paths need the leading `./`; files that exist only in the in-memory volume are not loaded.
- **The report file does not show up on the real disk** → the destination path is not inside an `exclude` directory, so it was written only into the in-memory volume — read it with `lite-fs`; to land it on the real disk, put the path inside an `exclude` directory.
- **`git diff --name-only` between two commits returns empty** → you are on a version older than 1.2.0; also, it only compares the snapshots of the two commits — for uncommitted changes use `git diff --name-only` without the two commit arguments.
- **Forgot Git's `t_install()`** → execution returns `ENOENT`.
- **`liteFs.t_mock()` called without `exclude`** → it errors immediately: a non-empty blacklist must be declared (the system itself stays on the real fs).
- **`spawnSync('node', <script>)`** → fails explicitly: node scripts have only an async execution surface; use `spawn` + `waitForClose`.
- **Missed the `try/finally` restore** → facade singleton state leaks into later cases; start with `t_unmock()` to reset.
- **Fault with `exit: 0`** → rejected by validation: `exit` must be ≥ 1; for "release after hit, then fail", use a `wait` gate.
- **URL injection with a query string** → exact full-order matching; a change in parameter order or count means no hit; switch to `path` / `query` for looser matching.
- **`exec` shell syntax** → the in-memory `/bin/sh -c` supports only quoting, `;`/`&&`/`||`, pipes, redirection, and local `cd`; command substitution, globs, and loops report errors explicitly.
- **`lite-timer` shadow scope** → only injected modules run on the virtual clock; `process.hrtime`, `performance`, and real I/O times bypass the facade.
- **Browser gate control written on the Node side** → it cannot reach the page; the control code must run on the in-page module instance of the same URL.
- **npm run sync surface** → commands implemented as async-only fail with 127; pre/post hooks, the `npm test` alias, and similar cases report errors explicitly rather than being silently skipped.

## 6. Further Reading

- [README.md](README_en.md): overview and module map.
- [CHANGELOG.md](CHANGELOG_en.md): what changed in each release.
- [FEATURES.md](FEATURES_en.md): a capability-organized overview of features.
- [FEATURE.md](FEATURE.md): each facade's interfaces, usage, executable examples, and behavior boundaries (including honest declarations of uncovered areas).
- [AGENTS.md](AGENTS_en.md): this repository's module map, method isolation contract, and development workflow.
- `skills/litenvi-node-use/` and `skills/litenvi-node-dev/`: Agent guides for the usage side / development side.
