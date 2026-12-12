# usage

Captures, normalizes and aggregates the tokens and cost reported by runners.

## Usage

```ts
import { createUsageCollector } from "@sam-lang/runtime";

const usage = createUsageCollector();
usage.record("Fixer", reportedUsage);
const report = usage.report(); // { totals, agents }
```

The host creates one collector per execution and injects it with
`createRuntime(agents, providers, { usage })`. `createRuntime` also creates its
own and exposes `getUsageReport()` / `resetUsage()`.

## API

- `RunnerUsage` — `inputTokens`, `outputTokens`, `cacheReadTokens`,
  `cacheWriteTokens`, `reasoningTokens`, `costUsd`, `source`.
- `AgentUsageReport` — agent, number of calls and aggregated usage.
- `FlowUsageReport` — totals and per-agent breakdown.
- `createUsageCollector()` — `record`, `report`, `reset`.
- `mergeUsage`, `totalTokens`, `emptyUsage`.

## Sources

- Claude: `--output-format json` envelope (`usage`, `total_cost_usd`).
- opencode: NDJSON `--format json`, sum of `step_finish.part.tokens` and `cost`.
- OpenAI-compatible: `usage` from the HTTP body.
- mock: reported zeros, to test aggregation without cost.

## What it guarantees

- The collector belongs to an execution, not to the process; concurrent
  fan-outs are attributed per agent.
- `cacheRead`/`cacheWrite` and `reasoning` are not folded into `input`/`output`.
- An unknown cost stays `null`; a price table is never invented.
- `source` distinguishes `reported` from `estimated`.
- `Runtime.use` keeps its signature: usage travels as a side channel.

## What it does not do

- There is no `.sb` syntax for usage.
- It does not enforce budgets; it only collects the data a future budget needs.
- It does not persist reports or export telemetry. That is the host's
  responsibility.

## Dependencies and errors

- No external dependencies; runner errors are handled before reaching here. A
  runner that reports no usage is recorded as reported zeros.

## Compatibility

- Changing the fields of `RunnerUsage` or the semantics of the buckets is
  breaking for hosts that read `FlowUsageReport`.
