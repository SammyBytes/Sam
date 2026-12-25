# run

`sam run` command: reads the `.sb` file, prepares the flow and executes it in a
temporary module.

## Usage

```bash
sam run review.sb "diff"
git diff | sam run review.sb
sam run review.sb --dry-run
sam run review.sb --json
sam run review.sb --events
sam run review.sb --events --dry-run
sam run review.sb --events-verbose
```

## API

- `args.ts` — `extractFlowArgs`.
- `dryRun.ts` — request types and `DryRunCollector`.
- `dryRunRuntime.ts` — `createDryRunRuntime` (mocks and forced agent failures).
- `dryRunCheck.ts` — `createDryRunCheck` (recorded check results).
- `dryRunPolicy.ts` — `parseOutcomeSelector`, `outcomeFor`,
  `validatePolicyNames`; turns `--dry-run-check`/`--dry-run-agent` into a
  queryable policy.
- `dryRunFormat.ts` — `formatDryRunReport`.
- `input.ts` — `readSource`, `readPipedStdin`, `MissingSourceFileError`.
- `program.ts` — `prepareProgram` (parse, entry flow, coercion);
  `InvalidFlowArgsError` separates invalid arguments from source errors.
- `execute.ts` — `executeProgram` (codegen, temporary module, global runtime,
  usage and `runtime.dispose()`).
- `output.ts` — `reportResult` (string, JSON or error with the exit code of its
  category).
- `run.ts` — orchestration only; it contains none of the logic above.

## What it guarantees

- The temporary file is always deleted, even if the flow fails.
- The runtime is always disposed, so no runner processes are left alive.
- A failed `Result` writes its error to stderr and exits with the stable code of
  its category (`2` usage, `3` compilation, `4` agent, `5` timeout, `6`
  provider, `7` permission, `8` capability, `9` budget, `10` file).
- A `check` with `ok: false` is data, not a failed `Result`: it is printed as
  JSON and the command exits `0` if the flow returns it.
- Reading stdin only happens when there are no positional arguments and stdin is
  not a TTY. `--no-stdin` never reads it: a host that keeps stdin open without
  writing to it (a desktop app) would otherwise wait for it forever.
- `--events`, `--events-verbose` and `--no-stdin` are options of `run`, never
  flow arguments, with or without `--`.
- `--dry-run` never starts a runner process, provider request, check, worktree
  or publish operation. Agents return schema-shaped mocks and checks return
  `{ ok: true, exit_code: 0 }` unless a selection flag forces a failure.
- `--dry-run-check` and `--dry-run-agent` choose the synthetic outcome globally
  or per declared name; they require `--dry-run` and reject unknown names.
- `--json` emits `{ result, usage, error?, stop_reason?, dry_run? }`.

## Event stream (`--events`)

`--events` turns stdout into a machine-readable stream of what the run did, one
JSON object per line (NDJSON), written as each event happens. It exists so a
host such as a visual editor can show progress live.

- With `--events`, stdout carries only events. The flow result is not printed;
  it is summarized in the final `run:end` event. Human text such as `--report`
  and dry-run summaries stays on stderr.
- `--events` and `--json` both own stdout, so combining them is a usage error:
  exit `2`, nothing on stdout.
- Failures before the run starts (missing file, bad arguments, compile errors)
  keep their normal stderr message and exit code and write no events.
- Every event has `type`, `seq` and `t`. `seq` starts at `0` and grows by `1`
  per event with no gaps, so it defines order. `t` is milliseconds since the
  run began and never decreases.
- The first event is `run:start` with `schema` (currently `1`), `flow` (the
  entry flow name) and `dry_run` (boolean). The last event is `run:end`.
- `run:end` has `ok`, `exit_code`, `usage` (the same report `--json` prints, or
  `null`), and, when relevant, `error` (`code`, `message`) and `stop_reason`.
  The process exit code always equals `run:end.exit_code`, and `ok` is `true`
  exactly when that code is `0`.
