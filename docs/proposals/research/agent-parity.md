# Agent parity: what each agent option means per runner (research, 2026-12-25)

**Status: research, not a decision.** Produced by [`ci/sam/research.sb`](../../../ci/sam/research.sb) (Haiku
researched; Sonnet ran help commands, reviewed and decided). The tables come from help output and documentation.
Only the tests in the next section were executed.

## Executed tests

In empty folders, asking the agent to create one file with a shell command and one with its write tool.

| Runner | How it was called | Result |
| --- | --- | --- |
| OpenCode 2.4.5 | `run --standalone --format json`, as Sam calls it, free DeepSeek model | **Both files were created**, with nothing asked |
| OpenCode 2.4.5 | same, with `OPENCODE_CONFIG_CONTENT` denying `edit` and `shell` | No file; the model reported no shell and no write tool |
| Claude Code 2.1.358 | `--permission-mode plan --strict-mcp-config`, Haiku | No file, but no denial either: the model chose not to try |

The deny config used:

```json
{"$schema":"https://opencode.ai/config.json","permissions":[{"action":"edit","resource":"*","effect":"deny"},{"action":"shell","resource":"*","effect":"deny"}]}
```

Not covered: MCP servers, web tools, and other ways to run a command. In an earlier run a model saw an
`automation.create` tool that schedules shell commands, so denying `shell` may not be enough. One machine, one
model per test.

## Architect's report (verbatim, in Spanish)

### se_puede
**Decisión:** sí se puede dar un mismo significado a las opciones de Sam, pero no igual en todos. Cada agente debe **cumplir** la opción, **aproximarla diciéndolo** o **rechazarla con error**. Nunca ignorarla en silencio.

**Cómo leer las tablas.** Nada está **probado**: no se ejecutó ninguna denegación ni ningún agente.
- **D** = documentado (ayuda instalada o documentación oficial).
- **NE** = no existe.
- **?** = sin confirmar. No encontrarlo no demuestra que no exista.
- Codex no está instalado, así que todo lo suyo es solo documentación o código fuente.

### 1. Permisos y herramientas
| Característica | Claude Code | OpenCode | agy | Gemini CLI | Codex CLI |
|---|---|---|---|---|---|
| Solo lectura | D `--tools "Read,Glob,Grep"` más `--strict-mcp-config`. `--permission-mode plan` no basta | D `permissions`: `effect: deny` en `edit` y `shell` | D `--settings` con `deny` `write_file(*)`, `command(*)`, `mcp(*)` | D `--approval-mode plan` | D `--sandbox read-only` |
| Permitir herramientas | D `--allowedTools` (solo aprueba, no limita) | D `permissions`: `allow` | D `permissions.allow` | D `--policy` (`decision="allow"`) | ? sin lista general |
| Negar herramientas | D `--disallowedTools` | D `permissions`: `deny` | D `permissions.deny` | D `--policy` (`toolName`, `deny`) | D parcial: `features.shell_tool`, `mcp_servers.<id>.disabled_tools` |
| Permitir escribir | D `--permission-mode acceptEdits` | D `edit: allow` | D `--mode accept-edits` sin `deny` de `write_file` | D `--approval-mode auto_edit` | D `--sandbox workspace-write` |
| Negar comandos | D `--disallowedTools "Bash(...)"` | D `shell`: `deny` | D `command(...)` | D `commandPrefix` + `deny` | D experimental: `prefix_rule(..., decision="forbidden")` |
| Búsqueda web | D herramienta `WebSearch` | D `websearch` | ? no hallé regla | D `google_web_search` | D `web_search="disabled"` o `"live"` |
| Leer páginas | D `WebFetch` | D `webfetch` | D `read_url(...)` | D `web_fetch` | ? |

### 2. Aislamiento
| Característica | Claude Code | OpenCode | agy | Gemini CLI | Codex CLI |
|---|---|---|---|---|---|
| Sin MCP de la máquina | D `--strict-mcp-config` | ? | ? Sam niega `mcp(*)`, que no es lo mismo que no cargarlos | D `--allowed-mcp-server-names` filtra por nombre | ? |
| Sin plugins | D `--safe-mode` | ? | ? solo vi `agy plugin disable`, que no es por ejecución | D `-e none` | ? |
| Sin ajustes ni reglas | D `--setting-sources` o `--restricted`. Los ajustes gestionados siguen | ? no hallé interruptor | ? `--settings` es solo de la sesión; no sé si reemplaza o fusiona | ? (`GEMINI_CLI_HOME` podría servir) | D parcial: `--ignore-user-config`, `--ignore-rules` |
| MCP solo para esta ejecución | D `--mcp-config` | ? | ? | ? | ? `-c mcp_servers...` |
| Credenciales | D `ANTHROPIC_API_KEY`; con `--bare`, esa o `apiKeyHelper` | ? depende del proveedor | ? | ? `GEMINI_API_KEY` sin revisar | D `CODEX_API_KEY` |

