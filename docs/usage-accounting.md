# Usage accounting

Status: implemented for the Claude, opencode, OpenAI-compatible and mock
runners. Tracked by issue #53. This document specifies how Sam records tokens and
cost per run. The architecture context is in
[`architecture.md`](./architecture.md).

## 1. Goal

Answer, for any run:

- how many tokens a flow, an agent and a single call spent,
- how much of that was cache reads and cache writes,
- what it cost, when the provider reports a cost,
- how retries and fallbacks add to the total.

That data feeds the publish A/B in [`architecture.md`](./architecture.md) §11,
the `cost per successful PR` metric, and future budgets.

## 2. Non-goals

- No `.sb` syntax for usage. It is runtime observability, not language
  semantics.
- No compiler change. The compiler does not see usage.
- No local tokenizer by default. Only an explicit `estimated` fallback.
- No dashboards or telemetry export. The CLI prints; other hosts decide later.

## 3. Where it lives

| Layer | Responsibility |
|---|---|
| Runtime | Capture, normalize, aggregate |
| CLI (host) | Present, format, exit codes |
| Compiler | Nothing |

The runtime owns the data so that any host (CLI, server, webhook) gets the same
report without reimplementing parsing.

## 4. Data model

```ts
type UsageSource = "reported" | "estimated";

interface RunnerUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  costUsd: number | null;
  source: UsageSource;
}

interface AgentUsageReport {
  agent: string;
  calls: number;
  usage: RunnerUsage;
}

interface FlowUsageReport {
  totals: RunnerUsage;
  agents: AgentUsageReport[];
}
```

Rules:

- `inputTokens` are non-cached prompt tokens when the provider separates them.
  When it does not (some OpenAI-compatible endpoints), it is the total prompt
  count and `cacheReadTokens` stays zero.
- `cacheReadTokens` and `cacheWriteTokens` are never added into `inputTokens`.
  Total context is `input + cacheRead + cacheWrite`.
- `reasoningTokens` stay separate when reported; otherwise they are already part
  of `outputTokens`.
- `costUsd` is `null` when the provider reports no cost. Do not invent a price
  table.
- `source` is `reported` for provider data and `estimated` for any future
  tokenizer. The CLI must show the difference.

## 5. Sources per runner

### 5.1 Claude Code

Sam already runs with `--output-format json`, so the envelope is available:

```json
{
  "type": "result",
  "result": "...",
  "usage": {
    "input_tokens": 1200,
    "output_tokens": 340,
    "cache_read_input_tokens": 8000,
    "cache_creation_input_tokens": 0
  },
  "total_cost_usd": 0.0123
}
```

Map: `input_tokens` → `inputTokens`, `output_tokens` → `outputTokens`,
`cache_read_input_tokens` → `cacheReadTokens`,
`cache_creation_input_tokens` → `cacheWriteTokens`, `total_cost_usd` →
`costUsd`.

No CLI change; parse the envelope that `extractOutput` already parses.

### 5.2 opencode

opencode emits NDJSON with `--format json`. A real step:

```json
{"type":"step_finish","part":{
  "cost":0,
  "tokens":{
    "input":6599,"output":3,"reasoning":0,
    "cache":{"read":2816,"write":0}
  }
}}
```

Sum every `step_finish` in the run: `tokens.input`, `tokens.output`,
`tokens.reasoning`, `tokens.cache.read`, `tokens.cache.write`, and `cost`.

Caveat: switching to `--format json` changes stdout from prose to NDJSON.
`extractOutput` must read `text` parts instead of scanning for the last JSON
object. This is the riskiest part of the change and needs its own tests.

### 5.3 OpenAI-compatible providers

The HTTP body carries a `usage` object:

```json
{"usage":{"prompt_tokens":1200,"completion_tokens":340,
 "prompt_tokens_details":{"cached_tokens":800}}}
```

Map `prompt_tokens` → `inputTokens`, `completion_tokens` → `outputTokens`,
`prompt_tokens_details.cached_tokens` → `cacheReadTokens` and subtract it from
`inputTokens` when the endpoint reports cache separately. `costUsd` stays
`null` unless the endpoint returns it.

### 5.4 Mock

