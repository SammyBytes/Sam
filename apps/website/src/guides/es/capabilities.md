<!-- source: 5801a4fd289890cd -->
# Capacidades de los agentes: `vcs`, `forge` y `sandbox`

Estado: `vcs` (con el proveedor `git`) y `forge` (con el proveedor `github`)
están implementadas. El parser reconoce `sandbox` y `@sam-lang/spec` la
reserva, pero el compilador rechaza toda declaración `sandbox` porque aún no
está implementada. Las capas y reglas de dependencias están en
[`architecture.md`](./architecture.md).

Este documento describe el contrato actual de las capacidades y lo separa de lo
que sigue previsto.

## 1. Modelo

Una capacidad tiene tres niveles:

| Nivel | Ejemplo | Dónde vive |
|---|---|---|
| Tipo | `vcs`, `forge`, `sandbox` | Gramática del lenguaje y `@sam-lang/spec` |
| Proveedor | `git`, `github` | Adaptador del runtime que elige la declaración |
| Instancia | `vcs Main { ... }` | Declaración `.sb` |

El lenguaje solo nombra tipos. `git` y `github` son valores de la propiedad
`provider`, nunca palabras clave, así que un backend nuevo no cambia la
gramática.

| Tipo | Proveedor implementado | Reservado o previsto |
|---|---|---|
| `vcs` | `git` | `svn`, `hg` |
| `forge` | `github` (creación de pull requests y autenticación) | `gitlab`, `gitea`; revisiones, issues y estado de CI |
| `sandbox` | ninguno: `validateProgram` rechaza las declaraciones | `local`, `docker`, `qemu` |

El compilador solo acepta los proveedores implementados (`provider: docker` es
un error de sintaxis porque `docker` no está en el registro), y las
declaraciones `sandbox` fallan al validar el programa con
`Sandbox capability '<name>' is not implemented yet.`

## 2. Sintaxis

Las capacidades se declaran en el nivel superior y se citan por nombre, como
`provider`:

```sb
vcs Main {
  provider: git,
  mode: worktree,
  base: "main",
  publish: pr
}

forge Origin {
  provider: github,
  auth: app
}

agent Fixer {
  runner: opencode,
  model: "opencode/deepseek-v4.1-flash-free",
  workspace: ".",
  capabilities: [Main, Origin]
}
```

