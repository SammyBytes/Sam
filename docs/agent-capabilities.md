# Agent capabilities: `git` and `sandbox`

Status: proposed, not implemented. This document describes the target shape for
composable agent capabilities and how the current `isolate` option migrates into
it.

## 1. Problem

`isolate: isolate` was added as a boolean-like agent option that hard-codes one
concept (a git worktree) into the agent. That has three problems:

- It couples the language to a specific technology instead of naming a capability.
- It has nowhere to grow: base ref, branch naming, commit, push, pull request,
  retention, and policies all become ad-hoc properties or prompt text.
- It conflates two orthogonal concerns: where the code comes from and where the
  process runs.

The issue-fix example already shows the result: the runtime creates a branch,
then the agent renames it and pushes, all described in `system_prompt`. That is
prompt-level orchestration, not a feature.

## 2. Goals

- Make isolation and publishing opt-in, composable capabilities.
- Keep the agent declaration independent from the implementation of each
  capability.
- Give the runtime ownership of operations that must be enforced: branch naming,
  commit, push, pull request, worktree lifecycle.
- Stay backward compatible for edition `2026`.

## 3. Non-goals

- Implementing sandbox backends in this change.
- Defining the full policy model (budgets, allowed paths, protected branches).
  The capability boundary is designed so policies attach to it later.
- Inline object literals in agent declarations.

## 4. Syntax

Capabilities are declared at the top level and referenced by name, exactly like
`provider`.

```sb
git Worktree {
  base: "main",
  publish: pr
}

sandbox Docker {
  image: "ubuntu:24.04",
  memory: "2g"
}

agent Fixer {
  runner: opencode,
  model: "opencode/deepseek-v4.1-flash-free",
  workspace: ".",
  git: Worktree,
  sandbox: Docker
}
```

Every capability reference is optional and orthogonal:

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  git: Worktree
}
```

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  sandbox: Docker
}
```

```sb
agent Fixer {
  runner: opencode,
  workspace: "."
}
```

The agent never states that `git` means git worktree, or that `sandbox` means
Docker. It names a capability declaration, and the runtime resolves it.

### 4.1 `git` properties

| Property  | Values                        | Default  | Meaning |
|-----------|-------------------------------|----------|---------|
| `base`    | string                        | `"HEAD"` | Commit or branch the worktree starts from |
| `branch`  | string template or `auto`     | `auto`   | Branch name; `auto` derives from the agent name |
| `publish` | `none`, `commit`, `pr`        | `none`   | What the runtime does after a successful run |
| `keep`    | `always`, `on-success`, `never` | `on-success` | Whether the worktree survives teardown |

`publish: pr` implies `commit`. `pr` needs a remote; the runtime reports a
capability error instead of guessing.

### 4.2 `sandbox` properties

Intentionally minimal for now:

| Property | Values  | Default | Meaning |
|----------|---------|---------|---------|
| `image`  | string  | —       | Backend image or template |
| `memory` | string  | —       | Optional limit |
| `network`| `none`, `egress`, `full` | `full` | Network policy |

The exact set is deferred until a sandbox backend exists. The declaration exists
now so the agent shape does not change again.

### 4.3 Inline shorthand (deferred)

A shorter form is possible but not part of this proposal:

```sb
agent Fixer {
  git: { worktree: true, base: "main" }
}
```

`AgentPropertyType` currently has no object literal:

```ts
export type AgentPropertyType =
  | { type: "Identifier"; value: ... }
  | { type: "StringLiteral"; value: string }
  | { type: "NumberLiteral"; value: number }
  | { type: "BooleanLiteral"; value: boolean }
  | { type: "EnvLiteral"; value: string };
```

Adding one touches the lexer, parser, AST, and codegen for a feature that only
pays off once several capabilities are configured inline. Named declarations
reuse the existing `provider` pattern and stay reusable across agents.

## 5. Grammar and AST

### 5.1 Contextual keywords

`git` and `sandbox` are recognized as contextual identifiers at the top level,
not added to `KEYWORDS` in `packages/compiler/src/lexer/tokens.ts`. Adding them
to the global keyword table would reserve those words inside flows and strings
of existing programs.

The parser's top-level loop (`packages/compiler/src/parser/index.ts`) gains a
check before the default case:

```text
if token is IDENTIFIER "git" and next token is IDENTIFIER -> parseGitDeclaration
if token is IDENTIFIER "sandbox" and next token is IDENTIFIER -> parseSandboxDeclaration
```

At the top level only declarations are valid, so this is unambiguous.

### 5.2 AST nodes

Mirror `ProviderDeclaration`:

```ts
export interface GitPropertyNode {
  type: "GitProperty";
  name: string;
  value: CommonTypes;
}

export interface GitDeclarationNode {
  type: "GitDeclaration";
  name: string;
  properties: GitPropertyNode[];
}

export interface SandboxDeclarationNode {
  type: "SandboxDeclaration";
  name: string;
  properties: ProviderPropertyNode[];
}
```

`git: Worktree` and `sandbox: Docker` need no new property value type: they are
existing `Identifier` values.

### 5.3 Validation

Each declaration validates its own properties, the same way providers do. Agent
validation only checks that a referenced capability exists.

That requires scope information that `parseAgent` does not have today: it
validates properties without seeing the other declarations. Add a resolution
pass after parsing, or register declared capability names in `IParserContext`.
The resolution pass is preferable because it also catches references from any
declaration order.

Errors should name the offending reference:

```text
ValidationError in agent 'Fixer': unknown git capability 'Worktree'.
```

## 6. Codegen

`createRuntime` currently takes positional registries:

