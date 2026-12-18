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
export class FormatterInvariantError extends Error {}
```

## What it guarantees

- The same input always produces the same output. Formatting is idempotent:
  `formatSource(formatSource(source)) === formatSource(source)`.
- The parsed AST is unchanged, except for source spans. The formatted output is
  parsed again and compared with the original AST before it is returned.
- Comments and `@ignore(...)` directives survive formatting and keep their
  suppression line. A trailing comment stays after the token it follows, even
  when the input puts several constructs on one line.
- String and template literals keep their original escapes; the formatter never
  decodes and re-encodes them.
- Non-empty output always ends with exactly one newline.
- The input is parsed with the compiler's parse-only mode, so semantic errors
  (undeclared types, unused providers, unresolved references) do not block
  formatting. Syntax errors are still rejected before any text is emitted.
  Rules that run while parsing a declaration, such as required properties or
  unknown property values, also still reject the source.

## Canonical style

The style is fixed, not configurable:

- Two spaces per nesting level.
- One blank line between top-level declarations.
- At most one preserved blank line inside a block.
- Canonical commas and no optional semicolons.

There are no style modes. A future edition may change the canonical style, but
the formatter does not read `sam.toml` or per-project preferences today.

## What it does not do

- It does not rename identifiers, reorganize declarations or change semantics.
- It does not read `sam.toml` or apply per-project style options.
- It does not write files or print output. The `sam fmt` command in
  `@sam-lang/cli` owns I/O and exit codes.
- It does not format programs with syntax errors.
- It does not run cross-declaration semantic validation; invalid references do
  not block formatting. Validation-only problems that a declaration parser
  checks inline (required properties, unknown values) still do.

## Dependencies and errors

- `@sam-lang/compiler` for the lexer and parser.
- Throws the compiler's `DiagnosticError` when the source has a syntax error
  or breaks a rule enforced while parsing a declaration.
- Throws `FormatterInvariantError` when the printer emits text that does not
  parse or that changes the AST. This is an internal tool failure, not a source
  error.

## Compatibility

- Changing the canonical output is a formatting change, not a semantic one, but
  it can break `sam fmt --check` baselines on existing repositories.
- The public API is `formatSource` and `isFormatted`; internal modules may move.

The shared SemVer, deprecation and migration policy is in
[docs/COMPATIBILITY.md](../../docs/COMPATIBILITY.md).
