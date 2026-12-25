# Bun 1.5 evaluation

Measured on 2026-12-25, Linux x64, on `epic/v0.15`, against the repository's Bun 1.4. Times are for 20
consecutive runs on a developer machine: compare them with each other, not with other machines.

**Recommendation: do not switch the release yet.** Revisit when 1.5.1 exists and `bun compile` is no longer
marked experimental.

## Compatibility

With 1.5.0: install, typecheck, `check:specs`, 1027 tests (1 skipped), build and `build:bin` all pass. One
latent bug surfaced in the stricter compile: `exitCode` can be `null` after a signal (fixed).

## Binaries

| Build | Size | `--version` ×20 | `run` (mock) ×20 |
| --- | --- | --- | --- |
| 1.4 `build --compile` (today) | 80 MB | 2.1–3.5 s | 4.2 s |
| 1.5 `build --compile` | **155 MB** | 1.6–2.8 s | 4.8 s |
| 1.5 `compile` (ahead of time) | 81 MB | 0.74 s | 0.77 s |
| 1.5 `compile --trim` | **67 MB** | 0.39 s | 0.79 s |

- Upgrading with the current build command would **double** the download.
- `compile --trim` is smaller and several times faster to start. It needs `--aot-allow-code-from-disk`,
  because `sam run` imports the program it generates.
- Bun marks `bun compile` as experimental. Only `run` and `check` were tried on those binaries, not the test
  suite, and not on Windows or macOS.

## Not a route to C

Bun does not translate TypeScript to C. A compiled executable carries the JavaScript engine, tens of
megabytes, which no microcontroller can hold. A C target needs its own code generator (epic 2).

Source: [Bun 1.5 release notes](https://bun.com/blog/release-notes/bun-v1.5.0).
