# domain

Pure types and functions about a flow. No Solid, no DOM, no Tauri.

## API

- `plan.ts` — `Plan` and `Step` (agent, check, branch, loop, for);
  `parsePlan(json)` validates what `sam plan --json --full` prints;
  `flowsFromAmbiguity(message)` reads the flow names from sam's "multiple public
  flows" error.
- `diagnostics.ts` — `parseDiagnostics(report)` flattens `sam check --json`,
  worst first, then by position.
- `brand.ts` — `brandOf(agent)` picks `claude`, `openai` or `generic` from the
  runner, provider and model.
- `layout.ts` — `layoutPlan(plan)` puts a plan on a grid: a start card, steps
  left to right, `then` above `else`, loop and `for` bodies after their card.

## What it guarantees

- Invalid input from sam throws `Unexpected plan from sam: ...`, never a
  half-typed object.
- Every edge joins two existing cards, edge and card ids are unique, and no two
  cards share a grid cell.
- A branch side with no steps is skipped by an edge from the branch itself.

## What it does not do

- No pixel positions: the graph layer turns cells into pixels.
- It does not know how sam is called; that is `host`.
