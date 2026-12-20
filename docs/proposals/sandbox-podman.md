# Proposal: `sandbox` capability with a rootless Podman provider

**Status:** proposal, not implemented. Nothing in this document is available in
any release. The compiler still rejects every `sandbox` declaration.
**Scope:** isolate the commands the runtime executes on agent-written code
(`vcs.verify` and a dependency `setup` phase). Isolating the agent process
itself is explicitly out of scope (see §9).
**Evidence:** a proof of concept in `packages/runtime/src/engine/sandbox/`
(branch `poc/sandbox-podman`). Its measurements are quoted in §10.

## 1. Problem

`vcs.verify` runs commands such as `bun test` after an agent edited the
worktree. Those commands execute code the agent wrote, on the host, with the
host user's environment, network and files. The existing controls bound what
the *agent* may write (`permission_mode`, `allow_writes`, `allow_paths`, the
worktree), but nothing bounds what the *verification* may do.

`@sam-lang/spec` reserves `sandbox` (kind, `provider`, `image`, `memory`,
`network`) and `CAPABILITY_REQUIRES` already says it requires `vcs`. No adapter
exists, and the only reserved provider, `local`, would not isolate anything.

## 2. Goals and non-goals

Goals:

- Run `verify` and `setup` commands in a container that cannot reach the
  network (during verify), the host environment, credentials or any host path
  except the agent's worktree.
- Fail closed: if isolation cannot be provided, the command does not run.
- Make the isolation visible in the result, never implied.
- Be additive: no existing program changes meaning.

Non-goals (v1):

