# analyzer

Runs the offline lint rules used by `sam check`. It reads a parsed `ProgramNode`
and returns `Diagnostic` values; it never calls a model, the network, or the
filesystem.

## API

```ts
import { analyze } from "@sam-lang/compiler";

const diagnostics = analyze(program);
```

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
- It does not apply project configuration or inline suppressions yet.

## Dependencies and errors

- `@sam-lang/diagnostics` and the compiler AST.
- It never throws for a valid parsed program.
