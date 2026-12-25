# IR

A flow between the parser and a backend, with no target language in it.

## API

- `lowerFlow(flow, flowNames, { instrument })` returns a `FlowIR`.

## What it guarantees

- Every loop form, helper name, node id and `return` route is decided here, so
  two backends cannot disagree about them.
- Deterministic: the same program gives the same names and ids.

## What it does not do

- It does not check the program; it runs on a validated AST.
- Declarations (agents, schemas, apis) are not lowered yet: they are data the
  backend reads from the AST.