- Sandboxing the agent runner (`claude`, `opencode`). See §9.
- A network allowlist or proxy.
- Backends other than rootless Podman (`docker`, `qemu`, `firecracker`).
- Sandboxing `check` declarations. They are not tied to a worktree today
  (issue #99); this proposal does not change that.
- Windows and macOS support. They fail closed (§7.3).
- Protection against a kernel or container-runtime vulnerability (§8).

## 3. Language

A new top-level `sandbox` declaration, referenced from an agent like `vcs` and
`forge`:

```sb
vcs Main {
  provider: git,
  mode: worktree,
  verify: ["bun test", "bun run typecheck"]
}

sandbox Isolated {
  provider: podman,
  image: "localhost/sam-verify-bun@sha256:66284eaeb017f78f53f9ba91ed11e095906267dd6f82512f3fceabd4e57f82b7",
  setup: ["bun install --frozen-lockfile --ignore-scripts"],
  setup_network: default,
  memory: "2g",
  cpus: 2,
  pids: 512
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Main, Isolated]
}
```

### 3.1 Properties

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `provider` | `podman` | required | Backend. `local` is removed from `@sam-lang/spec` (§11). |
| `image` | string or `env("...")` | required | Image reference **pinned by digest**: `name@sha256:<64 hex>`. |
| `setup` | non-empty list of command strings | none | Commands run once, after the agent finished and before `verify`, to prepare the worktree (typically dependency install). |
| `setup_network` | `none` \| `default` | `none` | Network for the `setup` phase. `default` is Podman's rootless network, with no filtering. |
| `network` | `none` | `none` | Network for the `verify` phase. `none` is the only accepted value in v1. |
| `memory` | string `^[1-9][0-9]*[kmg]$` | `512m` | Memory limit. Swap is set to the same value. |
| `cpus` | number, `0.1`–`64` | `1` | CPU limit. |
| `pids` | integer, `16`–`4096` | `256` | Maximum processes. |

The existing planned values `network: egress | full` are **not** part of v1 and
are rejected, not reserved: they would promise filtering that does not exist.

### 3.2 Validation (compile time)

Errors, in the compiler's existing diagnostic style:

- `provider` and `image` are required; `provider` must be `podman`.
- A literal `image` that is not `name@sha256:<64 hex>` is an error. An
  `env()` image cannot be checked at compile time and is checked at run time
  (§7.2).
- `setup`, `memory`, `cpus` and `pids` must satisfy the table above.
- `setup_network` without `setup` is an error.
- An agent that lists a `sandbox` must also list a `vcs` with
  `mode: worktree`, and must use a local runner (the existing rule for
  capabilities). At most one `sandbox` per agent (the existing "one per kind"
  rule).
- A `sandbox` that no agent references, or an agent with a `sandbox` whose
  `vcs` has no `verify`, is `info` severity (`lint/sandbox-unused`). It is not
  a warning so it cannot break `sam check --strict` (COMPATIBILITY §2.1).

## 4. Semantics

### 4.1 What runs inside the sandbox

Only `sandbox.setup` and `vcs.verify` commands. Everything else stays on the
host exactly as today: the agent, `check` declarations, worktree creation,
write-scope checks, commit, push and pull request creation.

### 4.2 Order of one agent call

```
create worktree
run agent                         (host, unchanged)
write-scope check                 (host, unchanged)
sandbox.setup[*]                  (container, network = setup_network)
vcs.verify[*]                     (container, network = none)
publish: commit | push | pr       (host, unchanged)
teardown per keep policy
```

A failing `setup` or `verify` command rejects the run with the existing
`CAPABILITY_ERROR` (`outcome: "rejected"`), keeps the worktree per `keep`, and
publishes nothing. Without a `sandbox`, behavior is byte-for-byte what it is
today.

Each agent call has its own worktree, so `setup` repeats per call. A shared
worktree across agents is issue #48/#99 and is not assumed here.

### 4.3 The container contract

Every command runs as one `podman run` with these properties, no more and no
fewer. They are the contract; the command line is an implementation detail.

| Property | Value |
| --- | --- |
| Image | pinned by digest; `--pull never` (a missing image is an error, never a download) |
| Network | `none` for `verify`; `setup_network` for `setup` |
| Identity | rootless; `--userns keep-id`, so files in the worktree keep the host user's ownership |
| Privileges | `--cap-drop all`, `--security-opt no-new-privileges` |
| Root filesystem | read-only |
| Writable paths | the worktree at `/workspace` (rw) and `/tmp` (tmpfs, `noexec,nosuid`, 64 MiB) |
| Mounts | the worktree only; never the host home, the main repository's `.git`, any socket or any credential file |
| Environment | explicit only: `HOME=/tmp`. The host environment is never forwarded |
| Limits | `--memory` and `--memory-swap` equal; `--cpus`; `--pids-limit`; `--init` |
| Lifetime | the existing verify timeout (300 s per command); the container is force-removed by name on every exit path |
| Command | one argv element passed to `/bin/sh -c`; Sam does not interpolate it |

Consequences users must know (documented, not hidden):

- The worktree's `.git` is a file pointing into the main repository, which is
  not mounted. `git` commands inside a worktree fail. Only tests that depend on
  that fail (one formatter test does; §10).
- Anything `setup` writes (for example `node_modules`) is written into the
  worktree. With `publish: commit|push|pr` it is committed unless the
  repository ignores it. Repositories should ignore their dependency
  directories; Sam does not add ignore rules.
- The image must contain everything the commands need (for example `git`).
  Sam never builds, pulls or updates images.

## 5. Result and errors

On success the agent result gains a runtime-owned `res.sandbox`, next to
`res.vcs` and `res.forge`; it never comes from the model:

```json
{
  "sandbox": {
    "provider": "podman",
    "image": "localhost/sam-verify-bun@sha256:6628…",
    "setup_network": "default",
    "network": "none",
    "setup": 1,
    "verify": 2
  }
}
```

`setup` and `verify` are the number of commands executed. The failing-command
fields of `CAPABILITY_ERROR` (`command`, `exit_code`, `output_tail`) are reused.
Two optional fields are added (additive):

- `phase?: "setup" | "verify"` on a rejected run.
- `sandbox_reason?` on a run that could not start the sandbox, one of
  `engine_missing`, `image_missing`, `image_unpinned`, `unsupported_platform`,
  `engine_failed`. These use the existing `CAPABILITY_ERROR` and exit code `8`.
  No new error code or exit code is introduced.

`sam run --dry-run` does not start containers. Its output lists, per agent, the
image, the networks and the commands that would run inside the sandbox, so a
reviewer can see the isolation boundary without Podman installed.

## 6. Where it lives

| Layer | Change |
| --- | --- |
| `@sam-lang/spec` | `SandboxProvider.PODMAN`; remove `LOCAL`; new `SandboxNetwork` values (`none`, `default`); limits constants. |
| `@sam-lang/compiler` | `parseCapability` properties and value checks; remove the "not implemented yet" rejection; validation in §3.2; codegen passes the declaration to the runtime. |
| `@sam-lang/analysis` | `lint/sandbox-unused` (info). |
| `@sam-lang/formatter`, `@sam-lang/lsp` | Property names, enum completion and hover for the new properties. |
| `@sam-lang/runtime` | Sandbox adapter behind a port (injected process spawner, as `runnerSupervisor` is injected); wiring in `runVerification`; result and error fields. The compiler never imports it, per the existing dependency rules. |
| `docs/` | `agent-capabilities.md` §3.3, `SECURITY_AND_DATA.md`, `ci-deployment.md`, a runnable example. |

## 7. Failing closed

### 7.1 Rule

If any step needed to isolate a command cannot be completed, the command is not
run on the host and the run is rejected. There is no `unsafe`, `fallback` or
`best_effort` mode in v1.

### 7.2 Conditions

| Condition | Result |
| --- | --- |
| `podman` not on `PATH` | `CAPABILITY_ERROR`, `sandbox_reason: engine_missing` |
| image not present locally | `image_missing` (Sam does not pull) |
| image not pinned by digest (including a resolved `env()` value) | `image_unpinned` |
| platform not supported (§7.3) | `unsupported_platform` |
| `podman run` fails to start for any other reason | `engine_failed`, with the engine's stderr tail |

### 7.3 Platforms

v1 supports Linux with rootless Podman. macOS and Windows run Podman inside a
VM with different mount and ownership semantics, and SELinux hosts need volume
relabeling; none of these were tested. They are `unsupported_platform` until
someone tests them, and support is added by a later minor.

## 8. Security considerations

What this protects against: a verification command reading host environment
variables or files, writing outside the worktree, using the network (during
verify), escalating privileges, or exhausting memory, processes or CPU without
bound, and leaving containers running.

What it does **not** protect against, and the docs must say so:

- A kernel, `runc` or Podman vulnerability. A container is not a virtual
  machine.
- **The `setup` phase with `setup_network: default`.** It has unfiltered
  network access and the worktree's contents, so it can exfiltrate them.
  Dependency install scripts are a known attack vector; use
  `--ignore-scripts` where the package manager supports it. The default is
  `none`, so network access is always an explicit, reviewable declaration.
- Secrets that are already inside the worktree (for example a committed
  `.env`). The sandbox exposes the worktree to the command by design.
- Disk usage inside the worktree (no quota in v1).
- The agent itself, which runs on the host as today.
- A malicious image. The digest pin guarantees you get the image you named,
  not that the image is trustworthy.

## 9. Why the agent is not in the sandbox (v1)

`claude` and `opencode` must reach a model API, carry credentials and have
their binary and configuration inside the image. That needs a domain-filtering
proxy, scoped secret injection and one image per runner. A domain allowlist
still allows exfiltration to an allowed domain. Doing this halfway would give a
false sense of isolation, so it is a separate proposal built on this one.

## 10. Evidence from the proof of concept

Podman 6.2.1, rootless, `runc`, `pasta`, Linux. Image: `oven/bun:1.4.2` plus
`git`.

- Isolation probes (all confirmed with controls): writes to `/etc` fail with
  "Read-only file system"; all capabilities are zero and `NoNewPrivs` is 1;
  `wget` fails with "Network unreachable" while the same command works on the
  host; a host environment canary is invisible; no container sockets exist;
  `--pids-limit 30` makes `fork` fail; `--memory 64m` kills a 300 MB holder with
  exit 137 while `1g` lets it finish; `/tmp` is not executable; a timeout
  leaves zero containers.
- `--memory-swap` is required: without it Podman allows twice the memory as
  swap and the process degrades slowly instead of failing fast.
- Full `bun test` of this repository, fresh worktree, inside the sandbox:
  793 pass, 1 skip, 1 fail, against 820 pass, 1 skip, 0 fail on the host. The
  difference is one file (26 tests) that runs `git ls-files` when imported and
  fails because the worktree's `.git` is not mounted.
- Timing: setup about 4 s (with network), verify about 33 s against about 24 s
  on the host.
- Without a prepared image the failures were all "git not found" (25 tests);
  without dependencies and without network, `bun install` fails with
  `DNSResolveFailed`.

Not tested: macOS, Windows, SELinux, rootful Podman, images other than Alpine
and `oven/bun`, Podman versions other than 6.2.1, and any real agent run.

## 11. Compatibility

Sam is `0.x`, so this follows the pre-1.0 rules in
[`COMPATIBILITY.md`](../COMPATIBILITY.md) §1; it is also written to satisfy §2
so it would be acceptable after 1.0.

- Additive: a new declaration, properties and result fields. Programs without a
  `sandbox` are unchanged.
- Removing `SandboxProvider.LOCAL` changes `@sam-lang/spec`, but no valid
  program can use it, because the compiler rejects every `sandbox` declaration
  today. It is noted in the CHANGELOG under **Changed**.
- The reserved `network: egress | full` values are dropped instead of kept as
  promises.
- This resolves the "`sandbox` is decided" criterion for `1.0.0`
  (COMPATIBILITY §7, #124) by implementing it, if accepted.

## 12. Testing

- Unit: the argument builder asserted without Podman (done in the PoC), the
  fail-closed conditions with an injected process spawner, and the dry-run plan.
- Compiler: each validation error in §3.2 and the formatter and LSP changes,
  with fixtures.
- Integration, real Podman, in the PoC today and gated on
  `SAM_SANDBOX_TEST_IMAGE`: read-only root, no network, no inherited
  environment, memory and process limits, ownership of written files, no
  orphan containers after a timeout.
- CI: a job that runs the integration suite on Linux. Whether the GitHub-hosted
  runners ship Podman must be confirmed; if not, the job installs it.
- Without Podman in CI the integration tests are skipped, so they must be
  reported as skipped, never as passed.

## 13. Implementation plan

1. **Spec and compiler:** §3, §6 rows 1–4, with tests. No runtime behavior yet;
   declarations compile, and until step 2 lands the runtime rejects any run that
   uses one with `CAPABILITY_ERROR` ("sandbox is not implemented in this
   runtime"). The repository is never in a state where `sandbox` compiles and
   silently does nothing.
2. **Runtime:** the adapter, `runVerification` wiring, result and errors, and
   the integration tests (from the PoC).
3. **Docs, example and CI:** `agent-capabilities.md`, `SECURITY_AND_DATA.md`,
   `ci-deployment.md`, an example flow and the CI job.

One pull request per step, each independently reviewable and releasable.

## 14. Open decisions

These need an answer from the maintainer before step 1:

1. **`setup_network` default.** `none` is safe but makes dependency install
   fail until the user opts in. Proposed: keep `none`.
2. **Should the main repository's `.git` be mounted read-only** so `git`
   works inside the worktree? Proposed: no in v1; it widens what a command can
   read.
3. **Should `setup` exist at all?** The alternative is to require the image or
   a host-side install to provide dependencies. Proposed: keep it; without it
   the common `bun test` case does not work offline.
4. **An `env` property** for passing explicit variables into the container.
   Proposed: not in v1; there is no object syntax in capability properties
   today and it is the easiest way to leak a secret by mistake.
5. **Provider name.** `podman` names the engine. Proposed: yes, and add
   `docker` later as a separate additive provider if it is wanted.
6. **Sandboxing `check` declarations**, which depends on #99.
7. **Disk quota** for the worktree. Proposed: not in v1, documented.
