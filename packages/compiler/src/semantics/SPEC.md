# @sam-lang/compiler/semantics

Shared semantic model for editors and tools. It turns a `ProgramNode` into
declarations, lexical scopes, best-effort types and resolved references. It
never parses, validates, executes or reads the environment.

## Usage

```ts
import { Parser, buildSemanticModel, tokenize } from "@sam-lang/compiler";

const program = new Parser(tokenize(source)).parseOnly();
const model = buildSemanticModel(program);

model.declarations; // schemas, providers, agents, flows, checks, capabilities
model.scopes; // module, flow, loop and for scopes
model.references; // use/check/type/variable usages with source spans
```

## API

- `buildSemanticModel(program)` — returns `{ declarations, scopes, references }`.
- `bindingById` / `scopeAt` / `visibleBindingsAt` — find bindings in scope;
  completion uses the visible names, innermost first and only after their
  declaration.
- `declarationById` — lookup by stable id.
- `declarationAt` / `bindingAt` / `referenceAt` — lookup by 1-based position.
- `referencesTo` — every reference that points at a declaration or binding.
- `schemaNames` — declared schema names, in source order.

## What it guarantees

- It is deterministic and best-effort: it never throws for a parsed program and
  leaves unresolvable targets undefined.
- Declaration ids are stable: `<kind>:<name>`. Binding ids are unique per
  binding site.
- Spans are 1-based and end-exclusive, matching `@sam-lang/diagnostics`.

## What it does not do

- It does not infer expression types beyond `use`, `check`, literals, arrays,
  identifiers, templates and boolean operators.
- It does not resolve member access (`value.field`) or capability list entries.
- It does not validate names; `Parser.parse()` still owns validation.

## Dependencies and errors

- `@sam-lang/diagnostics` for span types only.
- It has no runtime dependencies and does not throw for a valid AST.

## Compatibility

- The model is additive: new fields and reference kinds may appear in a minor
  release. Removing a field or renaming an id prefix is breaking.
