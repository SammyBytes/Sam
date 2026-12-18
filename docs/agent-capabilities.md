# Agent capabilities: `vcs`, `forge` and `sandbox`

Status: partially implemented. `vcs`/`forge` declarations, agent
`capabilities`, the `git` worktree adapter, `root`/`base`,
`res.vcs.path`/`res.vcs.branch`, `verify` with the `rejected` outcome and
`publish: commit | push | pr` with the GitHub forge exist, and `isolate` has
been removed in favour of `vcs`. `sandbox` and the other forge operations are
still pending. This document defines the target syntax and the migration from
`isolate`. The layering and the dependency rules live in
[`architecture.md`](./architecture.md).

## 1. Model

A capability has three levels:

| Level | Example | Lives in |
|---|---|---|
| Kind | `vcs`, `forge`, `sandbox` | Language grammar and `spec` |
| Provider | `git`, `github`, `docker` | Runtime registry |
| Instance | `vcs Main { ... }` | `.sb` declaration |

The language only names kinds. `git`, `github` and `docker` are values of a
`provider` property, never keywords, so a new backend does not change the
grammar. See [`architecture.md`](./architecture.md) §3.

## 2. Syntax

Capabilities are declared at the top level and referenced by name, like
`provider`:

```sb
vcs Main {
  provider: git,
  mode: worktree,
  base: "main",
  publish: pr
}

forge Origin {
  provider: github,
  auth: app
}

sandbox Box {
  provider: docker,
  image: "ubuntu:24.04",
  network: egress
}

agent Fixer {
  runner: opencode,
  model: "opencode/deepseek-v4.1-flash-free",
  workspace: ".",
  capabilities: [Main, Origin, Box]
}
```

Every declaration and every reference is optional and orthogonal:

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Main]
}
```

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Box]
}
```

```sb
agent Fixer {
  runner: opencode,
  workspace: "."
}
```

The last form is today's behavior: the agent runs in `workspace`, with no
isolation and no runtime-provided publishing.

### 2.1 Why one `capabilities` list

The agent declares names, not kinds. There is no `vcs:`, `forge:` or `sandbox:`
property, so the agent does not grow when a kind is added:

- at most one instance per kind is allowed on an agent (two `vcs` is an error),
- the runtime resolves each name to its kind through the declaration,
- validation lives in the resolution pass, not in `parseAgent`.

## 3. Kind reference

### 3.1 `vcs`

| Property | Values | Default | Meaning |
|---|---|---|---|
| `provider` | `git`, later `svn`, `hg` | required | Backend |
| `mode` | `in-place`, `worktree` | `in-place` | Run in `workspace` or in an isolated checkout |
| `base` | string | `"HEAD"` | Commit or branch to check out |
| `branch` | string template or `auto` | `auto` | Branch name; `auto` derives from the agent name |
| `publish` | `none`, `commit`, `push`, `pr` | `none` | What the runtime does after a successful run |
| `draft` | `true`, `false` | `false` | Open the pull request as a draft; requires `publish: pr` |
| `verify` | list of commands | none | Runtime commands that must exit `0` before success |
| `keep` | `always`, `on-success`, `never` | `on-success` | Whether the checkout survives teardown |

`publish: pr` implies `commit` and `push`, and requires a `forge` instance.
Without one, the run fails with `CAPABILITY_MISSING`; the runtime does not guess.

The branch reported to the flow is the branch the runtime created. `pr_url` is
the URL the forge returned. Neither is a value the agent typed.

