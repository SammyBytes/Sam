# check

Implements `sam check`: reads one `.sb` file, parses it, runs the offline
analyzer, and prints diagnostics. It never calls a model, the network, or the
runtime.

## Usage

```bash
sam check review.sb
sam check review.sb --json
sam check review.sb --strict
sam check review.sb --config ./ci/sam.toml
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
- No color and no timing. Configuration is limited to the nearest `sam.toml`;
  the environment and the current working directory are never read for policy.

## Configuration

- Finds `sam.toml` by walking up from the source file's directory to the
  filesystem root; the nearest file wins.
- `--config` selects another file; a missing explicit file exits `2`.
- Reads the `[check.rules]` table. Other tables belong to other tools and are
  ignored.
- `rules` maps a code or `lint/*` prefix to `off`, `error`, `warning`, `info`
  or `hint`. Exact codes win over prefixes; longer prefixes win over shorter.
- Inline `@ignore(...)` directives remove matching diagnostics before
  `--strict` runs. A trailing directive covers its own line; a standalone
  directive covers the next line.
- TOML is parsed with `Bun.TOML`, so no extra dependency is added.

## What it does not do

- It does not recurse into directories yet.
- It does not run flows or agents.

## Dependencies

- `@sam-lang/analysis` for config lookup, parsing/validation, analyzer rules
  and suppressions (shared with editor hosts).
- `@sam-lang/diagnostics` for the report and formatting.
- The config and analysis semantics live in `@sam-lang/analysis/SPEC.md`.
