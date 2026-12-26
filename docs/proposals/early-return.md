# Proposal: `?`, stop on failure

**Status: proposed, not implemented.** Agreed on 2026-12-26, for 0.15.0.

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
- A failed `check` returns its `exit_code` and `output_tail`.

Open: whether `?` is allowed inside a parallel `for` body, where `return` has its own rules.