`verify` is the only property the runtime executes after the agent:

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  verify: ["bun test", "bun run typecheck"]
}
```

Each command runs sequentially in the worktree, with a 5-minute limit. When one
fails, nothing is published, the worktree is kept for inspection, and the run
returns a `CAPABILITY_ERROR` with `outcome: "rejected"`, the failing `command`,
its `exit_code` and `output_tail`. The flow therefore never receives success
based on a `tests_passed` field the agent wrote itself.

After verification, `publish` runs:

- `publish: none` leaves the changes in the worktree.
- `publish: commit` stages and commits them on the branch the runtime created.
- `publish: push` also pushes that branch to `origin`.
- `publish: pr` also opens a pull request through the forge and exposes
  `res.forge.pr_url`. With `draft: true`, the pull request opens as a draft;
  `res.forge.draft` reports the value that was sent.

A commit, push or forge failure returns `PUBLISH_FAILED` with the stage and
keeps the worktree for inspection. The agent can provide `commit_message`,
`pr_title`, `pr_body` and `summary` in its JSON; it never supplies the branch,
the repository or the URL.

### 3.1.1 Teardown and `keep`

`keep` decides whether the worktree survives after the runtime finishes with
it. Teardown runs on success, agent failure, verify failure, publish failure and
abort.

| `keep` | Agent failure or rejection | Verify or publish failure | Success |
|---|---|---|---|
| `always` | keep | keep | keep |
| `on-success` (default) | remove | keep | keep |
| `never` | remove | remove | remove |

"Success" means the agent run itself succeeded. A verify or publish failure is
still a successful agent run, so `on-success` keeps the worktree for inspection.
`keep: never` removes it in every case.

Removing a worktree never discards the only copy of a commit: the branch is
deleted only when it still points at the commit the worktree started from. With
`publish: commit`, `push` or `pr`, the branch with the new commit survives even
when the worktree is removed.

`res.vcs.kept` reports whether the path still exists after teardown. When a
failure keeps the worktree, the error includes `worktree: { path, branch }` so
the host can point the user at it; when it is removed, no stale path is
reported.

### 3.2 `forge`

A software forge is the hosting platform around the repository: GitHub, GitLab,
Gitea. It owns what `vcs` does not: pull requests, reviews, issues, CI status
and identities. `git push` moves objects; opening a pull request is a platform
API call.

| Property | Values | Default | Meaning |
|---|---|---|---|
| `provider` | `github`, later `gitlab`, `gitea` | required | Backend |
| `auth` | `auto`, `app`, `token`, `none` | `auto` | Credential source |
| `repository` | `owner/repo` | from `origin` | Target repository |

`auth: auto` uses the GitHub App when `SAM_GITHUB_APP_*` is configured, and
otherwise `GH_TOKEN`/`GITHUB_TOKEN`. `auth: app` enables the GitHub App
credential adapter, which reads `SAM_GITHUB_APP_*` and injects `GH_TOKEN`,
`GIT_AUTHOR_*`/`GIT_COMMITTER_*` and the scoped HTTPS auth header. The variables
are read only when a run opens a pull request through a forge using `auth: app`
or `auth: auto`; local-only runs and forges using `auth: token` or `auth: none`
never read them. `auth: token` requires `GH_TOKEN` or `GITHUB_TOKEN`.

`auth: none` is useful for dry runs and read-only checks.

Credentials come from the environment, never from the `.sb` file:

| Variable | Used by | Meaning |
|---|---|---|
| `GH_TOKEN` | `token`, `auto` | Preferred token for the API and the scoped HTTPS push header. |
| `GITHUB_TOKEN` | `token`, `auto` | Fallback when `GH_TOKEN` is unset. |
| `SAM_GITHUB_APP_ID` | `app` | GitHub App ID. |
| `SAM_GITHUB_APP_PRIVATE_KEY_FILE` | `app` | Path to the App private key. |
| `SAM_GITHUB_APP_PRIVATE_KEY` | `app` | Inline private key; `\n` is expanded. |
| `SAM_GITHUB_APP_INSTALLATION_ID` | `app` | Installation ID; discovered from `repository` or `origin` when omitted. |
| `SAM_GITHUB_APP_REPOSITORY` | `app` | `owner/repo` used to discover the installation. |

With `auth: token`, the runtime builds a scoped
`http.https://github.com/.extraheader` from the token so `git push` works over
HTTPS without embedding the token in the remote URL. `auth: app` does the same
and also sets the bot commit identity. Requests use
`X-GitHub-Api-Version: 2026-03-10`.

A forge instance is only needed for forge operations. `publish: none|commit|push`
works without one; `publish: pr`, comments and issue reads need it.

### 3.3 `sandbox`

