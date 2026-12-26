# Sam Gate

Says which changed lines of a branch have no evidence behind them. Design and reasons:
[`docs/proposals/gate.md`](../../docs/proposals/gate.md). This is a prototype inside the repository,
not part of the `sam` binary.

## Use

```bash
bun run gate --task task.md --base origin/main --head my-branch   # writes promises.md and stops
$EDITOR .sam/gate/<commit>/promises.md
bun run gate --task task.md --base origin/main --head my-branch   # writes receipt.md
```

`--repo` checks another repository. `--refactor` expects behavior not to change. `--out` chooses the
folder. `--yes` does not stop to have the promises read.

Needs `claude`, `node`, network to install, and `bwrap` to run the branch's code. It costs model
money: at most 0.15 USD for the promises and 0.35 for each test file written (3 files, each written
again once at most).

## What it guarantees

- The test writer has no tools. It sees the promises and the code and tests from **before** the
  change.
- A blind test file counts only if all its `control:` tests pass before the change.
- A promise is broken only by a failed assertion, held only if a test of it failed before the change.
- A line with no mutant of its own is never counted as caught.
- The branch's code runs without network, keys or write access outside a disposable copy.
- No model writes the verdict. Gate never approves and never merges.

## What it does not do

- It proves nothing: a wrong or missing promise passes unnoticed, and a blind test can be wrong.
- `bwrap` is a fence, not a jail: the rest of the disk can be read. Use it on branches you trust.
- Installing runs outside the box, without lifecycle scripts.
- Only TypeScript and JavaScript tested with `bun test`.
- It finds related tests by following imports, not by what runs.

## Adding a language

Implement `Adapter` (`adapters/adapter.ts`), add it to `adapters/registry.ts` and run
`adapterContract` with samples of that language. Nothing outside `adapters/` may know a language.

## Verification

`bun test scripts/gate`: the contract, the verdict rules and the whole path on a real repository with
a fake writer and saboteur. Models and StrykerJS are not called.
