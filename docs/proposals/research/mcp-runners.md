# MCP by runner: what Sam can and cannot enforce (research, 2026-12-25)

**Status: research, not a decision.** Produced by [`mcp-runners.sb`](./mcp-runners.sb): five researchers (Haiku),
five reviewers (Sonnet) and one architect (Sonnet), about 1.95 USD reported. Only the local tests below were
executed; everything else comes from documentation and may be wrong.

## Local tests (Claude Code 2.1.358, fake stdio server with one read and one write tool)

| Flags | Read | Write |
| --- | --- | --- |
| `dontAsk`, `--allowedTools` for the read | ran | refused |
| `dontAsk`, no allow | refused | refused |
| `plan`, no allow | **ran** | not attempted by the model |
| `dontAsk`, plus an `allow` rule for the write coming from settings (`--settings`) | ran | **ran** |
| same, plus `--disallowedTools` for the write | ran | not available |

So `--allowedTools` is **not** a closed list. `${VAR}` in `--mcp-config` `env` was expanded.

## Architect's plan (verbatim, in Spanish)

### matriz

Estado hoy: Sam no tiene cliente MCP ni acepta esta sintaxis. "Probado" significa que consta en evidencia-local.md; yo no lo he repetido.

| Runner | Llamar MCP | Elegir herramienta por herramienta | Cerrar lo demás | Secretos solo por env | Primera versión |
|---|---|---|---|---|---|
| call directa (sin modelo) | Hay que construir el cliente | Sí, por código de Sam | Sí | Sí | Sí, solo read_only |
| HTTP (bucle propio) | Hay que construirlo | Sí, Sam valida cada tool_call | Sí | Sí | Sí, cuando exista el bucle |
| claude local | Probado | Probado con dontAsk + allowedTools | No basta: las reglas allow de los ajustes también pasan. Con el filtro de Sam debería cerrarse (sin probar) | Probado ${VAR} en env | Sí, tras las pruebas |
| claude nube | -p con --cloud se rechaza | - | - | Otro mecanismo (network secrets) | Error de compilación |
| opencode | Según documentación | Documentado: deny * y después allow | Sin probar en 2.4.5. Por defecto permite todo | Documentado {env:VAR} | Error hasta probar |
| antigravity | Según documentación | Documentado mcp(servidor/herramienta) | Servidores globales se cargan; --settings sin probar | No documentado en env de servidores | Error de compilación |
| Codex y Gemini (Sam no los soporta) | Según documentación | Listas documentadas | Sin probar | Cada uno a su manera | Fuera |
| ACP | Vía común de conexión | No es una barrera: el agente puede no pedir permiso | No | - | No usar como guarda |

### sintaxis

```sb
mcp crm {                      // servidor local (stdio)
  command: "crm-mcp",
  args: "--read-only",
  env: "CRM_URL, CRM_TOKEN"    // solo nombres
}
mcp knowledge {                // servidor remoto (HTTP)
  url: "https://knowledge.example.com/mcp",
  token: env("KNOWLEDGE_TOKEN")
}

tool GetClaim(claimId: string) {
  server: crm,
  name: "get_claim",
  returns: Claim,
  read_only: true
}

agent Support { runner: claude, tools: "GetClaim, SearchClaims, GetPolicy" }

call GetClaim(id)              // resultado ok / value / error
```

Cambios respecto a la propuesta:
- **`mcp_tools: "crm.x"` pasa a `tools: "GetClaim, ..."`.** El agente nombra declaraciones de Sam. Así `read_only`, los parámetros y el nombre remoto viven en un solo sitio, y no hay dos sintaxis. Hay que actualizar mcp-tools-actual.md, que usa `tools: "crm.get_claim"`.
- **`env` y `token: env(...)` no son alternativas.** `env` es para `command`; `token` es para `url`.

Errores de compilación:
- Secreto escrito como texto, comodín o herramienta no declarada.
- `command` y `url` a la vez, o `url` sin https (salvo localhost).
- Un agente que usa una herramienta sin `read_only: true`.
- `call` de una herramienta sin `read_only: true`, mientras Sam no tenga una confirmación real. No vi ninguna en el código. Cuando exista: sin persona que confirme, falla, y nunca reintenta.
- `mcp__...` dentro de `allowed_tools`, porque sería una puerta trasera.
- `tools` en un runner no soportado. Nunca se ignora en silencio.
- `tools` junto con shell o escritura de archivos en el mismo agente (mi recomendación).

### se puede

**Propuesta mía (no está en los informes y no está probada): un solo filtro MCP de Sam.** Es una pieza de código que usa el cliente MCP propio y que:
- solo conoce las herramientas declaradas;
- valida nombre y parámetros;
- guarda los secretos del servidor;
- no reintenta escrituras;
- registra cada llamada.

