# Sam workflow examples

Small, single-purpose automations. Each `.sb` file does one job and returns a
structured result, so a person or a script can act on it without reading a
long model reply.

| File | Job | Output |
|---|---|---|
| `ticket_readiness.sb` | Checks that a ticket has an objective, out-of-scope notes and validation steps | `{ has_objective, has_out_of_scope, has_validation, missing_sections }` |
| `pr_review_gate.sb` | Reviews a diff and blocks when it finds blocking issues | `"approved"` or `"blocked"` |
| `iteration_digest.sb` | Writes a short status digest from task lines (uses `use unsafe`, free text) | plain text |
| `yield_collection.sb` | Summarizes chunks and builds a new array with `for ... yield` (Groq) | `ChunkSummary[]` or `string[]` |
| `isolated_patch.sb` | Implements a task inside a disposable git worktree (`vcs` worktree, Claude) | `{ summary, files_changed, tests_run, remaining_risk }` |
| `isolated_issue_fix.sb` | Resolves a GitHub issue inside a disposable git worktree (`vcs` worktree, OpenCode) | `{ issue, summary, files_changed, tests_run, tests_passed, notes }` |
| `verified_patch.sb` | Writes a patch with a mock agent and runs tests through a runtime `check` | `"verified"`, `"patch_failed"`, or test output tail |
| `repair_loop.sb` | Runs tests, stops on success, and reports `{ value, rounds, stop_reason }` | loop result |
| `file_input.sb` | Reads `contract.md` from the workflow workspace with `file()` | contract text |
| `enum_verdict.sb` | Classifies a report with an enum schema field (mock runner) | `{ verdict, summary }` |
| `vcs_worktree.sb` | Runs a mock agent in a `vcs` worktree, verifies it and returns its runtime-owned path/branch | `{ path, branch }` |
| `vcs_publish_commit.sb` | Runs a mock agent, verifies a change and lets the runtime commit it | `{ path, branch }` |
| `run_parallel.sh` | Runs one flow over every file in a folder, in parallel | one JSON file per input |

## Run one example

```bash
sam compile examples/workflows/ticket_readiness.sb
sam run examples/workflows/ticket_readiness.sb --flow=CheckTicket "$(cat examples/workflows/inputs/tickets/ticket_incomplete.txt)"
```

`inputs/` contains synthetic tickets, a task list, and a diff of public code
from this repository. Nothing from a private tracker belongs in this folder.

## Dry run without tokens

Copy an example and change `runner: claude` to `runner: mock`. The mock runner
returns placeholder output that matches the schema, so you can check the flow
logic first.

## Isolated worktree runs

`isolated_patch.sb` declares a `vcs` capability with `mode: worktree`. Before
the agent starts, Sam creates a disposable git worktree and a `sam/agent-*`
branch from `HEAD`, then runs the agent there. The main working tree is not
touched.

```bash
sam run examples/workflows/isolated_patch.sb --flow=ProposePatch \
  "Add a test for the empty chunk case"
```

Current behavior, without a `publish` policy:

- On success the worktree and branch are **kept**. The flow only receives the
  structured answer, so inspect `git worktree list` and `git branch` to find
  them.
- On failure (including `error_max_budget_usd`) the worktree and branch are
  **discarded**, including any partial edits.
- The worktree contains the whole repository, so isolation is from your main
  working tree, not a filesystem sandbox.
- The base is `HEAD` unless the capability sets `base`; uncommitted changes in
  the main tree are not carried over.

### End-to-end: resolve a GitHub issue with OpenCode

`isolated_issue_fix.sb` is the real OpenCode variant. It reads an issue, works
in the disposable worktree, runs the relevant tests, and returns a summary:

```bash
ISSUE=$(gh issue view 24 --json number,title,body --jq '"#\(.number) \(.title)\n\n\(.body)"')

OPENCODE_CONFIG_CONTENT='{"permission":{"edit":"allow","bash":"allow"}}' \
  sam run examples/workflows/isolated_issue_fix.sb --flow=FixIssue -- "$ISSUE"
```

The OpenCode runner runs with `--standalone` and clears the inherited
`OPENCODE_SESSION_ID` markers, so a nested run cannot attach to the project
that launched it. The permission config is still needed for unattended edits:
the runner does not auto-approve tools yet.

Once the tests pass, the agent renames the worktree branch to
`fix/issue-<number>-<slug>`, commits, pushes it, and opens a pull request
against `main` with `gh`. For the push to work non-interactively, either use the
existing `gh` login or configure a GitHub App so the work is attributed to
`sam[bot]`:

```bash
# Option A: your own gh account
GH_TOKEN="$(gh auth token)" \
OPENCODE_CONFIG_CONTENT='{"permission":{"edit":"allow","bash":"allow"}}' \
  sam run examples/workflows/isolated_issue_fix.sb --flow=FixIssue -- "$ISSUE"

# Option B: Sam's GitHub App identity (see docs/github-app.md)
OPENCODE_CONFIG_CONTENT='{"permission":{"edit":"allow","bash":"allow"}}' \
  sam run examples/workflows/isolated_issue_fix.sb --flow=FixIssue -- "$ISSUE"
```

With `SAM_GITHUB_APP_*` set, Sam mints an installation token, commits as
`sam[bot]`, and authenticates `git push` and `gh` automatically. You do not pass
`GH_TOKEN` yourself.

This flow opened [#42](https://github.com/SammyBytes/Sam/pull/42) from an
isolated worktree based on `main`; the PR contained only the four issue files.

**This is a demo, not the intended design.** Keep these limits in mind:

- The `vcs` capability already created a `sam/agent-*` branch. The agent
  renames it, so `WorktreeManager` still tracks the old name and the flow only
  knows the branch the agent reports.
- `branch` and `pr_url` come from the agent's JSON. Sam does not verify them,
  and a run that commits but fails to open the PR still returns the fields the
  agent chose.
- `Never push to main, never force-push` and the rest of the git workflow are
  prose in `system_prompt`, enforced by nothing. The agent runs with
  `bash: allow`.
- The real fix is for the runtime to own publish: deterministic branch names,
  `publish: commit | push | pr`, a configurable base, and policies that reject
  force-pushes or pushes to protected branches. That now exists: see
  `vcs_publish_commit.sb` and the composable `vcs` / `forge` / `sandbox`
  capability model in
  [`docs/agent-capabilities.md`](../../docs/agent-capabilities.md). This example
  intentionally keeps the agent-driven git flow to show the difference.

Until then, only run this flow from a checkout you can afford to publish from,
and treat the returned `pr_url` as a claim to verify.

## Fan out over many tickets

```bash
./examples/workflows/run_parallel.sh examples/workflows/ticket_readiness.sb CheckTicket examples/workflows/inputs/tickets out/readiness
```

Each ticket is a separate `sam run` process. A failure in one does not stop the
others, and the script exits non-zero if any run failed. Errors go to
`<name>.err` next to each output.

## Cost notes

- Each `claude` call pays a fixed overhead of roughly $0.08 before the task
  itself. Keep `max_budget_usd` set on every agent.
- `ticket_readiness` uses `haiku`. `pr_review_gate` uses `sonnet`, because a
  wrong approval costs more than the extra tokens.
- `yield_collection` uses `openai/gpt-oss-20b` on Groq and makes one call per chunk.
- The DSL has no `parallel(...)` yet. Use `run_parallel.sh` instead.