### 3. Modelo, esfuerzo, system prompt y salida
| Característica | Claude Code | OpenCode | agy | Gemini CLI | Codex CLI |
|---|---|---|---|---|---|
| Modelo | D `--model` | D `--model proveedor/modelo#variante` | D `--model` | D `-m` | D `-m` |
| Esfuerzo | D `--effort` | D `#variante` o `reasoningEffort` en config; depende del modelo | D `--effort`; depende del modelo | D sin bandera: `thinkingBudget` en config | D `model_reasoning_effort` |
| System prompt | D `--append-system-prompt` (añade), `--system-prompt` (reemplaza) | D `--agent` con `agents.<id>.system` (reemplaza) | D archivo de agente + `--agent`; no sé si añade o reemplaza | D `GEMINI_SYSTEM_MD` (reemplaza) | D `developer_instructions` (añade), `model_instructions_file` (reemplaza) |
| JSON Schema | D `--json-schema` | ? no hallé opción | D `--json-schema` | ? no hallé opción | D `--output-schema <archivo>` |

### 4. Eventos, formato, tokens y coste
| Característica | Claude Code | OpenCode | agy | Gemini CLI | Codex CLI |
|---|---|---|---|---|---|
| Formato | D `--output-format stream-json` | D `--format json` | D `--output-format stream-json` | D `-o stream-json` | D `--json` |
| Texto en vivo | D `--include-partial-messages` | NE en `run` (código de la rama v2): sale al terminar el bloque | D `step_update.text_delta` | D `message` con `delta` | NE por deltas en `exec` (código `main`) |
| Herramientas en vivo | ? bloques sin verificar | NE al empezar: `tool_use` sale al terminar | D `step_update`; detalle sin probar | D `tool_use`, `tool_result` | D `item.started`, `item.completed` |
| Tokens | D `usage` | D `step_finish.part.tokens` | D `usage` | D `result.stats` | D `turn.completed.usage` |
| Coste | D `total_cost_usd` (estimado) | D `part.cost` | ? no se menciona | ? no hallado | NE en los eventos (código `main`) |

### 5. Límites y ejecución
| Característica | Claude Code | OpenCode | agy | Gemini CLI | Codex CLI |
|---|---|---|---|---|---|
| Presupuesto | D `--max-budget-usd` | ? | ? | ? | ? |
| Máximo de turnos | D `--max-turns` (no sale en `--help`) | D `steps` en el agente; no corta con error | ? | D `model.maxSessionTurns` | ? |
| Timeout propio | ? | ? | D `--print-timeout` (por defecto sin límite) | ? | ? |
| No guardar sesión | D `--no-session-persistence` | ? | ? | ? | D `--ephemeral` |
| Sandbox | D `sandbox.enabled` y `failIfUnavailable` en config | ? | D `--sandbox` | D `-s` | D `--sandbox` |
| Directorio de trabajo | D carpeta actual, `--add-dir` | ? carpeta actual | D carpeta actual, `--add-dir` | ? carpeta actual | D `-C` |
| Sin terminal | D `-p` | D `run` | D `--print` | D `-p` | D `exec` |

### no_se_puede
### Lo que no puedo garantizar
- **Que ninguna restricción funcione de verdad.** Todo sale de ayudas, documentación y lectura del código.
- **Un aislamiento total** en ningún agente.
- **Texto en vivo en OpenCode** con `run`.
- **Coste facturado.** El de Claude es una estimación y agy no lo entrega.
- **El timeout y el directorio de trabajo que pone Sam.** `processExecutor` no está en la carpeta.
- **Si el compilador ya rechaza opciones no admitidas.** Solo tengo un extracto por búsqueda, sin el compilador completo.

### Lo que Sam promete o deja pedir y un agente no cumple
| Promesa u opción | Qué pasa hoy |
|---|---|
| Solo lectura por defecto | **OpenCode:** el adaptador no pasa ninguna restricción. **Claude:** usa `plan`, y según la documentación un comando de shell aún puede cambiar archivos. **agy:** niega escritura y comandos, sin probar |
| `permissionMode`, `allowWrites` | OpenCode los ignora. agy solo distingue "escribe" de "no escribe" y nunca permite comandos |
| `allowedTools`, `disallowedTools` | Solo los lee Claude. Además `--allowedTools` aprueba, no limita |
| `maxTurns`, `maxBudgetUsd`, `fallbackModel`, `bare` | Solo los usa el adaptador de Claude |
| `reasoningEffort` | OpenCode lo ignora |
| `systemPrompt` | Claude lo añade como system prompt. OpenCode y agy lo pegan dentro del mensaje, con menos autoridad |
| Salida con esquema | OpenCode solo la pide en el texto. No vi si Sam la valida después |
| No cargar MCP de la máquina | Claude lo cumple con `--strict-mcp-config`, pero sí carga sus ajustes y reglas. En OpenCode no se aísla nada. En agy solo se niega el uso de MCP |
| No guardar sesiones | Solo el adaptador de Claude lo pide |
| Credenciales | OpenCode y agy no declaran `ownCredentials`. Si su clave es la misma que Sam usa como proveedor, Sam se la quita y pueden fallar al autenticar |
| Uso y coste | agy reporta coste vacío |
| Eventos en vivo | Claude y agy se piden en `json`, que llega al final. El adaptador de Sam lee la salida solo al terminar, también la de OpenCode |

