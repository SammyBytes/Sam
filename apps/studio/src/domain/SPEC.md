# domain

Pure types and functions about a flow. No Solid, no DOM, no Tauri.

## API

### `parsePlan(json)`

Validates what `sam plan --json --full` prints and returns a `Plan`.

- The input is an object with `flow` (text), `agents` (number), `checks`
  (number) and `steps` (list).
- Every step is an object with a text `id` and a text `kind`, one of:
  - `agent`: `agent` (text), `variant` (`"safe"` or `"unsafe"`); optional
    `schema`, `runner`, `provider`, `model` (text).
  - `check`: `name` (text); optional `command` (text).
  - `branch`: `condition` (text), `then` and `else` (lists of steps).
  - `loop`: `maxRounds` (text), `body` (list of steps).
  - `for`: `iterator` and `iterable` (text), `parallel` (boolean), `body`
    (list of steps).
- Any other `kind`, a missing or mistyped required field, or a non-object at
  the top level throws an `Error` whose message starts with
  `Unexpected plan from sam:`.
- Optional text fields that are absent stay absent. A `variant` other than
  `"unsafe"` is read as `"safe"`. A `parallel` that is not `true` is `false`.

### `flowsFromAmbiguity(message)`

Reads sam's error `Ambiguous entry point: found multiple public flows (A, B).
Define 'flow main()' or specify one with '--flow <name>'.` and returns the flow
names in order (`["A", "B"]`), trimmed. Any message without the words
`multiple public flows (...)` returns `[]`.

### `parseDiagnostics(report)`

Reads the `sam check --json` report: an object with `files`, a list whose items
have `diagnostics`. Each diagnostic has `code`, `severity`, `message` and
`span.start.line` / `span.start.column`. Returns one flat list across all files,
each item `{ code, severity, message, line, column }`.

- Severity is one of `error`, `warning`, `info`, `hint`; any other value is
  reported as `error`.
- The list is sorted by severity (errors first, then warnings, info, hint), then
  by line, then by column.
- A report with no `files` list throws.

### `brandOf(agent)`

Takes `{ runner?, provider?, model? }` and returns who serves the model:
`"claude"`, `"opencode"`, `"openai"`, `"openrouter"`, `"groq"`, `"ollama"` or
`"generic"`. `provider` and `model` are compared case-insensitively; `runner` is
not, because runner names are lowercase identifiers in the language. The first
rule that applies wins:

- `claude` or `opencode` when `runner` is exactly that (so `CLAUDE` is not).
- `openrouter`, `openai`, `groq` or `ollama` when the provider contains that
  name, tried in that order (provider blocks are named by whoever writes the file).
- `claude` when the provider contains `anthropic`, or the model contains `claude`.
- `openai` when the model (or the part after a `/`) starts with `gpt`, `chatgpt`,
  or `o` followed by a digit.
- Otherwise `generic`.

### `layoutPlan(plan)`

Returns `{ nodes, edges }` on a grid. A node has `id`, `kind`, `title`,
`col`, `row`, and optionally `detail` and `brand`.

- A start card (`id: "start"`, `kind: "start"`, `title` = the flow name) is at
  column 0, row 0.
- Steps run left to right: each step takes the next free column after the
  previous one, on the same row, and an edge joins each step to the one before.
- Titles and details: an `agent` has `title` = its name and `detail` = its model,
  else its runner, else its provider; a `check` has `title` = its name and
  `detail` = its command; a `branch` has `title` `"If"` and `detail` = its
  condition; a `loop` has `title` `"Loop"` and `detail` `"up to N rounds"` with
  N = `maxRounds`; a `for` has `title` `"For each"` and `detail`
  `"<iterator> in <iterable>"`, followed by ` (parallel)` when parallel.
- Only agents have a `brand` (from `brandOf`).
- A `branch`: its `then` steps start one column to the right on the branch's own
  row, joined by an edge labelled `then`; its `else` steps start one column to
  the right on the first row below the `then` lane (at least one row below the
  branch), joined by an edge labelled `else`. The step after the branch takes
  the column after the widest lane, and is joined from the last card of each
  non-empty lane. An empty lane is skipped: the branch card itself is joined to
  the next step.
- A `loop` or `for`: its body starts one column to the right on its row, joined
  by an edge labelled `repeat` (loop) or `each` (for). The next step is joined
  from the loop or `for` card (the body can be skipped) and from the last card
  of the body.
- `groups`: for each `loop` or `for` whose body has at least one step, one entry
  `{ id, kind, members, ends, level }` where `id` is the loop's id, `kind` is
  `"loop"` or `"for"`, `ends` are the ids of the cards where one pass of the body
  can end (the same cards that connect to what follows the loop, minus the loop
  card itself), `members` are the ids of
  every card of its body (cards of branches and loops nested in the body
  included, the loop card itself and anything after the loop excluded), and
  `level` is 0 when no loop is nested inside it, else one more than its deepest
  nested loop. A loop with an empty body has no group.
- No two edges share the same source and target; no two cards share a grid cell,
  also for stacked or nested branches; every edge joins two existing cards and
  every id is unique.

## What it guarantees

- Invalid input from sam throws, never a half-typed object.
- Nothing here reads files, runs processes or touches the DOM.

## What it does not do

- No pixel positions: the graph layer turns cells into pixels.
- It does not know how sam is called; that is `host`.

## Run (`run.ts`)

- `parseRunEvent(line)` reads one line of `sam run --events-verbose`; unknown or
  malformed lines give `null` (newer events never break the app).
- `reduceRun(state, event)` folds events into a `RunState`: per-call status, run
  count, duration, usage, retry, error, and (verbose) prompt and output; marks and
  round counts for `if`/`for`/`loop`; the run total from `run:end` replaces the sum.
  `cancelRun` marks what was running as stopped.
- `nodeRun(state, id)` is what a card shows: status and a note (`×2`, `round 3`,
  `retry 1`). Control-flow nodes are running between `enter` and `exit`.
- `findStep(plan, id)` (plan.ts) finds a step at any depth.

## Examples (`examples.ts`)

`EXAMPLES` lists the flows that ship with the app, with a title and a note for each.
`availableExamples(paths)` keeps those found among the bundled files, in display
order, each with its path. A bundled file that is not listed is not offered.

## Project names (`project.ts`)

`projectNameProblem(name)` says why a name cannot be a project folder (empty, over 64
characters, starting with a dot, or anything but letters, numbers, dots, dashes and
underscores), or `null`. The native side checks the same rule and is the one that counts.

## Commands (`commands.ts`)

- `Command` — `id`, `title`, `group`, optional `keys` (`mod+o`, `escape`; `mod` is Ctrl, or Cmd on a Mac),
  `enabled()` and `run()`. A command that is not enabled is not offered.
- `matchesShortcut(event, keys)` — modifiers must match exactly: an extra Shift or Alt is another shortcut.
- `showShortcut(keys, mac)` — `Ctrl O`, or `⌘ O` on a Mac.
- `rankCommands(items, query)` — those whose title matches, best first: the start of a word, then inside
  a word, then letters in order. An empty query keeps the original order; ties keep it too.
- `suggestCommands(items, uses, limit = 5)` — what to offer before typing: the most used first, then the rest in their original order.

## Replay (`replay.ts`)

A run is the list of its events, each with `t` (ms into the run). From it, any moment can be rebuilt.

- `stateAt(events, n)` — the run as it was after the first `n` events (clamped to `0..length`).
- `timeAt(events, n)` — `t` of the last event shown (0 before any).
- `firstFailure(events)` — the `n` that shows the first failed step, failed end or stop; `null` if none.
- `replayDelay(events, i, speed)` — real gap before event `i`, kept between 120 and 900 ms, divided by `speed`.
- `run:stopped` is an event of ours (the person stopped it, or the stream ended without `run:end`); it reduces like a cancel.

## Environment (`env.ts`)

- `envNeeds(source, plan)` — the `env("NAME")` variables read by the `provider` and `agent` blocks of the agents the plan can call (inside branches, loops and for-each too), in order of first use, without repeats. Comments are ignored; a `//` inside a string (a URL) is not a comment. Other agents and providers of the file do not count.

