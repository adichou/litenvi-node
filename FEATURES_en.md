# Feature Overview

[中文](./FEATURES.md) | [English](./FEATURES_en.md)

This document answers "what can litenvi-node do for me, and which module should I start with?" It only lists capabilities that have been released. For the interface details, runnable examples, and behavior boundaries of each feature, see the corresponding sections in [FEATURE.md](FEATURE.md); for step-by-step instructions, see [GUIDE.md](GUIDE_en.md); for changes in each version, see [CHANGELOG.md](CHANGELOG_en.md).

## What Problem It Solves

When writing tests, you often don't want to actually write to disk, spawn child processes, hit the network, or wait on time. litenvi-node turns these environment boundaries into switchable "facades": business code imports `litenvi-node/lite-*.mjs` as usual — the native implementation by default — and calling `t_mock()` in tests switches to an in-memory world. Business logic still runs the full production code; only the environment itself gets replaced.

## Capability Overview

| What you want to do | Which module to use | What it can do |
|---|---|---|
| Read and write files without touching the real disk | `lite-fs` | An in-memory file system. Only the declared directories stay on the real disk; all other paths live in memory, and out-of-bounds writes cannot break through |
| Run commands in-process without spawning child processes | `lite-child_process` | Entry points such as `spawn` / `exec` / `spawnSync` work as usual; commands are handed to in-memory command dispatch, with output and exit codes consistent with real child process semantics |
| Simulate `node` and `npm` | `lite-cmd-node` | Version detection, running scripts, `npm run`, local installation and packaging; the built-in `node --test` runner runs real tests and computes real coverage, with reporters and output destinations you can specify |
| Simulate Git | `lite-cmd-git` | Common subcommands such as commits, branches, the staging area, log, and file differences between two commits |
| Simulate system commands | `lite-cmd-os` | `ls` / `cat` / `mkdir` / `rm` / `cp` / `mv` plus `cd` / `exit` |
| Define your own commands or rewrite the behavior of existing ones | `lite-cmd-mgr` | Register temporary commands, attach behavior hooks to commands, and inject faults |
| Pretend to run under a different directory, arguments, or environment variables | `lite-process` | Overrides cwd / argv / env / pid; `exit()` does not end the process, it only records the intent to exit |
| Point the "home directory" and "temp directory" at the test world | `lite-os` | Override read-only information such as homedir / tmpdir / platform on demand |
| Send HTTP requests without going online | `lite-http` | Requests travel over an in-memory transport with no external calls; fault responses can be injected by rule |
| Run HTTP servers in-process | `lite-server` | Multiple servers listening at the same time; you can register only virtual domain-and-port pairs, or bind real loopback ports for browser access |
| Stop time or fast-forward it | `lite-timer` | Freeze the clock; timers fire only when the test advances time |
| Run page tests in a real browser | `lite-browser` | Shares a single Playwright browser instance, headless by default |
| Read and write the page clipboard | `lite-browser-clipboard` | The page calls the clipboard API as usual; in tests it switches to an in-memory clipboard |
| Observe page events | `lite-browser-events` | Records the types of events that occur on the page without changing propagation |
| Test AI Agent tool calls | `lite-ai-agent` | Call Codex / ZCode-style host tools from tests (running commands, reading and writing files, applying patches), with before/after hooks triggered automatically |

## Using litenvi-node from TypeScript

- **Imports are typed out of the box**: every exported `lite-*.mjs` facade ships with a same-named hand-written declaration file (`scripts/lite-*.d.mts`). A TypeScript project writes imports as usual — `import liteFs from 'litenvi-node/lite-fs.mjs'` — and all three `moduleResolution` modes (`node16` / `nodenext` / `bundler`) resolve the declarations; the implicit-`any` error under `strict` (TS7016) no longer occurs.
- **What types you get**: the default export and named exports align one-to-one with the actual implementation — public API, `t_` test interfaces, and `i_` collaboration interfaces are all declared as actually exported. Facades that mirror native modules (`lite-fs` / `lite-child_process` / `lite-http` / `lite-os` / `lite-server` / `lite-process`) reuse the native signatures from `@types/node` on the native surface, with the added interfaces such as `t_mock` / `t_inject` declared per implementation; calling a method that does not exist or passing a wrongly typed argument is caught at compile time. Access-level constraints (`t_` test-only, `i_` in-package only) remain the ESLint rules' job; declarations cover the type surface only.
- **Consumers do not need typescript**: the `typescript` (plus the companion `@types/node`) in this repository's `devDependencies` is only this repository's own tool for type-checking its declaration files, developed and maintained alongside the source; consumer projects do not need to install or match that version. The declaration files ship with the npm package (the `files` whitelist already covers them).

## New and Fixed in This Release (1.2.0)

- **Test reports can be delivered to multiple destinations at once**: the built-in `node --test` supports `--test-reporter` and `--test-reporter-destination`; both options can be repeated and are matched one-to-one in order. See [section 3.2 of the GUIDE](GUIDE_en.md) for details.
- **Which files changed between two commits**: fixed the issue where the in-memory Git command `git diff --name-only --no-renames <base> <target>` returned an empty list. See [section 3.3 of the GUIDE](GUIDE_en.md) for details.

## What It Does Not Replace

- The in-memory Git, the built-in `node` / `npm`, and the browser-related components are all simulated implementations. They cover common subcommands and options but do not represent the full behavior of the real tools; unimplemented parts fail with an explicit error rather than silently succeeding.
- It is not a substitute for real-network, real-browser, or platform acceptance testing; validation that requires a real environment still needs to be done separately.
- Each facade's state is a singleton within the process; when you're done, you must call `t_unmock()` inside `try/finally` to restore it.
