# plan

`sam plan` prints the static call graph of a flow: every agent and check call
site reachable from the entry flow, including both sides of every conditional.
It never executes the program.

## Usage

```bash
sam plan review.sb
sam plan review.sb --flow Repair
sam plan review.sb --json
sam plan review.sb --full --json
```

## API

- `index.ts` — command definition (read, parse, resolve entry flow, print).
- `program/` — `planFlow` walks the AST and builds `PlanReport`.
- `formatPlan.ts` — human tree rendering.
- `renderExpression.ts` — `renderExpression` (display) and `staticString`
  (exact prompts only).

## What it guarantees

- No agent, check, provider, network, filesystem read from the flow or
  worktree effect runs. Only the `.sb` source is read.
- Both branches of an `if` are included when they contain calls.
- A `loop` and a `for` body appear once, annotated with `max_rounds` or the
  iterator, rather than repeated.
- Prompts that depend on parameters or results are reported as `null` (human
  output: `<dynamic>`); only literals and templates made of literals are
  resolved.
- Counts are call sites, not loop repetitions.
- Missing file or bad flags exit `2`; parse or entry-flow errors exit `3`;
  unexpected failures exit `1`.
- Output order follows the AST, so repeated runs are identical.

- Every agent, check, branch, loop and `for` step in `--json` carries an `id`
  of the form `Flow:line:column` (1-based position of the node's first
  character). The same id appears as `node` in `sam run --events`, so a plan
  and a run can be joined. Ids depend on source position and change when the
  file is edited above the node.
- By default an `if`, `for` or `loop` that contains no agent or `check` call is
  omitted. `--full` keeps every `if`, `for` and `loop` (with empty bodies when
  they hold no calls) and gives each an `id`, so hosts can draw and highlight
  control flow that makes no calls. Call counts (`agents`, `checks`) are the
  same with and without `--full`.
## Needs

`needs` lists every variable the entry flow depends on, following the flows it
calls, so a host can ask for exactly what a run will use. Each entry has `env`
(the name), `field`, `of` (the declaration), `agents` (those that depend on it),
`required` and `secret`. Values are never read, and a literal written in the
source is never repeated.

`required` follows the runtime: `model` only for an HTTP `provider` (a local
runner has its own), `workspace` always, `base_url`, `api_key` and `token`
whenever they are declared, `encryption_key` only for a `sqlite` store with
`sensitive` fields. An agent with `auth: "api_key"` needs `ANTHROPIC_API_KEY`
although no `env()` names it. Settings in `sam.toml` are not read.

## What it does not do

- It does not simulate values or estimate tokens; `sam run --dry-run` owns
  that.
- It does not follow a call into another flow. Flows are entry points, not
  callable functions.
- `renderExpression` is a compact display of conditions and bounds, not a
  lossless printer; it can drop optional parentheses.
- It does not print source line numbers yet.

## Dependencies and errors

- `@sam-lang/compiler` for parsing and entry-flow resolution,
  `@sam-lang/diagnostics` for error formatting.
- Entry-flow errors are source errors (`3`), not host errors.

## Compatibility

- The JSON shape (`flow`, `agents`, `checks`, `steps`) is a machine contract;
  adding step kinds is additive, renaming fields is breaking.
