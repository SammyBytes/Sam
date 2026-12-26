# Proposal: Sam Gate, read only what nobody proved

**Status: phase 0 built** in [`scripts/gate/`](../../scripts/gate/SPEC.md), a prototype inside this
repository. The later phases are not.

## 1. Problem

Sam's flows write more pull requests than one person can read. A second model reading the diff
(`bun run review:diff`, `ci/sam/epic-review.sb`) adds suspicions, which are also text to read.

Sam Gate answers a different question: **which changed lines have no evidence behind them?** The
evidence comes from running code, not from a model's opinion.

It is not a proof. A promise that is wrong or missing passes unnoticed.

## 2. What a run produces

A receipt, one page:

```
PR #264  labels on publish: pr
Read: 14 of 212 changed lines (7 %)

Promises          3 held · 0 broken · 1 not testable
Lines             171 caught by new tests · 9 only by old tests · 14 not caught
Not checked       18 lines (docs, .ftl, CSS)
Fixed rules       1 alert: a test was removed (publish.test.ts:88)

Read these first
  packages/runtime/src/engine/publish/githubForge.ts:41-52   not caught, handles a token
```

(The numbers are an illustration.)

Gate never approves and never merges.

## 3. Steps

| # | Step | Who | Output |
| --- | --- | --- | --- |
| 1 | **Promises**: 3 to 7 sentences of behavior, each with how to observe it (command, exit code, exported signature) | a model, from the task and not the diff | `promises.md`, which the person **edits** and accepts |
| 2 | **Blind tests** from the promises and the code from before the change | another model, no tools, empty workspace | test files |
| 3 | **Before and after**: run them on the base and on the head | code | held, broken or weak, per promise |
| 4 | **Sabotage**: mutate only the changed lines | code (StrykerJS) | caught or not, per line |
| 5 | **Fixed rules** on the diff | code | alerts |
| 6 | **Receipt** | code | `receipt.json` and `receipt.md` |

No model writes or edits the verdict.

The blind tests are calibrated on the base: they carry `control:` tests of behavior that already
existed, and a file whose controls do not all pass is written again once, then discarded.

### Rules of the verdict

- A test for new behavior **holds** only if it fails on the base by assertion and passes on the head.
  If it fails on the base because it does not load, it is **weak**. Only a failed assertion breaks a
  promise: a test that could not run says nothing. For a refactor, it must pass on both.
- A broken promise is shown first. It may be the code, the test or the promise that is wrong.
- Mutants run against the blind tests first; only the survivors run against the existing tests.
- A line with no mutant of its own is **not checked**, never counted as caught, even inside a larger
  mutant. Comments, blank lines, braces and type declarations are left out of the count.
- **Read these first:** not caught, ordered by sensitivity (`engine/secrets.ts`, `privacy/`,
  `publish/`, `github/`, `worktree/`, `serve`).

### Fixed rules

Test removed, skipped or with fewer assertions; new dependency; changed `package.json` scripts or
workflows; changed public export; something that looks like a secret.

## 4. What Sam already has

Checked against `main` at #264.

| Need | In Sam | Enough? |
| --- | --- | --- |
| Run a command the model cannot fake | `check`: `run`, `cwd`, `timeout`; no Sam keys in its environment | Partly: the command is fixed, the result is `ok`, `exit_code` and 4000 characters |
| Work from the base | `vcs` with `base`, `share: run`, `verify`, `verify_retries` | Yes for one ref; comparing two needs a script |
| Blind writer | `scripts/blind/`: agents with only a spec and no tools | Yes, same pattern |
| Another model | runners `claude`, `opencode`, `antigravity`, HTTP providers | Yes |
| Person's yes | `approve`, also remote under `sam serve`; Studio shows it | Partly: yes or no, no editing |
| Evidence kept | audit record with hashes; `[metrics]` and `sam stats` | Yes |
| Cost limit | `max_budget_usd`, `token_limit`, `fallback` | Yes |
| Start on a pull request | `sam serve` webhooks | Yes, later |
| Isolation | worktrees | **No**: an agent with a read tool can read outside its folder |
| Write an artifact | `file()` only reads | **No** |
| Mutation testing | nothing | **No** |

So the blind writer gets **no tools**: what it has not been given, it cannot see. It receives the
promises only, and returns test files as data.

## 5. Phases

### Phase 0: a script and two flows, no change to the language

```
ci/sam/gate-promises.sb   task -> promises
ci/sam/gate-tests.sb      promises -> test files
scripts/gate/             worktrees, test runs, Stryker, fixed rules, receipt
bun run gate <base> <task-file>
```

Same split as `scripts/blind/`: flows for judgment, a script for the mechanical part.
`promises.md` is edited between the two flows.

Scope: this repository, TypeScript, one pull request at a time.

#### Experiment: step 4 on #264

