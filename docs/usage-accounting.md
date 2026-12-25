# Usage accounting

Status: implemented for the Claude, opencode, OpenAI-compatible and mock
runners, plus estimated usage for `--dry-run`. This document describes how Sam
records tokens and cost per run. The architecture context is in
[`architecture.md`](./architecture.md).

## 1. Goal

Answer, for any run:

- how many tokens a flow, an agent and a single call spent,
- how much of that was cache reads and cache writes,
- what it cost, when the provider reports a cost,
- how multiple calls (fan-out, retries and retries that eventually succeed)
  add to the total.

That data feeds the publish A/B in [`architecture.md`](./architecture.md) §11,
the `cost per successful PR` metric, and budget reporting.

## 2. Non-goals

- No `.sb` syntax for usage. It is runtime observability, not language
  semantics.
- No compiler change. The compiler does not see usage.
- No local tokenizer. Only the explicit `--dry-run` estimate is synthetic.
- No dashboards or telemetry export. The CLI prints; other hosts decide later.

## 3. Where it lives

| Layer | Responsibility |
|---|---|
| Runtime | Capture, normalize, aggregate |
| CLI (host) | Present, format, dry-run estimates, exit codes |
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
  Total tokens in the CLI report add every bucket, including reasoning and cache
  writes.
- `reasoningTokens` stay separate when reported; otherwise they are already part
  of `outputTokens`.
- `costUsd` is `null` when the provider reports no cost. Do not invent a price
  table.
- `source` is `reported` for provider/runner data and `estimated` for the
  `--dry-run` estimate. The CLI shows the difference.
- When combining values, `mergeUsage` keeps `costUsd` as `null` only if both
  sides are `null`, adds known costs, and marks the result `estimated` if either
  side is estimated. A zeroed runtime fallback (`emptyUsage()`) is `reported`
  with `costUsd: 0`; see §5.4.

## 5. Sources per runner

### 5.1 Claude Code

`ClaudeStrategy` always invokes Claude Code with `--output-format json`, so the
result envelope is available to both `extractOutput` and `extractUsage`:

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
`costUsd`. `reasoningTokens` is `0` because the envelope has no separate
reasoning count. Missing numeric fields become `0`; `total_cost_usd`, when not a
finite number, becomes `null`. If the envelope has neither a usage object nor a
numeric cost, `extractUsage` returns `undefined` and the runtime records the
zeroed fallback described in §5.4.

Sam does not make one call per model. With `fallback_model`, Claude Code's
single envelope is whatever the CLI reports; Sam reads that envelope and does
not add up separate per-model calls.

### 5.2 opencode

Sam invokes `opencode run --standalone --format json`. opencode emits NDJSON;
a real step looks like:

```json
{"type":"step_finish","part":{
  "cost":0,
  "tokens":{
    "input":6599,"output":3,"reasoning":0,
    "cache":{"read":2816,"write":0}
  }
}}
```

`extractUsage` sums every `step_finish` event in the run: `tokens.input`,
`tokens.output`, `tokens.reasoning`, `tokens.cache.read`,
`tokens.cache.write`, and numeric `part.cost`. `costUsd` stays `null` if no step
has a numeric cost. `input` excludes cache reads; `cache.write` is kept in its
own bucket and reasoning stays separate.

`extractOutput` joins `text` events' `part.text` with newlines. Older opencode
versions that ignore `--format json` and print prose fall back to the last JSON
object in stdout or the raw trimmed text. If no `step_finish` event is present
(prose fallback or an empty run), `extractUsage` returns `undefined` and the
runtime records the zeroed fallback described in §5.4.

### 5.3 OpenAI-compatible providers

The HTTP response body carries a `usage` object:

```json
{"usage":{"prompt_tokens":1200,"completion_tokens":340,
 "prompt_tokens_details":{"cached_tokens":800},
 "completion_tokens_details":{"reasoning_tokens":50}}}
```

Map `prompt_tokens` → `inputTokens` minus
`prompt_tokens_details.cached_tokens`, `completion_tokens` → `outputTokens`,
`prompt_tokens_details.cached_tokens` → `cacheReadTokens`,
`completion_tokens_details.reasoning_tokens` → `reasoningTokens`, and
`cacheWriteTokens` → `0`. `costUsd` stays `null`; Sam does not price tokens.
Missing fields become `0`, and `inputTokens` is clamped at `0`.

Usage is recorded from a 2xx response after its body parses as JSON, before
`extractContent` validates that a choice exists. An error response or a
transport failure has no recorded usage, and retries only record the final
successful response. See §8.

### 5.4 Mock and missing usage

`MockStrategy` does not report usage. Whenever a local runner call succeeds but
`extractUsage` returns `undefined` (mock, older opencode prose, a malformed
Claude envelope), `agentAction` records `emptyUsage()`: all token counts zero,
`costUsd: 0` and `source: "reported"`. This is a zeroed fallback, not an estimate
of tokens and not an unknown cost; tests use mock to check the aggregation
plumbing.

Dry-run agents do not run the mock: `createDryRunRuntime` records an estimate of
`ceil((inputPrompt.length + systemPrompt.length) / 4)` input tokens, zero output
tokens, `costUsd: null` and `source: "estimated"`.

## 6. Collection lifecycle

Usage is scoped to the run, not the process: `parallel` and fan-out execute
agents concurrently, and a module-level accumulator would mix their numbers.

Two designs were considered:

1. **Run-scoped context**: `AsyncLocalStorage` carries a collector created by
   `createRuntime` for each flow invocation. Agents report into the current
   store; fan-out children inherit it.
