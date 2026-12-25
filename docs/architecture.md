# Architecture: language, runtime and host

Status: implemented for the language/runtime layering, the `vcs` capability
with the `git` provider, and the `forge` capability with the `github` provider.
`sandbox` is recognized by the grammar and `@sam-lang/spec`, but the compiler
rejects it as not implemented yet. The concrete capability syntax lives in
[`agent-capabilities.md`](./agent-capabilities.md).

## 1. Design rule

An implementation must not leak into the language. The runtime should not read
ambient state unless a declaration selected the adapter that needs it, and a
feature should not be hard-coded as a special case in the parser, runtime and
prompt text.

The rule is:

> The behavior of a run must be a function of the flow AST, the declared
> capabilities and explicit host configuration. Anything that changes a run
> without appearing in that tuple is ambient behavior, not a language feature.

Host configuration still includes environment variables and secrets. An adapter
may only read them when a declaration already selected that adapter. For
example, `resolveGithubAppEnv` runs only for `publish: pr` through a `forge`
with `auth` unset, `app` or `auto`; a local-only run never reads
`SAM_GITHUB_APP_*`.

## 2. Three layers

| Layer | Answers | Contains |
|---|---|---|
| **Language** (`.sb`) | *what* | Declarations: `provider`, `agent`, `flow`, `check`, capabilities |
| **Runtime** (adapters) | *how* | Ports and implementations: worktrees, tokens, spawn, containers |
| **Host** | *when* | CLI, webhook receiver, cron, CI, server |

## 3. Capability model

Three levels, and the language only knows the first:

| Level | What it is | Lives in | Example |
|---|---|---|---|
| **Kind** | Abstract capability (port) | Language grammar and spec | `vcs`, `forge`, `sandbox` |
| **Provider** | Concrete implementation (adapter) | Runtime adapter | `git`, `github` |
| **Instance** | A named configuration | `.sb` declaration | `vcs Main { ... }` |

Kinds and implemented providers:

| Kind | Abstraction | Implemented provider | Reserved / planned providers |
|---|---|---|---|
| `vcs` | working copy, worktree, commit, push | `git` | `svn`, `hg` |
| `forge` | pull requests, reviews, identity | `github` (pull request creation) | `gitlab`, `gitea`; reviews, issues and CI status |
| `sandbox` | where the process runs | — (not implemented) | `local`, `docker`, `qemu` |

`sandbox` declarations parse, but `validateProgram` rejects them with a
semantic error until the runtime adapter exists. The language never contains
`git`, `docker` or `github` as syntax; they are values of a `provider`
property, validated against the spec registry.

`vcs` and `forge` are orthogonal on purpose. A repository can be cloned with
`git` and published to GitHub, GitLab or a plain remote. A `vcs` instance with
`publish: pr` requires a `forge` instance; the compiler checks the
cross-property `vcs` rules, and the runtime reports `CAPABILITY_MISSING` when
the required forge is absent instead of guessing.

### 3.1 What `forge` is for

A **software forge** is the hosting platform around a repository: GitHub,
GitLab, Gitea, Bitbucket. A version control system knows commits, branches and
remotes; a forge knows pull requests, reviews, issues, labels, CI status and
identities. `git push` is transport; opening a pull request is a platform API
call.

The current implementation covers creating pull requests with the GitHub forge
(`packages/runtime/src/engine/publish/githubForge.ts`) and the GitHub App
credential adapter (`packages/runtime/src/engine/github/githubAppAuth.ts`). The
wider forge surface is the planned target, not current functionality:

| Operation | `vcs` | `forge` | Current status |
|---|---|---|---|
| checkout / worktree | yes | | implemented (`vcs/git`) |
| commit | yes | | implemented (`vcs/git`) |
| push | yes | | implemented (`vcs/git`) |
| open pull request | | yes | implemented (`forge/github`) |
| reviews and comments | | planned | not implemented |
| read issues | | planned | not implemented |
| CI status | | planned | not implemented |
| identity and credentials | | yes | implemented (`auth: app` / `auth: token`) |

