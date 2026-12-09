# engine

Orquesta una llamada a agente: valida configuración, elige estrategia, aplica
timeout y cancelación, y devuelve un `Result`.

## Uso

```ts
const result = await executeAgent(config, prompt, { signal });
```

## API

- `createRuntime` — tabla de agentes y providers.
- `executeAgent` / `executeRunner` — despacho por estrategia.
- `mapParallel` — concurrencia acotada.
- `httpExecutor`, `processExecutor` — transporte.
- `worktree`, `github` — capacidades.

## Qué garantiza

- Un agente usa exactamente un modo: provider o runner.
- El timeout y la señal llegan al proceso y a la petición.
- No hay estado global: el colector y la señal se pasan por contexto.

## Qué no hace

- No conoce la sintaxis `.sb`.

## Dependencias y errores

- `@sam-lang/spec`, estrategias, `errors.ts`.
- `AGENT_*`, `PROVIDER_*`, `WORKSPACE_NOT_FOUND`.

## Compatibilidad

- Cambiar la firma de `executeAgent` o la forma de `AgentConfig` es breaking.
