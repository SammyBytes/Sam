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
- The parser catalog (`AGENT_PROPERTIES`, `CAPABILITY_PROPERTY_NAMES`,
  `CHECK_PROPERTIES`, `PROVIDER_PROPERTIES` and enum values) is the shared
  source for editor completion. The parser and the catalog never keep separate
  lists.

## What it guarantees

- It depends only on `@sam-lang/spec` and `zod`; never on the runtime.
- Same AST and same code for the same input.

## What it does not do

- It does not execute flows and does not read the environment or the network.
  That lives in the runtime and the host.

## Dependencies and errors

- `@sam-lang/spec`, `zod`.
- `SyntaxError` / `ValidationError` with line and declaration name.

## Compatibility

- Changing the public AST or the emitted TypeScript is breaking.
