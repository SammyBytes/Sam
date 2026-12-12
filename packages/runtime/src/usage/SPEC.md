# usage

Captura, normaliza y agrega los tokens y el coste que reportan los runners.

## Uso

```ts
import { createUsageCollector } from "@sam-lang/runtime";

const usage = createUsageCollector();
usage.record("Fixer", reportedUsage);
const report = usage.report(); // { totals, agents }
```

El host crea un colector por ejecución y lo inyecta con
`createRuntime(agents, providers, { usage })`. `createRuntime` también crea uno
propio y expone `getUsageReport()` / `resetUsage()`.

## API

- `RunnerUsage` — `inputTokens`, `outputTokens`, `cacheReadTokens`,
  `cacheWriteTokens`, `reasoningTokens`, `costUsd`, `source`.
- `AgentUsageReport` — agente, número de llamadas y uso agregado.
- `FlowUsageReport` — totales y desglose por agente.
- `createUsageCollector()` — `record`, `report`, `reset`.
- `mergeUsage`, `totalTokens`, `emptyUsage`.

## Fuentes

- Claude: envelope `--output-format json` (`usage`, `total_cost_usd`).
- opencode: NDJSON `--format json`, suma de `step_finish.part.tokens` y `cost`.
- OpenAI-compatible: `usage` del cuerpo HTTP.
- mock: ceros reportados, para probar agregación sin coste.

## Qué garantiza

- El colector pertenece a una ejecución, no al proceso; los fan-outs
  concurrentes se atribuyen por agente.
- `cacheRead`/`cacheWrite` y `reasoning` no se suman dentro de `input`/`output`.
- Un coste desconocido queda en `null`; nunca se inventa una tabla de precios.
- `source` distingue `reported` de `estimated`.
- `Runtime.use` no cambia de firma: el uso viaja como canal lateral.

## Qué no hace

- No hay sintaxis `.sb` para usage.
- No aplica presupuestos; solo recoge los datos que necesita un futuro budget.
- No persiste informes ni exporta telemetría. Eso es responsabilidad del host.

## Dependencias y errores

- Sin dependencias externas; los errores de runner se manejan antes de llegar
  aquí. Un runner que no reporta uso se registra como ceros reportados.

## Compatibilidad

- Cambiar los campos de `RunnerUsage` o la semántica de los buckets es breaking
  para los hosts que leen `FlowUsageReport`.