```ts
createRuntime(agents: AgentConfig[], providers: ProviderConfig[] = []): Runtime
```

Add a third optional registry, keeping the existing call sites valid:

```ts
createRuntime(agents, providers, capabilities = { git: [], sandbox: [] })
```

Each agent config carries resolved capability names:

```ts
{
  name: "Fixer",
  runner: "opencode",
  workspace: ".",
  git: "Worktree",
  sandbox: "Docker"
}
```

Emitting names rather than inlined objects keeps the generated file small and
mirrors how `provider: "Groq"` is emitted today.

## 7. Runtime architecture

Replace the direct `createWorktreeManager` call in
`packages/runtime/src/engine/agentAction.ts` with a capability pipeline.

```ts
export type CapabilityKind = "git" | "sandbox";

export interface Capability<TConfig, TSession> {
  kind: CapabilityKind;
  prepare(
    config: TConfig,
    ctx: { workspace: string; signal?: AbortSignal },
  ): Promise<Result<TSession, AgentError>>;
  teardown(
    session: TSession,
    outcome: "success" | "failure",
  ): Promise<Result<void, AgentError>>;
}
```

`agentAction` becomes:

```text
workspace = agent.workspace
session.git = git.prepare(agent.git)
workspace = session.git.workspace
session.sandbox = sandbox.prepare(agent.sandbox, workspace)
workspace = session.sandbox.workspace

run agent in workspace

always teardown in reverse order
  sandbox.teardown(outcome)
  git.teardown(outcome)
```

Rules:

- Teardown runs on every path, including abort and validation failure.
- Teardown order is the reverse of prepare order.
- A teardown error is reported but does not hide the original agent error.
- `git.teardown` on success performs `publish` (`commit`, then `pr`) before
  deciding `keep`. With `publish: none`, it only keeps or discards the worktree.
- Sandbox sessions never own the repository; they wrap the workspace path.

### 7.1 Git capability

`WorktreeManager` becomes the `git` implementation. It keeps the existing git
plumbing but gains:

- deterministic branch naming from `config.branch`, with `auto` deriving a
  slug from the agent name,
- `git add`/`commit` with a structured message,
- `git push` only when `publish` is at least `commit` and a remote exists,
- `gh pr create` only for `publish: pr`, returning the real URL,
- an explicit `keep` result instead of the current implicit `keepOnSuccess`
  argument.

The branch reported to the flow is the branch the runtime created, not a value
the agent typed. `pr_url` is the URL `gh` returned, not a value the agent typed.

Publishing identity is part of this capability. When `SAM_GITHUB_APP_*` is
configured, the runtime mints a GitHub App installation token and injects
`GH_TOKEN`, `GIT_AUTHOR_*`/`GIT_COMMITTER_*` (`sam[bot]`), and a scoped
`http.https://github.com/.extraheader` for `git push`. See
[`docs/github-app.md`](./github-app.md).

### 7.2 Sandbox capability

No backend yet. A future implementation wraps process spawning so
`processExecutor` runs the binary inside the sandbox and maps the workspace in.
The interface is the same; only `prepare` and `teardown` differ.

### 7.3 Policies attach here

The follow-up policy branch can enforce, at capability boundaries:

- `publish: none` for untrusted agents,
- an allow-list of branch prefixes and a protected-branch deny-list,
- no force-push, no rebase, no history rewrite,
- retention and cleanup of worktrees and branches,
- budgets and allowed paths, independent of git.

## 8. Composition matrix

| `git` | `sandbox` | Result |
|-------|-----------|--------|
| none  | none      | Current behavior: run in `workspace` |
| set   | none      | Worktree isolation, optional commit/push/PR |
| none  | set       | Sandboxed run in the workspace |
| set   | set       | Sandboxed run inside a worktree |

## 9. Migration from `isolate`

`isolate: isolate` exists only on the unmerged `feat/isolate-worktree` branch.
Replacing it now is not a breaking change for edition `2026`; removing it after
a release would be.

Migration:

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  isolate: isolate
}
```

becomes:

```sb
git Worktree {
  base: "HEAD",
  publish: none
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  git: Worktree
}
```

The runtime `LocalAgentConfig.isolate`, the `IsolateAgentRunner` enum, and the
`isolate` agent validator are deleted. `WorktreeManager` survives as the `git`
capability implementation behind the new interface.

## 10. Backward compatibility

- No new global keywords, so existing identifiers keep working.
- New top-level declarations are additive.
- `createRuntime` keeps its current signature and gains an optional third
  argument.
- Edition `2026` programs that do not declare capabilities are unaffected.
- The capability names in generated config are inert until a matching
  declaration exists; unknown references fail at parse time.

## 11. Alternatives considered

**Inline object literals in the agent.** Rejected for now: new value type across
the compiler, no reuse across agents, and it buries backend details in the agent.

**Flat prefixed properties (`git_base`, `git_publish`, ...).** Rejected: grows
the agent namespace and makes capability sets hard to validate and compose.

**A single `isolation` block with `kind: git`.** Viable and slightly more
decoupled, but there is only one backend today and `git` already names the
domain clearly. If a second VCS appears, `kind` can be added without changing
agents that reference a declaration.

## 12. Open questions

- Should `git` and `sandbox` declarations live in the `.sb` file or be
  injectable from the CLI/config? Declarations in the file match `provider`.
- What is the default `keep`? Keeping on success is useful for inspection but
  accumulates worktrees; the policy branch should revisit it.
- Should `publish: pr` accept a title/body template derived from the flow result?
  For now the runtime can use the agent summary.
- How do capability errors surface in `Result`? A single `CAPABILITY_ERROR` with
  `kind` and `name` is the simplest addition to the existing error union.
