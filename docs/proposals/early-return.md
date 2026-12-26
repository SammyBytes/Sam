# Proposal: `?`, stop on failure

**Status: implemented** (unreleased, 0.15.0).

Flows repeat the same three lines after every call:

```sb
let spec = use Specifier<Spec>(task)
if (!spec.ok) { return spec }
let design = use Architect<Design>(spec.value.scope)
```

With `?`, a failed result ends the flow and is returned as it is; a successful one gives its value:

```sb
let spec = use Specifier<Spec>(task)?
let design = use Architect<Design>(spec.scope)?
```

- Applies to anything with `ok`: `use`, `call`, `check`, `publish` and MCP calls.
- Without `?` nothing changes, which is how a flow reacts to a failure instead of stopping.
- Inside a `for` or `loop` it ends the flow, not the round, like `return`.
- A failed `check` returns its `exit_code` and `output_tail`. A check has no `value`, so `let run = check Tests?` keeps
  the whole result.
- It follows `use`, `call`, `check` or `publish` in a `let` or on its own line, not inside another expression.
- Inside a parallel `for` it is an error: one item cannot end the flow for the others.
