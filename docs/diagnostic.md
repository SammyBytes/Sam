# Diagnostics contract

Status: accepted for `v0.9.0`. This document defines the structured diagnostic
format shared by the compiler, `sam check`, and the editor host. It is
implemented by the `@sam-lang/diagnostics` package.

## 1. Goal

Every problem Sam reports about source code should have one machine-readable
shape. The CLI can print it, `--json` can serialize it, the LSP can map it
without translation, and rules can be filtered by a stable identifier.

The format is deliberately independent of the parser and the runtime:

- `@sam-lang/diagnostics` has no dependencies and no I/O.
- The compiler and the analyzer produce diagnostics.
- The CLI and the LSP consume them.

## 2. Non-goals

- No syntax error recovery in the parser. Producers may return one diagnostic or
  many; the format supports both, but the current parser stops at the first
  error.
- No runtime telemetry. Usage, cost and agent failures stay in the runtime's own
  result types. Diagnostics describe source analysis only.
- No editor-specific fields. LSP severities, ranges and URIs are derived by the
  editor adapter, not stored in the contract.
- No human presentation policy. The CLI chooses stderr, color and formatting;
  the diagnostic carries the data.

## 3. Data model

```ts
export type DiagnosticSeverity = "error" | "warning" | "info" | "hint";

export interface SourcePosition {
  /** 1-based line. */
  line: number;
  /** 1-based column, counted in UTF-16 code units. */
  column: number;
}

export interface SourceSpan {
  start: SourcePosition;
  /** Exclusive end. A zero-width span has end === start. */
  end: SourcePosition;
}

export interface RelatedInformation {
  message: string;
  span?: SourceSpan;
  /** Only when the location lives in another file. */
  file?: string;
}

export interface Diagnostic {
  /** Stable identifier, e.g. "syntax/unexpected-token", "lint/literal-secret". */
  code: string;
  severity: DiagnosticSeverity;
  /** One sentence. Never embeds line or column. */
  message: string;
  /** Primary location. Omitted for file-level findings. */
  span?: SourceSpan;
  /** Optional actionable suggestion. */
  help?: string;
  related?: readonly RelatedInformation[];
}
```

`Diagnostic` has no `file` field. The file belongs to the container, so the same
diagnostic value can be rendered by the CLI or mapped to an LSP URI without
rewriting it.

`span` is optional. Lexer diagnostics always carry one. Parser diagnostics carry
one when the error is tied to a token; during migration the bridge also reads a
location from the legacy message when none is passed. Validator and analyzer
diagnostics carry one when the AST exposes the relevant tokens; the format
supports improving that incrementally without a breaking change.

## 4. Positions

- Lines and columns are **1-based** because that is what the lexer already
  tracks and what a human expects on a terminal.
- Columns count **UTF-16 code units**, matching JavaScript string indexing and
  the LSP default (`positionEncoding: "utf-16"`).
- `start` is inclusive and `end` is exclusive.
- The LSP adapter subtracts 1 from both coordinates and keeps the end exclusive.
- A zero-width span is valid, for example for a missing token.

## 5. Codes

Codes are stable identifiers in the form `phase/rule`:

| Producer | Examples |
|---|---|
| lexer | `syntax`, `syntax/unterminated-string` |
| parser | `syntax/unexpected-token`, `syntax/missing-property` |
| validator | `semantic/undeclared-provider`, `semantic/allow-writes-without-worktree` |
| analyzer | `lint/literal-secret`, `lint/hardcoded-model`, `lint/absurd-timeout`, `lint/absurd-max-tokens`, `lint/reasoning-budget`, `lint/retries-clamped`, `lint/unenforced-schema` |
| codegen | `codegen/missing-model` |

Rules:

- A code is never renamed or reused for a different meaning.
- If a rule changes meaning, it gets a new code.
- Compiler phases may start with a coarse code (`syntax`, `semantic`,
  `codegen`). Lint rules use fine-grained codes from the start.
- Configuration can match an exact code or a prefix (`lint/*`).

## 6. Severity

`Diagnostic.severity` is the **effective** severity produced by the emitter.

- Lexer, parser, validator and codegen diagnostics are `error`.
- Analyzer rules default to `warning`.
- `sam check --strict` promotes warnings to errors in the host before
  serializing or computing the exit code.
- `--json` always reflects the effective severity.

The analyzer does not know about `--strict`; policy belongs to the host (CLI or
LSP).

## 7. Error bridge

Existing producers throw `Error` instances. The contract adds:

```ts
export class DiagnosticError extends Error {
  readonly diagnostic: Diagnostic;
  constructor(
    diagnostic: Diagnostic,
    options?: { cause?: unknown; message?: string },
  );
}
```

The package also exposes the shared bridge used by every producer:

```ts
export function createDiagnosticError(
  code: string,
  message: string,
  options?: { span?: SourceSpan; help?: string; cause?: unknown; message?: string },
): DiagnosticError;

export function syntaxError(message: string, span?: SourceSpan): never;
export function semanticError(message: string, span?: SourceSpan): never;
export function spanFromMessage(message: string): SourceSpan | undefined;
```

`createDiagnosticError` is generic: runtime and analyzer code use it directly
with their own codes. `syntaxError` and `semanticError` are compiler conveniences
that keep the legacy message and read a location from it when none is given.

