<!-- source: e06e4d1f85fa593e -->
# Contabilidad de uso

Estado: implementado para los runners Claude, opencode, compatible con OpenAI y
mock, además del uso estimado de `--dry-run`. Este documento describe cómo
registra Sam los tokens y el coste de cada ejecución. El contexto de
arquitectura está en [`architecture.md`](./architecture.md).

## 1. Objetivo

Responder, para cualquier ejecución:

- cuántos tokens gastó un flujo, un agente y una llamada concreta,
- cuánto de eso fueron lecturas y escrituras de caché,
- cuánto costó, cuando el proveedor informa un coste,
- cómo suman al total las llamadas múltiples (reparto en paralelo, reintentos y
  reintentos que al final salen bien).

Esos datos alimentan la comparación A/B de publicación de
[`architecture.md`](./architecture.md) §11, la métrica `coste por PR con éxito`
y los informes de presupuesto.

## 2. Lo que no pretende

- No hay sintaxis `.sb` para el uso. Es observabilidad del runtime, no parte del
  lenguaje.
- No cambia el compilador. El compilador no ve el uso.
- No hay tokenizador local. Solo la estimación explícita de `--dry-run` es
  sintética.
- No hay paneles ni exportación de telemetría. El CLI imprime; otros anfitriones
  decidirán más adelante.

## 3. Dónde vive

| Capa | Responsabilidad |
|---|---|
| Runtime | Capturar, normalizar, agregar |
| CLI (anfitrión) | Presentar, dar formato, estimar en dry-run, códigos de salida |
| Compilador | Nada |

El runtime es dueño de los datos para que cualquier anfitrión (CLI, servidor,
webhook) obtenga el mismo informe sin volver a implementar su lectura.

## 4. Modelo de datos

```ts
type UsageSource = "reported" | "estimated";

interface RunnerUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  costUsd: number | null;
  source: UsageSource;
}

interface AgentUsageReport {
  agent: string;
  calls: number;
  usage: RunnerUsage;
}

interface FlowUsageReport {
  totals: RunnerUsage;
  agents: AgentUsageReport[];
}
```

Reglas:

- `inputTokens` son los tokens de entrada no cacheados cuando el proveedor los
  separa. Cuando no lo hace (algunos endpoints compatibles con OpenAI), es el
  total de entrada y `cacheReadTokens` queda en cero.
- `cacheReadTokens` y `cacheWriteTokens` nunca se suman a `inputTokens`. El
  total de tokens del informe del CLI suma todos los grupos, incluidos
  razonamiento y escrituras de caché.
- `reasoningTokens` se guardan aparte cuando se informan; si no, ya forman parte
  de `outputTokens`.
- `costUsd` es `null` cuando el proveedor no informa coste. No se inventa una
  tabla de precios.
- `source` es `reported` para datos del proveedor o runner y `estimated` para la
  estimación de `--dry-run`. El CLI muestra la diferencia.
- Al combinar valores, `mergeUsage` deja `costUsd` en `null` solo si ambos lados
  son `null`, suma los costes conocidos y marca el resultado como `estimated` si
  alguno lo es. El valor de reserva a cero (`emptyUsage()`) es `reported` con
  `costUsd: 0`; ver §5.4.

## 5. Fuentes por runner

### 5.1 Claude Code

`ClaudeStrategy` siempre llama a Claude Code con `--output-format json`, así que
la respuesta envolvente está disponible para `extractOutput` y `extractUsage`:

```json
{
  "type": "result",
  "result": "...",
  "usage": {
    "input_tokens": 1200,
    "output_tokens": 340,
    "cache_read_input_tokens": 8000,
    "cache_creation_input_tokens": 0
  },
  "total_cost_usd": 0.0123
}
```

Correspondencia: `input_tokens` → `inputTokens`, `output_tokens` →
`outputTokens`, `cache_read_input_tokens` → `cacheReadTokens`,
`cache_creation_input_tokens` → `cacheWriteTokens`, `total_cost_usd` →
`costUsd`. `reasoningTokens` es `0` porque la respuesta no lo cuenta aparte. Los
campos numéricos que falten valen `0`; `total_cost_usd`, si no es un número
finito, pasa a `null`. Si la respuesta no tiene objeto de uso ni coste numérico,
`extractUsage` devuelve `undefined` y el runtime registra el valor a cero de
§5.4.

Sam no hace una llamada por modelo. Con `fallback_model`, la única respuesta de
Claude Code es lo que informe su CLI; Sam la lee y no suma llamadas separadas
por modelo.

### 5.2 opencode

Sam ejecuta `opencode run --standalone --format json`. opencode emite NDJSON; un
paso real tiene esta forma:

```json
{"type":"step_finish","part":{
  "cost":0,
  "tokens":{
    "input":6599,"output":3,"reasoning":0,
    "cache":{"read":2816,"write":0}
  }
}}
```