Reports zero usage or nothing. Tests use it to check aggregation without model
calls.

## 6. Collection lifecycle

Usage must be scoped to the run, not only to the process: `parallel` and
fan-out execute agents concurrently, and a module-level accumulator would mix
their numbers.

Two designs were considered:

1. **Run-scoped context**: `AsyncLocalStorage` carries a collector created by
   `createRuntime` for each flow invocation. Agents report into the current
   store; fan-out children inherit it.
2. **Explicit threading**: pass a collector through the internal
   `executeAgent`/`executeRunner` path. More types, no async hooks.

Sam uses the second. `createRuntime` owns a `UsageCollector` and passes a
`recordUsage` callback down to `executeAgent` and `providerExecute`. A host that
runs several flows can inject its own collector with the `usage` runtime option
and reset it between runs.

Do not change the public `Runtime.use` signature. Usage is a side channel;
flows keep returning only their declared value.

The collector API:

```ts
record(agent, usage): void;
report(): FlowUsageReport;
reset(): void;              // tests and host-managed run boundaries
```

## 7. CLI surface

```bash
sam run flow.sb --flow=FixIssue -- "$ISSUE" --report
```

```text
usage: 42,318 tokens · $0.1234
  Fixer      38,904 in (12,000 cached) · 3,414 out · $0.11
  Reviewer    3,414 in · 0 out · $0.01
```

```bash
sam run flow.sb --json
```

```json
{
  "result": { "summary": "..." },
  "usage": {
    "totals": { "inputTokens": 42318, "outputTokens": 3414, "costUsd": 0.1234 },
    "agents": [{ "agent": "Fixer", "calls": 1, "usage": {} }]
  }
}
```

Rules:

- `--report` writes to stderr so stdout stays the flow result.
- `--json` includes usage without changing the flow result shape.
- `--dry-run` marks usage as `estimated` and records the planned agent and
  check calls under `dry_run.requests`; no runner, provider or check executes.
  Each request records its synthetic `outcome`, configurable with
  `--dry-run-check` and `--dry-run-agent`.
- A missing cost prints `unknown`, not `$0`.
- An `estimated` source is labeled as such.

## 8. Semantics

- **Retries count.** A retried request that fails still spends tokens.
  `providerExecute` retries up to `MAX_RETRIES`; every attempt is recorded.
- **Fallbacks count.** Claude's `--fallback-model` may run a second model; the
  reported usage is the sum.
- **Concurrency.** Fan-out must attribute each agent call independently; see
  §6.
- **Cost per successful PR** is the metric: total tokens and wall clock divided
  by successful publishes, including failed runs.
- **Cache is not free.** Show cache reads separately; they are usually cheaper
  but not zero, and they dominate long agent runs.

## 9. Relation to budgets

`max_budget_usd` exists today only for Claude, where the CLI enforces it. Once
usage is collected, the runtime can enforce a budget for any runner:

- per agent call,
- per flow,
- per run of a host job.

Budget enforcement is a separate change and needs the policy work described in
[`agent-capabilities.md`](./agent-capabilities.md). Usage capture is its
prerequisite.

## 10. Implementation plan

1. ~~Add `RunnerUsage`, the run-scoped collector and aggregation, with unit
   tests.~~ Done.
2. ~~Parse Claude's envelope and OpenAI-compatible `usage`; both need no runner
   flag changes.~~ Done.
3. ~~Add `--report` and `--json` to `sam run`.~~ Done.
4. ~~Switch opencode to `--format json`, rewrite `extractOutput` for NDJSON and
   sum `step_finish`.~~ Done.
5. Wire the A/B measurement from `architecture.md` §11 and record the result in
   the docs. Pending.

## 11. Open questions

- Does opencode emit usage per tool call or only per step? Summing `step_finish`
  covers the whole run either way, but per-tool attribution would be nicer.
- Should a failed run still print usage? Yes: failed attempts are exactly what
  the A/B needs to compare.
- Should the runtime persist reports to a file for CI? A host concern; the CLI
  can add `--report-file` later.
- Do we need per-model attribution when `fallback_model` runs? Useful for cost;
  defer until a provider reports it separately.
