# parser

Turns tokens into Sam's typed AST and validates the structure of the program.

## Usage

```ts
const ast = new Parser(tokenize(source)).parse();
const flow = resolveEntryFlow(ast);

// Editor-style partial analysis: skip semantic validation for now.
const parsed = new Parser(tokenize(source)).parseOnly();
validateProgram(parsed);
```

## API

- `Parser` — `parse(): ProgramNode` (parse + validate) and
  `parseOnly(): ProgramNode` (syntax only).
- `parse*` per declaration: schema, provider, agent, flow.
- `validateProgram(program)` — semantic validation, exported for hosts that
  parse and validate in separate steps. Throws a `DiagnosticError`.
- `validators` — scoping, control-flow and call rules.

## What it guarantees

- A stable AST per language edition.
- Errors with the line and name of the failing declaration.
- Declaration nodes carry `span` (first keyword through closing brace) and
  `nameSpan` (the declared name). Schema, agent, provider, flow, check and
  capability declarations include both. Schema fields and all declaration
  property nodes carry `span` from the name through the value. Spans are
  1-based UTF-16, exclusive end, and are excluded from formatter AST equality.
- `parseOnly()` never runs semantic validation; `parse()` always does.

## What it does not do

- It does not generate code or execute. It does not read files either: the
  parser receives text.

## Dependencies and errors

- `@sam-lang/spec`, lexer.
- `SyntaxError`, `ValidationError`.

## Compatibility

- Changing the shape of the AST is breaking for codegen and for `sam ast`.
