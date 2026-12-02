# Architecture: language, runtime and host

Status: proposed. This document defines the layering and the capability model.
The concrete capability syntax lives in
[`agent-capabilities.md`](./agent-capabilities.md).

## 1. The problem

Two features currently change a run without the program declaring them:

- `executeRunner` reads `SAM_GITHUB_APP_*` for every local agent, so a stray
  environment variable silently changes commits, push auth and pull requests.
- `isolate: isolate` hard-codes one implementation (a git worktree) as an agent
  property, with special cases in the parser, the runtime and the prompt text.

Both are the same failure: an implementation leaked into the language. Sam then
stops behaving like a language and starts behaving like a script with ambient
state.

The fix is not to remove imperative code from the runtime. A language without a
runtime cannot do anything. The fix is to make **every effect reachable from a
declaration**, so the behavior of a run is explainable from its source.

## 2. Three layers

| Layer | Answers | Contains |
|---|---|---|
| **Language** (`.sb`) | *what* | Declarations: `provider`, `agent`, `flow`, capabilities |
| **Runtime** (adapters) | *how* | Ports and implementations: worktrees, tokens, spawn, containers |
| **Host** | *when* | CLI, webhook receiver, cron, CI, server |

The invariant:

> The behavior of a run must be a function of the flow AST, the declared
> capabilities and explicit host configuration. Anything that changes a run
> without appearing in that tuple is ambient behavior, not a language feature.

Host configuration still includes environment variables and secrets. The rule
is that an adapter may only read them when a declaration already selected that
adapter.

## 3. Capability model

Three levels, and the language only knows the first:

| Level | What it is | Lives in | Example |
|---|---|---|---|
| **Kind** | Abstract capability (port) | Language grammar and spec | `vcs`, `forge`, `sandbox` |
| **Provider** | Concrete implementation (adapter) | Runtime registry | `git`, `svn`, `github`, `docker` |
| **Instance** | A named configuration | `.sb` declaration | `vcs Main { ... }` |

Initial kinds:

| Kind | Abstraction | Built-in providers |
|---|---|---|
| `vcs` | working copy, checkout, commit, push | `git`, later `svn`, `hg` |
| `forge` | pull requests, reviews, identity | `github`, later `gitlab`, `gitea` |
| `sandbox` | where the process runs | `local`, later `docker`, `qemu` |

`git` is a version control system. GitHub is a forge. Keeping them apart is what
removes the GitHub App from the runtime core: it becomes the credential adapter
of the `forge/github` provider and is only loaded when an instance declares it.

The language never contains `git`, `docker` or `github` as syntax. They are
values of a `provider` property, validated against the spec registry.

`vcs` and `forge` are orthogonal on purpose. A repository can be cloned with
`git` and published to GitHub, GitLab or a plain remote. A `vcs` instance with
`publish: pr` requires a `forge` instance; the runtime reports a typed error
instead of guessing.

### 3.1 What `forge` is for

A **software forge** is the hosting platform around a repository: GitHub,
GitLab, Gitea, Bitbucket. A version control system knows commits, branches and
remotes; a forge knows pull requests, reviews, issues, labels, CI status and
identities. `git push` is transport; opening a pull request is a platform API
call.

| Operation | `vcs` | `forge` |
|---|---|---|
| checkout / worktree | yes | |
| commit | yes | |
| push | yes | |
| open pull request | | yes |
| reviews and comments | | yes |
| read issues | | yes |
| CI status | | yes |
| identity and credentials | | yes |

That separation is what keeps the GitHub App honest: minting an installation
token, setting the commit identity and opening a PR are forge concerns. Without
it, they end up in the runtime core and apply to every agent, which is the leak
described in §1.

A `forge` instance is only needed when the program asks for a forge operation:
`publish: pr`, commenting, reading an issue. A local-only run never loads a
forge adapter and never reads `SAM_GITHUB_APP_*`.

## 4. Packages and dependency direction

```
packages/spec        pure contracts (no I/O)
packages/compiler    parse -> resolve -> validate -> emit
packages/runtime     ports, domain, built-in adapters
packages/cli         host: arguments, filesystem, process
```

```
compiler ──> spec <── runtime
     ^                   ^
     └────── cli ────────┘
```

Rules:

- `spec` depends on nothing.
- `compiler` depends on `spec`, never on `runtime`.
- `runtime` depends on `spec`, never on `compiler`.
- `cli` (and future hosts) depend on both.

### 4.1 What belongs in `@sam-lang/spec`

- Kind ids and their core option schemas.
- Provider ids and their option schemas.
- Shared enums: runner kinds, provider protocols, permission modes.
- Pure validation and parsing of option values.

Not in `spec`:

- Filesystem, child processes, network, environment reads.
- Adapters, sessions, process spawning, token minting.

This package is what both sides need to agree on, and nothing more. It is the
equivalent of a provider manifest in Terraform or a protocol spec in LSP.

### 4.2 Current violation

The compiler imports `@sam-lang/runtime` in `ast.ts`, `parseAgent.ts`,
`parseProvider.ts` and `generateAgent.ts` to reuse `AgentRunner`,
`ProviderProtocol` and `IsolateAgentRunnerKind`. That is backwards: the runtime
is the heavier package and the compiler only needs the contract.

