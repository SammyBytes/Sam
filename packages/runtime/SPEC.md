# @sam-lang/runtime

Executes agents and flows: local strategies, HTTP providers, capabilities,
concurrency and typed results.

## Usage

```ts
import { createRuntime } from "@sam-lang/runtime";

const sam = createRuntime(agents, providers, { workspace: process.cwd() }, capabilities);
const result = await sam.use("Reviewer", "text", schema);
const spec = await sam.file("spec.md");
```

## API

- `createRuntime` — builds the runtime with the declared agents, the workspace
  for `file()` and the registered capabilities.
- `use` / `useUnsafe` — agent invocation. On success, the `Result` may carry
  `vcs: { path, branch, kept? }` when a `vcs` capability created a worktree and
  `forge: { pr_url, number?, draft? }` when `publish: pr` opened a pull request.
  `forgeFetch` and `forgeApiBaseUrl` let you inject the forge HTTP client.
- `vcs` — `git` adapter: prepares a worktree under `root` (relative to the repo
  root), checks out `base` and keeps path/branch for the flow. If the
  capability declares `verify`, the runtime runs each command in the worktree
  before succeeding; a failure keeps the worktree and returns
  `CAPABILITY_ERROR` with `outcome: "rejected"`. `publish: commit|push` commits
  and pushes the branch; `publish: pr` requires a `forge` capability, honors
  `draft` and returns `res.forge.pr_url`. `keep: always|on-success|never`
  controls teardown; removing a worktree never deletes a branch with commits
  past its base.
- `file` — reads a text file relative to the workspace with
  `readWorkspaceFile`; throws `FileReadError` if the path escapes or the file is
  invalid.
- `mapParallel` — bounded, ordered pool.
- `createRunnerSupervisor` — registers local processes and kills the whole group
  on timeout, abort or exit. Concurrency is unbounded by default; with
  `maxConcurrentPerRunner` it is bounded per runner and model. `createRuntime`
  creates one if no `runnerSupervisor` is injected; `runtime.dispose()` releases
  any processes still alive.
- `runCheck` — runs a command declared with `check` and returns
  `{ ok, exit_code, output_tail }`; applies the timeout and never throws on
  expected failures. `CheckSpec.name` is optional and lets hosts report or
  select a check without parsing its command.
- `createUsageCollector` / `FlowUsageReport` — tokens and cost per agent and per
  execution, without changing the `use` signature. `getUsageReport()` and
  `resetUsage()` expose them; see `src/usage/SPEC.md`.
- `Result`, `AgentError`, `FlowError` — typed results and errors.
- `errorCategory(code)` — classifies an `error.code` into a stable category
  (`usage`, `agent`, `timeout`, `provider`, `permission`, `capability`,
  `budget`, `file`, `internal`) so hosts can map exit codes without duplicating
  lists.

- `createEventTap(write)` — builds the run event stream. It decorates a
  `Runtime` (`wrapRuntime`), `runCheck` (`wrapCheck`) and a usage collector
  (`wrapUsage`) so agent calls, checks and control-flow markers emit
  `RuntimeEvent`s; `emit` writes host events such as `run:start`.
- `Runtime.mark(node, phase)` — control-flow marker; a no-op unless decorated.
- `EVENTS_SCHEMA_VERSION` — version of the event contract (currently `1`).
- `RuntimeEvent` — `run:start`, `step:start`, `step:end`, `mark`, `run:end`.
  Field-level contract: see the `--events` section of `sam run`.

## What it guarantees

- Errors are always typed `Result`s; there are no silent exceptions.
- Every error carries a stable `code`; `errorCategory` never fails on a new code
  (it falls back to `internal`).
- Cancellation propagates to HTTP and to child processes.
- After a `dispose`, no child process started by Sam is left alive. Current
  runners are one-shot: the supervisor reuses no sessions, it only cleans up and
  optionally bounds concurrency.

- Events carry names, node ids, durations, error codes and token counts, never
  prompts, outputs or return values.
- `seq` is strictly increasing by one; a `step:end` is emitted even when the
  call throws (`error.code` is `EXCEPTION`), so every `step:start` is closed.
- Per-step `usage` is attributed to the step that produced it, also under
  parallel workers.
## What it does not do

- It does not parse `.sb` or decide which agent to use. That is the compiler's
  and the host's job.
- It does not enforce budgets or present reports; it collects the data and the
  host formats it.
- It does not define exit codes: it defines categories. The CLI translates
  categories to numbers.

## Dependencies and errors

- `@sam-lang/spec`, `zod`.
- Codes in `errors.ts`; categories in `errorCategory`. The CLI's exit-code table
  is in the README.

## Compatibility

- Changing `Runtime`, `AgentConfig` or the error codes is breaking.

The shared SemVer, deprecation and migration policy is in
[docs/COMPATIBILITY.md](../../docs/COMPATIBILITY.md).
