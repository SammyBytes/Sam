# Agent capabilities: `vcs`, `forge` and `sandbox`

Status: `vcs` (with the `git` provider) and `forge` (with the `github`
provider) are implemented. `sandbox` is recognized by the parser and reserved
in `@sam-lang/spec`, but the compiler rejects every `sandbox` declaration as
not implemented yet. The layering and dependency rules live in
[`architecture.md`](./architecture.md).

This document describes the current capability contract and separates it from
the parts that remain planned.

## 1. Model

A capability has three levels:

| Level | Example | Lives in |
|---|---|---|
| Kind | `vcs`, `forge`, `sandbox` | Language grammar and `@sam-lang/spec` |
| Provider | `git`, `github` | Runtime adapter selected by the declaration |
| Instance | `vcs Main { ... }` | `.sb` declaration |

The language only names kinds. `git` and `github` are values of a `provider`
property, never keywords, so a new backend does not change the grammar.

| Kind | Implemented provider | Reserved / planned |
|---|---|---|
| `vcs` | `git` | `svn`, `hg` |
| `forge` | `github` (pull request creation and auth) | `gitlab`, `gitea`; reviews, issues and CI status |
| `sandbox` | none — declarations are rejected by `validateProgram` | `local`, `docker`, `qemu` |

The compiler currently accepts only the implemented provider ids in a
declaration (`provider: docker` is a syntax error because `docker` is not in
the spec registry), and `sandbox` declarations fail during program validation
with `Sandbox capability '<name>' is not implemented yet.`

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

agent Fixer {
  runner: opencode,
  model: "opencode/deepseek-v4.1-flash-free",
  workspace: ".",
  capabilities: [Main, Origin]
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
  workspace: "."
}
```

The last form is the baseline: the agent runs in `workspace`, with no
worktree and no runtime-provided publishing.

### 2.1 Why one `capabilities` list

The agent declares names, not kinds. There is no `vcs:`, `forge:` or `sandbox:`
property, so the agent does not grow when a kind is added:

- at most one instance per kind is allowed on an agent (two `vcs` capabilities
  are a semantic error),
- the runtime resolves each name to its kind through the declaration,
- references are resolved in `validateProgram`, not in `parseAgent`. `parseAgent`
  only checks the list shape and that `capabilities` is not used on an HTTP
  provider agent (`capabilities` is only supported for local runner agents).

A capability list must contain at least one name and cannot repeat a name.

## 3. Kind reference

### 3.1 `vcs`

| Property | Values | Default | Meaning |
|---|---|---|---|
| `provider` | `git` | required | Backend. Only `git` is implemented. |
| `mode` | `in-place`, `worktree` | `in-place` | Run in `workspace` or in an isolated git worktree |
| `base` | string or `env("...")` | `"HEAD"` | Commit or branch to check out into the worktree |
| `root` | string or `env("...")` | `os.tmpdir()` | Folder where worktrees are created; relative paths resolve from the repository root |
| `publish` | `none`, `commit`, `push`, `pr` | `none` | What the runtime does after a successful run |
| `draft` | `true`, `false` | `false` | Open the pull request as a draft; requires `publish: pr` |
| `approve` | `true`, `false` | `false` | A person says yes before `publish`; requires `share: run` and `publish` |
| `labels` | non-empty list of names | none | Labels for the pull request; requires `publish: pr` |
| `verify` | non-empty list of command strings | none | Runtime commands that must exit `0` before success |
| `verify_retries` | whole number 0 to 5 | `0` | Times a failed `verify` is sent back to the same agent, in the same worktree |
| `keep` | `always`, `on-success`, `never` | `on-success` | Whether the worktree survives teardown; requires `mode: worktree` |
| `share` | `run` | unset (one worktree per agent) | One worktree for every agent of the run; requires `mode: worktree`, excludes `keep`; `publish` is then asked by the flow |

### `publish`: what a flow leaves behind

`publish Name(title, body)` hands a title and a body to whatever `Name` declares, and returns
`{ ok, value: { location } }`. Sam does it, never a model. The flow reads the same way whatever the destination is.

| Destination | What happens | `location` |
| --- | --- | --- |
| `vcs` with `share: run` and `publish` | `verify`, then commit, push or pull request | The pull request's URL, or the branch |
| `document` with `provider: markdown` | A `.md` file in the project | Its path |

```sb
document Report { provider: markdown, path: "reports/review.md" }