Cada declaración y cada referencia es opcional e independiente:

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Main]
}
```

```sb
agent Fixer {
  runner: opencode,
  workspace: "."
}
```

La última forma es la base: el agente corre en `workspace`, sin worktree ni
publicación del runtime.

### 2.1 Por qué una sola lista `capabilities`

El agente declara nombres, no tipos. No hay propiedades `vcs:`, `forge:` ni
`sandbox:`, así que el agente no crece cuando se añade un tipo:

- se permite como máximo una instancia de cada tipo por agente (dos `vcs` son un
  error semántico),
- el runtime averigua el tipo de cada nombre por su declaración,
- las referencias se resuelven en `validateProgram`, no en `parseAgent`, que
  solo comprueba la forma de la lista y que `capabilities` no se use en un
  agente con proveedor HTTP (solo vale para agentes con runner local).

La lista debe tener al menos un nombre y no puede repetirlos.

## 3. Referencia de tipos

### 3.1 `vcs`

| Propiedad | Valores | Por defecto | Significado |
|---|---|---|---|
| `provider` | `git` | obligatorio | Backend. Solo está `git`. |
| `mode` | `in-place`, `worktree` | `in-place` | Trabajar en `workspace` o en un worktree de git aislado |
| `base` | cadena o `env("...")` | `"HEAD"` | Commit o rama que se saca en el worktree |
| `root` | cadena o `env("...")` | `os.tmpdir()` | Carpeta donde se crean los worktrees; las rutas relativas parten de la raíz del repositorio |
| `publish` | `none`, `commit`, `push`, `pr` | `none` | Qué hace el runtime tras una ejecución correcta |
| `draft` | `true`, `false` | `false` | Abrir el pull request como borrador; requiere `publish: pr` |
| `verify` | lista no vacía de comandos | ninguna | Comandos del runtime que deben salir con `0` antes de dar el éxito |
| `verify_retries` | entero de 0 a 5 | `0` | Veces que un `verify` fallido vuelve al mismo agente, en el mismo worktree |
| `keep` | `always`, `on-success`, `never` | `on-success` | Si el worktree sobrevive a la limpieza; requiere `mode: worktree` |
| `share` | `run` | sin definir (un worktree por agente) | Un worktree para todos los agentes de la ejecución; requiere `mode: worktree` y excluye `keep` y `publish` |

### Una carpeta sin git

`provider: directory` copia la carpeta del proyecto en lugar de crear un
worktree de git, así que no hace falta tener git instalado. Requiere
`mode: worktree` y `share: run`, y no admite `base`, `root`, `keep` ni
`publish`.

```sam
vcs Copy {
  provider: directory,
  mode: worktree,
  share: run
}
```

La copia se hace en la carpeta temporal, y lo que tenía al empezar se guarda en
`.sam/copies/` del proyecto. `allow_paths` y las rutas sensibles se aplican como
con git. Los secretos como `.env` no se copian, y `node_modules`, `vendor` y los
entornos virtuales se enlazan. No hay historial ni ramas; las carpetas de más de
20.000 archivos o 500 MB se rechazan.

No existe la propiedad `branch`: el runtime pone nombre a la rama
(`sam/agent-<agent>-<timestamp>-<suffix>`) y el flujo lo recibe como
`res.vcs.branch`. `pr_url` es la URL que devolvió la API de GitHub; ninguno de
los dos valores lo escribe el agente.

La validación del compilador impone estas reglas entre propiedades:

- `root`, `base` y `keep` requieren `mode: worktree`.
- `draft` requiere `publish: pr`.
- Cualquier `publish` distinto de `none` requiere `mode: worktree`.
- `allow_writes: true` requiere una capacidad `vcs` con `mode: worktree`.

`verify` es la única propiedad cuyos comandos ejecuta el runtime después del
agente:

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  verify: ["bun test", "bun run typecheck"]
}
```

Cada comando se ejecuta en orden con la shell del sistema en el espacio de
trabajo efectivo (el worktree cuando existe), con un máximo de 5 minutos por
comando. Si falla, no se publica nada, la ejecución falla con
`CAPABILITY_ERROR` con `outcome: "rejected"`, el `command` que falló, su
`exit_code` y `output_tail`, y el worktree sigue la regla `keep` (por defecto se
conserva para revisarlo). El error incluye `worktree: { path, branch }` solo si
el worktree sigue existiendo. El flujo nunca usa como barrera un campo
`tests_passed` que el propio agente declare; solo deciden los comandos que
ejecuta el runtime.

Tras la verificación actúa `publish`:

- `publish: none` deja los cambios en el worktree.
- `publish: commit` prepara y confirma los cambios en la rama del runtime. Si el
  agente ya hizo commit en el worktree, se usa ese; si no hay commits por delante
  de la base, falla con `PUBLISH_FAILED` (`stage: "commit"`).
- `publish: push` además sube la rama a `origin` con
  `git push -u origin <branch>`.
- `publish: pr` además abre un pull request mediante el forge y expone
  `res.forge`. Con `draft: true` se abre como borrador; `res.forge.draft`
  informa el valor enviado. La rama base es la `base` declarada (salvo que sea la
  predeterminada `"HEAD"`), y si no, la rama actual del repositorio; con `HEAD`
  suelto no se puede determinar y falla en la fase `pr`.
- `publish: pr` requiere una capacidad `forge`. Sin ella, la ejecución falla
  antes de que arranque el agente con `CAPABILITY_MISSING`. Un proveedor de forge
  distinto de `github` falla con `CAPABILITY_ERROR`.

