# litenvi-node

[中文](./README.md) | [English](./README_en.md)

Assemble Node and browser test environments with `lite-*` facades. By default they pass through to the native implementations; after an explicit `t_mock()`, they switch to an in-memory file system, command execution, Git, HTTP, or a controllable clock. Business logic and routes still run the complete production source code.

The old `environment.mjs`, VM/native worker assembly, snapshot, and legacy browser adapter entry points have been retired. Callers use the lite facades directly.

## What's New in This Release (1.2.0)

- **`node --test` in the in-memory world now supports reporters and output destinations**: `--test-reporter` and `--test-reporter-destination` now take effect, so you can send TAP to standard output while writing a custom reporter's results to a file — with the tests executed only once.
- **In-memory Git's `git diff --name-only --no-renames <baseline> <target>` now correctly lists the file differences between two commits**: previously it exited successfully but returned an empty list.

See [CHANGELOG.md](CHANGELOG_en.md) for full details and [GUIDE.md](GUIDE_en.md) to get started.

## Installation

```sh
npm install litenvi-node
```

A pure ESM package, imported via `litenvi-node/lite-*.mjs` subpath specifiers.

## TypeScript

TypeScript projects can import by package subpaths directly, with no need to hand-write `declare module` shims: every exported `lite-*.mjs` facade ships with a same-named hand-written declaration file, and importing under `moduleResolution` `node16` / `nodenext` / `bundler` gives you full types for the default export, named exports (including `t_` test interfaces). The `typescript` in this repository's `devDependencies` is only this repository's own type-checking tool; consumers do not need to depend on it. See ["Using litenvi-node from TypeScript"](FEATURES_en.md#using-litenvi-node-from-typescript) in FEATURES.

## Core Model

- **Passthrough by default**: when not mocked, the native implementation is passed through verbatim and production behavior is unchanged. Business code imports `litenvi-node/lite-*.mjs` uniformly (instead of `node:fs`, `node:child_process`, `node:http`, `process`, etc.).
- **Test switch**: `t_mock()` turns on the in-memory world, `t_unmock()` returns to the real one. Only the environment boundary is switched; business logic and routes always run the complete production source code.
- **Module-level singleton**: within the same process, imports through the same specifier (including dynamic `import()`) share a single instance; every test case must restore all mocked facades in `try/finally`.
- **Method isolation**: `t_` is available to test code only and must never be called by production code; `i_` is for in-package collaboration only; `f_` is file-private; unprefixed names are the public API.

## Module Map

| Module | Native surface replaced | Description | Usage & examples |
|---|---|---|---|
| `lite-fs.mjs` | `node:fs` | Blacklist-based in-memory volume: everything outside `exclude` lands in memory; out-of-scope writes never touch the real disk | [lite-fs](FEATURE.md#lite-fs) |
| `lite-os.mjs` | `node:os` | Key-wise overrides for path anchors such as `homedir/tmpdir` and read-only identifiers | [lite-os](FEATURE.md#lite-os) |
| `lite-process.mjs` | `process` | A fake world of `cwd/argv/env/pid`; `exit()` records the exit intent | [lite-process](FEATURE.md#lite-process) |
| `lite-process-exit-error.mjs` | — | The public exit error type `ProcessExitError` | [lite-process-exit-error](FEATURE.md#lite-process-exit-error) |
| `lite-child_process.mjs` | `node:child_process` | In-memory command dispatch; no OS subprocess is started | [lite-child_process](FEATURE.md#lite-child_process) |
| `lite-cmd-mgr.mjs` | — (command kernel) | Command registry, PATH resolution, behavior hooks, and fault injection | [lite-cmd-mgr](FEATURE.md#lite-cmd-mgr) |
| `lite-cmd-node.mjs` | — (command set) | node / npm commands, including a built-in `node --test` runner (with reporter and destination arguments) and local npm install | [lite-cmd-node](FEATURE.md#lite-cmd-node) |
| `lite-cmd-os.mjs` | — (command set) | File commands such as `ls/cat/mkdir/rm/cp/mv` plus the `cd/exit` builtins | [lite-cmd-os](FEATURE.md#lite-cmd-os) |
| `lite-cmd-git.mjs` | — (command set) | In-memory Git: commits, branches, staging area, and the index lock | [lite-cmd-git](FEATURE.md#lite-cmd-git) |
| `lite-http.mjs` | `node:http` / `node:https` client | In-memory transport: no outbound network; responses follow the injected rules | [lite-http](FEATURE.md#lite-http) |
| `lite-server.mjs` | `http.createServer` | Multi-server in-memory listen (virtual hostnames) and loopback sockets | [lite-server](FEATURE.md#lite-server) |
| `lite-timer.mjs` | Timers and `Date` | Frozen clock that dispatches only when advanced via `t_advanceMs`; `t_pendingCount` reads back the number of pending timers | [lite-timer](FEATURE.md#lite-timer) |
| `lite-browser.mjs` | Playwright browser | Shared singleton page host; `t_clipboard` / `t_events` drive the page-side facades (all interfaces are `t_`, test-only) | [lite-browser](FEATURE.md#lite-browser) |
| `lite-browser-clipboard.mjs` | Page `navigator.clipboard` | Clipboard facade: `writeText` / `readText` for production page use; after `t_mock()` it becomes an in-memory clipboard (writes can be held pending and released) | [lite-browser-clipboard](FEATURE.md#lite-browser-clipboard) |
| `lite-browser-events.mjs` | Page `window` events | Bubble-phase event observation: records only the event type and defaultPrevented, never alters propagation | [lite-browser-events](FEATURE.md#lite-browser-events) |
| `lite-ai-agent.mjs` | — (AI Agent host hooks) | Initializes standalone Codex / ZCode adapters, invokes each host tool, and automatically triggers hooks | [lite-ai-agent](FEATURE.md#lite-ai-agent) |

The in-package `i-http-transport.mjs` is an internal pipeline shared by `lite-http` and `lite-server`; it is not exported publicly.

## Quick Start

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import liteFs from 'litenvi-node/lite-fs.mjs';

// Business code imports facades uniformly; when not mocked, the native implementation is passed through verbatim
liteFs.t_unmock();
liteFs.t_mock({ exclude: [path.dirname(fileURLToPath(import.meta.url))] }); // everything outside exclude lands in the in-memory volume
try {
  liteFs.mkdirSync('/app', { recursive: true });
  liteFs.writeFileSync('/app/hello.txt', 'hello');
  assert.equal(liteFs.readFileSync('/app/hello.txt', 'utf8'), 'hello', '内存卷应读回写入内容');
} finally {
  liteFs.t_unmock(); // restore: facade state is a process-level singleton
}
console.log('litenvi-node 快速上手通过');
```

## Before You Start

- **`lite-fs` is blacklist-based**: the `exclude` of `t_mock({ exclude })` must be non-empty and declares the source code or static asset directories that stay on the real disk; all other paths land in the in-memory volume.
- **Command sets require an explicit `t_install()`**: merely importing `lite-cmd-node` / `lite-cmd-os` / `lite-cmd-git` does not register commands; executing before installation returns `ENOENT`.
- **To share singleton state, import via the same specifier**: `'litenvi-node/lite-fs.mjs'` and a relative-path import are two distinct instances.

## Documentation

| Document | Contents |
|---|---|
| [CHANGELOG.md](CHANGELOG_en.md) | What changed in each version |
| [FEATURES.md](FEATURES_en.md) | Capability-oriented feature overview: what you can do and which module to start from |
| [GUIDE.md](GUIDE_en.md) | Getting-started tutorial: installation, first use, common tasks |
| [FEATURE.md](FEATURE.md) | Per-module interfaces, usage, runnable examples, and behavioral boundaries (the behavioral specification) |
| [AGENTS.md](AGENTS_en.md) | Module map, method isolation contract, and development workflow (for contributors and agents) |
| `skills/litenvi-node-use/`, `skills/litenvi-node-dev/` | Agent operation guides for the usage side / development side |

## Verification

Run `npm test` (lint first, then the full test suite). The general environment tests complement a project's business tests; the in-memory Git, toolchain, and browser component simulations do not stand in for a real network, a real browser, or platform acceptance.

Alignment between documentation and implementation is verified semantically by AI, not guarded by tests; tests guard the module behavior contract (each module test file includes a package self-reference singleton check). All example code blocks are genuinely executable (except examples that require a real browser / external service): they use only package self-reference specifiers and clean up after themselves.

## License

[MIT](LICENSE)
