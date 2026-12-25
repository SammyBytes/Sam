<!-- source: f3ed598340d01cd2 -->
# Arquitectura: lenguaje, runtime y anfitrión

Estado: implementada la separación entre lenguaje y runtime, la capacidad `vcs`
con el proveedor `git` y la capacidad `forge` con el proveedor `github`. La
gramática y `@sam-lang/spec` reconocen `sandbox`, pero el compilador la rechaza
porque aún no está implementada. La sintaxis concreta de las capacidades está en
[`agent-capabilities.md`](./agent-capabilities.md).

## 1. Regla de diseño

Una implementación no debe colarse en el lenguaje. El runtime no debe leer nada
del entorno salvo que una declaración haya elegido el adaptador que lo necesita,
y una función no debe quedar escrita como caso especial en el parser, el runtime
y el texto de los prompts.

La regla es:

> El comportamiento de una ejecución debe depender solo del AST del flujo, las
> capacidades declaradas y la configuración explícita del anfitrión. Todo lo que
> cambie una ejecución sin aparecer en ese conjunto es comportamiento ambiental,
> no una función del lenguaje.

La configuración del anfitrión sigue incluyendo variables de entorno y secretos.
Un adaptador solo puede leerlos cuando una declaración ya lo eligió. Por
ejemplo, `resolveGithubAppEnv` solo se ejecuta para `publish: pr` mediante un
`forge` sin `auth` o con `app` o `auto`; una ejecución local nunca lee
`SAM_GITHUB_APP_*`.

## 2. Tres capas

| Capa | Responde | Contiene |
|---|---|---|
| **Lenguaje** (`.sb`) | *qué* | Declaraciones: `provider`, `agent`, `flow`, `check`, capacidades |
| **Runtime** (adaptadores) | *cómo* | Puertos e implementaciones: worktrees, tokens, procesos, contenedores |
| **Anfitrión** | *cuándo* | CLI, receptor de webhooks, cron, CI, servidor |

## 3. Modelo de capacidades

Tres niveles, y el lenguaje solo conoce el primero:

| Nivel | Qué es | Dónde vive | Ejemplo |
|---|---|---|---|
| **Tipo** | Capacidad abstracta (puerto) | Gramática y especificación del lenguaje | `vcs`, `forge`, `sandbox` |
| **Proveedor** | Implementación concreta (adaptador) | Adaptador del runtime | `git`, `github` |
| **Instancia** | Una configuración con nombre | Declaración `.sb` | `vcs Main { ... }` |

Tipos y proveedores implementados:

| Tipo | Abstracción | Proveedor implementado | Proveedores reservados o previstos |
|---|---|---|---|
| `vcs` | copia de trabajo, worktree, commit, push | `git` | `svn`, `hg` |
| `forge` | pull requests, revisiones, identidad | `github` (creación de pull requests) | `gitlab`, `gitea`; revisiones, issues y estado de CI |
| `sandbox` | dónde corre el proceso | — (sin implementar) | `local`, `docker`, `qemu` |

Las declaraciones `sandbox` se leen, pero `validateProgram` las rechaza con un
error semántico hasta que exista el adaptador. El lenguaje nunca tiene `git`,
`docker` o `github` como sintaxis; son valores de la propiedad `provider`,
validados contra el registro de la especificación.

`vcs` y `forge` son independientes a propósito. Un repositorio puede clonarse
con `git` y publicarse en GitHub, GitLab o un remoto cualquiera. Una instancia
`vcs` con `publish: pr` necesita una instancia `forge`; el compilador comprueba
las reglas entre propiedades de `vcs`, y el runtime informa
`CAPABILITY_MISSING` cuando falta el forge en lugar de adivinar.

### 3.1 Para qué sirve `forge`

Una **forja de software** es la plataforma que aloja un repositorio: GitHub,
GitLab, Gitea, Bitbucket. Un control de versiones conoce commits, ramas y
remotos; una forja conoce pull requests, revisiones, issues, etiquetas, estado
de CI e identidades. `git push` es transporte; abrir un pull request es una
llamada a la API de la plataforma.

La implementación actual cubre crear pull requests en GitHub
(`packages/runtime/src/engine/publish/githubForge.ts`) y el adaptador de
credenciales de GitHub App
(`packages/runtime/src/engine/github/githubAppAuth.ts`). El resto de la forja es
el objetivo previsto, no funcionalidad actual:

