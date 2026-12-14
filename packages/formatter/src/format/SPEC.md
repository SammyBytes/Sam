# format

Formatting pipeline: validate the program, recover comments and directives,
merge them with the token stream, print canonical Sam source and verify the
result against the original AST.

## Usage

```ts
const output = formatSource(source);
```

## API

- `formatSource(source: string): string` — format and return canonical text.
- `isFormatted(source: string): boolean` — compare against canonical text.
- `FormatterInvariantError` — thrown when the printed output fails verification.

## What it guarantees

- Validation happens before formatting, so malformed input is never rewritten.
- The output is re-parsed and compared with the input AST, ignoring spans.
  A mismatch produces `FormatterInvariantError` and never returns partial text.
- Trivia is emitted at its original line: trailing comments stay trailing,
  standalone comments stay on their own line.
- Indentation is two spaces per nesting level; declarations are separated by a
  single blank line.
- The output is idempotent.

## What it does not do

- It does not perform I/O or apply configuration. That belongs to the CLI.
- It does not accept semantically invalid programs while they parse; the
  compiler's `Parser` currently validates the whole program.

## Dependencies and errors

- `@sam-lang/compiler` (`tokenize`, `Parser`).
- Propagates `DiagnosticError` from parsing.
- Throws `FormatterInvariantError` when the printer breaks AST equality or
  emits unparseable text.

## Compatibility

- Module boundaries are internal. Only the package root is public API.
