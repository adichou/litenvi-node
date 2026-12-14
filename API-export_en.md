# API Reference — JS Interfaces

[中文](./API-export.md) | [English](./API-export_en.md)

This document lists the members exposed by every JS entry point of litenvi-node 1.2.0: who can call them and what they do. For full usage, examples, and behavior boundaries of each interface, see the corresponding sections in [FEATURE.md](FEATURE.md); for getting-started steps, see [GUIDE.md](GUIDE_en.md).

This document only covers two kinds of members: **public** (no prefix, usable from both production code and tests) and **test-only** (`t_` prefix, may only appear in tests and test fixtures). Members with the `i_` (in-package collaboration only) or `f_` (file-private) prefixes are not covered here, and you should not use them in application code either.

## Entry List

`package.json` configures its exports with a wildcard key: `"./lite-*.mjs"` → `"./scripts/lite-*.mjs"`, with no `main`. That means every `lite-*.mjs` under `scripts/` is an independent entry point, imported as `import liteFs from 'litenvi-node/lite-fs.mjs'` — 16 in total.

| Import path | Export shape | Summary |
|---|---|---|
| `litenvi-node/lite-fs.mjs` | Default export + 2 named exports | `node:fs` facade with an in-memory file system |
| `litenvi-node/lite-os.mjs` | Default export | `node:os` facade with per-key overrides of path anchors |
| `litenvi-node/lite-process.mjs` | Named export `liteProcess` | `process` facade with fake cwd / argv / env / pid |
| `litenvi-node/lite-process-exit-error.mjs` | Named export `ProcessExitError` | The public exit exception type |
| `litenvi-node/lite-child_process.mjs` | Default export | `node:child_process` facade with in-memory command dispatch |
| `litenvi-node/lite-cmd-mgr.mjs` | Default export | Command kernel: registry, behavior hooks, and fault injection |
| `litenvi-node/lite-cmd-node.mjs` | Named exports `t_install` / `t_commands` | node / npm command set |
| `litenvi-node/lite-cmd-os.mjs` | Named exports `t_install` / `t_commands` | OS command set |
| `litenvi-node/lite-cmd-git.mjs` | Named export `t_install` | Git command set |
| `litenvi-node/lite-http.mjs` | Default export | `node:http` / `node:https` client facade |
| `litenvi-node/lite-server.mjs` | Default export | `http.createServer` facade |
| `litenvi-node/lite-timer.mjs` | Default export + 9 named exports | Timers and `Date` with a virtual clock |
| `litenvi-node/lite-browser.mjs` | Default export | Shared Playwright browser (all members test-only) |
| `litenvi-node/lite-browser-timer.mjs` | Default export + 7 named exports | Page timeout-signal and interval facade |
| `litenvi-node/lite-browser-clipboard.mjs` | Default export + 8 named exports | Page clipboard facade |
| `litenvi-node/lite-browser-events.mjs` | Default export + 4 named exports | Page event observation |
| `litenvi-node/lite-ai-agent.mjs` | Default export + named export `initAdapter` | AI agent host tools |

## Members per Entry

A ✅ in the "Public" column means the member is available to production code; a ✅ in the "Test-only" column means it may only be used in tests.

### lite-fs.mjs

The default export is a facade over `node:fs`: when not mocked it passes through every native member; after `t_mock()` it routes by path to either the in-memory implementation or the real fs.

| Member | Public | Test-only | Description |
|---|---|---|---|
| Same-named native `fs` members | ✅ | | The full native surface, such as `readFileSync`, `writeFileSync`, `promises` |
| `isMocked()` | ✅ | | Whether the in-memory world is currently active |
| `markPersistent(dir)` | ✅ | | Registers a persistent root that survives volume resets; mostly used internally by the library |
| `t_mock({ exclude })` | | ✅ | Enters the in-memory world; `exclude` is the list of directories left on the real disk and must be non-empty |
| `t_unmock()` | | ✅ | Returns to the real fs; the in-memory volume and injection rules are discarded together |
| `t_inject({ op?, path?, code?, error?, wait? })` | | ✅ | Injects errors into in-memory operations or suspends async reads/writes; returns a removal function |
| `t_isPassthrough(path)` | | ✅ | Queries whether a path lies in the real passthrough domain |
| `t_stageStdin(data)` (named export) | | ✅ | Arms staged input for fd 0 |
| `t_releaseStdin()` (named export) | | ✅ | Resets fd 0 staging |

### lite-os.mjs

| Member | Public | Test-only | Description |
|---|---|---|---|
| `homedir()`, `tmpdir()`, `platform()`, `arch()`, `hostname()`, `EOL` | ✅ | | Same names as `node:os`; keys without an override match the local machine |
| `isMocked()` | ✅ | | Whether any override is in place |
| `t_mock({ homedir?, tmpdir?, platform?, arch?, hostname? })` | | ✅ | Overrides per key; repeated calls merge by key |
| `t_unmock()` | | ✅ | Removes all overrides |