La usan de tres formas:
- **`call`:** la usa directamente.
- **Bucle HTTP:** la usa directamente.
- **Agentes externos (claude, opencode, después agy):** Sam la publica como servidor MCP en localhost, con nombre y token distintos en cada ejecución, usando Bun.serve. El agente nunca ve el servidor real ni CRM_TOKEN. Una regla global como `mcp__crm__delete_claim` ya no coincide, y la herramienta de borrado ni siquiera se publica.

Así la regla no depende de cómo cada agente trate los permisos. Sigue haciendo falta que cada runner no cargue otros servidores ni tenga shell.

Por runner:
- **HTTP (Groq, OpenRouter, Ollama):** se puede tener control completo de qué se ejecuta. Condiciones:
  - Validar cada `tool_call`, porque el modelo puede inventar nombres.
  - Poner límite de vueltas y de tiempo total.
  - Mandar `tools` en todas las peticiones.
  - Con `returns`, hacer el bucle sin `response_format` y pedir el formato en una última llamada sin herramientas (Groq no admite las dos cosas a la vez).
- **claude:**
  - Usar `--permission-mode dontAsk` (no `plan`, que es el valor por defecto hoy y dejó ejecutar una lectura no permitida).
  - Un `--allowedTools` por herramienta.
  - `--strict-mcp-config`, que el código ya pasa.
  - `--tools` sin Bash, Edit ni Write.
  - Pedir stream-json y fallar si `system/init` muestra que el servidor no cargó.
- **opencode:** poner `deny *`, después cada `allow`, y `codemode: false`. No usar `--auto`.
- **antigravity:** la documentación permite hacerlo quitando `mcp(*)` de deny y permitiendo cada herramienta. Hoy se mantiene la denegación.

### no se puede

- **Garantizar que una herramienta "de lectura" no escribe.** `read_only: true` es una declaración de quien escribe el .sb. Sam no puede comprobarla, y las anotaciones del servidor no son de fiar. Sam puede prometer "solo se invocan estos nombres", no "no se cambia nada". Para esto último, use una credencial de solo lectura en el propio CRM. Studio y la documentación deben decirlo así.
- **Confiar en `plan`, en el sandbox de Codex o en los permisos de ACP** como barrera para MCP.
- **Prometer "solo lectura" si el agente tiene shell.** Puede buscar credenciales en la máquina y llamar al servicio por fuera.
- **Aislar hoy opencode y antigravity.** No se encontró un equivalente a `--strict-mcp-config`.
- **Dar secretos a antigravity cumpliendo el requisito.** La sustitución en `env` no está documentada. El filtro podría resolverlo si agy admite un servidor HTTP con token sin escribir el valor; no está comprobado.
- **Confirmar escrituras dentro de `-p`** sin algo externo que responda. En la primera versión, los agentes no escriben.
- **Claude en la nube** con este diseño: no alcanza un localhost de tu máquina y `-p` con `--cloud` se rechaza.

### orden de trabajo

1. **Sintaxis, `sam check` y `plan`.** Todos los runners dan error de compilación para `tools`. Ningún comando sin ejecución arranca servidores.
2. **Cliente MCP propio, filtro y `call`**, con un servidor falso.
   - Sin dependencias: Bun.spawn para stdio y fetch para HTTP.
   - La versión vigente del protocolo es 2026-07-28, con detección de servidores antiguos.
   - Pasar `env` explícito (lo declarado más PATH), porque si no el servidor hereda todas las claves.
   - Capturar stderr y ocultar en él y en los errores todos los secretos.
3. **Bucle HTTP propio.** Recomiendo decidir que sí. Es el único donde Sam controla cada llamada y no depende de ningún agente. La ejecución de herramientas va fuera del `try` de reintentos de `providerExecute`.
4. **claude**, con el filtro publicado en localhost. Se activa solo si pasan las pruebas.
5. **opencode**, solo si pasan sus pruebas.
6. **antigravity**, al final.
7. **Studio.** Codex, Gemini y ACP quedan para después.

Este orden cambia mcp-tools-actual.md, que pone claude primero y deja HTTP para otra propuesta. Ese documento también dice que hoy no se pasa ningún flag MCP, y ya no es cierto (claudeStrategy.ts:131).

### pruebas pendientes

Con un servidor falso que tenga una lectura y una escritura:
- **claude:**
  - Regla allow global sobre la escritura, con y sin filtro.
  - Que `--strict-mcp-config` deje fuera los conectores de claude.ai y ver qué hace `claude-artifacts`.
  - Que acepte el filtro por HTTP con token por `${VAR}`.
- **opencode 2.4.5:**
  - Qué formato de permisos acepta.
  - Si `deny *` aguanta frente a reglas y servidores globales.
  - Cómo inyectar la configuración en cada ejecución (`OPENCODE_CONFIG_CONTENT` no está confirmado).
- **antigravity:**
  - Si `--settings` reemplaza o combina las listas.
  - Qué hace "ask" con `--print`.
  - Si admite un servidor por ejecución.
  - Qué cambia `--remote-agent`.
