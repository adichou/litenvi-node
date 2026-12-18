# Changelog

[中文](./CHANGELOG.md) | [English](./CHANGELOG_en.md)

Changes brought by each release are recorded from newest to oldest. Only content already merged into a release is listed; for the full usage of each feature see [FEATURES.md](FEATURES_en.md), and for getting-started steps see [GUIDE.md](GUIDE_en.md).

## 1.3.0

- In-memory Git supports `git commit --amend --no-edit`.
- Public facades ship with TypeScript declarations.
- `lite-timer.t_pendingCount()` counts pending virtual timers.
- The development dependency `atb-eslint-plugin` is now 1.3.0 and checks TypeScript tests.

## 1.2.0

This release ships three changes: the built-in `node --test` can now take a reporter and an output destination; in-memory Git no longer returns an empty list when comparing file differences between two commits; and the page-clock facade `lite-browser-timer` has been removed in favor of Playwright's built-in `page.clock`.

### Added

- **Built-in `node --test` now supports `--test-reporter` and `--test-reporter-destination`**. When running tests in the in-memory world, results can be handed to multiple reporters at once: for example, sending TAP to standard output while a custom reporter writes each test case's result to a file. Key points:
  - Both arguments may be repeated and pair up one-to-one in the order they appear (the i-th reporter's output goes to the i-th destination); when the counts differ, the command fails outright without running any tests, with the same error text as real node.
  - A reporter is the built-in `tap`, `spec`, or the path to a custom reporter file (which must be a real file on disk).
  - A destination is `stdout`, `stderr`, or a file path. Where report files land follows `lite-fs`: inside an `exclude` directory they are real files on disk, otherwise they are written only to the in-memory volume.
  - Tests run exactly once and the results are distributed to all reporters; this can be combined with coverage arguments, and appending via `npm run <script> -- …` works the same way.
  - Previously, passing these two arguments failed outright with the error「测试运行参数未实现」("test-run argument not implemented") and the tests did not run at all. Behavior is unchanged when these two arguments are omitted.
- `.gitignore` now includes `node_modules` (no trailing slash, so symlinked directories are ignored too) and `agent-team-board/runtime/`.

### Fixed

- **In-memory Git's `git diff --name-only --no-renames <base> <target>` now lists the file differences between two commits**. Previously this command exited successfully but returned an empty list, so programs relying on it to check "which files changed" would mistakenly conclude that nothing had changed. The output now matches real Git: added, deleted, and content-changed files each occupy one line, and the list is empty when there are no differences; when a commit reference cannot be resolved, it exits non-zero and reports the invalid reference.

### Removed

- **The page-clock facade `litenvi-node/lite-browser-timer.mjs` has been removed**, along with the matching `t_timer` driver on `lite-browser`. Code that used it in 1.1.0 to suspend page timeout signals and interval timers no longer works in 1.2.0; the page clock is now controlled with Playwright's built-in `page.clock` (install with `page.clock.install()`, advance with `page.clock.runFor(ms)`). See the browser section of [GUIDE.md](GUIDE_en.md).

### Known differences

- When running with reporter arguments, three kinds of failures — a reporter that cannot be found, a destination file that cannot be opened, and a value position immediately followed by another option — exit with code 1; real node exits with 7 or 9. The error codes and paths in the error text are unaffected.

Changes in earlier releases have not been backfilled yet.