StrykerJS 10.2.0, command runner over `bun test`, mutating only the changed ranges, `inPlace` on a
disposable clone, inside `bwrap` without network. Four cores.

| Tests run per mutant | Mutants | Caught | Survived | Time |
| --- | --- | --- | --- | --- |
| `runtime/src/engine` + `compiler/src` (5.6 s) | 76 | 52 | 24 | 3 min 12 s |
| `capabilities.test.ts` + `compiler/src/parser` (2.1 s) | 76 | 52 | 24 | 1 min 13 s |

Of 52 changed TypeScript lines, **12 had a survivor**, 16 were caught, and 24 had no mutant of their
own: mostly comments, braces and types, and a few lines of code.

- It found a real hole in merged code: the 50-character limit of a label name can be removed and the
  whole suite still passes. (Blank names survived too, but an earlier check rejects them.)
- Some survivors matter little (the text of an error message), so the receipt must rank them.
- Stryker does not mutate every line: `labels: input.vcs.labels` got no mutant. Deleting it by hand
  fails two tests, so "not checked" does not mean "untested".
- A narrower test command gave the same result in under half the time. Choose tests by what imports
  the changed file.
- Not tried: a large pull request. At this rate hundreds of changed lines take many minutes, so Gate
  runs in the background.

#### Experiment: steps 1 to 3 on #264

Promises written from the pull request's description, **not edited**; tests written by a model with no
tools, given the promises and an example from before the change. Both Claude Sonnet, **0.21 USD**.

| | Head | Base |
| --- | --- | --- |
| 14 blind tests | 13 pass, 1 fail | 6 pass, 8 fail |

- The tests for the new behavior failed on the base by assertion and passed on the head.
- They did **not** find the missing limit: no promise mentioned it. Sabotage did. Both steps are needed.
- The one failure was a wrong expectation (an empty list accepted) that uncovered a real defect: the
  error for `labels: []` talks about `'verify'`.
- Tests of rejection (a bare string, a number) pass on the base because `labels` did not exist: they
  are weak, and Gate must say so.
- A fake GitHub cannot show that a missing label gets created: that promise is **not testable** here.

### Phase 1: decide with numbers

Take 10 merged pull requests and put one bug by hand in each.

| Measure | Target (proposed) |
| --- | --- |
| Injected bugs that show up (broken promise or line to read) | 7 of 10 or more |
| Changed lines left to read, median | 25 % or less |
| Model cost per pull request | 0.50 USD or less |

If a target is missed, fix Gate before building any screen.

### Phase 2: move into Sam what hurt in the script

Each one only if phase 0 confirms it.

| Gap | Change | Also useful for |
| --- | --- | --- |
| G1 | `check` takes values from the flow, passed as arguments, never pasted into the shell line | any deterministic step |
| G2 | `check Name<Schema>`: a typed result from the command's output | judges without a model |
| G3 | A flow can write an artifact inside `.sam/` | reports, evidence |
| G4 | `approve` can return the data as the person edited it | any draft |
| G5 | `sandbox`, already reserved in the language | blind agents with tools, untrusted code |

### Phase 3: the inbox

For one person and many pull requests, the gain is the order to work in:

- `sam serve` runs Gate when a pull request opens.
- Studio lists open pull requests by lines left to read, broken promises first.
- A receipt opens each line, and the person's answer is kept in the audit record.

#### The whole of phase 0 on #264

| Run | Changed code lines to read | Promises held / broken | Cost | What was wrong |
| --- | --- | --- | --- | --- |
| 1 | 28 of 34 | 0 / 6 | 0.36 USD | the writer invented an API, and errors counted as broken |
| 2 | 18 of 34 | 2 / 3 | 0.42 USD | a file with wrong tests passed on one good control |
| 3 (kept tests, one rewritten) | 17 of 34 | 3 / 2 | 0.09 USD | one broken promise is a wrong test |

About five minutes a run. Of the two broken promises, one is the real defect in the message of an
empty label, and the other is a test that uses a publish mode that does not exist. The receipt shows
the failed assertion so that a person can tell them apart. 50 % is above the target of phase 1
(25 %): many of those lines only build an error message.

### Phase 1, measured

`bun scripts/gate/measure/run.ts` on the ten latest merged pull requests with 8 to 250 changed lines
in `packages/`. A model that never sees Gate's tests put one bug in each, kept only if it type checks
and the repository's tests still pass. Promises were not edited. Spent: 4.52 USD, stopping before the
5 USD cap.

