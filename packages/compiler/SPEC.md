# @sam-lang/compiler

Turns a `.sb` program into TypeScript: lexing, parsing, validation and code
generation. It executes nothing.

## Usage

```ts
import { Parser, generateCode, tokenize } from "@sam-lang/compiler";

const ast = new Parser(tokenize(source)).parse();
const ts = generateCode(ast, { sourceDir: "." });
```

## API

- `tokenize` / `lexer` — text to tokens.
- `Parser` / `parser` — tokens to a typed AST. `parse()` validates;
  `parseOnly()` skips semantic rules. `validateProgram(ast)` exposes the
  validation step for editor hosts.
- `generateCode` / `codegen` — AST to TypeScript.
- `resolveEntryFlow`, `coerceCliArgs` — flow selection and arguments.
- `buildSemanticModel` / `semantics` — shared, deterministic model of
  declarations, scopes, best-effort types and resolved references. Editors use
  it for completion, hover, definition, references and rename. It lives in
  [`src/semantics`](./src/semantics/SPEC.md) and never validates or throws.
- The parser catalog (`AGENT_PROPERTIES`, `CAPABILITY_PROPERTY_NAMES`,
  `CHECK_PROPERTIES`, `PROVIDER_PROPERTIES` and enum values) is the shared
  source for editor completion. The parser and the catalog never keep separate
  lists.

## What it guarantees

- It depends only on `@sam-lang/spec` and `zod`; never on the runtime.
- Same AST and same code for the same input.
- `buildSemanticModel` is deterministic, best-effort and only reads the parsed
  program.
- AST declaration and reference spans are 1-based and end-exclusive.

## What it does not do

- It does not execute flows and does not read the environment or the network.
  That lives in the runtime and the host.
- The semantic model does not validate names or infer expression types beyond
  `use`, `check`, literals, arrays, identifiers, templates and boolean
  operators.

## Dependencies and errors

- `@sam-lang/spec`, `zod`.
- `SyntaxError` / `ValidationError` with line and declaration name.

## Compatibility

- Changing the public AST or the emitted TypeScript is breaking.
- Semantic model additions are additive; removing fields, changing span
  conventions or changing id prefixes is breaking.

The shared SemVer, deprecation and migration policy is in
[docs/COMPATIBILITY.md](../../docs/COMPATIBILITY.md).