Those enums move to `spec`. `IsolateAgentRunnerKind` disappears with `isolate`.
The codegen import of `createRuntime` is fine: it is emitted text, not a build
dependency.

### 4.3 Adapter location

Built-in adapters start inside `runtime` under
`src/capabilities/{vcs,forge,sandbox}/`. Split a provider into its own package
(`@sam-lang/sandbox-docker`) only when it adds a heavy dependency, a native
binary or a non-Node transport. Until then, a registry entry is enough; there is
no need for an out-of-process plugin protocol.

## 5. Compiler pipeline

1. **Lexer/parser**: capability declarations are contextual, not keywords. At
   the top level, `IDENT IDENT {` starts a capability declaration; the first
   identifier is the kind and is validated against the spec. Adding a kind then
   changes the spec, not the grammar.
2. **AST**: one `CapabilityDeclarationNode` with `kind`, `name`, `provider` and
   `properties`, instead of one node type per kind.
3. **Resolution pass**: build symbol tables for providers and capabilities,
   resolve every `capabilities` reference, and reject duplicates of the same
   kind on one agent. This pass also removes the current limitation where
   `parseAgent` validates without seeing the other declarations.
4. **Validation, two tiers**: the kind schema validates what every provider of
   that kind must accept; the provider schema validates the rest. Unknown
   provider ids fail here.
5. **Codegen**: emit `createRuntime(agents, providers, capabilities)` with
   capability names and provider ids. No inlined objects.

The agent gains exactly one property:

```sb
agent Fixer {
  capabilities: [Main, Origin]
}
```

That is the only new agent property. There is no `vcs:`, `sandbox:` or `forge:`
property per kind, so Agent does not grow every time a kind appears. It requires
a new `AgentPropertyType` variant for an identifier list; no other language
change is needed.

## 6. Runtime

Ports, not implementations:

```ts
interface CapabilityPort<TConfig, TSession> {
  kind: CapabilityKind;
  prepare(config: TConfig, ctx: PrepareContext): Promise<Result<TSession, AgentError>>;
  teardown(session: TSession, outcome: "success" | "failure"): Promise<Result<void, AgentError>>;
}
```

`agentAction` depends only on the registry and the ports:

```
capabilities = sort(agent.capabilities, requires, tie-break: vcs, forge, sandbox)

for capability in capabilities:
  session = port.prepare(config, ctx)
  ctx.workspace = session.workspace ?? ctx.workspace

run the agent in ctx.workspace

if the run succeeded:
  vcs.publish(session, forge)   // commit, push, open PR; no-op for publish: none

for capability in reverse(capabilities):
  port.teardown(session, outcome)
```

Rules:

- Prepare order is the topological order below, never the order of the list.
- Teardown is the exact reverse of prepare.
- Publish is a separate phase between run and teardown, so the forge session is
  still alive when the pull request is opened.
- Teardown runs on every path: success, agent failure, abort, validation error.
- A teardown error is reported but never hides the original error.
- `keep` is decided after publish, inside `vcs.teardown`.
- A `forge` session has no workspace; it is prepared with the others and never
  wraps the process.

### 6.1 Ordering

The order of the `capabilities` list is not semantic. `[Origin, Main]` and
`[Main, Origin]` produce the same run; otherwise a cosmetic edit could change
behavior.

Each kind declares its prerequisites in `spec`:

| Kind | `requires` |
|---|---|
| `vcs` | — |
| `forge` | — |
| `sandbox` | `vcs` |

The compiler and the runtime sort the instances topologically with a fixed
tie-break (`vcs`, `forge`, `sandbox`), and codegen emits that canonical order so
generated files are stable. A cycle in `requires` is a spec bug, caught by a
unit test in `spec`, not at run time. Because at most one instance per kind is
allowed, the sort never has to disambiguate two instances of the same kind.

Typed errors: `CAPABILITY_PROVIDER_NOT_FOUND`, `CAPABILITY_CONFIG_INVALID`,
`CAPABILITY_FAILED`, `CAPABILITY_MISSING` (for example `publish: pr` without a
forge).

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
5. Teardown always runs, in reverse order.
6. At most one instance per kind per agent.
7. Typed errors for every capability failure; no silent fallback.

Litmus test for a new feature: if you delete the environment variables and the
feature still changes the run, the feature is ambient.

## 9. Migration path

1. Add `@sam-lang/spec`; move runner kinds, provider protocols and `isolate`
   out of `runtime` imports in the compiler.
2. Add capability declarations, resolution and codegen for `vcs`, `forge` and
   `sandbox`.
3. Add the runtime registry and ports; keep the current behavior as the
   `vcs: none` case.
4. Migrate `WorktreeManager` to `vcs/git`.
5. Migrate `githubAppAuth` to `forge/github` with `auth: app`.
6. Delete `isolate` from AST, parser, config and prompt text.
7. Add the host trigger layer as a separate package.

## 10. References

- Alistair Cockburn, *Hexagonal Architecture (Ports & Adapters)*.
- Robert C. Martin, *Dependency Inversion Principle*.
- Terraform provider model: abstract resource kinds, provider schemas, registry.
- Language Server Protocol and Debug Adapter Protocol: contracts for
  out-of-process providers.
- WASI capability model: authority is granted explicitly, never ambient.