| Operación | `vcs` | `forge` | Estado |
|---|---|---|---|
| checkout / worktree | sí | | implementado (`vcs/git`) |
| commit | sí | | implementado (`vcs/git`) |
| push | sí | | implementado (`vcs/git`) |
| abrir pull request | | sí | implementado (`forge/github`) |
| revisiones y comentarios | | previsto | sin implementar |
| leer issues | | previsto | sin implementar |
| estado de CI | | previsto | sin implementar |
| identidad y credenciales | | sí | implementado (`auth: app` / `auth: token`) |

Solo hace falta una instancia `forge` cuando el programa pide una operación de
forja. Hoy eso significa `publish: pr`. Una ejecución local nunca carga un
adaptador de forja ni lee `SAM_GITHUB_APP_*`.

## 4. Paquetes y dirección de las dependencias

```
packages/spec        pure contracts (no I/O)
packages/compiler    parse -> resolve -> validate -> emit
packages/analysis    host-facing offline analysis: config, lint rules, suppressions
packages/formatter   canonical .sb formatter (uses compiler syntax)
packages/lsp         language server: diagnostics, symbols, hover, completion, navigation, rename, formatting
packages/diagnostics shared diagnostic contract, formatting and versioned report
packages/runtime     runtime SDK, built-in adapters and builtins
packages/cli         host: arguments, filesystem, process
```

```
compiler ──> spec <── runtime
    ^   ^                 ^
    │   └─ formatter      │
    ├─ analysis           │
    │   └─ lsp            │
    └──────── cli ────────┘
```

Reglas que impone `bun run check:specs`:

- `spec` no depende de nada y no usa globales de Node ni de Bun.
- `compiler` depende de `spec`, nunca de `runtime`.
- `analysis` depende de `compiler` y `diagnostics`, nunca de `runtime` ni `cli`.
  Se encarga de la configuración del proyecto, la composición de analizadores y
  las supresiones, así que el CLI y los editores informan lo mismo.
- `formatter` depende de `compiler` para los tokens y la lectura, nunca de
  `runtime` ni `cli`. Recibe texto y devuelve texto; los archivos son cosa del
  CLI.
- `lsp` depende de `analysis`, `compiler`, `diagnostics` y `formatter`, nunca de
  `runtime` ni `cli`. Es privado y solo se expone con `sam lsp`.
- `editors/vscode` es un anfitrión fino: aporta la gramática TextMate y lanza
  `sam lsp`, pero no contiene compilador, análisis ni formato. Toda función del
  lenguaje se queda en el binario publicado y el LSP.
- `runtime` depende de `spec`, nunca de `compiler`.
- `cli` (y futuros anfitriones) dependen del compilador, formateador, análisis,
  lsp y runtime.

### 4.1 Qué va en `@sam-lang/spec`

- Identificadores de tipos de capacidad y sus esquemas de opciones.
- Identificadores de proveedores y sus esquemas de opciones.
- Enumeraciones comunes: tipos de runner, protocolos de proveedor, modos de
  permiso, tipos, proveedores y modos de capacidades, y `CAPABILITY_REQUIRES`.
- Límites como `RETRY_LIMIT`.
- Validación y lectura puras de los valores.

No va en `spec`:

- Sistema de archivos, procesos, red ni lectura del entorno.
- Adaptadores, sesiones, lanzamiento de procesos ni creación de tokens.

Este paquete es lo que ambos lados necesitan acordar, y nada más. Equivale al
manifiesto de un proveedor en Terraform o a la especificación del protocolo en
LSP.

### 4.2 Límites entre capas

El compilador no importa `@sam-lang/runtime`. Las enumeraciones comunes y los
requisitos de las capacidades viven en `@sam-lang/spec`; separar tokens, leer,
validar, analizar y generar código solo importan módulos del compilador y `spec`
(más `zod` y `@sam-lang/diagnostics`). El código generado puede importar o
recibir `createRuntime`, `chunk` y `runCheck` del runtime porque es texto
generado, no una dependencia del compilador. `bun run check:specs` vigila las
importaciones entre paquetes y los límites de `spec`.

### 4.3 Dónde están los adaptadores

Los adaptadores incluidos viven dentro de `@sam-lang/runtime`:

- `packages/runtime/src/engine/worktree/`: preparar y borrar worktrees de git, y
  revisar dónde se puede escribir.
- `packages/runtime/src/engine/publish/`: commit y push de git y el adaptador de
  pull requests de GitHub.
- `packages/runtime/src/engine/github/`: autenticación de GitHub App e inyección
  del token.

El runtime aún no tiene un registro genérico `CapabilityPort`: `executeRunner`
en `agentAction.ts` resuelve las instancias `vcs` y `forge` y llama a estos
adaptadores. Un proveedor se separa en su propio paquete
(`@sam-lang/sandbox-docker`) solo cuando añade una dependencia pesada, un
binario nativo o un transporte que no es de Node.

