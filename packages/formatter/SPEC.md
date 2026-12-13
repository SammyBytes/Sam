# @sam-lang/formatter

Deterministic formatter for Sam (`.sb`) source. It parses the program, then
re-emits it with canonical indentation, spacing and line breaks while keeping
comments, `@ignore(...)` directives and string escapes intact.

The package is pure: it receives text and returns text. It does not read files,
write files, inspect the environment or call a model.

## Usage

```ts
import { formatSource, isFormatted } from "@sam-lang/formatter";

const output = formatSource(source);
if (!isFormatted(source)) {
  // `sam fmt` would rewrite the file.
}
```

## API

```ts
export function formatSource(source: string): string;
export function isFormatted(source: string): boolean;
```

## What it guarantees

- The same input always produces the same output. Formatting is idempotent:
  `formatSource(formatSource(source)) === formatSource(source)`.
- The parsed AST is unchanged, except for source spans.
- Comments and `@ignore(...)` directives survive formatting.
- String and template literals keep their original escapes; the formatter never
  decodes and re-encodes them.
- Non-empty output always ends with exactly one newline.
- Invalid input is rejected before any text is emitted.

## What it does not do

- It does not rename identifiers, reorganize declarations or change semantics.
- It does not read `sam.toml` or apply per-project style options.
- It does not write files or print output. The `sam fmt` command in
  `@sam-lang/cli` owns I/O and exit codes.

## Dependencies and errors

- `@sam-lang/compiler` for the lexer and parser.
- Throws the compiler's `DiagnosticError` when the source is not a valid
  edition program.

## Compatibility

- Changing the canonical output is a formatting change, not a semantic one, but
  it can break `sam fmt --check` baselines on existing repositories.
- The public API is `formatSource` and `isFormatted`; internal modules may move.
