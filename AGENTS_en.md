# litenvi-node — AI Development and Usage Guidelines

[中文](./AGENTS.md) | [English](./AGENTS_en.md)

A switchable Node and browser test-environment facade library: every `lite-*` module passes through to the native implementation by default, and tests call `t_mock()` explicitly to switch to an in-memory world (file system, command execution, Git, HTTP, clock). Business logic and routes still run the full production source code. Public npm package, pure ESM (`"type": "module"`, imported via `litenvi-node/lite-xxx.mjs` subpaths).

## Module Map

| Module | Facade boundary | World on/off | Test-only interfaces |
|---|---|---|---|
| `lite-fs.mjs` | `node:fs` | `t_mock({ exclude })` blacklist-based in-memory volume | `t_inject`, `markPersistent`, `t_stageStdin` / `t_releaseStdin` (fd 0 assembly/reset), `t_isPassthrough` (passthrough-domain query) |
| `lite-child_process.mjs` | `node:child_process` | after `t_mock()`, dispatch through in-memory commands | `t_calls` / `t_reset` |
| `lite-process.mjs` | `process` | `t_mock({ cwd, argv?, env?, pid? })` | `t_exitCodes` |
| `lite-process-exit-error.mjs` | Public exit exception type `ProcessExitError`, no dependencies, imported directly by consumers | No switch | Verified via `lite-process` and command-execution test cases |
| `lite-http.mjs` | `node:http` / `node:https` client | `t_mock()` | `t_inject` (transport layer, request never reaches the handler) |
| `i-http-transport.mjs` | In-package HTTP request pipeline: transport-layer faults and service routing, a shared dependency of both facades | Client configuration and route registration are managed separately by `lite-http` / `lite-server` | None; cases live in `lite-http.test.mjs` and `lite-server.test.mjs`, no dedicated internal-module test file |
| `lite-os.mjs` | `node:os` path anchors and read-only identity | `t_mock({ homedir?, tmpdir?, platform?, arch?, hostname? })` per-key override | — |
| `lite-server.mjs` | `http.createServer` server side | `t_mock()`; supports multiple servers and virtual listen | `t_inject` (response phase), `t_port` / `t_requests` / `t_resetRequests` |
| `lite-cmd-mgr.mjs` | Command kernel (a registry, no switch; does not auto-load command sets; the local-install entry point becomes ineffective with the volume and is resolved against the executing environment's PATH; entries expose the common interface `execPath` and the current-execution argv environment `i_currentArgv`) | — | `mgr.command(...).t_inject / t_onRun / t_impl`, `t_defineUserCommand / t_defined` |
| `lite-cmd-node.mjs` / `lite-cmd-os.mjs` | System command sets | Tests call `t_install()` explicitly (importing does not register) | `t_install`, `t_commands` |
| `lite-cmd-git.mjs` | Git command set | Tests call `t_install()` explicitly | `t_install` |
| `lite-timer.mjs` | Node timers and `Date` (shadowing injection) | `t_mock({ now })` | `t_advanceMs` |
| `lite-browser.mjs` | Playwright shared singleton | No mock (`t_open` / `t_close`; all interfaces are `t_` test-only) | `t_clipboard` / `t_events` / `t_timer`, driven via page-side facades |
| `lite-browser-timer.mjs` | Page timeout signals and periodic-timing gates | `t_mock()` | `t_fireSingalTimeout` / `t_tickIntervals` |
| `lite-browser-clipboard.mjs` | Page `navigator.clipboard` | `t_mock({ text?, writeError?, readError?, writeWait? })` in-memory clipboard (writeWait is a wait gate for writes; re-mocking creates a brand-new world) | `t_unmock`, `t_calls` / `t_reset`, `t_pendingWrites` / `t_releaseWrites` |
| `lite-browser-events.mjs` | Page `window` event observation (observe-only, no stand-in) | — (enabled by calling `t_watch`) | `t_watch` / `t_unwatch` (unwatch and clear the ledger), `t_calls` / `t_reset` |
| `lite-ai-agent.mjs` | AI Agent host tools and hooks (Codex exec_command/write_stdin/apply_patch; ZCode Bash/Read/Write/Edit/apply_patch) | No switch (reads config via lite-fs, launches hooks via lite-child_process, opens and closes with both) | — (no `t_` interfaces; use `initAdapter` to create standalone host instances) |

## Inviolable Contracts

1. **Facade contract**: when not mocked, pass through the native implementation unchanged, so production behavior is unchanged. The in-memory implementations must never silently write to the real disk or silently touch the network; touching an unimplemented operation surface must fail with an explicit error.
2. **Method isolation** (banner on the first line of every source file): `f_` is file-private; `i_` is for collaboration within the same package on the same side only (allowed among production code, and separately among test code; crossing sides is forbidden); `t_` may be referenced or called only by test code — **production code must not import, read, copy, or call `t_*`**; unprefixed names are the public interface. ESLint enforces same-package-same-side and cross-package boundaries; naming does not replace runtime safety isolation.
3. **No aliases kept**: `t_` interfaces get no unprefixed aliases; command implementations are uniformly `i_run` / `i_runSync`, with no `run` / `runSync` kept.
4. **Module-level singleton**: each facade's state is a module-level singleton; within the same process, imports through the same specifier (including dynamic `import()`) share the same instance.
5. **Header comment is the spec**: the long comment at the top of each module is that module's behavioral spec (including honest declarations of uncovered surfaces); behavior changes must update the header comment and the corresponding FEATURE.md section in lockstep — never change the code alone (README keeps only the overview and the module map).
6. **Error-injection semantics**: `exit` must be an integer ≥ 1 (substituting a success reply is not allowed) or a `wait` Promise gate; checkpoint injection and fault injection are mutually exclusive and must not be written into the same `t_inject`.

## Development Workflow

1. Before writing code, read the target module's header comment, the corresponding FEATURE.md section, and the existing cases under `scripts/tests/` — the specs live there; do not guess the API from intuition.
2. Cases and implementation evolve in lockstep, black-box style (access the production module under test only through public and `t_` interfaces; test helpers may use `i_` among themselves; production code is forbidden from accessing test-side `i_`).
3. Verify with `npm test` (= `node --test scripts/tests/*.test.mjs`, the full suite runs in seconds); use `npm run test:coverage` when coverage matters.
4. Sync docs with behavior changes: module header comment + FEATURE.md; when adding a facade, first add one row each to this file's module map and the README module map, then add a section following FEATURE.md's existing section conventions.
5. Commit messages follow the historical style: a `feat:` / `refactor:` / `chore:` / `docs:` prefix plus a one-line Chinese summary. **Commits must be explicitly requested by the user.**

## Test Style (follow the existing cases in `scripts/tests/`)

- `node:test` + `node:assert/strict`; precede every `test` with a Chinese `/** 场景：… */` scenario comment, and give assertions Chinese messages.
- Start each case by resetting with `liteXxx.t_unmock()`, and finish inside `try/finally` — state is a process-level singleton; missed cleanup leaks into later cases.
- In shadow-injection cases, wait on real time only via `globalThis.setTimeout` (the `setTimeout` imported within the file is the virtual clock once mocked).
- Native-reference child processes use `scripts/tests/native-reference-env.mjs` to pin the environment (shielding IDE debugger attachment and terminal colorization interference).
- "Real vs in-memory" comparison cases and real-passthrough anchoring cases are consolidated in `scripts/tests/native-reference.test.mjs` — isolating real child processes, real fs, and the real network from the processes running module business cases; module main test files keep mock-world semantics, with shared setup extracted into plain modules or carried as local copies within the cases themselves.
- Test files map one-to-one to public facades: `scripts/tests/<facade-name>.test.mjs` (the comparison-consolidation file `native-reference.test.mjs` carries no facade); each facade's main test file contains one package self-reference singleton check (`import('litenvi-node/<facade-name>.mjs')` and the relative import must be the same instance). In-package implementation modules are verified through the public behavior of their owning facade; their cases belong in the facade's test file, with no dedicated same-named test file. Shared fixtures go into helper modules that register no cases; test files must not import each other for fixture reuse.

## Docs as Code (AI-Verified)

Alignment between documentation (AGENTS.md / README / FEATURE.md / skills) and the implementation is not guarded by tests; instead, AI verifies it semantically — banner wording, module-map-vs-implementation consistency, interface surface, example-block validity, skills symlink layout, and every other documentation convention are covered by the same verification; semantic-level judgment is more robust than syntactic assertions. Tests guard only module behavior (black-box cases under scripts/tests/); the documentation discipline above is unchanged:

- The AGENTS.md module map is the single source of truth: when adding a module, add the table row first; when adding a public facade, add `scripts/tests/<facade-name>.test.mjs`, and cases for in-package implementation modules go into the owning facade's test file.
- README keeps only positioning, the core model, the module map, and quick start, with each module-map row linking to the corresponding FEATURE.md section; facade interfaces, usage instructions, examples, and behavioral boundaries are written in FEATURE.md, never back into README.
- js example blocks are full examples that must actually run: they use only the package self-reference specifier (`'litenvi-node/…'`) and clean up after themselves (try/finally + t_unmock); real-disk reads and writes go through lite-fs passthrough (when not mocked), never loading blacklisted modules like `node:fs` directly; examples that need a real browser or external services (lite-browser/playwright) are the exception.
- Every module test file contains one package self-reference singleton check (`import('litenvi-node/<module>.mjs')` and the relative import must be the same instance), guarding the published surface and the singleton contract.
- The release-doc quintet is README / GUIDE / CHANGELOG / FEATURES / AGENTS: README covers positioning and links to the same-language CHANGELOG, FEATURES, and GUIDE; GUIDE is a tutorial organized as "Install → First use → Common tasks"; CHANGELOG and FEATURES record only changes already merged into a release — features not included in this release must not be described as released. Every document keeps one language-switch line under the top-level heading (identical across every language variant of the same document); behavioral specs still live only in FEATURE.md and are not moved into these four documents.

## Code Style

- Indentation (2 vs 4 spaces) is inconsistent across existing files: **follow the existing style of the file you are in**; do not unify it in passing.
- Comments are written in Chinese, with density and detail matching the surrounding code (this repo's comment density is notably high — that is an existing convention).

## Entry Points for Using This Library

The source of truth for the two skills lives in the repo-root `skills/` directory (`skills/litenvi-node-dev/`, `skills/litenvi-node-use/`); `.agents/skills/` holds relative symlinks pointing at them (for discovery by Agent workspaces such as ZCode; do not edit the symlink side directly): for guidance on importing `litenvi-node/lite-*.mjs` in business projects to assemble test worlds, inject faults, and control the clock, see skill **`litenvi-node-use`**; for the complete guide to modifying this repo's source and adding commands and cases, see skill **`litenvi-node-dev`**. Three high-frequency reminders for the usage side:

- Git requires an explicit `t_install()` (`lite-cmd-git.mjs`); importing the module alone does not register anything, and executing without installation returns `ENOENT`.
- `lite-fs` uses blacklist-based scoping: all paths outside `exclude` land on the in-memory volume, preventing out-of-scope writes from piercing through to the real disk.
- To share singleton state, import through the same specifier (the specifier of a dynamic import must match too).