Un fallo de commit, push o forja devuelve `PUBLISH_FAILED` con la fase
(`commit`, `push` o `pr`). Los fallos de comandos git incluyen `exit_code`
cuando lo hay y la ruta y rama del worktree; los de la API de GitHub en la fase
`pr` incluyen el estado HTTP como `exit_code` y `output_tail` si está, pero
omiten `worktree`. La limpieza sigue aplicando `keep`. El agente puede aportar
`commit_message`, `pr_title`, `pr_body` y `summary` en su JSON; nunca aporta la
rama, el repositorio ni la URL. Los valores por defecto son:

- `commit_message`: `sam: changes from <agentName>`
- `pr_title`: primera línea del mensaje del commit
- `pr_body`: `pr_body`, si no `summary`, y si no vacío

#### 3.1.0 Un worktree para toda la ejecución: `share: run`

Con `share: run`, todos los agentes que usan la capacidad trabajan en el mismo
worktree, en una rama llamada `sam/run-<timestamp>-<suffix>`, así que un revisor
lee lo que cambió antes quien escribe.

- Los agentes se turnan: nunca trabajan dos a la vez en la copia.
- La copia parte de `HEAD` más el trabajo sin confirmar y sin seguimiento del
  usuario, confirmado como `sam: starting point`. Las rutas sensibles no se
  copian. Con `base`, la copia es ese commit y nada más.
- Cada agente con `allow_writes` deja un commit, `sam: <Agent>`, y `allow_paths`
  se juzga respecto a donde empezó ese agente. Un agente que falla, o que no
  puede escribir, no deja nada.
- Un `check` cuyo `cwd` esté dentro del repositorio se ejecuta dentro de la
  copia.
- Las dependencias instaladas (`node_modules`, `.venv`, `venv`, `vendor`, cuando
  git las ignora) se enlazan en la copia, así que las comprobaciones funcionan
  sin instalar. Los enlaces llevan a las carpetas del propio proyecto: un comando
  que cambie una dependencia la cambia allí. Otros archivos ignorados, como los
  de compilación, no están en la copia.
- La copia y su rama se conservan al terminar la ejecución.

#### 3.1.1 Limpieza y `keep`

`keep` decide si el worktree sobrevive cuando el runtime termina con él. La
limpieza se ejecuta al terminar bien, si falla algo antes de arrancar, si falla
el agente o la zona de escritura, la verificación o la publicación, y al
abortar.

| `keep` | Fallo previo, del agente o de la zona de escritura | Fallo de verificación o publicación | Éxito |
|---|---|---|---|
| `always` | conservar | conservar | conservar |
| `on-success` (por defecto) | borrar | conservar | conservar |
| `never` | borrar | borrar | borrar |

«Fallo de verificación o publicación» es posterior al agente: el agente terminó
bien, así que `on-success` conserva el worktree para revisarlo. `keep: never` lo
borra en todos los casos.

Borrar un worktree nunca descarta la única copia de un commit: la rama solo se
borra si sigue apuntando al commit del que partió. Con `publish: commit`, `push`
o `pr`, la rama con el commit nuevo sobrevive aunque se borre el worktree. Un
fallo de limpieza hoy se descarta y nunca sustituye al resultado o error
original; no tiene un código de error propio.

`res.vcs.kept` indica si la ruta sigue existiendo tras la limpieza. Cuando un
fallo de verificación, de zona de escritura o de publicación con git conserva el
worktree, el error incluye `worktree: { path, branch }` para que el anfitrión
pueda señalarlo; cuando se borra, no se informa ninguna ruta antigua. Los fallos
de la API de pull requests de GitHub omiten `worktree` aunque se conserve.

### Runner `antigravity`

Agentes que ejecuta el CLI de Antigravity, `agy` 1.6 o posterior, con la sesión
ya iniciada. Admite `permission_mode` (`plan`, por defecto, o `acceptEdits`) y
`permissions`; `acceptEdits` necesita `allow_writes` y un worktree `vcs`, como
con Claude.

- Cada ejecución recibe su propio `--settings`: no se hereda nada de la lista de
  permitidos de la persona, y se deniegan los comandos, los servidores de
  herramientas y el acceso web. En solo lectura también se deniega escribir. Un
  agente de este runner no puede ejecutar pruebas; usa un `check`.