flow Review(task: string) {
  let review = use Reviewer<Review>(task)
  if (!review.ok) { return review }
  return publish Report("Review", review.value.summary)
}
```

A `document` is written inside the project, replacing the file, and only `publish` uses it: agents cannot list it.
Sensitive paths, agent configuration and links that leave the project are refused. It stays on your machine, so
values marked `sensitive` are written as they are.

#### Publishing a shared copy

With `share: run` and `publish`, agents publish nothing by themselves. The flow does, once, when its stages are done:

```sb
vcs Copy {
  provider: git,
  mode: worktree,
  share: run,
  publish: pr,
  verify: ["bun test"],
  labels: ["generated-by-sam"]
}

forge Origin { provider: github }

flow Build(task: string) {
  let change = use Writer<Change>(task)
  if (!change.ok) { return change }
  return publish Copy(change.value.title, change.value.summary)
}
```

- It never merges. With a pull request, `forge` also holds its number.
- Nothing is published if `verify` fails. `verify` runs here and not after each agent, so a stage may leave tests
  failing on purpose; for that reason `verify_retries` cannot be combined with it.
- Only the agents' commits are published: files `verify` leaves behind are dropped, and the copy starts from a commit,
  so work you had not committed is not in it.
- The title and body come from the flow. Values marked `sensitive` are replaced before they leave.
- A pull request needs exactly one `forge` in the program. A `provider: directory` copy cannot be published.
- `sam run --dry-run` publishes nothing.

#### Asking a person first

Optional. `approve: true` on a destination (a shared `vcs` or a `document`) shows the title, the body and the files
before anything is published, and a no publishes nothing. `[approval] required = true` in `sam.toml` asks for every
destination and a program cannot opt out. Without a terminal or an approval channel the answer is no.

### A folder without git

`provider: directory` copies the project folder instead of making a git worktree, so git does not need to be
installed. It requires `mode: worktree` and `share: run`, and takes no `base`, `root`, `keep` or `publish`.

```sam
vcs Copy {
  provider: directory,
  mode: worktree,
  share: run
}
```

The copy is made in the temporary folder, and what it started from is kept in the project's `.sam/copies/`.
`allow_paths` and the sensitive paths are enforced as with git. Secrets such as `.env` are not copied, and
`node_modules`, `vendor` and virtual environments are linked in. There is no history and there are no branches;
folders over 20,000 files or 500 MB are refused.

There is no `branch` property: the runtime names the branch
(`sam/agent-<agent>-<timestamp>-<suffix>`), and the flow receives it as
`res.vcs.branch`. `pr_url` is the URL the GitHub API returned; neither value is
something the agent typed.

Compiler validation enforces the cross-property rules:

- `root`, `base` and `keep` require `mode: worktree`.
- `CLAUDE.md`, `opencode.json`, `opencode.jsonc`, `.mcp.json`, `.opencode/`, `.claude/` and `.gemini/` are never
  writable, at any depth, even when git ignores them: an agent loads them by itself, and they can instruct it or run
  commands.
- `draft` and `labels` require `publish: pr`.
- Any `publish` other than `none` requires `mode: worktree`.
- `allow_writes: true` requires a `vcs` capability with `mode: worktree`.

`verify` is the only property whose commands the runtime executes after the
agent:

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  verify: ["bun test", "bun run typecheck"]
}
```

Each command runs sequentially through the platform shell in the effective
workspace (the worktree when one exists), with a 5-minute limit per command. On
failure, nothing is published, the run fails with `CAPABILITY_ERROR` carrying
`outcome: "rejected"`, the failing `command`, its `exit_code` and
`output_tail`, and the worktree follows the `keep` policy (the default keeps it
for inspection). The error includes `worktree: { path, branch }` only when the
worktree still exists. The flow never receives a self-reported `tests_passed`
field as a gate; only the runtime-run commands decide verification.

After verification, `publish` runs:

- `publish: none` leaves the changes in the worktree.
- `publish: commit` stages and commits changes on the runtime branch. If the
  agent already committed in the worktree, that commit is used; if there are no
  commits ahead of the base, publish fails with `PUBLISH_FAILED` (`stage:
  "commit"`).
- `publish: push` also pushes that branch to `origin` with
  `git push -u origin <branch>`.
- `publish: pr` also opens a pull request through the forge and exposes
  `res.forge`. With `draft: true` the pull request opens as a draft;
  `res.forge.draft` reports the value that was sent. `labels` are added once the
  pull request exists, creating the missing ones; if that fails the run fails and
  the error gives the URL of the pull request already open. The base branch is the
  declared `base` (unless it is the default `"HEAD"`), otherwise the repository's
  current branch; the base cannot be determined on a detached `HEAD` and fails
  at the `pr` stage.
- `publish: pr` requires a `forge` capability. Without one, the run fails
  before the agent starts with `CAPABILITY_MISSING`. A forge provider other
  than `github` fails with `CAPABILITY_ERROR`.

A commit, push or forge failure returns `PUBLISH_FAILED` with the stage
(`commit`, `push` or `pr`). Git command failures include `exit_code` where
available and the worktree path/branch; GitHub API failures at the `pr` stage
include the HTTP status as `exit_code` and `output_tail` when available, but
omit the `worktree` field. Teardown still applies the `keep` policy. The agent can
provide `commit_message`, `pr_title`, `pr_body` and `summary` in its JSON; it
never supplies the branch, repository or URL. Defaults are:

- `commit_message`: `sam: changes from <agentName>`
- `pr_title`: first line of the commit message
- `pr_body`: `pr_body`, falling back to `summary`, otherwise empty

#### 3.1.0 One worktree for the run: `share: run`

With `share: run`, every agent that uses the capability works in the same
worktree, on a branch named `sam/run-<timestamp>-<suffix>`, so a reviewer reads
what a writer changed before it.

- Agents take turns: two never work in the copy at once.
- The copy starts from `HEAD` plus the user's uncommitted and untracked work,
  committed as `sam: starting point`. Sensitive paths are not copied. With
  `base`, the copy is that commit and nothing else.
- Each agent with `allow_writes` leaves one commit, `sam: <Agent>`, and
  `allow_paths` is judged against where that agent started. A failed agent, or
  one that may not write, leaves nothing.
- A `check` whose `cwd` is inside the repository runs inside the copy.
- Installed dependencies (`node_modules`, `.venv`, `venv`, `vendor`, when
  ignored) are linked into the copy, so checks run without installing. The
  links lead to the project's own folders: a command that changes a dependency
  changes it there. Other ignored files, such as build output, are not in the
  copy.
- The copy and its branch are kept when the run ends.

#### 3.1.1 Teardown and `keep`

`keep` decides whether the worktree survives after the runtime finishes with
it. Teardown runs on success, pre-run failure, agent/write-scope failure,
verify failure, publish failure and abort.

| `keep` | Pre-run or agent/write-scope failure | Verify or publish failure | Success |
|---|---|---|---|
| `always` | keep | keep | keep |
| `on-success` (default) | remove | keep | keep |
| `never` | remove | remove | remove |

"Verify or publish failure" is a post-agent failure: the agent run itself
succeeded, so `on-success` keeps the worktree for inspection. `keep: never`
removes it in every case.

Removing a worktree never discards the only copy of a commit: the branch is
deleted only when it still points at the commit the worktree started from. With
`publish: commit`, `push` or `pr`, the branch with the new commit survives even
when the worktree is removed. A teardown failure is currently swallowed and
never replaces the original result or error; it is not surfaced as a separate
error code.

`res.vcs.kept` reports whether the path still exists after teardown. When a
verify, write-scope or git publish failure keeps the worktree, the error
includes `worktree: { path, branch }` so the host can point the user at it; when
it is removed, no stale path is reported. Failures from the GitHub pull-request
API omit the `worktree` field even when teardown keeps the worktree.

### Runner `antigravity`

