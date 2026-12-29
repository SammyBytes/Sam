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
| `lint/literal-secret` | error | A provider `api_key` or `api` `token` written as a string literal instead of `env(...)`. |
| `lint/hardcoded-model` | warning | An agent `model` written as a string literal. |
| `lint/absurd-timeout` | warning | An agent `timeout` above one hour. |
| `lint/absurd-max-tokens` | warning | An agent `max_tokens` above 200000 or below 64. |
| `lint/reasoning-budget` | warning | `reasoning_effort: medium` or `high` with `max_tokens` below 512. |
| `lint/retries-clamped` | warning | An agent `retries` above the runtime limit of 5. |
| `lint/unenforced-schema` | warning | A schema-backed `use` whose provider does not set `strict_schema: true`. |
| `lint/rule-of-two` | warning | Untrusted text and sensitive data reach a step that can also write or send, with no `approve`. |
| `lint/model-chosen-target` | warning | An `api` path placeholder filled from agent output. |
| `lint/store-key-reach` | warning | An encrypted store in a program with an agent that may run commands. |
| `lint/private-grant` | warning | A `use` with `reads`, which sends private values to its model. |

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
- It does not read `sam.toml`; severity overrides belong to the CLI.
- It does not call the runtime or the network. The schema rule only walks the
  parsed program to resolve agents and providers.

## Dependencies and errors

- `@sam-lang/diagnostics`, `@sam-lang/spec` and the compiler AST.
- `RETRY_LIMIT` lives in `spec` so the analyzer and the runtime cannot drift.
- It never throws for a valid parsed program.
