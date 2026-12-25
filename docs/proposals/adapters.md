# Proposal: one internal model, one adapter per agent

**Status: proposed, not implemented.**

## 1. Problem

Sam runs Claude Code, OpenCode, Antigravity and HTTP providers, and will add
Codex. Each new agent or feature (tools, approvals, data protection) must not
mean changes all over the compiler, runtime and Studio.

## 2. What exists

Part of this is already in place:

- `RUNNER_PROFILES` in `@sam-lang/spec` says which properties and permission
  modes each runner honors, and the compiler refuses the rest.
- `IAgentStrategy` (process runners) and `IProviderStrategy` (HTTP) hide how
  each one is called.

The gaps:

| Gap | Effect |
| --- | --- |
| Two interfaces shaped like their transport (`buildArgs`, `buildRequest`) | A feature is written twice. |
| Providers have no capability profile | The compiler cannot hold them to anything. |
| Profile and strategy are separate | They can disagree, and nothing tests it. |
| A profile says yes or no | It cannot say *how strongly* something is guaranteed. |
| Studio branches on runner names | Every new agent edits screens. |

## 3. Design

Ports and adapters. The language and the runtime speak only Sam's model;
adapters translate it.

```
.sb -> compiler -> AgentRequest -> [ AgentAdapter ] -> claude | codex | opencode | agy | HTTP
          |                              |
          +------ Capabilities ----------+      (declared in @sam-lang/spec)
```

### 3.1 Internal model

```ts
interface AgentRequest {
  prompt: string;
  system?: string;
  model?: string;
  output?: JsonSchema;
  access: { writes: "none" | "copy"; paths?: string[]; network: boolean };
  tools: ToolRef[];                       // "server.tool"
  limits: { timeoutMs: number; turns?: number; tokens?: number; budgetUsd?: number };
}

interface AgentReply {
  text: string;
  usage?: Usage;                          // never invented
  stop: "done" | "budget" | "quota" | "refused";
}

interface AgentAdapter {
  id: string;
  run(request: AgentRequest, context: RunContext): Promise<Result<AgentReply, AgentError>>;
}
```

Flags, JSON envelopes, config files and HTTP bodies stay inside the adapter.

### 3.2 Capabilities

Each adapter has a descriptor. It is plain data in `spec`, so the compiler
reads it without depending on the runtime.

```ts
type Level = "enforced" | "advisory" | "none";

interface Capabilities {
  structuredOutput: "native" | "validated"; // validated: Sam checks afterwards
  readOnly: Level;
  writeInCopy: Level;
  networkOff: Level;
  tools: Level;              // only the listed tools
  turnLimit: Level;
  budgetUsd: Level;
  usage: "reported" | "none";
}
```

- **enforced**: the agent or Sam makes it impossible to do otherwise.
- **advisory**: the agent is asked to, and may not comply.
- **none**: not available.

**A security property requires `enforced`.** Asking a model to behave is not a
control. If a program needs something its adapter cannot enforce, compiling
fails with a message naming the adapters that can. No silent fallback.

### 3.3 Conformance tests

A shared suite runs against every adapter with a fake binary or server: a
declared `enforced` must have a test proving it. Behaviour that only the real
agent can show (for example that a read-only mode refuses writes) is checked by
an opt-in test, and the version it was verified on is recorded.

### 3.4 One place to add an agent

A new agent is: a descriptor, an adapter, its tests and documentation. The set
stays **closed**: third-party plugins would run with Sam's privileges, which is
a supply-chain risk this proposal does not take on.

Studio receives the descriptors and shows or hides controls from them, not from
names.

## 4. Migration

No change in behavior until step 4.

1. Define the model and descriptors; wrap today's strategies.
2. Move callers to `AgentAdapter`; remove the old interfaces.
3. Studio reads descriptors.
4. Add features once, against the model: tools, data protection, the security
   rules of [`security.md`](./security.md).
5. Codex, as the proof that a new agent needs only its own folder. Its
   capabilities have not been studied yet.

`vcs`, `forge` and `sandbox` already follow this shape
([`architecture.md`](../architecture.md) §3); this extends it to agents.
