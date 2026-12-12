# diagnostics (compiler)

Bridges the compiler's legacy `Error` throws to `DiagnosticError` from
`@sam-lang/diagnostics`.

## API

- `syntaxError(message, span?)` — throws a diagnostic with code `syntax`.
- `semanticError(message, span?)` — throws a diagnostic with code `semantic`.
- `spanFromMessage(message)` — best-effort span extraction from an existing
  message.

## What it guarantees

- The original message is preserved as `DiagnosticError.message`, so callers and
  tests keep working during the migration.
- The structured message has no location suffix; the location lives in
  `diagnostic.span`.
- When no explicit span is passed, `line N[, column M]` is read from the message.
- Diagnostics are always severity `error`.

## What it does not do

- It does not validate AST nodes or add spans to them. That is a later slice.
- It does not assign fine-grained rule codes; the first migration uses `syntax`
  and `semantic`.

## Dependencies and errors

- `@sam-lang/diagnostics`.

## Compatibility

- Helper signatures are compiler-internal. The observable contract is
  `DiagnosticError` and its `diagnostic`.