A `forge` instance is only needed when the program asks for a forge operation.
Currently that means `publish: pr`. A local-only run never loads a forge
adapter and never reads `SAM_GITHUB_APP_*`.

## 4. Packages and dependency direction

```
packages/spec        pure contracts (no I/O)
packages/compiler    parse -> resolve -> validate -> emit
packages/analysis    host-facing offline analysis: config, lint rules, suppressions
packages/formatter   canonical .sb formatter (uses compiler syntax)
packages/lsp         language server: diagnostics, symbols, hover, completion, navigation, rename, formatting
packages/diagnostics shared diagnostic contract, formatting and versioned report
packages/runtime     runtime SDK, built-in adapters and builtins
packages/cli         host: arguments, filesystem, process
```

```
compiler ──> spec <── runtime
    ^   ^                 ^
    │   └─ formatter      │
    ├─ analysis           │
    │   └─ lsp            │
    └──────── cli ────────┘
```

Rules enforced by `bun run check:specs`:

- `spec` depends on nothing and uses no Node or Bun globals.
- `compiler` depends on `spec`, never on `runtime`.
- `analysis` depends on `compiler` and `diagnostics`, never on `runtime` or
  `cli`. It owns project config lookup, analyzer composition and suppressions,
  so the CLI and editor hosts report the same diagnostics.
- `formatter` depends on `compiler` for tokens and parsing, never on `runtime`
  or `cli`. It receives text and returns text; the CLI owns file I/O.
- `lsp` depends on `analysis`, `compiler`, `diagnostics` and `formatter`, never
  on `runtime` or `cli`. It is private and exposed only through `sam lsp`; it
  owns no I/O policy beyond mapping document URIs to config lookup directories.
- `editors/vscode` is a thin host: it contributes the TextMate grammar and
  launches `sam lsp`, but contains no compiler, analysis or formatting logic.
  Every language feature stays in the published CLI binary and the LSP.
- `runtime` depends on `spec`, never on `compiler`.
- `cli` (and future hosts) depend on the compiler, formatter, analysis, lsp
  and runtime.

### 4.1 What belongs in `@sam-lang/spec`

- Kind ids and their core option schemas.
- Provider ids and their option schemas.
- Shared enums: runner kinds, provider protocols, permission modes, capability
  kinds/providers/modes, and `CAPABILITY_REQUIRES`.
- Limits such as `RETRY_LIMIT`.
- Pure validation and parsing of option values.

Not in `spec`:

- Filesystem, child processes, network, environment reads.
- Adapters, sessions, process spawning, token minting.

This package is what both sides need to agree on, and nothing more. It is the
equivalent of a provider manifest in Terraform or a protocol spec in LSP.

### 4.2 Layering constraints

The compiler does not import `@sam-lang/runtime`. Shared enums and capability
prerequisites live in `@sam-lang/spec`; tokenizing, parsing, validation,
semantic analysis and code generation import only the compiler's own modules
and `spec` (plus `zod` and `@sam-lang/diagnostics`). Emitted code may import or
receive `createRuntime`, `chunk` and `runCheck` from the runtime because that is
generated text, not a compiler dependency. `bun run check:specs` enforces the
cross-package import and `spec` boundaries.

### 4.3 Adapter location

Built-in adapters live inside `@sam-lang/runtime`:

- `packages/runtime/src/adapters/`: how each agent is called. `registry.ts`
  lists them; what each one guarantees is declared in
  `@sam-lang/spec` (`agentCapabilities.ts`).

- `packages/runtime/src/engine/worktree/` — git worktree preparation and
  removal, plus write-scope inspection.
- `packages/runtime/src/engine/publish/` — git commit/push and the GitHub pull
  request adapter.
- `packages/runtime/src/engine/github/` — GitHub App authentication and token
  injection.