2. **Explicit threading**: pass a collector through the internal
   `executeAgent`/`executeRunner` path. More types, no async hooks.

Sam uses the second. `createRuntime` owns a `UsageCollector` (or accepts one
through the `usage` runtime option) and passes a `recordUsage` callback down to
`executeAgent`, `executeRunner` and `providerExecute`. A host that runs several
flows can inject its own collector and reset it between runs. The runtime API is
`getUsageReport()` and `resetUsage()`.

Do not change the public `Runtime.use` signature. Usage is a side channel; flows
keep returning only their declared value.

The collector API:

```ts
record(agent, usage): void;
report(): FlowUsageReport;
reset(): void;              // tests and host-managed run boundaries
```

The CLI creates one collector per `sam run`, injects it into the runtime it
generates, and prints its report after the flow returns. `runtime.dispose()` in
the CLI's `finally` block stops runner processes; usage is already captured
synchronously by then.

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
    "totals": {
      "inputTokens": 42318,
      "outputTokens": 3414,
      "cacheReadTokens": 12000,
      "cacheWriteTokens": 0,
      "reasoningTokens": 0,
      "costUsd": 0.1234,
      "source": "reported"
    },
    "agents": [
      { "agent": "Fixer", "calls": 1, "usage": { "inputTokens": 38904, "outputTokens": 3414, "costUsd": 0.11, "source": "reported" } }
    ]
  }
}
```

Rules:

- `--report` writes to `stderr` so stdout stays the flow result. The totals line
  is `usage: <total tokens> tokens · <cost>`; each agent line is two-space
  indented, pads names to at least 10 characters, shows
  `<input> in` followed by ` (<cache read> cached)` when cache reads are
  non-zero, then ` · <output> out · <cost>`, and appends ` (estimated)` for
  estimated usage.
- A missing cost prints `cost unknown`, not `$0`; a reported zero prints `$0`.
  Non-zero costs are printed with up to four decimals without trailing zeros,
  falling back to two significant digits for very small non-zero values.
- `--json` writes one object on stdout:
  `{ result, usage, error?, stop_reason?, dry_run? }`. The envelope includes
  `error` only for a failed `Result` and `dry_run` only for a dry run. A failed
  `Result` still sets the process exit code from the error category.
- Without `--json`, a string result prints raw to stdout, any other defined
  result prints indented JSON, and a failed `Result` prints its error object as
  JSON to stderr and exits with the stable category code (`4` agent, `6`
  provider, `8` capability, `9` budget, and so on).
- `--dry-run` marks usage as `estimated` (unless no agent ran) and records the
  planned agent and check calls under `dry_run.requests`; no runner, provider,
  check, worktree or publish operation executes. Each request records its
  synthetic `outcome`, configurable with `--dry-run-check` and
  `--dry-run-agent`. The human dry-run plan is printed to stderr unless
  `--json` is set; the plan describes prompts truncated to 160 characters.

## 8. Semantics

- **Retries.** `providerExecute` retries retryable statuses and transport
  failures up to `MAX_RETRIES` (at most 6 attempts). Only a successful 2xx JSON
  response contributes usage; failed attempts are not recorded, even though a
  remote provider may have billed them. A retry that eventually succeeds records
  the successful response's usage.
- **Fallbacks.** For Claude with `--fallback-model`, Sam reads the usage in the
  single result envelope the CLI returns. It does not issue separate calls or
  recompute usage per model; per-model attribution is not available.
- **Concurrency.** Fan-out attributes each agent call independently through the
  run-scoped collector; see §6.
- **Zeroed fallback.** A successful local runner call with no parseable usage
  records zero tokens and `$0` as `reported` (§5.4). Check runner output before
  treating `$0` as a real reported cost.
- **Cost per successful PR** is the metric: total tokens and wall clock divided
  by successful publishes, including failed runs.
- **Cache is not free.** Show cache reads separately; they are usually cheaper
  but not zero, and they dominate long agent runs.

## 9. Relation to budgets

`max_budget_usd` is an agent property passed to Claude Code as
`--max-budget-usd`. The runtime detects Claude's `error_max_budget_usd` marker
in a successful result or in an `EXECUTION_ERROR` stderr and returns
`BUDGET_EXHAUSTED` with `budgetUsd` when present; the CLI maps that category to
exit code `9` (`Budget`). When exhaustion is reported in a successful result
envelope, the runtime records that envelope's usage before returning the error;
when it appears as an execution error, no usage is recorded.

There is no runtime-enforced budget in money for a whole flow, or for runners
other than Claude. Tokens can be capped for any agent (`token_limit`) and for a
run (`sam run --token-limit`); see
[`agent-capabilities.md`](./agent-capabilities.md).

## 10. Implementation status

1. ~~Add `RunnerUsage`, the run-scoped collector and aggregation, with unit
   tests.~~ Done.
2. ~~Parse Claude's envelope and OpenAI-compatible `usage`; both need no runner
   flag changes.~~ Done.
3. ~~Add `--report` and `--json` to `sam run`.~~ Done.
4. ~~Switch opencode to `--format json`, rewrite `extractOutput` for NDJSON and
   sum `step_finish`.~~ Done.
5. Wire the A/B measurement from `architecture.md` §11 and record the result in
   the docs. Pending; it is a manual experiment.

## 11. Open questions

- Should failed provider attempts be estimated or captured when a response body
  includes usage? Today they are not recorded.
- Should a host be able to request per-model attribution when `fallback_model`
  runs? Useful for cost; the current envelope does not separate it.
- Should the runtime persist reports to a file for CI? A host concern; the CLI
  can add `--report-file` later.