- **HTTP:** qué modelos concretos, sobre todo los de Ollama, llaman herramientas.
- **Protocolo:** qué versión de MCP usan los servidores que quieres conectar y qué versión habla cada agente con el filtro.

Para escribir esto no ejecuté pruebas. Leí mcp-tools-actual.md e hice una búsqueda en el código; lo demás viene de tus informes y sus revisiones.

### riesgos

- **Respuestas de herramientas:** son texto no fiable y pueden traer instrucciones para el modelo. Sin shell ni escritura, el daño posible baja, pero datos leídos con una herramienta pueden acabar en la entrada de otra.
- **El filtro es código crítico.** Un fallo afecta a todos los runners, y debe hablar la versión de MCP de cada cliente. Es más trabajo que pasar flags.
- **Puerta local:** otro proceso de la máquina puede intentar entrar. Por eso escucha solo en localhost, exige token y se cierra al terminar.
- **`command`** ejecuta código en tu máquina. Avisar si usa npx, bunx o uvx sin versión fija.
- **Reintentos de lectura:** si la declaración `read_only` es falsa, una escritura podría repetirse.
- **Cambios de versión:** los permisos de estos agentes cambian. Conviene repetir las pruebas del servidor falso al actualizar.

## Sources the reviewers opened

- - https://modelcontextprotocol.io/specification/versioning
- https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning
- https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
- https://console.groq.com/docs/structured-outputs
- https://console.groq.com/docs/tool-use/local-tool-calling
- https://docs.ollama.com/api/openai-compatibility
- https://raw.githubusercontent.com/ollama/ollama/main/openai/openai.go
- https://openrouter.ai/docs/features/tool-calling
- https://bun.com/docs/runtime/child-process
- https://bun.com/reference/bun/Spawn/BaseOptions/env
- Locales: `code/httpExecutor.ts`, `code/openaiCompatibleStrategy.ts`, `code/claudeStrategy.ts`, `propuesta.txt`, `mcp-tools-actual.md`, `evidencia-local.md`
- - https://opencode.ai/docs/mcp-servers/
- https://opencode.ai/docs/permissions/
- https://opencode.ai/v2/docs/permissions/
- https://opencode.ai/docs/config/
- https://opencode.ai/v2/docs/config/
- https://opencode.ai/docs/agents/
- https://code.claude.com/docs/en/permissions
- https://code.claude.com/docs/en/permission-modes (leída hasta el carácter 100000)
- https://antigravity.google/docs/mcp
- https://antigravity.google/docs/settings?tab=cli
- Local: evidencia-local.md, help/opencode.txt, code/, propuesta.txt
- - https://code.claude.com/docs/en/permissions
- https://code.claude.com/docs/en/permission-modes
- https://code.claude.com/docs/en/headless (regla allow en `dontAsk`, `--bare`, `system/init`, `--cloud` con `-p`)
- https://code.claude.com/docs/en/mcp (`readOnlyHint`, fallos de servidor, variables, conectores)
- https://code.claude.com/docs/en/cli-reference
- https://code.claude.com/docs/en/cloud-environments
- Locales: code/claudeStrategy.ts, evidencia-local.md, mcp-tools-actual.md
- https://code.claude.com/docs/en/permissions ; https://code.claude.com/docs/en/permission-modes.md ; https://opencode.ai/docs/permissions/ ; https://opencode.ai/v2/docs/permissions/ ; https://opencode.ai/v2/config ; https://opencode.ai/v1/docs/config.md ; https://antigravity.google/docs/cli/mcp ; https://antigravity.google/docs/cli-settings ; evidencia-local.md ; help/antigravity.txt ; help/opencode.txt ; code/claudeStrategy.ts ; code/antigravityStrategy.ts ; code/opencodeStrategy.ts
- Locales: evidencia-local.md; help/gemini.txt; code/claudeStrategy.ts; code/opencodeStrategy.ts; code/antigravityStrategy.ts.
Web:
- https://opencode.ai/docs/permissions/
- https://opencode.ai/docs/mcp-servers/
- https://antigravity.google/docs/cli-permissions
- https://learn.chatgpt.com/docs/extend/mcp?surface=cli
- https://learn.chatgpt.com/docs/agent-approvals-security
- https://github.com/openai/codex/issues/24135 (visto solo en el resumen de búsqueda)
- https://community.openai.com/t/codex-cli-0-125-0-alpha-3-cancels-mcp-tool-calls-under-read-only-workspace-write-sandbox/1379772 (igual)
- https://agentclientprotocol.com/protocol/tool-calls
- https://agentclientprotocol.com/protocol/session-setup
- https://geminicli.com/docs/cli/acp-mode/
- https://geminicli.com/docs/tools/mcp-server/
- https://geminicli.com/docs/cli/plan-mode/
- https://code.claude.com/docs/en/permission-modes