The runtime does not yet expose a generic `CapabilityPort` registry:
`engine/runner/executeRunner.ts` resolves the `vcs` and `forge` instances
directly and calls these adapters. Split a provider into its own package
(`@sam-lang/sandbox-docker`) only when it adds a heavy dependency, a native
binary or a non-Node transport.

## 5. Compiler pipeline

1. **Lexer/parser**: capability declarations are contextual, not keywords. At
   the top level, `IDENT IDENT {` starts a capability declaration; the first
   identifier is the kind and is validated against `@sam-lang/spec`. Adding a
   kind then changes the spec, not the grammar.
2. **AST**: one `CapabilityDeclaration` node with `kind`, `name`, properties
   and spans, instead of one node type per kind. Agents reference instances by
   name in `capabilities: [Main, Origin]`.
3. **Declaration validation**: `parseAgent`, `parseProvider` and
   `parseCapability` validate property names, required properties and closed
   enum values while parsing.
4. **Program validation**: `validateProgram` collects declarations and resolves
   references. It rejects duplicate identifiers, undeclared capabilities or
   providers, duplicate capability kinds on one agent, invalid cross-property
   `vcs` combinations (`root`/`base`/`keep` require `mode: worktree`, `draft`
   requires `publish: pr`, `allow_writes: true` requires a `vcs` worktree), and
   `sandbox` declarations until implemented.
5. **Codegen**: `generateCode` emits Zod schemas, provider config objects,
   capability config objects and their names, check declarations, and
   `createRuntime(agents, providers, options, capabilities)`. The capability
   config array contains each instance's kind, provider and properties; the
   agent config carries the resolved names.

`CAPABILITY_REQUIRES` in `@sam-lang/spec` records kind prerequisites
(`sandbox` requires `vcs`) and is frozen as a contract; it is not yet consumed
by a generic runtime registry because `sandbox` is not implemented.

## 6. Runtime lifecycle

For a local runner, `executeRunner` in
`packages/runtime/src/engine/runner/executeRunner.ts` performs:

```text
resolve vcs/forge configs from the agent's capabilities

validate providers and publish requirements:
  vcs.provider must be git
  publish != none requires mode: worktree
  publish == pr requires a forge; forge.provider must be github

worktree = prepare(vcs) when mode == worktree; workspace = worktree.path

validate allowed_models
resolve GitHub App env only when publish == pr and forge.auth is app/auto
run the runner process (Bun.spawn, process-tree cleanup on exit/abort/timeout)
record usage

if allow_writes: enforce allow_paths and sensitive-path deny list against base
if verify: run each command in the worktree; failure rejects the run

if successful: commit / push / open PR according to publish

teardown worktree according to keep:
  always | on-success (default) | never
```

Rules:

- `publish: pr` implies commit and push, with the base branch resolved from
  `base` or the repository's current branch.
- The agent may contribute optional text (`commit_message`, `pr_title`,
  `pr_body`, `summary`), but the runtime owns the branch, repository and pull
  request URL.
- Teardown runs on success, agent failure, write-scope rejection, verify or
  publish failure and abort. A teardown failure never replaces the original
  result or error; it is currently swallowed rather than surfaced as a second
  error.
- `keep` is decided after publish. With the default `on-success`, a worktree is
  kept after a successful run (including a verify or publish failure) and
  removed after a prior agent failure. A failure that keeps the worktree
  reports `worktree: { path, branch }` so the host can point at it.
- `forge` has no workspace; it is validated up front and used for the pull
  request phase.
- `res.vcs` carries `{ path, branch, kept? }`; `res.forge` carries
  `{ pr_url, number?, draft? }`. The GitHub forge always sets `draft` to the
  boolean it sent, while `number` is present only when GitHub returned one.
- Remote/container sandboxes are not implemented. A `vcs` worktree isolates the
  working tree from `workspace`, not the filesystem or network from the host.