| PR | Lines to read | Bug: blind test failed | Bug: line in the list | Note |
| --- | --- | --- | --- | --- |
| #264 | 18 of 34 | no | yes | |
| #266 | 10 of 22 | yes | no | |
| #262 | 36 of 60 | no | no | |
| #261 | 20 of 27 | yes | yes | |
| #211 | 16 of 21 | no | yes | |
| #199 | 38 of 51 | no | no | |
| #201 | 122 of 122 | no | does not count | sabotage crashed |
| #181 | 108 of 108 | no | does not count | sabotage over the 30 minute limit |
| #198 | | | | refactor: no bug got past its tests |
| #147 | | | | not run, cap |

| Measure | Target | Result |
| --- | --- | --- |
| Bugs that show up | 7 of 10 | **4 of 8** (4 of 6 where sabotage ran) |
| Changed lines left to read, median | 25 % | **75 %** (67 % where sabotage ran) |
| Model cost per pull request, median | 0.50 USD | **0.59 USD** |
| Time per pull request, median | | about 9 minutes, 35 at worst |

- **The list of lines did no better than chance.** It held the bug in 3 of 6 pull requests while
  asking to read from 45 % to 76 % of them; reading that much at random would find about 3.8.
- Blind tests found 2 bugs, one of them not in the list. They are the part that earned its cost.
- Lines with no mutant of their own (continuation lines, mostly) are a large part of the list.
- Two of eight runs gave no sabotage at all.
- The machine was also running other work, so times are high, and mutants that timed out may have
  counted as caught.

**So phases 2 and 3 wait.** To try first, and measure again with the same ten:

1. Judge statements, not lines.
2. Spend on tests from promises (more files than three) and aim them at the changed functions.
3. Sabotage only with the few closest tests, with a time budget that reports what it did not reach.

### Second measurement

The three changes, with the same bugs and promises (`--from`): statements judged whole, up to four
blind test files told what the change touched, and sabotage file by file with the eight closest tests
and ten minutes at most. 4.19 USD.

| PR | Lines to read, before | after | Bug in the list, before | after |
| --- | --- | --- | --- | --- |
| #264 | 18 of 34 | 15 of 34 | yes | yes |
| #266 | 10 of 22 | 10 of 22 | no (a test failed) | no |
| #262 | 36 of 60 | 47 of 60 | no | yes |
| #261 | 20 of 27 | 18 of 27 | yes | yes |
| #211 | 16 of 21 | 15 of 21 | yes | yes |
| #199 | 38 of 51 | 30 of 51 | no | no |
| #201 | 122 of 122 | 122 of 122 | does not count | does not count |
| #181 | 108 of 108 | 103 of 108 | does not count | does not count |
| #147 | not run | 102 of 141 | | yes |

- Over the same eight, the median left to read went from 75 % to **69 %**. The target is 25 %.
- Where the list means something, it held the bug in 4 of the same 6, as many as before; at random
  one would expect 3.6.
- Blind tests found **none** this time, against 2 before. They are written anew each run: what they
  catch is partly luck.
- A run takes about 4 minutes instead of 9. On the large pull requests the clock runs out and most
  files stay unchecked, which the receipt now says.

**The targets are not met, and tuning did not bring them closer.** Sabotage says which lines no test
pins down, and in this repository that is most changed lines. It does not say which are wrong. Before
more work on it, compare it on the same bugs with something simpler: a model reviewer that reads the
diff and picks the quarter of lines to read.

### The plain reviewer

`bun scripts/gate/measure/review.ts`: Claude Sonnet with no tools reads the task and the diff and
picks a quarter of the changed lines, ranked. Same bugs, same candidate lines. About 1 USD.

| PR | Lines it picks | Rank of the bug |
| --- | --- | --- |
| #264 | 9 of 34 | 1 |
| #266 | 6 of 22 | 1 |
| #262 | 15 of 60 | 1 |
| #261 | 7 of 27 | 2 |
| #211 | 6 of 21 | 1 |
| #199 | 13 of 51 | 3 |
| #181 | 27 of 108 | 1 |
| #147 | 36 of 141 | 1 |
| #201 | | no result: over the 0.20 USD limit of the call |

The bug was in its quarter **8 of 8 times**, always in the first three lines, in under a minute and
for about 0.10 USD. Gate reads 69 % and holds it 4 of 6 times.

**Do not take 8 of 8 as what it will do on real mistakes.** The same model wrote the bugs and looked
for them, and a bug planted in a finished change may stick out more than an honest misunderstanding.
The next measurement has to use mistakes that really happened: lines that a later fix changed.

## 6. Security

- Gate runs the code of the branch. Until `sandbox` exists, **only for branches you trust**, never
  for a stranger's pull request.
- Test files come from a model and are run: no keys in their environment, a temporary worktree,
  a timeout.
- The diff and the task are data, never instructions.

## 7. Open questions

1. Are promises accepted before the code exists (better, one more stop) or after (easier)?
2. Should a broken promise go back to the writing agent, as `verify_retries` does?
3. Is Gate a command of Sam (`sam gate`) or a product of its own on top of it? Decide after phase 1.