### lite-process.mjs

Named export `liteProcess`; there is no default export.

| Member | Public | Test-only | Description |
|---|---|---|---|
| `cwd()`, `chdir(dir)` | ✅ | | The current directory and switching it |
| `argv`, `env`, `pid` | ✅ | | Process identity (properties) |
| `platform`, `version` | ✅ | | Read-only identifiers matching the local machine |
| `execPath` | ✅ | | In the fake world, the implementation path of the node command; in the real world it passes through |
| `exit(code)`, `kill(pid, signal?)` | ✅ | | Exit intent and signal delivery; in the fake world `exit` throws `ProcessExitError` |
| `t_mock({ cwd, argv?, env?, pid? })` | | ✅ | Enters the fake world; `cwd` is required |
| `t_unmock()` | | ✅ | Returns to real passthrough |
| `t_exitCodes()` | | ✅ | Reads the recorded exit intents |

### lite-process-exit-error.mjs

Named-export class `ProcessExitError` (extends `Error`); there is no default export. Thrown when `liteProcess.exit(code)` is called in the fake world, with the exit code recorded.

### lite-child_process.mjs

| Member | Public | Test-only | Description |
|---|---|---|---|
| `spawn(...)`, `spawnSync(...)` | ✅ | | Async / sync execution of in-memory commands |
| `exec(...)`, `execSync(...)` | ✅ | | Runs a command string through the in-memory `/bin/sh -c` |
| `execFile(...)`, `execFileSync(...)` | ✅ | | Executes with literal arguments, without going through a shell |
| `waitForClose(child)` | ✅ | | Waits for the child process to close and returns the final state `{ code, signal }` |
| `t_mock({ timers? })` | | ✅ | Switches to in-memory command dispatch |
| `t_unmock()` | | ✅ | Returns to native execution |
| `t_calls()` | | ✅ | Call ledger; each entry is `{ command, args, options }` |
| `t_reset()` | | ✅ | Clears the ledger only |

### lite-cmd-mgr.mjs

| Member | Public | Test-only | Description |
|---|---|---|---|
| `command(nameOrPath)` | ✅ | | Returns a command handle, or `null` if not registered |
| Command handle `.path`, `.execPath` | ✅ | | The command's registered path and executable path |
| Command handle `.t_onRun(handler)` | | ✅ | Behavior hook that intercepts both sync and async execution; pass `null` to remove |
| Command handle `.t_inject(fault)` | | ✅ | Fault or checkpoint injection; returns a removal function |
| Command handle `.t_impl()` | | ✅ | Returns the command implementation object, for test cases to inspect |
| `t_defineUserCommand(name, impl)` | | ✅ | Registers a user-level temporary command |
| `t_defined()` | | ✅ | Full path list of defined commands |

### lite-cmd-node.mjs / lite-cmd-os.mjs

Both modules export the same members and neither has a default export. The command sets do not take effect on import; you must call `t_install()`.

| Named export | Public | Test-only | Description |
|---|---|---|---|
| `t_install()` | | ✅ | Installs the command set explicitly; repeated calls are idempotent |
| `t_commands()` | | ✅ | The command registry itself, for test cases to inspect |

### lite-cmd-git.mjs

| Named export | Public | Test-only | Description |
|---|---|---|---|
| `t_install()` | | ✅ | Installs the Git commands explicitly; executing without installing returns `ENOENT` |

### lite-http.mjs

| Member | Public | Test-only | Description |
|---|---|---|---|
| `request(...)`, `get(...)` | ✅ | | Counterparts of `http.request` / `http.get` |
| `httpsRequest(...)`, `httpsGet(...)` | ✅ | | Counterparts of `https.request` / `https.get` |
| `isMocked()` | ✅ | | Whether the in-memory transport is active |
| `t_mock()` | | ✅ | Sets up the in-memory http implementation |
| `t_unmock()` | | ✅ | Returns to the real implementation; injection rules are discarded together |
| `t_inject({ url?, method?, path?, query?, status?, wait?, once?, … })` | | ✅ | Transport-level fault injection; requests never reach the server; returns a removal function |

### lite-server.mjs

| Member | Public | Test-only | Description |
|---|---|---|---|
| `createServer(handler)` | ✅ | | Passes through `http.createServer` when not mocked; registers an in-memory server when mocked |
| `isMocked()` | ✅ | | Whether the in-memory server is active |
| `t_mock()` | | ✅ | Switches to the in-memory implementation |
| `t_unmock()` | | ✅ | Returns to the real `createServer` |
| `t_port()` | | ✅ | Port of the first listening loopback server, or `null` if none |
| `t_inject(fault)` | | ✅ | Response-phase fault injection; returns a removal function |
| `t_requests()` | | ✅ | Snapshot of the request observation ledger |
| `t_resetRequests()` | | ✅ | Clears the ledger |

