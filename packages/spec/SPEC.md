# @sam-lang/spec

Pure contracts shared by the compiler and the runtime. Defines which runners,
protocols and permission modes exist, without reading files, environment or
network.

## Usage

```ts
import { AgentRunner, type AgentRunnerKind } from "@sam-lang/spec";

const kind: AgentRunnerKind = AgentRunner.OPENCODE;
```

## API

- `AgentRunner` / `AgentRunnerKind` — local execution strategies.
- `ProviderProtocol` / `ProviderProtocolKind` — HTTP protocols.
- `CLAUDE_PERMISSION_MODES` / `ClaudePermissionMode` — Claude Code modes.
- `CapabilityKind`, `VcsProvider`, `VcsMode`, `VcsPublish`, `VcsKeep`,
  `ForgeProvider`, `ForgeAuth`, `SandboxProvider` — capability kinds and
  providers. The language names the kind (`vcs`); the backend (`git`) is a
  provider.
- `CAPABILITY_REQUIRES` — the prerequisite kinds for each capability kind. The
  graph is acyclic and frozen; `src/contracts.test.ts` enforces it.
- `RETRY_LIMIT` — the maximum retries the runtime performs for one provider
  request. The analyzer warns when a declaration exceeds it.

- `nodeId(flow, { line, column })` — the stable `Flow:line:column` id shared by
  `sam plan --json`, instrumented code and `sam run --events`.

## What it guarantees

- It imports no `node:*`, `Bun.*` or any other workspace package.
- It has no effects and no mutable state.

## What it does not do

- It executes nothing and validates no user configuration. That lives in
  `compiler`.

## Dependencies and errors

- No dependencies. It emits no errors.

## Compatibility

- Removing or renaming a constant is breaking for the compiler, the runtime and
  the `.sb` programs that use it.

The shared SemVer, deprecation and migration policy is in
[docs/COMPATIBILITY.md](../../docs/COMPATIBILITY.md).
