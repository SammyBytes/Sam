# flow

Compone un flujo como una cadena inmutable de pasos: cada paso recibe el valor
del anterior y devuelve un `Result`.

## Uso

```ts
const flow = createFlow("main")
  .input("ticket", z.string())
  .step(agentStep(runtime, "Classifier", TicketScore, ({ ticket }) => ticket))
  .branch((value) => value !== undefined, publish, skip)
  .build();

const result = await flow.run({ ticket: "..." }, { workspace: "." });
```

## API

- `createFlow(name)` / `FlowBuilder` — cadena inmutable con `input`, `step`,
  `branch`, `loop` y `build`.
- `Flow` — flujo congelado con `run(input, ctx)`.
- `Step`, `Sequence`, `Branch`, `Loop`, `step()` — Composite de pasos.
- `agentStep` / `unsafeAgentStep` — paso que invoca un agente por el puerto
  `Runtime`.

## Qué garantiza

- Cada método devuelve un builder nuevo; nada muta.
- El loop tiene un máximo obligatorio.
- La entrada se valida con Zod antes del primer paso.
- Un paso fallido detiene la cadena y conserva su error original.

## Qué no hace

- No conoce `.sb`, ni el parser, ni variables globales. Recibe el runtime por
  parámetro.
- No lleva `stop_reason`; el `loop` del lenguaje lo emite en el código generado.
- El uso de agentes se recoge en el runtime y viaja como canal lateral; este
  módulo no lo agrega.

## Dependencias y errores

- `zod`, `Result`, `AgentError`.
- `FLOW_INPUT_INVALID` para entradas inválidas; el resto se propaga del paso.

## Compatibilidad

- Cambiar `Step`, `FlowBuilder` o `Flow.run` es breaking para los hosts.