### lite-timer.mjs

The default export includes every member in the table below; `setTimeout`, `clearTimeout`, `setInterval`, `clearInterval`, `Date`, `t_mock`, `t_unmock`, `t_advanceMs`, and `now` are also available as same-named named exports, so they can be imported by name when injected into the module under test.

| Member | Public | Test-only | Description |
|---|---|---|---|
| `setTimeout`, `clearTimeout`, `setInterval`, `clearInterval` | ✅ | | Forward to the native implementations unchanged when not mocked |
| `Date` | ✅ | | `now()`, `new Date()`, and `Date()` follow the virtual clock; other static methods pass through to native |
| `now()` | ✅ | | The current instant (virtual or real) |
| `t_mock({ now? })` | | ✅ | Enters the virtual clock; `now` is the starting instant |
| `t_advanceMs(ms)` | | ✅ | Advances the clock and fires due timers |
| `t_unmock()` | | ✅ | Discards in-flight timers and restores native behavior |

### lite-browser.mjs

All members of the default export are test-only and require a real browser (Playwright).

| Member | Test-only | Description |
|---|---|---|
| `t_open({ locale, permissions, headless })` | ✅ | Starts or reuses the shared browser; headless by default |
| `t_page()` | ✅ | The shared page |
| `t_context()` | ✅ | The shared browser context |
| `t_close()` | ✅ | Shuts down and clears the singleton |
| `t_clipboard` | ✅ | Page clipboard driver |
| `t_events` | ✅ | Page event observation driver |
| `t_timer` | ✅ | Page timer facade driver |

### lite-browser-timer.mjs

The default export includes every member in the table below, and all of them also have same-named named exports. Page code imports and uses them explicitly; the control side must run against the same module instance inside the page.

| Member | Public | Test-only | Description |
|---|---|---|---|
| `AbortSignal` | ✅ | | Timeout-signal facade that keeps the native prototype and its other static methods |
| `setInterval`, `clearInterval` | ✅ | | Interval proxies |
| `t_mock()` | | ✅ | Suspends timeout signals and intervals |
| `t_fireSingalTimeout()` | | ✅ | Fires the currently suspended batch of signals with the native `TimeoutError` |
| `t_tickIntervals()` | | ✅ | Advances all intervals by one tick and waits for the callbacks to finish |
| `t_unmock()` | | ✅ | Cleans up suspended signals with `AbortError` and restores default behavior |

### lite-browser-clipboard.mjs

The default export includes every member in the table below, and all of them also have same-named named exports.

| Member | Public | Test-only | Description |
|---|---|---|---|
| `writeText(text)`, `readText()` | ✅ | | Used by production page code; passes through `navigator.clipboard` by default |
| `t_mock({ text?, writeError?, readError?, writeWait? })` | | ✅ | Switches to the in-memory clipboard; a repeated call starts a brand-new clipboard |
| `t_unmock()` | | ✅ | Returns to passthrough; pending writes end with `AbortError` |
| `t_calls()` | | ✅ | Call ledger; each entry is `{ method, text }` |
| `t_reset()` | | ✅ | Clears the ledger and the content |
| `t_pendingWrites()` | | ✅ | Number of currently pending writes |
| `t_releaseWrites()` | | ✅ | Releases pending writes and opens the gate; returns the count |

### lite-browser-events.mjs

The default export includes every member in the table below, and all of them also have same-named named exports.

| Member | Test-only | Description |
|---|---|---|
| `t_watch(types)` | ✅ | Starts observing a set of event types |
| `t_unwatch()` | ✅ | Stops observing and clears the ledger |
| `t_calls()` | ✅ | Ledger; each entry is `{ type, defaultPrevented }` |
| `t_reset()` | ✅ | Clears the ledger only |

### lite-ai-agent.mjs

The only entry is `initAdapter` (both a named export and the sole member of the default export).

| Member | Public | Test-only | Description |
|---|---|---|---|
| `initAdapter({ protocol, hooks?, pluginRoot?, cwd?, env? })` | ✅ | | Creates an independent host instance; `protocol` is `'zcode'` (default) or `'codex'` |

The tools available on the instance are:

| protocol | Tool | Purpose |
|---|---|---|
| `codex` | `exec_command({ cmd, workdir?, yield_time_ms? })` | Runs a command |
| `codex` | `write_stdin({ session_id, chars?, yield_time_ms? })` | Writes input to a session or polls its output |
| `codex` | `apply_patch(patchText)` | Applies a patch |
| `zcode` | `Bash({ command, timeout?, description? })` | Runs a command |
| `zcode` | `Read({ file_path, offset?, limit? })` | Reads a text file |
| `zcode` | `Write({ file_path, content })` | Creates or overwrites a file |
| `zcode` | `Edit({ file_path, old_string, new_string, replace_all? })` | Exact text replacement |
| `zcode` | `apply_patch({ patch_text })` | Applies a patch |
