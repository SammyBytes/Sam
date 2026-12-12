# pipeline

Composes the compiler stages with the Composite pattern: a single stage and a
group of stages are treated the same.

## Usage

```ts
const compiler = sequence("compiler", lex, parse, validate, emit);
const output = compiler.run(source);
```

## API

- `Pass<TIn, TOut>` — contract of a stage (`name`, `run`).
- `pass(name, fn)` — a stage from a function.
- `PassSequence` / `sequence` — a group that is also a `Pass`.

## What it guarantees

- Stages run in order; the first one to fail stops the chain.
- The stage list is copied: mutating the original array does not change the
  pipeline.
- A group can be nested like any other stage.

## What it does not do

- It knows no concrete stages and no AST. It depends only on the `Pass`
  contract.

## Dependencies and errors

- No dependencies. It propagates the error of the failing stage.

## Compatibility

- Changing `Pass` or `PassSequence` is breaking for the compiler.
