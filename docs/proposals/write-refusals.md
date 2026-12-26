# Proposal: a writer knows its paths, and may correct a refused write

**Status: step 1 implemented (unreleased); step 2 proposed.** From real runs that lost about 3 USD (see [`ci/sam/runs.md`](../../ci/sam/runs.md)).

## Problem

`permissions.allow_paths` is checked after the agent finished. The agent is never told the list, and one file outside it
ends the run with `WRITE_SCOPE_VIOLATION`, losing what every earlier stage spent.

## 1. Tell the agent (first, and enough for most cases)

Sam adds the allowed paths to what a writing agent receives, with what happens otherwise. No syntax and no change to
what is enforced. The list is the program's own text, so nothing private is added.

## 2. Let it correct the write (opt in)

```sb
permissions {
  allow_writes: true,
  allow_paths: "tests/**",
  on_refused_write: retry(1)
}
```

On a refusal Sam puts the refused files back as they were, tells the agent which paths and why, and asks again, at most
that many times. Without the property nothing changes: today a refusal is never retried, on purpose.

- Only `not_allowed` is retried. A sensitive file or agent configuration still ends the run.
- The files are restored **before** the next attempt, so nothing refused survives it. If that cannot be done, the run
  ends as today.
- Every refusal is still recorded in the audit, and each retry counts against the budgets.

## Not proposed

Resuming a stopped run. It is worth its own design.