Agents run by the Antigravity CLI, `agy` 1.6 or later, already signed in. It takes `permission_mode` (`plan`, the
default, or `acceptEdits`) and `permissions`; `acceptEdits` needs `allow_writes` and a `vcs` worktree, as with Claude.

- Each run gets its own `--settings`: nothing on the person's allow list carries over, and commands, tool servers and
  web access are denied. Read-only also denies writing. An agent of this runner cannot run tests; use a `check`.
- There is no spending or turn limit, and usage comes in tokens without a price. Bound it with `timeout`.
- `agy`'s own `--mode plan` is not used: it writes an implementation plan instead of answering.
- Not checked: hooks or plugins that the project folder itself configures for `agy`. Do not run it on a folder you do
  not trust.

### 3.2 `forge`

A software forge is the hosting platform around the repository: GitHub, GitLab,
Gitea. It owns what `vcs` does not: pull requests, reviews, issues, CI status
and identities. `git push` moves objects; opening a pull request is a platform
API call.

| Property | Values | Default | Meaning |
|---|---|---|---|
| `provider` | `github` | required | Backend. Only `github` is implemented. |
| `auth` | `auto`, `app`, `token`, `none` | `auto` | Credential source |
| `repository` | `owner/repo` string or `env("...")` | from `origin` | Target repository for pull requests |

Implemented forge surface: creating pull requests and the credential adapter.
Reviews, comments, issue reads and CI status are not implemented.

`auth: auto` uses the GitHub App when any `SAM_GITHUB_APP_*` credential is
configured, and otherwise uses `GH_TOKEN`/`GITHUB_TOKEN`. A configured but
incomplete or broken app fails with `GITHUB_APP_AUTH_FAILED`; it does not fall
back to a personal token. With no app configured and no token available,
publish fails at the `pr` stage with `PUBLISH_FAILED`. `auth: app` enables the
GitHub App credential adapter, which reads `SAM_GITHUB_APP_*` and injects
`GH_TOKEN`, `GIT_AUTHOR_*`/`GIT_COMMITTER_*` and the scoped HTTPS auth header.
With `auth: app` and no app configured at all, the run fails before the agent
starts with `CAPABILITY_ERROR`. The app variables are read only when a run
publishes a pull request through a forge using `auth: app` or `auth: auto`;
local-only runs, runs without `publish: pr`, and forges using `auth: token` or
`auth: none` never read them.

`auth: token` requires `GH_TOKEN` or `GITHUB_TOKEN`; when neither is available,
publish fails at the `pr` stage with `PUBLISH_FAILED`. `auth: none` skips the
token requirement before calling GitHub, but it does not strip existing
`GH_TOKEN`/`GITHUB_TOKEN` from the environment: if either variable is set, the
runtime still uses it for the git push header and sends it to the pull request
API. Use `auth: none` only when no GitHub token is present in the environment
(for example, with an injected forge client).

For commits and pushes, the runtime also reads `GH_TOKEN`/`GITHUB_TOKEN` from
the environment even when no forge is declared, and applies it to the scoped
git push header unless the GitHub App adapter already provided credentials.

Credentials come from the environment, never from the `.sb` file:

| Variable | Used by | Meaning |
|---|---|---|
| `GH_TOKEN` | token publishing | Preferred token for the API and the scoped HTTPS push header. |
| `GITHUB_TOKEN` | token publishing | Fallback when `GH_TOKEN` is unset. |
| `SAM_GITHUB_APP_ID` | `app` | GitHub App ID. |
| `SAM_GITHUB_APP_PRIVATE_KEY_FILE` | `app` | Path to the App private key. |
| `SAM_GITHUB_APP_PRIVATE_KEY` | `app` | Inline private key; `\n` is expanded. |
| `SAM_GITHUB_APP_INSTALLATION_ID` | `app` | Installation ID; discovered from `repository` or `origin` when omitted. |
| `SAM_GITHUB_APP_REPOSITORY` | `app` | `owner/repo` used to discover the installation. |

With `auth: token`, the runtime builds a scoped
`http.https://github.com/.extraheader` from the token for the commit/push
environment so `git push` works over HTTPS without embedding the token in the
remote URL. `auth: app` does the same and also sets the bot commit identity and
`GH_TOKEN` in the agent child environment. Requests use
`X-GitHub-Api-Version: 2026-03-10`.