- Each agent call and each `check` produces a `step:start` followed later by a
  `step:end` with the same `node`, `kind` (`agent` or `check`) and `name`.
  `step:end` has `ok`, `duration_ms` and, on failure, `error.code`. A `check`
  also reports `exit_code`; an agent call reports its `usage` when known.
- `node` is the stable id of the call site, `Flow:line:column`, identical to the
  `id` that `sam plan --json` prints for the same call site. Every `step:*`
  node appears in the plan. A `mark` node appears in the plan reported by
  default only when the `if`, `for` or `loop` contains an agent call or a
  `check`; a construct without calls (for example an `if` whose branches only
  `return`) still emits `mark` events but has no id there. `sam plan --full
  --json` lists every `if`, `for` and `loop`, so with `--full` every `node` in
  the stream has an id in the plan.
- A flow that returns normally exits `0` even if an agent call inside it failed;
  the exit code comes from the value the entry flow returns, not from
  intermediate steps.
- `mark` events report control flow, each with a `node` and a `phase`:
  `then` or `else` for the branch an `if` took (exactly one per evaluation),
  and `enter`, `iteration`, `exit` for a `for` or `loop`. `iteration` repeats
  once per round, and `exit` follows `enter` even when the body ends early with
  `break` or `return`.
- Inside a parallel `for`, events produced by a worker carry `worker`, a
  zero-based index. Workers may interleave; `seq` still orders them.
- Without `--events-verbose`, events never contain prompts, agent outputs,
  `check` output, error messages or the flow's return value, so the stream is
  safe to display or log.
- With `--events-verbose`, a local agent whose tool can say it (Claude Code, OpenCode's text) also sends
  `step:activity` between its `step:start` and `step:end`: `{ kind: "text" | "thinking" | "tool", text }`.
  What tools read is never in it.
- A `step:retry` may appear between a `step:start` and its `step:end` when an
  agent call through an HTTP provider fails an attempt that will be retried. It
  carries `node`, `kind`, `name`, `attempt` (the 1-based number of the attempt
  that failed), `reason` (for example `HTTP 429`) and `delay_ms` (the wait
  before the next attempt). The call still has exactly one `step:start` and one
  `step:end`. Local runners and `--dry-run` never emit it, and a call that is
  not retried emits none.
- `--events-verbose` implies `--events` and adds content: `step:start.prompt`
  (the agent prompt, or a check's command), `step:end.output` (the agent value,
  or a check's output tail), `step:end.error.message` on failure, and
  `run:end.result` (the value the entry flow returned). That content can hold
  secrets or private data, so treat the stream as sensitive. Everything else
  about the stream is identical to `--events`.
- `--dry-run` produces the same stream, with `dry_run: true` and no process,
  provider request or check actually started.

## What it does not do

- It does not implement the parser or the runtime; it uses them through their
  packages.
- `--dry-run` is not a static call graph: branches follow the selected synthetic
  results. Planning every possible branch at once is future work.

## Dependencies and errors

- `@sam-lang/compiler`, `@sam-lang/runtime`, `citty`, `zod`.
- `MissingSourceFileError` and `InvalidFlowArgsError` -> exit `2`;
  parse/codegen errors -> exit `3`; agent errors -> `errorCategory`. The full
  table is in the README.

## Compatibility

- Changing the shape of `reportResult`, the JSON envelope or the exit codes is
  breaking for scripts.

## Token limit

`--token-limit <n>` (or `--tokenLimit`) starts no further agent once the run has used `n` tokens, counting every kind
`--report` adds up. The call that crosses it finishes. A refused agent fails with `TOKEN_LIMIT_REACHED` (exit `9`).

`--on-token-limit warn` goes on past `--token-limit`, saying so before every call; `stop` is the default. Limit notices
go to stderr, and with `--events` also as `notice` events (`kind`: `near` at 80%, `reached`, `handover`, `over`; `agent`,
`to`, `used`, `limit`, `message`). Agents can have limits of their own: see `docs/agent-capabilities.md`.