## Source and locating (`source.ts`, `locate.ts`)

- `blocks(source)` — the top-level `provider`, `agent` and `schema` blocks with their first and last line and body (comments removed, line numbers kept). A light reading, not a parser.
- `cardAt(source, plan, line)` — the card for something at `line`: the step written on that line, else the first step that calls the agent (or uses the provider or schema) whose block contains it; `null` when none.
- `explainStartFailure(message)` — sam's "expects N argument(s), got M" said as "the flow needs an input / takes no input" and where to type it; any other message unchanged.

## Layout file (`layout-file.ts`)

Where the person put the cards, kept in `<file>.sb.layout.json` next to the flow, never inside the `.sb`.

- `pathsOf(plan)` — card id → path (`start`, `2`, `1.then.0`, `2.body.0.body.0`). Positions are keyed by path, not id: ids contain line numbers, which move whenever the file is edited.
- Format: `{ "version": 1, "flows": { "<flow>": { "down": { "<path>": {x, y} }, "right": { … } } } }`: per flow and per reading direction, which are different drawings.
- `parseLayout(text)` — anything unreadable or unexpected is an empty layout (it is a preference, never an error); bad entries are dropped, good ones kept.
- `withSpots` / `serializeLayout` — an empty drawing disappears, and with nothing left there is no text (`null`): the file is removed.