A forge instance is only needed for forge operations. `publish: none | commit |
push` works without one; `publish: pr` needs it.

See [`github-app.md`](./github-app.md) for creating and configuring the GitHub
App.

### 3.3 `sandbox` (planned, not implemented)

The parser recognizes the `sandbox` kind and its declared property names
(`provider`, `image`, `memory`, `network`), and `@sam-lang/spec` reserves
`SandboxProvider.LOCAL`. `validateProgram` currently rejects any `sandbox`
declaration with a semantic error, so it cannot be used in a compiled program
yet.

The planned contract (not yet usable) is:

| Property | Planned values | Meaning |
|---|---|---|
| `provider` | `local` (only value accepted by the parser today) | Backend; `docker`, `qemu`, `firecracker` are not in the spec yet |
| `image` | string or `env("...")` | Image or template, provider-specific |
| `memory` | string or `env("...")` | Optional limit |
| `network` | `none`, `egress`, `full` (planned; parsed but not enum-validated today) | Network policy |

`CAPABILITY_REQUIRES` in `@sam-lang/spec` records that `sandbox` will require
`vcs`, but the current runtime does not consume that graph and there is no
`sandbox/local` adapter. A `vcs` worktree isolates only the git working tree,
not the filesystem or network.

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

`capabilities` uses a `CapabilityList` value:

```ts
| { type: "CapabilityList"; value: string[] } // [Main, Origin]
```

This is the only agent-side language change. It is strictly additive.

### 4.4 Resolution pass

`parseAgent` validates the list shape and runner restrictions without seeing
the other declarations. `validateProgram` performs the resolution pass:

1. Collect `CapabilityDeclarationNode`s by name.
2. Reject duplicate identifiers, including duplicate capability names.
3. Reject `sandbox` declarations until implemented.
4. Validate `vcs` cross-property constraints.
5. Resolve every `capabilities` entry; unknown names are an error.
6. Reject two instances of the same kind on one agent.
7. Reject `allow_writes: true` unless a `vcs` worktree is referenced.

Property names, required `provider` and closed enum values are validated while
parsing the declaration. Errors name the offending declaration or reference:

```text
SemanticError: Agent 'Fixer' references an undeclared capability 'Worktree'.
SemanticError: Agent 'Fixer' declares more than one 'vcs' capability.
SemanticError: 'root' in vcs 'Main' only applies to 'mode: worktree'.
SyntaxError: Invalid 'provider' value 'fossil' in vcs 'Main'. Expected one of: git.
```

## 5. Codegen

`createRuntime` accepts an optional fourth capability array, keeping existing
call sites compatible:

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
  capabilities: ["Main", "Origin"]
}
```

Emitting names rather than inlined objects mirrors `provider: "Groq"` and keeps
the generated file small. `system_prompt_file` is still loaded at codegen time;
capabilities are plain data passed to the runtime.

## 6. Runtime lifecycle

`packages/runtime/src/engine/agentAction.ts` implements `vcs` and `forge`
directly. There is no generic `CapabilityPort` registry or topological sort yet.
For a local runner, `executeRunner` performs:

```text
look up the agent's capabilities in the runtime map
  (missing name -> CAPABILITY_MISSING)

validate vcs/forge:
  vcs.provider must be git
  publish != none requires mode: worktree
  publish == pr requires a forge; forge.provider must be github

worktree = prepare git worktree when vcs.mode == worktree
  (workspace = worktree.path, else agent.workspace)

validate allowed_models

resolve GitHub App env only when publish == pr and forge.auth is
  undefined/auto/app
run the runner process (Bun.spawn, process-tree cleanup on exit/abort/timeout)
record usage from the runner output

if allow_writes: enforce allow_paths and sensitive-path deny list against base
if vcs.verify: run each command in the worktree; failure rejects the run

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
- `forge` has no workspace; it is validated up front and used for the pull
  request phase.
- `res.vcs` carries `{ path, branch, kept? }`; `res.forge` carries
  `{ pr_url, number?, draft? }`.