### recomendacion
1. **Cerrar primero los permisos.** Es el hueco serio, porque OpenCode corre sin restricciones puestas por Sam.
2. **Mientras no se pruebe cómo restringir OpenCode, no presentarlo como solo lectura.** Sam debe dar error, salvo que quien lo usa acepte de forma explícita que corre sin restricciones. Esto puede romper flujos que hoy funcionan.
3. **Regla general:** opción que un adaptador no cumple, error al compilar que diga el agente y la opción.
4. **`systemPrompt` significa "añadir"**, como hoy en Claude. Donde solo se pueda pegar en el mensaje o reemplazar, decirlo como aproximación.
5. **No añadir todavía Gemini ni Codex.** Codex no está instalado. Gemini CLI pasó a agy para las cuentas gratuitas y Google AI Pro/Ultra el 18 de junio de 2026, pero sigue para claves de pago y planes de empresa. Decidan si vale la pena según quién use Sam.

### orden_de_trabajo
Las pruebas van aparte: yo solo leí archivos y no ejecuté ningún agente.

1. **Banco de pruebas** en una carpeta desechable, para claude, opencode y agy. Intentar escribir con la herramienta, escribir por shell, ejecutar un comando, buscar y leer en la web y usar un MCP de la máquina. Repetir con un `allow` amplio puesto en los ajustes del usuario.
   - **Listo cuando:** cada casilla usada por Sam quede como "probado" o "falla".
2. **OpenCode:** hallar cómo pasar `permissions` solo para una ejecución (`--agent` o configuración). No usar `--auto`. No dar por buena ninguna variable de entorno sin probarla. Ver también qué hace `run` cuando un permiso pide preguntar.
3. **Claude:** para solo lectura, usar `--tools "Read,Glob,Grep"` además del modo. Probar `--setting-sources` para no cargar ajustes de la máquina. `--restricted` por sí solo no basta, porque conserva las herramientas de archivo.
4. **agy:** probar si `--settings` reemplaza o fusiona la lista `allow`. El comentario del adaptador afirma que reemplaza y no está confirmado. Revisar `denied_actions` aunque haya respuesta.
5. **Compilador:** matriz de agente por opción, con error para lo no admitido y una prueba por casilla.
6. **Aislamiento y credenciales:** declarar `ownCredentials` en cada adaptador que lo necesite. Probar `--bare` con `ANTHROPIC_AUTH_TOKEN`, que podría no servir.
7. **Límites:** comprobar el timeout en `processExecutor` y que mate también a los procesos hijos. Pasar `--print-timeout` a agy. Probar `steps` antes de rechazar `maxTurns` en OpenCode.
8. **Modelo y salida:** validar con zod toda respuesta con esquema. En OpenCode, aplicar el esfuerzo solo si el modelo tiene esa variante.
9. **Eventos en vivo:** pasar Claude y agy a `stream-json` y cambiar la lectura de salida y de uso. En OpenCode, mostrar solo bloques terminados.
10. **Codex y Gemini:** instalar, repetir el paso 1 y solo entonces escribir adaptadores.

### riesgos
- **Hoy:** un agente OpenCode puede escribir o ejecutar comandos según lo que permita la configuración de la máquina. No está probado, pero conviene tratarlo como abierto.
- **Claude:** las reglas `allow` de la máquina se cargan y podrían ampliar permisos. Es una inferencia sin probar.
- **agy:** puede terminar con éxito y código 0 aunque se le haya negado lo que necesitaba. El adaptador solo da error si además la respuesta está vacía.
- **Sin límite de tiempo:** agy no tiene límite por defecto. Si Sam no corta el proceso, puede quedar colgado.
- **Versiones:** parte de OpenCode sale de documentación o de la rama v2, no del binario 2.4.5. Parte de la información web se leyó en resúmenes, sobre todo la de Codex.
- **Romper flujos:** rechazar opciones que hoy se ignoran hará fallar configuraciones existentes. Avísenlo en las notas de la versión.