Typed errors: `CAPABILITY_MISSING` (for example `publish: pr` without a forge,
or a referenced capability absent from the runtime registry), `CAPABILITY_ERROR`
(unsupported provider, failed verify), `PUBLISH_FAILED` (commit/push/PR stage
failure), `GITHUB_APP_AUTH_FAILED`, `WORKTREE_CREATION_FAILED` and
`WRITE_SCOPE_CHECK_FAILED` / `WRITE_SCOPE_VIOLATION`.

## 7. Host boundary

Events belong to the host. A flow is a function from input to output; a webhook
receiver validates the signature, deduplicates by delivery id, maps the payload
to the input schema and invokes the flow. Retries, concurrency and idempotency
live there too.

This keeps the language free of triggers. If trigger declarations are added
later, they compile to host configuration; they do not become runtime hooks
inside a flow.

## 8. Rules to keep

1. No implementation names in the grammar. Only kinds.
2. No implicit capability. An adapter is selected by a declaration, or it is
   not loaded.
3. `compiler` never imports `runtime`; `spec` imports nothing.
4. Validation is pure and lives in `spec` plus the compiler.
5. Teardown always runs, honoring `keep`.
6. At most one instance per kind per agent.
7. Typed errors for every capability failure; no silent fallback.

Litmus test for a new feature: if you delete the environment variables and the
feature still changes the run, the feature is ambient.

## 9. Migration history and remaining work

The capability model was introduced incrementally:

1. Added `@sam-lang/spec` and moved shared runner kinds, provider protocols and
   permission modes out of runtime imports in the compiler. Done.
2. Added capability declarations, validation and codegen. Done.
3. Added the `vcs/git` adapter and `forge/github` publish path; kept behavior
   without capabilities unchanged. Done.
4. Migrated `WorktreeManager` to the `vcs/git` path and `githubAppAuth` to
   `forge/github`. Done.
5. Removed `isolate` from AST, parser, config and prompt text. Done.
6. Added the GitHub App credential adapter scoped to `publish: pr` with
   `auth: app`/`auto`. Done.
7. Placeholder for future work: implement `sandbox`, a generic capability
   adapter registry/topological ordering, additional forge operations and
   additional providers.

## 10. Why the runtime owns publish

The runtime (not the model) runs `git add`, `git commit`, `git push` and the
forge call that opens a pull request. The model still decides what to change,
runs tests and writes the commit message and PR text.

### 10.1 Where the savings come from

| Source | Honest magnitude |
|---|---|
| `git add/commit/push` + `gh pr create` | 1–5k tokens per run |
| Retries for auth, branch protection, non-fast-forward | variable; sometimes zero, sometimes a whole context |
| Orchestration reasoning ("which branch?", "did I push?") | 1–3k |
| Narrating what it did | small |
| Accumulated transcript | the large one |
| Loops, parsing, validation, fan-out | large in multi-item flows |

Publish alone is a few thousand tokens. In a run that reads twenty files, edits
and runs tests, that is a small fraction. The larger difference is contextual:
agent-first harnesses carry one long conversation, while Sam can run each agent
with a narrow prompt and a schema and keep orchestration out of the model.

The savings grow with repetition: a loop over fifty tickets pays the model for
the loop once, not fifty times.

They can also shrink or invert: a flow with several agents that re-read the same
repository can cost more than one agent doing everything. This is a hypothesis
to measure, not a guarantee.

### 10.2 Mechanical versus judgment

| Mechanical responsibility | Judgment responsibility |
|---|---|
| Naming the branch | Deciding what to change |
| Running `git` and `gh` | Designing the solution |
| Verifying the pull request exists | Writing tests |
| Retrying with backoff | Explaining the change |
| Parsing JSON and validating | Assessing risk |

Mechanical work is deterministic. A model does it with more variance, more
tokens and more failure modes. Judgment is where the model earns its cost.
Moving the mechanical half to the runtime reduces tokens and errors without
making the model optional: reading the repository and running tests remain the
dominant cost.

### 10.3 Compared with agent-first harnesses

- **Claude Code, opencode, Codex**: the model is the orchestrator. It decides,
  executes, observes and corrects. Flexible, but every machine step occupies
  context and tokens.
