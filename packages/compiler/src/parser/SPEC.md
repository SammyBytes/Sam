# parser

Turns tokens into Sam's typed AST and validates the structure of the program.

## Usage

```ts
const ast = new Parser(tokenize(source)).parse();
const flow = resolveEntryFlow(ast);
```

## API

- `Parser` — `parse(): ProgramNode`.
- `parse*` per declaration: schema, provider, agent, flow.
- `validators` — scoping, control-flow and call rules.

## What it guarantees

- A stable AST per language edition.
- Errors with the line and name of the failing declaration.

## What it does not do

- It does not generate code or execute. It does not read files either: the
  parser receives text.

## Dependencies and errors

- `@sam-lang/spec`, lexer.
- `SyntaxError`, `ValidationError`.

## Compatibility

- Changing the shape of the AST is breaking for codegen and for `sam ast`.
