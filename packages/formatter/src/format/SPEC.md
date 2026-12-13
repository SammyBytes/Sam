# format

Formatting pipeline: validate the program, recover comments and directives,
merge them with the token stream and print canonical Sam source.

## Usage

```ts
const output = formatSource(source);
```

## API

- `formatSource(source: string): string` — format and return canonical text.
- `isFormatted(source: string): boolean` — compare against canonical text.

## What it guarantees

- Validation happens before formatting, so malformed input is never rewritten.
- Trivia is emitted at its original line: trailing comments stay trailing,
  standalone comments stay on their own line.
- Indentation is two spaces per nesting level; declarations are separated by a
  single blank line.
- The output is idempotent.

## What it does not do

- It does not perform I/O or apply configuration. That belongs to the CLI.

## Dependencies and errors

- `@sam-lang/compiler` (`tokenize`, `Parser`).
- Propagates `DiagnosticError` from parsing.

## Compatibility

- Module boundaries are internal. Only the package root is public API.