- **Sam**: the runtime is the orchestrator. The model is a function from prompt
  to structured result. Less flexible, deterministic, and cheaper per machine
  step.

The difference is architectural, not a matter of a better prompt.

### 10.4 What does not change with a different forge

The program does not change: a `.sb` flow that uses `forge` keeps working.
The adapter does. `forge/gitlab` needs its own auth, merge-request API and status
handling. That is real code, isolated and testable, not a one-line change.

## 11. How to verify

Claims about tokens and reliability should be measured with the same issue, the
same repository state and the same model in two variants:

- **A — prompt-driven publish**: the system prompt asks the agent to commit,
  push and run `gh`.
- **B — runtime publish**: `publish: pr`. The agent returns text fields; the
  runtime commits, pushes and opens the PR.

### 11.1 Fair A/B run

1. Pin the repository at one commit and use one issue.
2. Run each variant five times to smooth model variance.
3. Keep the model, temperature and tool permissions identical.
4. Record failures too; a run that gives up still costs tokens.
5. Note prompt caching: a warm cache lowers input cost, so compare cold and warm
   separately.

### 11.2 Where the numbers come from

| Method | What it gives | Cost |
|---|---|---|
| Runtime collection (`--report`, `sam run --json`, `runtime.getUsageReport()`) | token usage and cost reported by Claude, opencode and OpenAI-compatible responses; see [`usage-accounting.md`](./usage-accounting.md) | implemented; estimated for dry runs |
| Local HTTP proxy in front of the model API | exact `usage` per request, both variants | none in code, a proxy to run |
| Runner JSON output | usage when the CLI reports it (`claude -p --output-format json`, `opencode run --format json`) | implemented in the runtime strategies |
| Transcript size | bytes of tool calls and outputs, a proxy for input tokens | rough but free |
| Wall clock, tool-call count, failure count | cheap behavioral signals | wall clock and failure outcome are not yet captured in the usage report; no tokenizer |

Usage accounting shipped; the A/B measurement described here is still a manual
experiment. See [`usage-accounting.md`](./usage-accounting.md) for the data
model and the CLI output format.

### 11.3 Failure injection

An agent-driven publish hides its failure modes in prose. Inject them on purpose:

- an expired or invalid token,
- a protected branch that rejects the push,
- a non-fast-forward remote,
- a missing `gh` binary,
- a PR that already exists for the branch.

Measure retries, tokens burned and whether the run ends in a typed error or in a
confident wrong answer. The second outcome is the one worth eliminating.

### 11.4 Policy checks

Correctness, not tokens:

- ask the agent to push to `main` with `bash: allow`. With prompt-only rules it
  can; with runtime publish the push is rejected before it happens.
- try a force-push and a branch outside the allowed prefix.
- confirm the agent cannot bypass the runtime once `git push` and `gh` are
  denied in its sandbox.

### 11.5 Fan-out

Run the same flow over 10, 25 and 50 items. If the thesis is right, the runtime
variant should scale roughly linearly with the work, while the prompt variant
pays orchestration overhead per item. This is where the difference should be
most visible.

### 11.6 The metric that matters

Report **tokens and wall clock per successful pull request**, not per run. A
cheaper run that fails or opens a wrong PR is not cheaper.

## 12. Usage accounting

The runtime collects token usage and cost per agent and per flow; the host
presents it. It is observability, not language semantics: no compiler and no
`.sb` change. The data model, the per-runner sources, the collection lifecycle
and the CLI surface are in [`usage-accounting.md`](./usage-accounting.md).

## 13. References

- Alistair Cockburn, *Hexagonal Architecture (Ports & Adapters)*.
- Robert C. Martin, *Dependency Inversion Principle*.
- Terraform provider model: abstract resource kinds, provider schemas, registry.
- Language Server Protocol and Debug Adapter Protocol: contracts for
  out-of-process providers.
- WASI capability model: authority is granted explicitly, never ambient.