`extractUsage` suma todos los eventos `step_finish` de la ejecución:
`tokens.input`, `tokens.output`, `tokens.reasoning`, `tokens.cache.read`,
`tokens.cache.write` y el `part.cost` numérico. `costUsd` queda en `null` si
ningún paso tiene coste numérico. `input` no incluye lecturas de caché;
`cache.write` va en su propio grupo y el razonamiento aparte.

`extractOutput` une con saltos de línea el `part.text` de los eventos `text`.
Las versiones antiguas de opencode que ignoran `--format json` e imprimen texto
recurren al último objeto JSON de la salida o al texto recortado. Si no hay
ningún evento `step_finish` (texto plano o ejecución vacía), `extractUsage`
devuelve `undefined` y el runtime registra el valor a cero de §5.4.

### 5.3 Proveedores compatibles con OpenAI

El cuerpo de la respuesta HTTP trae un objeto `usage`:

```json
{"usage":{"prompt_tokens":1200,"completion_tokens":340,
 "prompt_tokens_details":{"cached_tokens":800},
 "completion_tokens_details":{"reasoning_tokens":50}}}
```

`prompt_tokens` → `inputTokens` menos `prompt_tokens_details.cached_tokens`,
`completion_tokens` → `outputTokens`,
`prompt_tokens_details.cached_tokens` → `cacheReadTokens`,
`completion_tokens_details.reasoning_tokens` → `reasoningTokens`, y
`cacheWriteTokens` → `0`. `costUsd` queda en `null`; Sam no pone precio a los
tokens. Los campos que falten valen `0` y `inputTokens` nunca baja de `0`.

El uso se registra de una respuesta 2xx una vez que su cuerpo se lee como JSON,
antes de que `extractContent` compruebe que hay una opción. Una respuesta de
error o un fallo de transporte no registran uso, y los reintentos solo registran
la respuesta final correcta. Ver §8.

### 5.4 Mock y uso ausente

`MockStrategy` no informa uso. Cuando una llamada a un runner local sale bien
pero `extractUsage` devuelve `undefined` (mock, texto de un opencode antiguo,
una respuesta de Claude mal formada), `agentAction` registra `emptyUsage()`:
todos los tokens a cero, `costUsd: 0` y `source: "reported"`. Es un valor de
reserva a cero, no una estimación de tokens ni un coste desconocido; las pruebas
usan mock para comprobar la suma.

Los agentes en dry-run no ejecutan el mock: `createDryRunRuntime` registra una
estimación de `ceil((inputPrompt.length + systemPrompt.length) / 4)` tokens de
entrada, cero de salida, `costUsd: null` y `source: "estimated"`.

## 6. Ciclo de recogida

El uso pertenece a la ejecución, no al proceso: `parallel` y el reparto ejecutan
agentes a la vez, y un acumulador global mezclaría sus números.

Se consideraron dos diseños:

1. **Contexto por ejecución**: `AsyncLocalStorage` lleva un recolector que crea
   `createRuntime` para cada invocación de un flujo. Los agentes informan en el
   actual; los hijos del reparto lo heredan.
2. **Paso explícito**: pasar un recolector por la vía interna
   `executeAgent`/`executeRunner`. Más tipos, sin ganchos asíncronos.

Sam usa el segundo. `createRuntime` tiene un `UsageCollector` (o acepta uno con
la opción `usage`) y pasa la función `recordUsage` a `executeAgent`,
`executeRunner` y `providerExecute`. Un anfitrión que ejecute varios flujos
puede inyectar su propio recolector y reiniciarlo entre ejecuciones. La API del
runtime es `getUsageReport()` y `resetUsage()`.

La firma pública de `Runtime.use` no cambia. El uso es un canal aparte; los
flujos siguen devolviendo solo su valor declarado.

La API del recolector:

```ts
record(agent, usage): void;
report(): FlowUsageReport;
reset(): void;              // tests and host-managed run boundaries
```

El CLI crea un recolector por cada `sam run`, lo inyecta en el runtime que
genera e imprime su informe cuando el flujo termina. `runtime.dispose()` en el
bloque `finally` del CLI detiene los procesos; para entonces el uso ya se ha
capturado.

## 7. En el CLI

```bash
sam run flow.sb --flow=FixIssue -- "$ISSUE" --report
```

```text
usage: 42,318 tokens · $0.1234
  Fixer      38,904 in (12,000 cached) · 3,414 out · $0.11
  Reviewer    3,414 in · 0 out · $0.01
```

```bash
sam run flow.sb --json
```

```json
{
  "result": { "summary": "..." },
  "usage": {
    "totals": {
      "inputTokens": 42318,
      "outputTokens": 3414,
      "cacheReadTokens": 12000,
      "cacheWriteTokens": 0,
      "reasoningTokens": 0,
      "costUsd": 0.1234,
      "source": "reported"
    },
    "agents": [
      { "agent": "Fixer", "calls": 1, "usage": { "inputTokens": 38904, "outputTokens": 3414, "costUsd": 0.11, "source": "reported" } }
    ]
  }
}
```

Reglas:

- `--report` escribe en `stderr`, para que stdout siga siendo el resultado del
  flujo. La línea de totales es `usage: <tokens totales> tokens · <coste>`; cada
  línea de agente va con dos espacios de sangría, rellena el nombre hasta al
  menos 10 caracteres, muestra `<entrada> in` seguido de
  ` (<lectura de caché> cached)` cuando hay lecturas de caché, luego
  ` · <salida> out · <coste>`, y añade ` (estimated)` si el uso es estimado.
- Un coste ausente imprime `cost unknown`, no `$0`; un cero informado imprime
  `$0`. Los costes distintos de cero se imprimen con hasta cuatro decimales sin
  ceros finales, y con dos cifras significativas cuando son muy pequeños.
- `--json` escribe un objeto en stdout:
  `{ result, usage, error?, stop_reason?, dry_run? }`. Solo incluye `error` si
  el `Result` falló y `dry_run` solo en un dry-run. Un `Result` fallido
  igualmente fija el código de salida según la categoría del error.
- Sin `--json`, un resultado de texto se imprime tal cual en stdout, cualquier
  otro resultado definido como JSON sangrado, y un `Result` fallido imprime su
  objeto de error como JSON en stderr y sale con el código estable de su
  categoría (`4` agente, `6` proveedor, `8` capacidad, `9` presupuesto, etc.).
- `--dry-run` marca el uso como `estimated` (salvo que no haya corrido ningún
  agente) y registra las llamadas previstas a agentes y comprobaciones en
  `dry_run.requests`; no se ejecuta ningún runner, proveedor, comprobación,
  worktree ni publicación. Cada petición anota su `outcome` sintético,
  configurable con `--dry-run-check` y `--dry-run-agent`. El plan legible se
  imprime en stderr salvo que se use `--json`; muestra los prompts recortados a
  160 caracteres.

## 8. Comportamiento

- **Reintentos.** `providerExecute` reintenta los estados reintentables y los
  fallos de transporte hasta `MAX_RETRIES` (6 intentos como máximo). Solo una
  respuesta 2xx con JSON aporta uso; los intentos fallidos no se registran,
  aunque un proveedor remoto los haya cobrado. Un reintento que al final sale
  bien registra el uso de la respuesta correcta.
- **Alternativas.** Con Claude y `--fallback-model`, Sam lee el uso de la única
  respuesta que devuelve el CLI. No hace llamadas separadas ni recalcula por
  modelo; no hay atribución por modelo.
- **Concurrencia.** El reparto atribuye cada llamada por separado gracias al
  recolector de la ejecución; ver §6.
- **Cero de reserva.** Una llamada correcta a un runner local sin uso legible
  registra cero tokens y `$0` como `reported` (§5.4). Revisa la salida del
  runner antes de tomar `$0` como un coste real.
- La métrica es el **coste por PR con éxito**: tokens totales y tiempo de reloj
  divididos entre las publicaciones correctas, incluidas las ejecuciones
  fallidas.
- **La caché no es gratis.** Muestra las lecturas de caché aparte; suelen ser
  más baratas pero no cero, y dominan en las ejecuciones largas.

## 9. Relación con los presupuestos

`max_budget_usd` es una propiedad del agente que se pasa a Claude Code como
`--max-budget-usd`. El runtime detecta la marca `error_max_budget_usd` de Claude
en un resultado correcto o en el stderr de un `EXECUTION_ERROR` y devuelve
`BUDGET_EXHAUSTED` con `budgetUsd` si está; el CLI asigna esa categoría al
código de salida `9` (`Budget`). Cuando el agotamiento llega en una respuesta
correcta, el runtime registra su uso antes de devolver el error; cuando llega
como error de ejecución, no se registra uso.

El runtime no aplica presupuestos en dinero para un flujo entero ni para
runners distintos de Claude. Los tokens sí se pueden limitar en cualquier agente
(`token_limit`) y en una ejecución (`sam run --token-limit`); ver
[`agent-capabilities.md`](./agent-capabilities.md).

## 10. Estado de la implementación

1. ~~Añadir `RunnerUsage`, el recolector por ejecución y la agregación, con
   pruebas unitarias.~~ Hecho.
2. ~~Leer la respuesta de Claude y el `usage` compatible con OpenAI; ninguno
   requiere cambiar opciones del runner.~~ Hecho.
3. ~~Añadir `--report` y `--json` a `sam run`.~~ Hecho.
4. ~~Pasar opencode a `--format json`, reescribir `extractOutput` para NDJSON y
   sumar `step_finish`.~~ Hecho.
5. Conectar la medición A/B de `architecture.md` §11 y anotar el resultado en la
   documentación. Pendiente; es un experimento manual.

## 11. Preguntas abiertas

- ¿Habría que estimar o capturar los intentos fallidos con proveedor cuando el
  cuerpo de la respuesta incluye uso? Hoy no se registran.
- ¿Debería un anfitrión poder pedir atribución por modelo cuando actúa
  `fallback_model`? Sería útil para el coste; la respuesta actual no lo separa.
- ¿Debería el runtime guardar los informes en un archivo para CI? Es cosa del
  anfitrión; el CLI puede añadir `--report-file` más adelante.
