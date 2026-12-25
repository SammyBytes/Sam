# Work plan: `epic/v0.15`

Read this first when resuming. Tick a box in the pull request that finishes it.

## Rules

- One branch per task from `epic/v0.15`, one pull request into it. Merge into the epic only with CI green.
  **Never merge into `main`** and never force-push.
- Short functions with helpers, one folder per context, comments only where the code cannot say it.
- Secure and private by default. Fast, but never at the cost of reading it.
- Every behavior has a test; every security control has a test that tries to break it.
- Specs in `docs/proposals/` are the business rules. If code must differ, change the spec in the same PR and say why.
- Real model calls: at most 5 USD in total. Log each in the table below.

## Each task

1. Branch, then write the tests from the spec.
2. Implement; `bun run typecheck && bun run check:specs && bun run test:coverage && bun run build`.
3. Review with `ci/sam/epic-review.sb`; fix what is real.
4. CHANGELOG, specs, PR, wait for CI, merge into the epic.
5. If blocked: note why here, leave the branch pushed, take the next task.

## Epic 1: features

- [x] Agents and checks get no Sam keys nor machine MCP servers (PR #211)
- [x] 1. Review flow `ci/sam/epic-review.sb`
- [x] 2. Bun 1.5 evaluation (`docs/roadmap/bun-1.5.md`)
- [x] 3. Adapters: capability descriptors and execution split by context, no behavior change
- [ ] 3b. One `AgentRequest` for process and HTTP adapters; Studio reads descriptors (not done: translating permissions and network to each CLI needs checks against the real CLIs)
- [x] 4. `api`: language (parser, validation, formatter, check, plan, LSP hover and symbols)
- [x] 4b. LSP completion and editor highlighting for `api` and `call`
- [x] 5. `api`: runtime, dry run, host allow-list
- [x] 6. `sensitive` fields and the data protector
- [x] 7. `approve`
- [x] 8. Rule of two (warning)
- [x] 9. `serve`: webhooks, queue, persistence
- [x] 10. `serve`: schedules and signatures
- [x] 11. Audit record
- [ ] 12. `mcp` (the real-CLI checks of the spec need budget)

## Epic 2: architecture (`epic/architecture`)

- [x] Split the largest files by context (agent, capability and AST parsing, validator, semantic model, code generation, runtime engine, LSP, static plan)
- [ ] One registry per declaration and expression: done for code generation, LSP requests and symbols; the validator and the lowering still use exhaustive switches
- [x] A target-independent intermediate representation of flows (declarations are not lowered yet)
- [x] Design of a C backend: [`../design/c-backend.md`](../design/c-backend.md)

Lesson: the split in #231 used a folder named `build/`, which git ignores, and
#231 to #235 were merged before CI finished. Fixed in #236. Merge only when
every check has finished and none failed.

## Spend log

| Review | USD |
| --- | --- |
| PR #211 (publish hooks got every key) | 0.57 |
| Task 3, adapters (lost error guard) | 0.55 |
| Task 4, api language (unmatched brace) | 0.60 |
| Task 5, api runtime (five bugs) | 0.58 |
| Task 6, sensitive data (four bugs) | 0.56 |
| Task 7, approve (compiled output skipped policy) | 0.46 |
| Tasks 9-10, serve (nine findings) | 0.59 |
| Task 11, audit (three findings) | 0.55 |
| **Total** | **4.46** |
