# analysis

Host-facing offline analysis for Sam sources. It composes the compiler parser,
the offline lint analyzer, project config (`sam.toml`) and inline suppressions
so `sam check` and editor hosts produce identical diagnostics.

## Usage

```ts
import { analyzeSource } from "@sam-lang/analysis";

const diagnostics = await analyzeSource(source, {
  startDir: "/project/src",
  // configPath: "/project/ci/sam.toml", // optional explicit file
});
```

## API

- `analyzeSource(source, { startDir?, configPath? })` — parse, validate,
  analyze, apply config and suppressions; returns diagnostics sorted
  deterministically. When `startDir` is omitted no `sam.toml` is searched
  (default rules apply); an explicit `configPath` is still honored.
- `findConfigPath(startDir)` — nearest `sam.toml` walking up, or `undefined`.
- `loadConfig(path, required)` — reads `[check.rules]` with `Bun.TOML`.
- `applyConfig(diagnostics, rules)` — applies `off`/`error`/`warning`/`info`/
  `hint`; exact codes win over prefixes and longer prefixes win.
- `CheckConfigError`, `CONFIG_FILE`, `ConfiguredSeverity`, `CheckConfig`.

## What it guarantees

- Never calls a model, network, runtime or current working directory.
- Config lookup starts at `startDir`; an explicit `configPath` is expected to
  be absolute and must exist.
- Parse or semantic errors become a single diagnostic and skip lint rules, as
  in `sam check`.
- Inline `@ignore(...)` directives are applied after config severities.
- `--strict` is not applied here; hosts decide presentation.

## What it does not do

- It does not read files or directories; callers pass source text and an
  absolute directory.
- It does not format, plan or execute flows.

## Dependencies and errors

- `@sam-lang/compiler` and `@sam-lang/diagnostics`.
- `CheckConfigError` for missing or invalid configs; other unexpected failures
  propagate.

## Compatibility

- Changing the returned diagnostic codes or the config semantics is breaking
  for `sam check` and editor diagnostics.

The shared SemVer, deprecation and migration policy is in
[docs/COMPATIBILITY.md](../../docs/COMPATIBILITY.md).
