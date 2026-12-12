# @sam-lang/diagnostics

Structured diagnostics contract shared by the Sam compiler, `sam check` and the
editor host. It defines positions, spans, severities, stable codes, human
formatting and the versioned JSON report envelope.

The package is pure: no parser, no runtime, no filesystem, no network.

## Usage

```ts
import {
  DiagnosticError,
  createDiagnosticReport,
  formatDiagnostic,
  type Diagnostic,
} from "@sam-lang/diagnostics";

const diagnostic: Diagnostic = {
  code: "lint/literal-secret",
  severity: "error",
  message: 'API key is written literally; use env("ANTHROPIC_API_KEY")',
  span: {
    start: { line: 7, column: 14 },
    end: { line: 7, column: 57 },
  },
  help: "Declare the key in the environment and reference it.",
};

throw new DiagnosticError(diagnostic);
```

```ts
const report = createDiagnosticReport([
  { file: "review.sb", diagnostics: [diagnostic] },
]);
// { version: 1, files: [...], summary: { error: 1, warning: 0, ... } }
```

## API

- `Diagnostic`, `DiagnosticSeverity`, `SourcePosition`, `SourceSpan`,
  `RelatedInformation` — the contract.
- `DiagnosticError`, `isDiagnosticError` — bridge for code that throws.
- `formatDiagnostic(diagnostic, { file })` — deterministic human output.
- `sortDiagnostics(diagnostics)` — orders by line, column, code, message.
- `createDiagnosticReport(files)` — versioned `sam check --json` envelope.
- `summarizeDiagnostics(diagnostics)` / `emptySummary()`.

## What it guarantees

- Positions are 1-based lines and columns, counted in UTF-16 code units; spans
  are end-exclusive.
- Diagnostics are immutable values and serialize with `JSON.stringify`.
- Formatting and report construction are deterministic.
- `--json` reports carry `version: 1` and a computed summary.
- A diagnostic without a span is valid and renders at file level.

## What it does not do

- It does not parse `.sb`, build an AST or run rules.
- It does not know about LSP enums, URIs or JSON-RPC.
- It does not read configuration files or apply suppressions. The host filters
  before emitting.

## Dependencies and errors

- No dependencies.
- `DiagnosticError` is the only error type; it carries a `Diagnostic`.

## Compatibility

- Adding optional fields is compatible.
- Changing `SourceSpan`, the meaning of a code or the report envelope is
  breaking and needs a report `version` bump.
- Codes are public API and are never reused.