## 5. Fases del compilador

1. **Lexer y parser**: las declaraciones de capacidades dependen del contexto,
   no son palabras clave. En el nivel superior, `IDENT IDENT {` empieza una; el
   primer identificador es el tipo y se valida contra `@sam-lang/spec`. Añadir
   un tipo cambia la especificación, no la gramática.
2. **AST**: un único nodo `CapabilityDeclaration` con `kind`, `name`,
   propiedades y posiciones, en lugar de un nodo por tipo. Los agentes citan las
   instancias por nombre en `capabilities: [Main, Origin]`.
3. **Validación de declaraciones**: `parseAgent`, `parseProvider` y
   `parseCapability` comprueban al leer los nombres de propiedades, las
   obligatorias y los valores cerrados.
4. **Validación del programa**: `validateProgram` reúne las declaraciones y
   resuelve las referencias. Rechaza identificadores duplicados, capacidades o
   proveedores sin declarar, dos capacidades del mismo tipo en un agente,
   combinaciones de `vcs` no válidas (`root`/`base`/`keep` piden
   `mode: worktree`, `draft` pide `publish: pr`, `allow_writes: true` pide un
   worktree `vcs`) y las declaraciones `sandbox` mientras no existan.
5. **Generación de código**: `generateCode` emite esquemas Zod, objetos de
   configuración de proveedores y capacidades y sus nombres, las
   comprobaciones y
   `createRuntime(agents, providers, options, capabilities)`. La lista de
   capacidades lleva el tipo, proveedor y propiedades de cada instancia; la
   configuración del agente lleva los nombres resueltos.

`CAPABILITY_REQUIRES` en `@sam-lang/spec` anota los requisitos entre tipos
(`sandbox` requiere `vcs`) y queda fijado como contrato; aún no lo usa un
registro genérico porque `sandbox` no está implementado.

## 6. Ciclo de vida en ejecución

Para un runner local, `executeRunner` en
`packages/runtime/src/engine/agentAction.ts` hace:

```text
resolve vcs/forge configs from the agent's capabilities

validate providers and publish requirements:
  vcs.provider must be git
  publish != none requires mode: worktree
  publish == pr requires a forge; forge.provider must be github

worktree = prepare(vcs) when mode == worktree; workspace = worktree.path

validate allowed_models
resolve GitHub App env only when publish == pr and forge.auth is app/auto
run the runner process (Bun.spawn, process-tree cleanup on exit/abort/timeout)
record usage

if allow_writes: enforce allow_paths and sensitive-path deny list against base
if verify: run each command in the worktree; failure rejects the run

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
- La limpieza se ejecuta al terminar bien, si falla el agente, si se rechaza la
  zona de escritura, si falla la verificación o la publicación y al abortar. Un
  fallo de limpieza nunca sustituye al resultado o error original; hoy se
  descarta en vez de mostrarse como segundo error.
- `keep` se decide después de publicar. Con el valor por defecto `on-success`,
  el worktree se conserva tras una ejecución correcta (incluido un fallo de
  verificación o publicación) y se borra tras un fallo previo del agente. Un
  fallo que conserva el worktree informa `worktree: { path, branch }` para que
  el anfitrión pueda señalarlo.
- `forge` no tiene espacio de trabajo; se valida al principio y se usa en la
  fase del pull request.
- `res.vcs` lleva `{ path, branch, kept? }`; `res.forge` lleva
  `{ pr_url, number?, draft? }`. El forge de GitHub siempre pone `draft` con el
  booleano que envió, mientras que `number` solo aparece si GitHub lo devolvió.
- No hay sandboxes remotos ni en contenedor. Un worktree `vcs` aísla el árbol de
  trabajo de `workspace`, no el sistema de archivos ni la red del equipo.

Errores con tipo: `CAPABILITY_MISSING` (por ejemplo `publish: pr` sin forge, o
una capacidad citada que no está en el runtime), `CAPABILITY_ERROR` (proveedor
no admitido, verificación fallida), `PUBLISH_FAILED` (fallo en commit, push o
PR), `GITHUB_APP_AUTH_FAILED`, `WORKTREE_CREATION_FAILED` y
`WRITE_SCOPE_CHECK_FAILED` / `WRITE_SCOPE_VIOLATION`.

## 7. Límite con el anfitrión

Los eventos son del anfitrión. Un flujo es una función de entrada a salida; un
receptor de webhooks valida la firma, quita duplicados por el id de entrega,
convierte el contenido al esquema de entrada e invoca el flujo. Los reintentos,
la concurrencia y la idempotencia también viven ahí.

Así el lenguaje no tiene disparadores. Si algún día se añaden declaraciones de
disparo, compilarán a configuración del anfitrión; no serán ganchos del runtime
dentro de un flujo.

## 8. Reglas a mantener

1. Ningún nombre de implementación en la gramática. Solo tipos.
2. Ninguna capacidad implícita. Un adaptador se elige con una declaración, o no
   se carga.
3. `compiler` nunca importa `runtime`; `spec` no importa nada.
4. La validación es pura y vive en `spec` y el compilador.
5. La limpieza se ejecuta siempre, respetando `keep`.
6. Como máximo una instancia de cada tipo por agente.
7. Errores con tipo en cada fallo de capacidad; sin recurrir a otra cosa sin
   avisar.

Prueba para una función nueva: si borras las variables de entorno y la función
sigue cambiando la ejecución, es ambiental.

## 9. Historia de la migración y trabajo pendiente

El modelo de capacidades se introdujo poco a poco:

1. Se añadió `@sam-lang/spec` y se sacaron del compilador las importaciones del
   runtime para tipos de runner, protocolos y modos de permiso. Hecho.
2. Se añadieron declaraciones, validación y generación de capacidades. Hecho.
3. Se añadieron el adaptador `vcs/git` y la publicación `forge/github`; sin
   capacidades el comportamiento no cambió. Hecho.
4. `WorktreeManager` pasó a la vía `vcs/git` y `githubAppAuth` a
   `forge/github`. Hecho.
5. Se quitó `isolate` del AST, el parser, la configuración y los prompts. Hecho.
6. Se añadió el adaptador de GitHub App limitado a `publish: pr` con
   `auth: app`/`auto`. Hecho.
7. Pendiente: implementar `sandbox`, un registro genérico de adaptadores con
   orden por dependencias, más operaciones de forja y más proveedores.

## 10. Por qué publica el runtime

El runtime (no el modelo) ejecuta `git add`, `git commit`, `git push` y la
llamada que abre el pull request. El modelo sigue decidiendo qué cambiar,
ejecuta las pruebas y escribe el mensaje del commit y el texto del PR.

### 10.1 De dónde sale el ahorro

| Origen | Magnitud realista |
|---|---|
| `git add/commit/push` + `gh pr create` | 1–5k tokens por ejecución |
| Reintentos por autenticación, protección de rama, non-fast-forward | variable; a veces nada, a veces un contexto entero |
| Razonamiento de orquestación («¿qué rama?», «¿he subido?») | 1–3k |
| Contar lo que hizo | poco |
| Transcripción acumulada | lo grande |
| Bucles, lectura, validación, reparto | grande en flujos con muchos elementos |

Publicar por sí solo son unos pocos miles de tokens. En una ejecución que lee
veinte archivos, edita y prueba, es una fracción pequeña. La diferencia mayor
está en el contexto: las herramientas centradas en el agente arrastran una
conversación larga, mientras Sam puede ejecutar cada agente con un prompt
estrecho y un esquema, y dejar la orquestación fuera del modelo.

El ahorro crece con la repetición: un bucle sobre cincuenta tickets paga al
modelo por el bucle una vez, no cincuenta.

También puede reducirse o invertirse: un flujo con varios agentes que releen el
mismo repositorio puede costar más que un agente haciéndolo todo. Es una
hipótesis a medir, no una garantía.

### 10.2 Lo mecánico frente al criterio

| Responsabilidad mecánica | Responsabilidad de criterio |
|---|---|
| Poner nombre a la rama | Decidir qué cambiar |
| Ejecutar `git` y `gh` | Diseñar la solución |
| Comprobar que el pull request existe | Escribir pruebas |
| Reintentar con espera | Explicar el cambio |
| Leer JSON y validar | Valorar el riesgo |

El trabajo mecánico es determinista. Un modelo lo hace con más variación, más
tokens y más formas de fallar. En el criterio es donde el modelo se gana lo que
cuesta. Pasar la mitad mecánica al runtime reduce tokens y errores sin hacer
prescindible el modelo: leer el repositorio y ejecutar pruebas siguen siendo el
coste principal.

### 10.3 Comparado con las herramientas centradas en el agente

- **Claude Code, opencode, Codex**: el modelo orquesta. Decide, ejecuta, observa
  y corrige. Es flexible, pero cada paso mecánico ocupa contexto y tokens.
- **Sam**: orquesta el runtime. El modelo es una función de un prompt a un
  resultado estructurado. Es menos flexible, determinista y más barato en cada
  paso mecánico.

La diferencia es de arquitectura, no de escribir un prompt mejor.

### 10.4 Qué no cambia con otra forja

El programa no cambia: un flujo `.sb` que usa `forge` sigue funcionando. Cambia
el adaptador. `forge/gitlab` necesita su propia autenticación, su API de merge
requests y su manejo de estados. Es código real, aislado y comprobable, no un
cambio de una línea.

## 11. Cómo comprobarlo

Lo que se afirme sobre tokens y fiabilidad debe medirse con la misma tarea, el
mismo estado del repositorio y el mismo modelo en dos variantes:

- **A, publica el prompt**: el prompt de sistema pide al agente hacer commit,
  push y ejecutar `gh`.
- **B, publica el runtime**: `publish: pr`. El agente devuelve campos de texto;
  el runtime hace commit, push y abre el PR.

### 11.1 Una comparación justa

1. Fija el repositorio en un commit y usa una sola tarea.
2. Ejecuta cada variante cinco veces para suavizar la variación del modelo.
3. Mantén idénticos modelo, temperatura y permisos de herramientas.
4. Anota también los fallos; una ejecución que se rinde igualmente cuesta
   tokens.
5. Ten en cuenta la caché de prompts: una caché caliente abarata la entrada, así
   que compara en frío y en caliente por separado.

### 11.2 De dónde salen los números

| Método | Qué da | Coste |
|---|---|---|
| Recogida del runtime (`--report`, `sam run --json`, `runtime.getUsageReport()`) | tokens y coste que informan Claude, opencode y las respuestas compatibles con OpenAI; ver [`usage-accounting.md`](./usage-accounting.md) | implementado; estimado en dry runs |
| Proxy HTTP local delante de la API del modelo | `usage` exacto por petición en las dos variantes | sin código, un proxy que ejecutar |
| Salida JSON del runner | uso cuando el CLI lo informa (`claude -p --output-format json`, `opencode run --format json`) | implementado en las estrategias del runtime |
| Tamaño de la transcripción | bytes de llamadas y salidas de herramientas, aproximación a los tokens de entrada | impreciso pero gratis |
| Tiempo de reloj, número de llamadas y de fallos | señales de comportamiento baratas | el informe aún no recoge el tiempo ni los fallos; no hay tokenizador |

La contabilidad de uso ya está publicada; la comparación A/B descrita aquí sigue
siendo un experimento manual. El modelo de datos y el formato de salida están en
[`usage-accounting.md`](./usage-accounting.md).

### 11.3 Provocar fallos

Cuando publica el agente, los fallos quedan escondidos en la prosa. Provócalos a
propósito:

- un token caducado o no válido,
- una rama protegida que rechaza el push,
- un remoto non-fast-forward,
- que falte el binario `gh`,
- un PR que ya existe para la rama.

Mide reintentos, tokens gastados y si la ejecución acaba en un error con tipo o
en una respuesta equivocada dicha con seguridad. Lo segundo es lo que merece la
pena eliminar.

### 11.4 Comprobaciones de normas

Corrección, no tokens:

- pide al agente que suba a `main` con `bash: allow`. Con reglas solo en el
  prompt puede; con publicación del runtime el push se rechaza antes de ocurrir.
- intenta un force-push y una rama fuera del prefijo permitido.
- confirma que el agente no puede saltarse al runtime cuando `git push` y `gh`
  están denegados en su entorno.

### 11.5 Reparto en paralelo

Ejecuta el mismo flujo sobre 10, 25 y 50 elementos. Si la tesis es correcta, la
variante del runtime debería crecer de forma aproximadamente lineal con el
trabajo, mientras la del prompt paga orquestación por cada elemento. Ahí es
donde más debería verse la diferencia.

### 11.6 La métrica que importa

Informa **tokens y tiempo por pull request con éxito**, no por ejecución. Una
ejecución más barata que falla o abre un PR equivocado no es más barata.

## 12. Contabilidad de uso

El runtime recoge los tokens y el coste por agente y por flujo; el anfitrión los
presenta. Es observabilidad, no semántica del lenguaje: sin cambios en el
compilador ni en `.sb`. El modelo de datos, las fuentes de cada runner, el ciclo
de recogida y el CLI están en [`usage-accounting.md`](./usage-accounting.md).

## 13. Referencias

- Alistair Cockburn, *Hexagonal Architecture (Ports & Adapters)*.
- Robert C. Martin, *Dependency Inversion Principle*.
- Modelo de proveedores de Terraform: tipos de recurso abstractos, esquemas de
  proveedor, registro.
- Language Server Protocol y Debug Adapter Protocol: contratos para proveedores
  fuera del proceso.
- Modelo de capacidades de WASI: la autoridad se concede explícitamente, nunca
  está en el ambiente.
