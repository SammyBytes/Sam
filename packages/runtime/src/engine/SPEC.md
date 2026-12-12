# engine

Orquesta una llamada a agente: valida configuración, elige estrategia, aplica
timeout y cancelación, y devuelve un `Result`.

## Uso

```ts
const result = await executeAgent(config, prompt, { signal });
```

## API

- `createRuntime` — tabla de agentes y providers; crea o inyecta el colector de
  usage y el `RunnerSupervisor`.
- `executeAgent` / `executeRunner` — despacho por estrategia.
- `mapParallel` — concurrencia acotada.
- `httpExecutor`, `processExecutor` — transporte.
- `RunnerSupervisor` — registro y limpieza de procesos locales;
  `maxConcurrentPerRunner` es opcional y por defecto ilimitado.
- `worktree`, `github` — capacidades.
- `recordUsage` — canal lateral que lleva el uso del runner al colector de la
  ejecución; no cambia la firma pública de `use`.

## Qué garantiza

- Un agente usa exactamente un modo: provider o runner.
- El timeout y la señal llegan al proceso y a la petición.
- No hay estado global: el colector, el supervisor y la señal se pasan por
  contexto.
- Todo proceso local se registra y su grupo completo se mata en timeout, abort,
  salida normal o `dispose()`.
- Los errores de agente llevan un `code` estable; `errorCategory(code)` los
  agrupa para que el host decida presentación y exit code.

## Qué no hace

- No conoce la sintaxis `.sb`.
- No reutiliza sesiones de runner: los runners actuales son procesos one-shot.
- No aplica presupuestos; solo recoge usage.

## Dependencias y errores

- `@sam-lang/spec`, estrategias, `errors.ts`, `usage/`.
- Categorías de error: `usage`, `agent`, `timeout`, `provider`, `permission`,
  `capability`, `budget`, `file`, `internal`.
- Códigos concretos en `errors.ts` (`AGENT_*`, `PROVIDER_*`,
  `WORKSPACE_NOT_FOUND`, `PUBLISH_FAILED`, `BUDGET_EXHAUSTED`, ...).

## Compatibilidad

- Cambiar la firma de `executeAgent` o la forma de `AgentConfig` es breaking.
