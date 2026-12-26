# What calling an MCP tool from a flow saves

Measured on 2026-12-26 with Claude Code 2.1.358, model `sonnet`, 5 repetitions of each case, 40 runs, 1.43 USD.
Every run is in [`mcp-tokens.json`](./mcp-tokens.json). To repeat it (it spends money):

```sh
bun scripts/bench/mcp/run.ts 5 2.5
```

## The task

Read issues from a tracker and say, for each, its number, a code word in its text and what fails. The tracker is a
[local MCP server](../../scripts/bench/mcp/server.ts) with fixed data. An answer is *correct* when it has every code
word, so a cheaper way cannot win by losing information.

## Results (medians)

### One issue

| Way | Tokens | USD | USD (range) | Seconds | Correct |
|---|---|---|---|---|---|
| The agent uses the tool | 68,641 | 0.0503 | 0.0502–0.0628 | 5.0 | 5/5 |
| The flow reads, the agent answers | 23,061 | 0.0407 | 0.0406–0.0449 | 2.3 | 5/5 |
| The same, with `<Schema>` | 22,607 | 0.0406 | 0.0405–0.0431 | 2.3 | 5/5 |
| The flow only, no model | 0 | 0 | 0 | 0.1 | 5/5 |

### Five issues

| Way | Tokens | USD | USD (range) | Seconds | Correct |
|---|---|---|---|---|---|
| The agent uses the tool | 72,321 | 0.0638 | 0.0635–0.0659 | 5.8 | 5/5 |
| The flow reads, the agent answers | 25,580 | 0.0420 | 0.0417–0.0555 | 2.8 | 5/5 |
| The same, with `<Schema>` | 23,338 | 0.0418 | 0.0417–0.0465 | 2.8 | 5/5 |
| The flow only, no model | 0 | 0 | 0 | 0.1 | 5/5 |

## What it says

- When the calls are known in advance, making them in the flow used **65–67% fewer tokens**, cost **19–34% less** and
  took about **half the time**. In both sizes, the dearest flow run was cheaper than the cheapest agent run.
- Cost falls much less than tokens because most of what an agent repeats is read from the cache, which is cheap.
- A task that needs no model costs nothing.
- `<Schema>` made almost no difference here: the answers were short. Do not count on it to save money.

## What it does not say

- One model, one runner, one small task, on one day. It is not a general rate.
- The agent asked for the five issues in few turns, so its cost did not grow with each call. Tools that must be called
  one after another were not measured.
- The flow only works when the calls can be written down. When the model has to choose, give the agent the tool.

## What the control claims rest on

Automated tests, run on every pull request:

| Claim | Test |
|---|---|
| An agent sees and can call only the tools it was given | [`filter.test.ts`](../../packages/runtime/src/mcp/filter.test.ts) |
| The filter answers nobody without its key, and never gives a tool that writes | same file |
| A tool that changed since it was reviewed stops the call | [`call.test.ts`](../../packages/cli/src/commands/mcp/call.test.ts) |
| A call that needs a person is not made when nobody can answer | same file |
| A host outside `[mcp] allowed_hosts` is not reached | [`sync.test.ts`](../../packages/cli/src/commands/mcp/sync.test.ts) |
| A local server gets only the variables it names, and no redirect is followed | [`client.test.ts`](../../packages/runtime/src/mcp/client.test.ts) |

Tried by hand on the same day, not automated: a real Claude Code agent could not see a tool it was not given, although
the project's settings allowed it; and against GitHub's MCP server, a flow read and posted a comment and an agent read
through the filter.