| Property | Values | Default | Meaning |
|---|---|---|---|
| `provider` | `local`, later `docker`, `qemu`, `firecracker` | `local` | Backend |
| `image` | string | — | Image or template, provider-specific |
| `memory` | string | — | Optional limit |
| `network` | `none`, `egress`, `full` | `full` | Network policy |

A `local` sandbox is a no-op wrapper: it exists so a flow can require a sandbox
capability without changing shape later.

## 4. Grammar and AST

### 4.1 Contextual declarations

Kinds are not added to `KEYWORDS` in `packages/compiler/src/lexer/tokens.ts`.
Reserving `vcs`, `forge` or `sandbox` would break existing programs that use
those words as identifiers.

At the top level only declarations exist, so the parser accepts
`IDENT IDENT {` as a capability declaration and validates the first identifier
against the kind registry from `@sam-lang/spec`. Adding a kind is then a change
to the spec, not to the grammar.

### 4.2 One AST node

```ts
export interface CapabilityDeclarationNode {
  type: "CapabilityDeclaration";
  kind: CapabilityKind; // "vcs" | "forge" | "sandbox" | (string & {})
  name: string;
  provider: string; // property value, not a keyword
  properties: CapabilityPropertyNode[];
}
```

One node keeps the parser and codegen generic. `provider` stays a property so
the declaration shape matches `provider` declarations and survives new backends.

### 4.3 Agent property

`capabilities` needs a new value type, because `AgentPropertyType` has no list:

```ts
| { type: "CapabilityList"; value: string[] } // [Main, Origin]
```

This is the only agent-side language change. It is strictly additive.

### 4.4 Resolution pass

`parseAgent` currently validates properties without seeing the other
declarations. Capability references need a pass after parsing:

1. Collect `CapabilityDeclarationNode`s by name.
2. Resolve every `capabilities` entry; unknown names are an error.
3. Reject two instances of the same kind on one agent.
4. Validate each declaration against the kind schema, then the provider schema.

Errors name the offending reference:

```text
ValidationError in agent 'Fixer' (line 12): unknown capability 'Worktree'.
ValidationError in agent 'Fixer' (line 12): two 'vcs' capabilities ('Main', 'Other').
ValidationError in vcs 'Main' (line 1): unknown provider 'fossil'.
```

## 5. Codegen

`createRuntime` grows an optional fourth registry, keeping existing call sites:

```ts
createRuntime(agents, providers, options = {}, capabilities = [])
```

Each agent carries resolved capability names; each capability carries its kind,
provider id and options:

```ts
{
  name: "Fixer",
  runner: "opencode",
  workspace: ".",
  capabilities: ["Main", "Origin", "Box"]
}
```

Emitting names rather than inlined objects mirrors `provider: "Groq"` and keeps
the generated file small.

## 6. Runtime lifecycle

`packages/runtime/src/engine/agentAction.ts` stops calling `createWorktreeManager`
and `resolveGithubAppEnv` directly. It drives a registry:

```text
workspace = agent.workspace

capabilities = sort(agent.capabilities, by kind requires, tie-break vcs, forge, sandbox)

for capability in capabilities:
  session = registry.get(kind, provider).prepare(config, { workspace })
  workspace = session.workspace ?? workspace

run the agent in workspace

if the run succeeded:
  vcs.verify(session)          // runtime commands; failure rejects the run
  vcs.publish(session, forge)   // commit, push, PR; no-op for publish: none

always teardown in reverse order:
  sandbox.teardown(outcome)
  forge.teardown(outcome)
  vcs.teardown(outcome)   // decides keep after publish
```

- The order of the `capabilities` list is not semantic; the runtime uses the
  canonical kind order and the `requires` declared in `spec`. See
  [`architecture.md`](./architecture.md) §6.1.
- `forge` has no workspace and no process scope; it is prepared with the others
  and never wraps the process.
- Publish runs between the agent and teardown, so the forge client is still
  alive when the pull request is opened.
- Teardown runs on success, agent failure, abort and validation failure.
- A teardown error is reported but never hides the original error.
- `publish: none` keeps the current behavior: no commit, no push, no PR.

Adapters:

- `vcs/git`: the existing `WorktreeManager`, extended with commit, push and
  branch ownership.
- `forge/github`: the existing `githubAppAuth`, called only for `auth: app`.
- `sandbox/local`: a no-op wrapper.

### 6.1 What the agent still produces

The runtime owns the git and forge calls, not the writing. The agent still
returns, as structured fields:

| Field | Used by |
|---|---|
| `summary` | PR body when no template is configured |
| `commit_message` | `vcs` commit |
| `pr_title` / `pr_body` | `forge` pull request |
| `tests_passed` | gate before publish |

The runtime validates them (non-empty message, tests passed when required) and
refuses to publish otherwise. It never takes a branch name or a PR URL from the
model.

Two modes are possible:

- **Agent-authored text**: the schema carries `commit_message` and `pr_body`. A
  few hundred tokens for a better description.
- **Runtime template**: `publish: pr` derives the title and body from the flow
  result, so the agent only returns `summary` and `tests_passed`. Cheaper, less
  specific.

The current example uses neither: its `system_prompt` asks the agent to rename
the branch, commit, push and run `gh pr create` itself, which is the demo
limitation in [`examples/workflows/README.md`](../examples/workflows/README.md).

Token cost is not the main argument. Driving `git` and `gh` from the prompt
costs a few tool round trips, but the real problems are that the result is
unverifiable, auth depends on whatever is in the environment, and a failure
burns more tokens in retries. The trade-off and how to measure it are in
[`architecture.md`](./architecture.md) §10 and §11.

## 7. Migration from `isolate`

`isolate: isolate` is really "give me an isolated working copy", which is a
`vcs` concern, not a generic isolation flag.

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  isolate: isolate
}
```

becomes:

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  base: "HEAD"
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Worktree]
}
```

Deleted: `LocalAgentConfig.isolate`, `IsolateAgentRunnerKind`, the `isolate`
agent validator and the `isolate` special cases in the prompt examples.
`WorktreeManager` survives as the `vcs/git` adapter.

`isolate` existed only on the pre-1.0 branch and never shipped in a release, so
removing it is not a breaking change for edition `2026`.

The workflow examples were migrated. `isolated_patch.sb` and
`isolated_issue_fix.sb` now declare a `vcs` worktree capability. The issue-fix
example keeps its prompt-level git instructions on purpose, to contrast with
`vcs_publish_commit.sb`, where `publish` makes the runtime commit, push and open
the pull request and the flow receives runtime-owned values instead of
self-reported ones.

## 8. Comparison with the previous proposal

| Previous | Now | Why |
|---|---|---|
| `git` kind | `vcs` kind, `git` provider | The language names the capability, not the backend |
| `sandbox` with Docker implied | `sandbox` kind, `docker` provider | Same rule |
| GitHub identity in the runtime | `forge` kind, `github` provider | Hosting and identity are not VCS |
| `git: Worktree` property | `capabilities: [Worktree]` | No per-kind agent properties |
| Per-kind AST nodes | one `CapabilityDeclaration` | Adding a kind does not touch the parser |

## 9. Compatibility

- No new global keywords, so existing identifiers keep working.
- New top-level declarations and one new property value are additive.
- `createRuntime` keeps its signature and gains an optional argument.
- Programs without capabilities behave exactly as today.
- Unknown capability names and provider ids fail at parse time; a provider
  declared but not registered at runtime fails with
  `CAPABILITY_PROVIDER_NOT_FOUND`.

The edition freeze and deprecation rules for capabilities are in
[`COMPATIBILITY.md`](./COMPATIBILITY.md) §2.1 and §3.

## 10. Open questions

- Should `vcs.publish: pr` accept a title/body template, or only derive them from
  the flow result? The runtime can start with the agent summary.
- Does `sandbox` wrap the `vcs` checkout, or the other way around? The pipeline
  assumes sandbox prepares on top of the `vcs` workspace. A remote sandbox that
  cannot mount the checkout may need to clone inside the sandbox instead.
- Should capability declarations be injectable from the host, or only from the
  `.sb` file? Declarations in the file match `provider`; host injection can wait.