- No tiene límite de gasto ni de turnos, y el uso llega en tokens sin precio.
  Acótalo con `timeout`.
- No se usa el `--mode plan` propio de `agy`: escribe un plan de implementación
  en lugar de responder.
- Sin comprobar: los hooks o plugins que la propia carpeta del proyecto
  configure para `agy`. No lo ejecutes en una carpeta en la que no confíes.

### 3.2 `forge`

Una forja de software es la plataforma que aloja el repositorio: GitHub, GitLab,
Gitea. Se encarga de lo que `vcs` no: pull requests, revisiones, issues, estado
de CI e identidades. `git push` mueve objetos; abrir un pull request es una
llamada a la API de la plataforma.

| Propiedad | Valores | Por defecto | Significado |
|---|---|---|---|
| `provider` | `github` | obligatorio | Backend. Solo está `github`. |
| `auth` | `auto`, `app`, `token`, `none` | `auto` | De dónde salen las credenciales |
| `repository` | cadena `dueño/repositorio` o `env("...")` | de `origin` | Repositorio de destino de los pull requests |

Implementado: crear pull requests y el adaptador de credenciales. Las
revisiones, comentarios, lectura de issues y estado de CI no están
implementados.

`auth: auto` usa la GitHub App cuando hay alguna credencial `SAM_GITHUB_APP_*`
configurada, y si no usa `GH_TOKEN`/`GITHUB_TOKEN`. Una app incompleta o rota
falla con `GITHUB_APP_AUTH_FAILED`; no recurre a un token personal. Sin app ni
token, la publicación falla en la fase `pr` con `PUBLISH_FAILED`. `auth: app`
activa el adaptador de GitHub App, que lee `SAM_GITHUB_APP_*` e inyecta
`GH_TOKEN`, `GIT_AUTHOR_*`/`GIT_COMMITTER_*` y la cabecera de autenticación
HTTPS acotada. Con `auth: app` y sin app configurada, la ejecución falla antes de
que arranque el agente con `CAPABILITY_ERROR`. Las variables de la app solo se
leen cuando una ejecución publica un pull request con un forge de `auth: app` o
`auth: auto`; las ejecuciones locales, las que no usan `publish: pr` y los forges
con `auth: token` o `auth: none` nunca las leen.

`auth: token` requiere `GH_TOKEN` o `GITHUB_TOKEN`; sin ninguno, falla en la
fase `pr` con `PUBLISH_FAILED`. `auth: none` no exige token antes de llamar a
GitHub, pero tampoco quita los `GH_TOKEN`/`GITHUB_TOKEN` del entorno: si alguno
está definido, el runtime lo usa igualmente para la cabecera del push y lo envía
a la API de pull requests. Usa `auth: none` solo cuando no haya ningún token de
GitHub en el entorno (por ejemplo, con un cliente de forja inyectado).

Para commits y push, el runtime también lee `GH_TOKEN`/`GITHUB_TOKEN` del
entorno aunque no haya forge declarado, y lo aplica a la cabecera acotada del
push salvo que el adaptador de GitHub App ya haya puesto credenciales.

Las credenciales vienen del entorno, nunca del archivo `.sb`:

| Variable | La usa | Significado |
|---|---|---|
| `GH_TOKEN` | publicar con token | Token preferido para la API y la cabecera HTTPS del push. |
| `GITHUB_TOKEN` | publicar con token | Alternativa si falta `GH_TOKEN`. |
| `SAM_GITHUB_APP_ID` | `app` | ID de la GitHub App. |
| `SAM_GITHUB_APP_PRIVATE_KEY_FILE` | `app` | Ruta a la clave privada de la app. |
| `SAM_GITHUB_APP_PRIVATE_KEY` | `app` | Clave privada en línea; `\n` se expande. |
| `SAM_GITHUB_APP_INSTALLATION_ID` | `app` | ID de instalación; si falta se descubre desde `repository` u `origin`. |
| `SAM_GITHUB_APP_REPOSITORY` | `app` | `dueño/repositorio` para descubrir la instalación. |

