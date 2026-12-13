# check

Implements `sam check`: reads one `.sb` file, parses it, runs the offline
analyzer, and prints diagnostics. It never calls a model, the network, or the
runtime.

## Usage

```bash
sam check review.sb
sam check review.sb --json
sam check review.sb --strict
sam check review.sb --config ./ci/sam.config.json
```

## Contract

- Analyzer diagnostics go to `stderr`; `--json` writes the report to `stdout`.
- `--json` emits `DiagnosticReport` with `version: 1`, one `files` entry and a
  computed `summary`.
- `--strict` promotes warnings to errors before serializing or computing the
  exit code.
- Exit code is `0` when no effective error remains and `3` (`Compile`) when at
  least one does. A missing file or an invalid config exits `2` (`Usage`).
- A parse or semantic error becomes a single diagnostic and still uses the
  report envelope.
- No color, no timing and no ambient configuration.

## Configuration

- Reads `sam.config.json` from the source file's directory by default.
- `--config` selects another file; a missing explicit file exits `2`.
- `rules` maps a code or `lint/*` prefix to `off`, `error`, `warning`, `info`
  or `hint`. Exact codes win over prefixes.
- Inline `@ignore(...)` directives remove matching diagnostics before
  `--strict` runs. A trailing directive covers its own line; a standalone
  directive covers the next line.

## What it does not do

- It does not recurse into directories yet.
- It does not run flows or agents.

## Dependencies

- `@sam-lang/compiler` for parsing and analysis.
- `@sam-lang/diagnostics` for the report, formatting and error bridge.
