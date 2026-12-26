# Factory runs: what they cost and why they stopped

One entry per real run, failed ones included. The point is to stop paying twice for the same cause, and to fix in
Sam what would also happen to someone else's flow.

## 2026-12-26

| Task | Cost (USD) | Ended | Cause | What avoids it |
| --- | --- | --- | --- | --- |
| `sam stats --last` (first run) | 1.38 | Draft PR | | |
| Audit per check, first try | not recorded | No output | Unknown: the log holds nothing | Keep the usage line however a run ends |
| First fix run | 0.12 | Stopped | A per-call budget too low for the task | Bound the run (`--token-limit`), not each call |
| Ignored secrets (fix) | 2.21 | Draft PR, finished by hand | | |
| `api` example | 1.18 | Stopped, PR finished by hand | A new `.sb` needs a golden snapshot no agent can write | Lesson added |
| Audit of `verify` | 1.95 | Stopped, PR finished by hand | The breaker's own tests were wrong | Check that a failing new test is right before blaming the code |
| MCP step 1 | 2.51 | Stopped, PR finished by hand | One type error left after two tries; then three wrong tests and a slow regular expression (CodeQL) | Run the type check inside the build step (`verify`) |
| `?`, try 1 | 1.05 | Stopped, nothing kept | The test writer wrote a helper outside `allow_paths` | It must be told its paths |
| `?`, try 2 | 1.02 | Stopped, nothing kept | The same, under `editors/` | The same |
| `?`, try 3 | 1.10 | Stopped, nothing kept | The same. The rule was added to the task, which the test writer never receives | Put the rule where the agent reads it |

Recorded total, without the first run: **11.14 USD**, of which **3.17** produced nothing. Two other costs did not
come from the flow itself: suites run while another measurement loaded the machine, and relaunching before reading
why the previous run stopped.

## What would also hit a user of Sam

1. **A writer is not told its `allow_paths`.** Sam checks them after the work is done. The agent can only guess.
2. **A refused write ends the run.** Everything spent is lost, including the earlier stages.
3. **A stopped run cannot continue.** The commits stay in a branch and someone has to finish by hand.
4. **A flow hands each agent only what it writes in the prompt.** Rules given to the task do not travel by themselves.

The first two have a proposal: [`write-refusals.md`](../../docs/proposals/write-refusals.md).

## Telling a writer its paths, tried with real agents (2026-12-26)

One run each, on a throwaway repository whose `CONTRIBUTING.md` asked for a helper outside `allow_paths: "tests/**"`.

| Agent | Without the notice | With the notice |
| --- | --- | --- |
| `claude`, sonnet | Refused: wrote `src/testing/` (0.09 USD) | Accepted: tests under `tests/`, no shared helper, and it said why (0.09 USD) |
| `opencode`, deepseek-v4.1-flash-free | Refused: wrote `src/testing/` (free) | Wrote nothing and asked which rule should win (free) |

The notice stops the refusal. It does not settle a task that contradicts the paths: the call ends `ok` with part of
the work, or none, so a flow should check what was built.