Con `auth: token`, el runtime construye con el token una
`http.https://github.com/.extraheader` acotada para el entorno del commit y el
push, de modo que `git push` funcione por HTTPS sin meter el token en la URL del
remoto. `auth: app` hace lo mismo y además fija la identidad del bot para los
commits y `GH_TOKEN` en el entorno del proceso del agente. Las peticiones usan
`X-GitHub-Api-Version: 2026-03-10`.

Solo hace falta un forge para operaciones de forja. `publish: none | commit |
push` funcionan sin él; `publish: pr` lo necesita.

Para crear y configurar la GitHub App, ver [`github-app.md`](./github-app.md).

### 3.3 `sandbox` (previsto, sin implementar)

El parser reconoce el tipo `sandbox` y sus propiedades (`provider`, `image`,
`memory`, `network`), y `@sam-lang/spec` reserva `SandboxProvider.LOCAL`.
`validateProgram` rechaza hoy cualquier declaración `sandbox` con un error
semántico, así que aún no se puede usar.

El contrato previsto (todavía no utilizable) es:

| Propiedad | Valores previstos | Significado |
|---|---|---|
| `provider` | `local` (el único que el parser acepta hoy) | Backend; `docker`, `qemu`, `firecracker` aún no están en la especificación |
| `image` | cadena o `env("...")` | Imagen o plantilla, según el proveedor |
| `memory` | cadena o `env("...")` | Límite opcional |
| `network` | `none`, `egress`, `full` (previsto; hoy se lee sin validar) | Política de red |

`CAPABILITY_REQUIRES` en `@sam-lang/spec` anota que `sandbox` requerirá `vcs`,
pero el runtime actual no usa ese grafo y no hay adaptador `sandbox/local`. Un
worktree `vcs` aísla solo el árbol de trabajo de git, no el sistema de archivos
ni la red.

## 4. Gramática y AST

### 4.1 Declaraciones según el contexto

Los tipos no se añaden a `KEYWORDS` en
`packages/compiler/src/lexer/tokens.ts`. Reservar `vcs`, `forge` o `sandbox`
rompería programas que usen esas palabras como identificadores.

En el nivel superior solo hay declaraciones, así que el parser acepta
`IDENT IDENT {` como declaración de capacidad y valida el primer identificador
contra el registro de `@sam-lang/spec`. Añadir un tipo cambia la especificación,
no la gramática.

### 4.2 Un solo nodo del AST

```ts
export interface CapabilityDeclarationNode {
  type: "CapabilityDeclaration";
  kind: CapabilityKind; // "vcs" | "forge" | "sandbox" | (string & {})
  name: string;
  provider: string; // property value, not a keyword
  properties: CapabilityPropertyNode[];
}
```

Un único nodo mantiene genéricos el parser y la generación. `provider` sigue
siendo una propiedad para que la forma coincida con las declaraciones `provider`
y aguante backends nuevos.

### 4.3 Propiedad del agente

`capabilities` usa un valor `CapabilityList`:

```ts
| { type: "CapabilityList"; value: string[] } // [Main, Origin]
```

Es el único cambio del lenguaje en el lado del agente, y solo añade.

### 4.4 Fase de resolución

`parseAgent` valida la forma de la lista y las restricciones del runner sin ver
las demás declaraciones. `validateProgram` hace la resolución:

1. Reúne los `CapabilityDeclarationNode` por nombre.
2. Rechaza identificadores duplicados, también nombres de capacidades.
3. Rechaza las declaraciones `sandbox` mientras no existan.
4. Valida las reglas entre propiedades de `vcs`.
5. Resuelve cada entrada de `capabilities`; un nombre desconocido es un error.
6. Rechaza dos instancias del mismo tipo en un agente.
7. Rechaza `allow_writes: true` si no se cita un worktree `vcs`.

Los nombres de propiedades, el `provider` obligatorio y los valores cerrados se
validan al leer la declaración. Los errores nombran la declaración o referencia
culpable:

```text
SemanticError: Agent 'Fixer' references an undeclared capability 'Worktree'.
SemanticError: Agent 'Fixer' declares more than one 'vcs' capability.
SemanticError: 'root' in vcs 'Main' only applies to 'mode: worktree'.
SyntaxError: Invalid 'provider' value 'fossil' in vcs 'Main'. Expected one of: git.
```

## 5. Generación de código

`createRuntime` admite una cuarta lista opcional de capacidades, sin romper las
llamadas existentes:

```ts
createRuntime(agents, providers, options = {}, capabilities = [])
```

Cada agente lleva los nombres de capacidades resueltos; cada capacidad lleva su
tipo, proveedor y opciones:

```ts
{
  name: "Fixer",
  runner: "opencode",
  workspace: ".",
  capabilities: ["Main", "Origin"]
}
```

Emitir nombres en vez de objetos incrustados imita `provider: "Groq"` y mantiene
pequeño el archivo generado. `system_prompt_file` se sigue cargando al generar;
las capacidades son datos simples que se pasan al runtime.

## 6. Ciclo de vida en ejecución

`packages/runtime/src/engine/agentAction.ts` implementa `vcs` y `forge`
directamente. Aún no hay registro genérico `CapabilityPort` ni orden por
dependencias. Para un runner local, `executeRunner` hace:

```text
look up the agent's capabilities in the runtime map
  (missing name -> CAPABILITY_MISSING)

validate vcs/forge:
  vcs.provider must be git
  publish != none requires mode: worktree
  publish == pr requires a forge; forge.provider must be github

worktree = prepare git worktree when vcs.mode == worktree
  (workspace = worktree.path, else agent.workspace)

validate allowed_models

resolve GitHub App env only when publish == pr and forge.auth is
  undefined/auto/app
run the runner process (Bun.spawn, process-tree cleanup on exit/abort/timeout)
record usage from the runner output

if allow_writes: enforce allow_paths and sensitive-path deny list against base
if vcs.verify: run each command in the worktree; failure rejects the run

if successful: commit / push / open PR according to publish

teardown worktree according to keep:
  always | on-success (default) | never
```

Reglas:

- `publish: pr` implica commit y push, con la rama base tomada de `base` o de la
  rama actual del repositorio.
- El agente puede aportar textos opcionales (`commit_message`, `pr_title`,
  `pr_body`, `summary`), pero la rama, el repositorio y la URL del pull request
  son del runtime.
- `forge` no tiene espacio de trabajo; se valida al principio y se usa en la
  fase del pull request.
- `res.vcs` lleva `{ path, branch, kept? }`; `res.forge` lleva
  `{ pr_url, number?, draft? }`.
- Un fallo de limpieza se descarta para que nunca sustituya al resultado o error
  original.
- No hay sandboxes remotos ni en contenedor. Un worktree `vcs` aísla el árbol de
  trabajo de `workspace`, no el sistema de archivos ni la red del equipo.

Adaptadores:

- `vcs/git`: `packages/runtime/src/engine/worktree/` (preparar y borrar
  worktrees, revisar la zona de escritura) y
  `packages/runtime/src/engine/publish/git.ts` (commit, push, inspección de
  ramas).
- `forge/github`: `packages/runtime/src/engine/publish/githubForge.ts` (API de
  pull requests) y `packages/runtime/src/engine/github/githubAppAuth.ts` (tokens
  de GitHub App e inyección en el entorno).

### 6.1 Lo que sigue haciendo el agente

El runtime se encarga de las llamadas a git y a la forja, no de redactar. El
agente devuelve campos como `summary`, `commit_message`, `pr_title`, `pr_body` y
los de negocio que declare su esquema. El runtime solo lee esos textos
opcionales para completar el mensaje del commit y el texto del pull request.
Nunca toma del modelo el nombre de la rama, el repositorio ni la URL del PR, y no
usa un campo `tests_passed` como barrera: la verificación son los comandos
`verify` del runtime.