- `rewrite/settings`: the panel's view of an agent's properties (`settingsOf`: label, hint, text without quotes) and `valueFor`/`newValue` to turn typed text back into the file's text. `rewrite/properties` also corrects sam's span of strings with escapes (sam ends it early).

- `rewrite/settings` offers each setting only on the kinds of agent the compiler accepts it on (`AGENT_SETTINGS[].for`; claude: no temperature/max_tokens/retries; others: no max_turns/max_budget_usd; a provider agent must keep its model) and a test compares this with the real `sam`. `models.modelSuggestions(kind, provider)` is Studio's own, updatable list of model names shown as suggestions; any other name can be typed.

- `guide`: `TOUR` (steps in plain words, each pointing at a `data-tour` target and saying what the app must prepare first), `LESSONS`, `SHORTCUTS`. Tests keep the words free of jargon.

- `rewrite/statements`: `findStatement(ast, line, column)` finds the `if`/`for`/`loop` of a card (a card id ends in the line and column of its statement), `setCondition` replaces what is between the parentheses of an `if` (strings and nested parentheses respected), `setOptions`/`setLoopRounds` set or remove entries of a `with { ... }` clause, adding the clause before the body or dropping it when empty. `plan.countAgentUses` counts the cards that call an agent.

- `rewrite/agent.changeHowItRuns(source, ast, agent, target)` switches an agent between a local runner and a provider (or between providers) in one set of edits: it swaps `runner`/`workspace` and `provider`, drops the settings the new way does not accept, keeps the rest (comments included), declares a provider the file lacks (`rewrite/declarations`, presets that read `<NAME>_BASE_URL`/`<NAME>_API_KEY` from the environment) and removes a provider no agent uses any more, because sam refuses an unused provider. Edits at the same place apply in the order listed.

- `library.libraryOf(ast)` lists what a file declares for people: providers (with the environment variables they read and the agents that use them), agents (runner or provider, model) and schemas (fields).

- `rewrite/insert.addStep(source, ast, flow, afterId, step)` adds a call to an agent, a check, a decision, a for-each or a loop on its own lines right after the card `afterId` (same block, same indentation) or at the end of the flow before its `return`. It names variables so none repeats, feeds the new call the previous step's result (or the flow's input) and refuses when the neighbour shares its line with other code. `library.libraryOf` also lists the declared checks.

- `rewrite/wrap.wrapSteps(source, ast, flow, ids, wrapper)` puts neighbouring steps of one block inside a new decision, for-each or loop (indented one level, line endings kept); a card inside a decision stands for the whole decision; steps in different places or with a gap are refused. `declarations.addAgent` declares a Claude Code agent after the last one, `renameAgent` renames the declaration and every `use` of it, `agentNameProblem` explains an unusable name.

- `rewrite/insert.addStep(..., "before")` adds the step right before a card (inside its block, taking what ran before as input, or the flow's input when it is the first), which is what the "+" on an arrow means. `addable.addableGroups/filterGroups` list and search the steps that can be added.

- `layoutPlan(plan, { slots })`: with `slots`, an empty branch or loop body gets a `slot` card (id `<card>#then|#else|#body`) hanging off its card, which also draws the frame of an empty loop. `insert.addInto` puts a step inside such a place (an `if` without else gets one; a for-each body is fed its item). `statements.MOST_ROUNDS` (20) caps the rounds Studio will write for a loop, and `addAgent` gives every new agent a timeout, a turn limit and a money limit: everything Studio creates has a limit.

- `rewrite/remove`: `describeRemoval(source, ast, flow, id)` says what removing a step would lose (steps inside, later mentions of its result, whether it can be removed while keeping what is inside); `removeStep(..., "all" | "keep")` removes its lines, or only the decision/loop around the steps inside (they move one level out). Refuses a step that shares its line with other code.

- `carry.carrySpots`: when the flow changes shape (a step added, removed, wrapped, undone) the old and new plans are lined up by what the cards are (longest common run of kind/agent/check), so every card keeps where it was (or where the automatic layout had it: nothing jumps), a card with no old place goes where `expected` says or next to the card before it, sliding sideways while that spot is taken.

- `layout-file` also keeps `drafts` per flow: steps put on the canvas (`Draft`: id, step, x, y) that are not in the `.sb` until they are tied. `draftsFor`, `withDrafts`; unreadable drafts are ignored.

- `rewrite/remove.planRemoval`: several steps in one change; a step inside a removed one goes with it. A `return` that gave back a removed result is pointed at the closest earlier agent result that stays (only for `x`, `x.value`, `x.ok`); otherwise the `return` is removed.

- `rewrite/duplicate`: `copyStep` / `pasteStep`. The copy gets fresh variable names; pasting is refused where a name the step reads does not exist.

- A plain edge that leaves a decision because that side is empty says which output it is (`GraphEdge.out`).
