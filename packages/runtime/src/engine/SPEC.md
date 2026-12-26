# engine

Orchestrates an agent call: validates configuration, picks a strategy, applies
timeout and cancellation, and returns a `Result`.

## Usage

```ts
const result = await executeAgent(config, prompt, { signal });
```

## API

- `createRuntime` — agent and provider table; creates or injects the usage
  collector and the `RunnerSupervisor`.
- `mockValueFromSchema` — deterministic example value for the mock runner and
  `sam run --dry-run`.
- `executeAgent` / `executeRunner` — dispatch by strategy.
- `mapParallel` — bounded concurrency.
- `recordChecks` — wraps a check runner so each result enters the audit record.
- `httpExecutor`, `processExecutor` — transport.
- `RunnerSupervisor` — registration and cleanup of local processes;
  `maxConcurrentPerRunner` is optional and unbounded by default.
- `worktree`, `github` — capabilities.
- `recordUsage` — side channel that carries runner usage into the execution's
  collector; it does not change the public signature of `use`.

## The runtime, by file

- `index.ts` wires one runtime and exposes its methods.
- `options.ts` is what a host may configure.
- `agentRun.ts` is one agent call: budget, data protection, runner, record.
- `answer.ts` turns text into the schema a `use` asked for.
- `recorder.ts` is everything that goes into the audit record.

## What it guarantees

- An agent uses exactly one mode: provider or runner.
- The timeout and the signal reach the process and the request.
- There is no global state: the collector, the supervisor and the signal are
  passed through context.
- Every local process is registered and its whole group is killed on timeout,
  abort, normal exit or `dispose()`.
- Agent errors carry a stable `code`; `errorCategory(code)` groups them so the
  host can decide presentation and exit code.

## What it does not do

- It does not know the `.sb` syntax.
- It does not reuse runner sessions: current runners are one-shot processes.
- It does not enforce budgets; it only collects usage.

## Dependencies and errors

- `@sam-lang/spec`, strategies, `errors.ts`, `usage/`.
- Error categories: `usage`, `agent`, `timeout`, `provider`, `permission`,
  `capability`, `budget`, `file`, `internal`.
- Concrete codes in `errors.ts` (`AGENT_*`, `PROVIDER_*`,
  `WORKSPACE_NOT_FOUND`, `PUBLISH_FAILED`, `BUDGET_EXHAUSTED`, ...).

## Compatibility

- Changing the signature of `executeAgent` or the shape of `AgentConfig` is
  breaking.

## Copies without git

`vcs { provider: directory }` (`worktree/directoryCopies.ts`) requires `share: run`. The run's one copy of the folder
is made in the temporary directory; content is stored by hash in the project's `.sam/copies/`. A turn's changes are
checked against `allow_paths` and the sensitive paths, recorded when kept and undone when not. Secrets are not copied,
installed dependencies are linked, `.git`, `.sam`, `.sam-studio`, `target` and `__pycache__` are skipped, and links in
the project are not followed. Limits: 20,000 files and 500 MB. The project is written only by applying a copy.
