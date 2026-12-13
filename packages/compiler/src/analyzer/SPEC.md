# analyzer

Runs the offline lint rules used by `sam check`. It reads a parsed `ProgramNode`
and returns `Diagnostic` values; it never calls a model, the network, or the
filesystem.

## API

```ts
import {
  analyze,
  applySuppressions,
  matchesDiagnosticCode,
  parseSuppressions,
} from "@sam-lang/compiler";

const diagnostics = analyze(program);
const filtered = applySuppressions(
  diagnostics,
  parseSuppressions(source),
);
```

`matchesDiagnosticCode(pattern, code)` implements exact and `lint/*` matching.
`parseSuppressions(source)` reads `@ignore(...)` directives without treating
markers inside strings, templates or `//` comments as directives.
`applySuppressions` removes diagnostics whose span starts on the target line and
whose code matches. A trailing directive targets its own line; a standalone
directive targets the next line.

## Rules

| Code | Severity | Produces |
|---|---|---|
| `lint/literal-secret` | error | A provider `api_key` written as a string literal instead of `env(...)`. |
| `lint/hardcoded-model` | warning | An agent `model` written as a string literal. |
| `lint/absurd-timeout` | warning | An agent `timeout` above one hour. |

Codes are stable and are never reused. `--strict` promotion belongs to the host,
not to this module.

## What it guarantees

- Deterministic output, ordered by position, code, and message.
- No I/O and no model or network calls.
- Diagnostics carry the property's `span` when the parser recorded one.
- Adding a rule never changes an existing code.

## What it does not do

- It does not parse or read files.
- It does not decide the process exit code or print anything.
- It does not read `sam.config.json`; severity overrides belong to the CLI.
- It does not run rules that need whole-project knowledge or the runtime.

## Dependencies and errors

- `@sam-lang/diagnostics` and the compiler AST.
- It never throws for a valid parsed program.