During migration, a producer may pass `message` to preserve the current
human-readable string, while `diagnostic` carries the structured data. Once all
tests and callers use `diagnostic`, the override can be dropped.

`DiagnosticError.message` defaults to `formatDiagnostic(diagnostic)`.

## 8. Human output

`formatDiagnostic(diagnostic, { file })` produces a deterministic single line
plus optional notes:

```text
review.sb:3:5: error [syntax/unexpected-token]: Unexpected token '}'
  help: expected an agent name
  note: declared here (3:1)
```

Without a span, the location is the file:

```text
review.sb: error [semantic/provider-unused]: Provider 'Main' is declared but never used
```

Rules:

- No colors in the contract; the host decides.
- `stdout` is for results, diagnostics go to `stderr`.
- Ordering is deterministic: line, column, code, message.

## 9. `sam check --json`

The report envelope is versioned:

```ts
export interface DiagnosticFile {
  file: string;
  diagnostics: readonly Diagnostic[];
}

export interface DiagnosticSummary {
  error: number;
  warning: number;
  info: number;
  hint: number;
}

export interface DiagnosticReport {
  version: 1;
  files: readonly DiagnosticFile[];
  summary: DiagnosticSummary;
}
```

Example:

```json
{
  "version": 1,
  "files": [
    {
      "file": "review.sb",
      "diagnostics": [
        {
          "code": "lint/literal-secret",
          "severity": "error",
          "message": "API key is written literally; use env(\"ANTHROPIC_API_KEY\")",
          "span": {
            "start": { "line": 7, "column": 14 },
            "end": { "line": 7, "column": 57 }
          },
          "help": "Declare the key in the environment and reference it."
        }
      ]
    }
  ],
  "summary": { "error": 1, "warning": 0, "info": 0, "hint": 0 }
}
```

This envelope belongs to `sam check`. `sam run --json` keeps its own shape
(`result`, `usage`, optional `error`, `stop_reason` and `dry_run`) because it
describes an execution, not static analysis.

## 10. LSP mapping

| Diagnostic | LSP |
|---|---|
| `span.start` / `span.end` | `Range` with line and character minus 1 |
| `severity` | `1..4` for error, warning, info, hint |
| `code` | `Diagnostic.code` as a string |
| `message` + `help` | `message`, with help as an extra line |
| `related` | `relatedInformation` |
| container `file` | URI in `publishDiagnostics` |
| producer | `source: "sam"` |

No diagnostic fields need to change for the editor host. Only positions and
severity are encoded for the protocol.

## 11. Suppressions and configuration

The contract is filterable by `code` and `severity`. The host applies policy
before emitting.

### Project configuration

`sam check` looks for `sam.toml`, starting in the checked file's directory and
walking up until it finds one or reaches the filesystem root. Use
`--config <path>` to point at a different file.

```toml
# Rules for this project.
[check.rules]
"lint/literal-secret"  = "error"
"lint/hardcoded-model" = "off"
"lint/absurd-timeout"  = "warning"
"lint/*"               = "warning"
```

- Accepted severities: `off`, `error`, `warning`, `info`, `hint`.
- Codes are matched exactly or by a namespace prefix ending in `/*`.
- Exact matches win over prefixes; longer prefixes win over shorter ones.
- An invalid file, rule shape or severity exits `2` (`Usage`) before analysis.
- `[check]` is a table, so `[fmt]` and `[lsp]` can live in the same file later.

### Inline suppressions

```sb
api_key: "literal" @ignore(lint/literal-secret)

@ignore(lint/hardcoded-model)
model: "gpt-test"
```

- A trailing `@ignore(...)` applies to the line that contains it.
- A directive alone on its line applies to the following line.
- Codes are comma-separated and may be exact or a prefix (`lint/*`).
- A directive without codes is ignored, so `@ignore()` cannot hide every rule.
- Markers inside strings, templates and `//` comments are not directives.
- The lexer masks directives before tokenizing, so the grammar and positions are
  unchanged.

### Order

1. Analyzer produces diagnostics.
2. `sam.toml` applies `off` or a new severity.
3. Inline suppressions remove matching diagnostics.
4. `--strict` promotes remaining warnings to errors.

A suppressed or configured-`off` diagnostic is not emitted and does not count
in `summary`.

## 12. Compatibility

- Adding optional fields is compatible.
- Changing `SourceSpan`, the meaning of a code or the report envelope is
  breaking and requires a report `version` bump.
- Codes are public API from the first release.
- `DiagnosticError` is the migration path; producers should not depend on the
  legacy message text once tests cover `diagnostic`.

These rules are part of the shared policy in
[`COMPATIBILITY.md`](./COMPATIBILITY.md) §2.3.

## 13. Package layout

```text
packages/diagnostics/
  package.json
  tsconfig.json
  SPEC.md
  src/
    index.ts
    types.ts
    error.ts
    bridge.ts
    bridge.test.ts
    format.ts
    report.ts
    diagnostics.test.ts
```

- `types.ts` — the contract.
- `error.ts` — `DiagnosticError` and `isDiagnosticError`.
- `bridge.ts` — `createDiagnosticError`, `syntaxError`, `semanticError`, and
  `spanFromMessage`. This is the single bridge for compiler, runtime, and
  analyzer producers.
- `format.ts` — human formatting and deterministic ordering.
- `report.ts` — summary and `DiagnosticReport` construction.
- `index.ts` — public exports.