- A teardown failure is swallowed so it never replaces the original result or
  error.
- Remote/container sandboxes are not implemented. A `vcs` worktree isolates the
  working tree from `workspace`, not the filesystem or network from the host.

Adapters:

- `vcs/git`: `packages/runtime/src/engine/worktree/` (worktree preparation and
  removal, write-scope inspection) and `packages/runtime/src/engine/publish/git.ts`
  (commit, push, branch inspection).
- `forge/github`: `packages/runtime/src/engine/publish/githubForge.ts` (pull
  request API) and `packages/runtime/src/engine/github/githubAppAuth.ts` (GitHub
  App token minting and environment injection).

### 6.1 What the agent still produces

The runtime owns the git and forge calls, not the writing. The agent returns
structured fields such as `summary`, `commit_message`, `pr_title`, `pr_body`
and whatever business fields its own schema declares. The runtime only reads
those optional text fields to fill defaults for commit message and pull request
text. It never takes a branch name, repository or PR URL from the model, and it
does not read a `tests_passed` field as a publish gate: verification is the
runtime's `verify` commands.

The workflow examples show both sides of the boundary:
`examples/workflows/vcs_worktree.sb` and `vcs_publish_commit.sb` use runtime
capabilities, and so does `isolated_issue_fix.sb`, whose agent has no shell. See
[`examples/workflows/README.md`](../examples/workflows/README.md).

## 7. Migration from `isolate`

`isolate: isolate` was replaced by a `vcs` worktree capability:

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
`WorktreeManager` survives as the `vcs/git` adapter. `isolate` existed only on
the pre-1.0 branch and never shipped in a release; for edition `2026` it is
rejected with a migration hint.

The workflow examples were migrated: `isolated_patch.sb` and
`isolated_issue_fix.sb` now declare a `vcs` worktree capability.

## 8. Compatibility

- No new global keywords, so existing identifiers keep working.
- New top-level declarations and one new property value are additive.
- `createRuntime` keeps its signature and gains an optional fourth argument.
- Programs without capabilities behave exactly as before.
- Unknown capability names and invalid capability properties fail at parse or
  validation time. A provider not registered with the runtime fails with
  `CAPABILITY_ERROR`; a missing capability instance fails with
  `CAPABILITY_MISSING`.
- Capability types and ordering prerequisites are shared through
  `@sam-lang/spec`.

The edition freeze and deprecation rules for capabilities are in
[`COMPATIBILITY.md`](./COMPATIBILITY.md) §2.1 and §3.

## 9. Planned work

These items are not implemented today:

- `sandbox` adapters (`local`, `docker`, `qemu`) and a generic capability
  registry or prerequisite ordering.
- Additional `vcs` providers (`svn`, `hg`) and forge providers (`gitlab`,
  `gitea`).
- Additional forge operations: reviews, comments, issue reads, CI status.
- Generic capability lifecycle hooks; the current runtime handles `vcs` and
  `forge` directly.

## Token limits and fallbacks

Any agent can have a limit of its own, and say what happens when it is used up:

```sam
agent Writer { runner: claude, workspace: ".", token_limit: 40000, fallback: Backup }
agent Backup { runner: antigravity, workspace: ".", token_limit: 20000 }
```

- `token_limit`: tokens (every kind) the agent may use in one run.
- `fallback`: the agent that takes its calls from then on. It does the same job: same input and schema, and the
  original's `system_prompt` unless it declares one.
- `on_token_limit`: `"stop"` (default) refuses the call; `"warn"` makes it anyway and says so every time. When a chain
  of fallbacks is used up, the last agent's choice applies. An agent with a `fallback` cannot also `"warn"`.

A flow sees a refused call as any failed one (`ok: false`, `TOKEN_LIMIT_REACHED`) and can decide what to do.

Checked when compiling: a fallback exists, has its own `token_limit`, the chain ends, and it gets no more freedom than
the agent it replaces (writing and paths, tools, workspace, capabilities). `opencode` can only replace `opencode`, and an
HTTP agent only an HTTP agent.

Spend is only known when a call ends, so the call that crosses a limit finishes. The same spend always gives the same
decision. `--token-limit` for the whole run is checked first.