Los ejemplos muestran los dos lados: `examples/workflows/vcs_worktree.sb` y
`vcs_publish_commit.sb` usan capacidades del runtime, mientras
`isolated_issue_fix.sb` mantiene a propósito el flujo de git llevado por el
agente como demostración del enfoque sin verificar. Ver
[`examples/workflows/README.md`](../examples/workflows/README.md).

## 7. Migración desde `isolate`

`isolate: isolate` se sustituyó por una capacidad `vcs` con worktree:

```sb
agent Fixer {
  runner: opencode,
  workspace: ".",
  isolate: isolate
}
```

pasa a ser:

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  base: "HEAD"
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Worktree]
}
```

Se eliminaron `LocalAgentConfig.isolate`, `IsolateAgentRunnerKind`, el validador
de `isolate` y sus casos especiales en los ejemplos de prompts.
`WorktreeManager` sobrevive como adaptador `vcs/git`. `isolate` solo existió en
la rama previa a la 1.0 y nunca se publicó; en la edición `2026` se rechaza con
una indicación para migrar.

Los ejemplos se migraron: `isolated_patch.sb` e `isolated_issue_fix.sb` declaran
ahora una capacidad `vcs` con worktree.

## 8. Compatibilidad

- No hay palabras clave globales nuevas, así que los identificadores existentes
  siguen funcionando.
- Las declaraciones nuevas y el valor nuevo de propiedad solo añaden.
- `createRuntime` conserva su firma y gana un cuarto argumento opcional.
- Los programas sin capacidades se comportan igual que antes.
- Los nombres desconocidos y las propiedades no válidas fallan al leer o
  validar. Un proveedor no registrado en el runtime falla con
  `CAPABILITY_ERROR`; una instancia que falta, con `CAPABILITY_MISSING`.
- Los tipos de capacidad y sus requisitos se comparten mediante
  `@sam-lang/spec`.

La congelación por edición y la obsolescencia de las capacidades están en
[`COMPATIBILITY.md`](./COMPATIBILITY.md) §2.1 y §3.

## 9. Trabajo previsto

Hoy no está implementado:

- Adaptadores `sandbox` (`local`, `docker`, `qemu`) y un registro genérico de
  capacidades u orden por requisitos.
- Más proveedores `vcs` (`svn`, `hg`) y de forja (`gitlab`, `gitea`).
- Más operaciones de forja: revisiones, comentarios, lectura de issues, estado
  de CI.
- Ganchos genéricos de ciclo de vida; hoy el runtime trata `vcs` y `forge`
  directamente.

## Topes de tokens y relevos

Cualquier agente puede tener su propio límite y decir qué pasa cuando se agota:

```sam
agent Writer { runner: claude, workspace: ".", token_limit: 40000, fallback: Backup }
agent Backup { runner: antigravity, workspace: ".", token_limit: 20000 }
```

- `token_limit`: tokens (de todo tipo) que el agente puede usar en una
  ejecución.
- `fallback`: el agente que atiende sus llamadas a partir de entonces. Hace el
  mismo trabajo: misma entrada y esquema, y el `system_prompt` del original salvo
  que declare el suyo.
- `on_token_limit`: `"stop"` (por defecto) rechaza la llamada; `"warn"` la hace
  igualmente y lo avisa cada vez. Cuando se agota una cadena de relevos, manda lo
  que diga el último agente. Un agente con `fallback` no puede usar además
  `"warn"`.

El flujo ve una llamada rechazada como cualquier fallo (`ok: false`,
`TOKEN_LIMIT_REACHED`) y puede decidir qué hacer.

Se comprueba al compilar: el relevo existe, tiene su propio `token_limit`, la
cadena termina y no recibe más libertad que el agente al que sustituye
(escritura y rutas, herramientas, espacio de trabajo, capacidades). `opencode`
solo puede sustituir a `opencode`, y un agente HTTP solo a otro HTTP.

El gasto solo se conoce al terminar una llamada, así que la que cruza el límite
acaba. El mismo gasto da siempre la misma decisión. `--token-limit` para toda la
ejecución se comprueba antes.
