# flow

Composes a flow as an immutable chain of steps: each step receives the previous
value and returns a `Result`.

## Usage

```ts
const flow = createFlow("main")
  .input("ticket", z.string())
  .step(agentStep(runtime, "Classifier", TicketScore, ({ ticket }) => ticket))
  .branch((value) => value !== undefined, publish, skip)
  .build();

const result = await flow.run({ ticket: "..." }, { workspace: "." });
```

## API

- `createFlow(name)` / `FlowBuilder` — immutable chain with `input`, `step`,
  `branch`, `loop` and `build`.
- `Flow` — frozen flow with `run(input, ctx)`.
- `Step`, `Sequence`, `Branch`, `Loop`, `step()` — Composite of steps.
- `agentStep` / `unsafeAgentStep` — step that invokes an agent through the
  `Runtime` port.

## What it guarantees

- Each method returns a new builder; nothing mutates.
- The loop has a mandatory maximum.
- Input is validated with Zod before the first step.
- A failed step stops the chain and keeps its original error.

## What it does not do

- It does not know `.sb`, the parser or global variables. It receives the
  runtime as a parameter.
- It does not carry `stop_reason`; the language `loop` emits it in the generated
  code.
- Agent usage is collected in the runtime and travels as a side channel; this
  module does not aggregate it.

## Dependencies and errors

- `zod`, `Result`, `AgentError`.
- `FLOW_INPUT_INVALID` for invalid inputs; the rest propagates from the step.

## Compatibility

- Changing `Step`, `FlowBuilder` or `Flow.run` is breaking for hosts.
