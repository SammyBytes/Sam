<!-- source: 911f47e7ff6a367f -->
# Sam (`.sb`)


Sam es un DSL declarativo para orquestar agentes de IA con salidas validadas por esquema. Escribe flujos `.sb` con tipos y ejecútalos directamente con `sam run`, o repártelos como binarios autónomos y portables.

Las guías mantenidas están en [`docs/`](./docs/README.md): arquitectura, compatibilidad, compatibilidad de modelos, despliegue en CI y límites de coste, diagnósticos, capacidades, configuración de GitHub App, contabilidad de uso y seguridad y datos.

---

## Visión general

Sam trata la orquestación de agentes como un problema de lenguaje, no de scripts de shell. Un programa `.sb` describe cuatro cosas de forma explícita:

- **Proveedores**: datos de conexión y capacidades de protocolo de las API HTTP compatibles con OpenAI.
- **Esquemas**: contratos estrictos para los datos que un agente debe devolver.
- **Agentes**: ejecutores apoyados en un runner de línea de comandos local o en un proveedor HTTP, con su prompt, tiempo máximo, límites de tokens y reintentos.
- **Flujos**: procedimientos con tipos, con variables, condiciones, bucles `for` en secuencia, expresiones `for` que reúnen valores con `yield`, retornos anticipados e invocación de agentes segura o insegura.

Las herramientas están hechas con **Bun**, **TypeScript**, **Citty** y **Zod**. Los programas se convierten en un AST con tipos, se emiten como TypeScript temporal, se validan al ejecutar y corren mediante el SDK `@sam-lang/runtime`.

## Tu primer programa

Un programa de Sam combina un contrato, un ejecutor y un procedimiento. Crea `review.sb`:

```sb
schema CodeReview {
  approved: boolean,
  risk_level: string,
  summary: string
}

agent Reviewer {
  runner: opencode,
  model: "opencode/deepseek-v4.1-flash-free",
  workspace: ".",
  system_prompt: "You are a concise code reviewer. Return the requested JSON.",
  timeout: 60
}

flow main(diff: string) {
  let review = use Reviewer<CodeReview>(diff)

  if (!review.ok) {
    return review
  }

  return review.value
}

```

Cada bloque tiene una función:

* **`schema CodeReview`** declara la forma JSON exacta que el agente debe devolver. Sam genera un esquema Zod y valida la respuesta antes de que el flujo pueda usarla.
* **`agent Reviewer`** declara cómo ejecutar el agente: qué runner, qué modelo, qué espacio de trabajo y, opcionalmente, un prompt de sistema y un tiempo máximo.
* **`flow main(diff: string)`** es el punto de entrada. Recibe el diff, llama al agente con `use`, comprueba el `Result` y devuelve el objeto validado.

## Llamar a un proveedor HTTP

Los agentes pueden llamar directamente a una API compatible con OpenAI en lugar de lanzar un programa local. Declara un `provider`, apunta un `agent` a él y deja igual el resto del flujo. Crea `review.sb`:

```sb
provider Groq {
  protocol: "openai-compatible",
  base_url: env("GROQ_BASE_URL"),
  api_key: env("GROQ_API_KEY"),
  strict_schema: true
}

schema CodeReview {
  approved: boolean,
  risk_level: string,
  summary: string
}

agent Reviewer {
  provider: Groq,
  model: env("GROQ_MODEL"),
  system_prompt: "You are a concise code reviewer. Return the requested JSON.",
  temperature: 0.2,
  max_tokens: 1500,
  reasoning_effort: "low",
  timeout: 60,
  retries: 2
}

flow main(diff: string) {
  let review = use Reviewer<CodeReview>(diff)

  if (!review.ok) {
    return review
  }

  return review.value
}

```

Copia la plantilla de entorno, pon tu clave y ejecuta el programa:

```bash
cp .env.example .env
# Edit .env and set GROQ_API_KEY.
sam run review.sb "diff --git a/src/auth.ts b/src/auth.ts"

```

`env("VAR_NAME")` lee de `Bun.env`, y Bun carga solo el `.env` de la carpeta actual. `.env` está ignorado por git; usa [`.env.example`](./.env.example) como plantilla versionada.

## Instalación

### Requisitos

* [Bun](https://bun.sh/) `>= 1.4.2` si compilas desde el código. Los binarios ya compilados son autónomos.
* El CLI `opencode` en tu `PATH` si usas el runner `opencode`. El runner `mock` no necesita nada externo.
* Una clave de API compatible con OpenAI para los agentes con proveedor HTTP. Los servidores locales como Ollama no la piden.

### Instalar un binario (sin clonar)

Descarga el archivo de tu plataforma desde la página de [versiones](https://github.com/SammyBytes/Sam/releases). Los archivos publicados son autónomos: **no** necesitan Bun, Node.js ni `node_modules`.

Los nombres siguen el sistema y la arquitectura, por ejemplo:

| Plataforma | Archivo |
| --- | --- |
| Linux x64 | `sam-linux-x64` |
| Linux arm64 | `sam-linux-arm64` |
| macOS Apple Silicon | `sam-darwin-arm64` |
| macOS Intel | `sam-darwin-x64` |
| Windows x64 | `sam-windows-x64.exe` |

Cambia el nombre de abajo por el que hayas descargado.

#### Linux

```bash
chmod +x sam-linux-x64
mkdir -p ~/.local/bin
mv sam-linux-x64 ~/.local/bin/sam

export PATH="$HOME/.local/bin:$PATH"
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
# For zsh, append the same line to ~/.zshrc instead.

sam --version

```

Para instalarlo para todo el sistema:

```bash
sudo install -m 0755 sam-linux-x64 /usr/local/bin/sam

```

#### macOS

```bash
chmod +x sam-darwin-arm64
xattr -d com.apple.quarantine sam-darwin-arm64 2>/dev/null || true

mkdir -p ~/.local/bin
mv sam-darwin-arm64 ~/.local/bin/sam

echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
export PATH="$HOME/.local/bin:$PATH"

sam --version

```

Usa `sam-darwin-x64` en los Mac con Intel. Si macOS sigue bloqueando el binario, abre **Ajustes del Sistema → Privacidad y seguridad** y permítelo de forma expresa.

#### Windows

Descarga `sam-windows-x64.exe` y ejecuta en PowerShell:

```powershell
Unblock-File .\sam-windows-x64.exe

$binDir = Join-Path $env:USERPROFILE ".local\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null
Move-Item .\sam-windows-x64.exe (Join-Path $binDir "sam.exe")

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($userPath -notlike "*$binDir*") {
    [Environment]::SetEnvironmentVariable("Path", "$userPath;$binDir", "User")
}
$env:Path = "$env:Path;$binDir"

sam --version

```

Abre una terminal nueva después de cambiar el `PATH` de usuario. Windows resuelve `sam.exe` solo, así que el comando es simplemente `sam`.

### Compilar desde el código

Linux y macOS:

```bash
git clone https://github.com/SammyBytes/Sam.git
cd Sam
bun install
bun run build:bin

mkdir -p ~/.local/bin
cp dist/sam ~/.local/bin/sam

sam --version
# 0.15.0

```

Añade `~/.local/bin` a tu `PATH` con los comandos de la sección de Linux o macOS.

Windows PowerShell:

```powershell
git clone https://github.com/SammyBytes/Sam.git
cd Sam
bun install
bun run build:bin

$binDir = Join-Path $env:USERPROFILE ".local\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null
Copy-Item .\dist\sam.exe (Join-Path $binDir "sam.exe")

```

Añade `%USERPROFILE%\.local\bin` al `PATH` de usuario como en la sección de Windows.

El binario generado es autónomo: incluye el CLI, el compilador, el runtime, Zod y Citty, y funciona en Linux, macOS o Windows sin `node_modules`.

## Soporte en el editor

La extensión [`editors/vscode`](./editors/vscode) añade a Visual Studio Code el
soporte del lenguaje Sam: coloreado de sintaxis, diagnósticos de `sam check`,
símbolos del documento, información al pasar el ratón, autocompletado según el
contexto, ir a la definición, buscar referencias, renombrar y **Format
Document** con `sam fmt`. Es un cliente ligero de `sam lsp`, así que el editor y
el CLI comparten el mismo análisis.

Cada [versión en GitHub](https://github.com/SammyBytes/Sam/releases/latest)
incluye un archivo `sam-vscode-<version>.vsix` con la misma versión que el
binario `sam`. Descárgalo e instálalo desde la terminal:

```bash
code --install-extension sam-vscode-0.15.0.vsix
```

O usa **Extensiones → … → Instalar desde VSIX…** en VS Code. Define
`sam.serverPath` cuando el binario no esté en el `PATH`. Para generar el `.vsix`
desde el código, ejecuta `bun run package` en `editors/vscode`. En el
[README de la extensión](./editors/vscode/README.md) están los ajustes, las
funciones y los límites actuales.

## Ejecutar programas

### Ejecución directa

Ejecuta un archivo `.sb` sin un paso de compilación aparte:

```bash
sam run review.sb "diff --git a/src/auth.ts b/src/auth.ts"

```

Los parámetros del flujo son posicionales y se convierten a sus tipos declarados (`string`, `number`, `boolean`). Un flujo con un solo parámetro `string` puede recibir la entrada por stdin:

```bash
git diff | sam run review.sb

```

El flujo imprime JSON para resultados objeto y texto para resultados de texto, y sale con un código de error cuando devuelve un `Result` fallido.

### Elección del flujo de entrada

Sam elige el flujo de entrada de forma determinista:

1. El que indiques con `--flow` / `-f`.
2. Un `flow main()` público.
3. El único flujo público del archivo.
4. Si no, un error de ambigüedad que dice qué hacer.

Los flujos privados los pueden llamar otros flujos del mismo archivo, pero nunca se invocan directamente.

## Referencia del CLI

```text
sam <command> [options]

```

| Comando | Qué hace |
| --- | --- |
| `sam init [dir]` | Crea un proyecto `.sb` mínimo que funciona. |
| `sam run <file> [args]` | Compila y ejecuta un archivo `.sb`. |
| `sam check <file>` | Analiza un archivo `.sb` sin ejecutarlo. |
| `sam fmt <path> [--check]` | Formatea un archivo o carpeta, lo comprueba o formatea stdin. |
| `sam lsp` | Arranca el servidor de lenguaje por stdio para editores. |
| `sam plan <file>` | Imprime el grafo estático de llamadas de un flujo sin ejecutarlo. |
| `sam compile <file> [-o <output>]` | Compila un `.sb` a TypeScript. Sin `-o`, lo imprime. |
| `sam ast <file>` | Imprime el AST como JSON. |
| `sam --version` | Imprime la versión. |
| `sam --help` | Ayuda general o de un comando. |

### `sam init [dir]`

```bash
sam init
sam init my-project
```

Crea `main.sb` y `.env.example` en `dir` (por defecto la carpeta actual),
creando las carpetas que falten. La plantilla usa el runner `mock`, así que
`sam run main.sb "hello"` funciona sin credenciales y ya pasa
`sam check --strict` y `sam fmt --check`.

Nunca sobrescribe: si alguno de los archivos existe, no escribe nada y sale con
`2`. Los fallos de escritura salen con `1`.

### `sam run <file> [args]`

| Opción / argumento | Qué hace |
| --- | --- |
| `<file>` | Ruta del archivo `.sb`. Obligatorio. |
| `[args...]` | Argumentos posicionales del flujo, convertidos a los tipos declarados. |
| `--flow`, `-f` | Elige un flujo público concreto. |
| `--token-limit` | Ningún agente nuevo arranca cuando la ejecución ha usado esos tokens. |
| `--on-token-limit` | Al llegar a `--token-limit`: `stop` (por defecto) o `warn` y seguir. |
| `--report` | Imprime tokens y coste en stderr; stdout queda para el resultado. |
| `--json` | Imprime la ejecución completa como un objeto JSON. |
| `--dry-run` | Anota las llamadas a agentes y comprobaciones previstas sin ejecutarlas. |
| `--dry-run-check` | Resultado sintético de comprobaciones: `pass`, `fail` o `Nombre:resultado` separados por comas. |
| `--dry-run-agent` | Resultado sintético de agentes: `pass`, `fail` o `Nombre:resultado` separados por comas. |
| `--` | Pasa como argumentos valores que empiezan por `-`. |

Si no das argumentos y stdin no es una terminal, un único parámetro `string` se llena desde stdin.

El runtime recoge el uso de cada llamada. Los costes solo se muestran cuando el
runner los informa; si no, el informe dice `cost unknown`.

`--dry-run` compila y evalúa el flujo, pero los agentes devuelven simulaciones
con la forma del esquema, las comprobaciones devuelven
`{ ok: true, exit_code: 0 }` y no arranca ningún proceso, petición, worktree ni
publicación. El plan se imprime en stderr; `--json` añade la lista
`dry_run.requests` y marca el uso como `estimated`.

Las ramas siguen los resultados sintéticos, así que el plan es el camino que se
recorrería con ellos. Por defecto todo pasa; usa `--dry-run-check` y
`--dry-run-agent` para forzar fallos y ver la otra rama:

```bash
# Every check fails, so a repair loop reaches the agent.
sam run repair.sb --dry-run --dry-run-check=fail "fix"

# Only `Tests` fails; every other check passes.
sam run repair.sb --dry-run --dry-run-check=Tests:fail

# Checks fail and the agent's own Result fails, reaching `stop "budget"`.
sam run repair.sb --dry-run --dry-run-check=fail --dry-run-agent=Fixer:fail
```

Las entradas se separan con comas. `pass` o `fail` solos cambian el valor por
defecto de ese tipo; `Nombre:resultado` cambia una declaración concreta. Los
nombres desconocidos y los resultados mal escritos salen con `2`. Estas opciones
requieren `--dry-run`.

`--json` emite `{ result, usage, error?, stop_reason?, dry_run? }`. El `error`
de arriba repite el de un `Result` fallido, `stop_reason` aparece cuando el
flujo devuelve el objeto de un bucle acotado y `dry_run` solo con `--dry-run`.

#### Códigos de salida

`sam run` imprime un `Result` fallido como JSON en stderr y sale con un código
estable. Los scripts deben decidir según el código, no según el mensaje.

| Código | Significado |
| --- | --- |
| `0` | Correcto. |
| `1` | Fallo inesperado o interno. |
| `2` | Uso no válido: archivo ausente, opciones o argumentos incorrectos. |
| `3` | No se pudo leer o generar el `.sb`. |
| `4` | Falló el agente, el runner o el espacio de trabajo. |
| `5` | El runner superó su tiempo máximo. |
| `6` | Falló un proveedor o una API remota. |
| `7` | Una comprobación de modelo, permisos o zona de escritura rechazó la ejecución. |
| `8` | Falló una capacidad, un worktree o una publicación. |
| `9` | El runner informó de presupuesto agotado. |
| `10` | Falló una lectura con `file("...")`. |

`sam compile` y `sam ast` usan la misma correspondencia para `2` y `3`. El
runtime exporta `errorCategory(code)` y el CLI `ExitCode`, para que los
anfitriones no escriban las cadenas a mano.

### `sam check <file>`

```bash
sam check review.sb
sam check review.sb --json
sam check review.sb --strict
sam check review.sb --config ./ci/sam.toml
```

Ejecuta el analizador sin conexión. Nunca llama a un modelo ni usa la red.

- Los diagnósticos van a `stderr`; `--json` emite el `DiagnosticReport` con
  versión en `stdout`.
- `--strict` convierte los avisos en errores.
- Sale con `0` si no queda ningún error y con `3` si queda alguno. Un archivo
  ausente o una configuración no válida salen con `2`.

Reglas iniciales:

| Código | Severidad | Qué encuentra |
| --- | --- | --- |
| `lint/literal-secret` | error | `api_key` escrita como texto literal. |
| `lint/hardcoded-model` | warning | `model` escrito como texto literal. |
| `lint/absurd-timeout` | warning | Un `timeout` de agente de más de una hora. |
| `lint/absurd-max-tokens` | warning | Un `max_tokens` por encima de 200000 o por debajo de 64. |
| `lint/reasoning-budget` | warning | `reasoning_effort: medium`/`high` con `max_tokens` por debajo de 512. |
| `lint/retries-clamped` | warning | `retries` por encima del límite de 5. |
| `lint/unenforced-schema` | warning | Un `use` con esquema cuyo proveedor no tiene `strict_schema: true`. |

#### Configuración

`sam check` busca `sam.toml` empezando en la carpeta del archivo revisado y
subiendo hasta la raíz. Usa `--config` para indicar otro archivo.

```toml
[check.rules]
"lint/hardcoded-model" = "off"
"lint/*"               = "warning"
```

Las severidades admitidas son `off`, `error`, `warning`, `info` y `hint`. Los
códigos pueden ser exactos o un prefijo `lint/*`. Como `[check]` es una tabla,
un mismo `sam.toml` podrá tener más adelante secciones `[fmt]` y `[lsp]`.

Las supresiones en línea usan `@ignore(...)`:

```sb
api_key: "literal" @ignore(lint/literal-secret)

@ignore(lint/hardcoded-model)
model: "gpt-test"
```

Una directiva al final se aplica a su línea; una sola en su línea, a la
siguiente. Sin códigos se ignora, así que `@ignore()` no puede ocultar todas las
reglas.

### `sam fmt <path> [--check]`

```bash
sam fmt review.sb
sam fmt .
sam fmt --check .
sam fmt --stdin < review.sb
```

Formatea `review.sb` en el sitio con sangría de dos espacios y espaciado
canónico. Conserva comentarios, líneas en blanco dentro de bloques y directivas
`@ignore(...)`, y nunca reescribe los escapes de cadenas y plantillas. El estilo
es fijo; aún no hay modos por proyecto.

Una carpeta se recorre en orden y de forma recursiva. Solo se formatean los
`.sb`; se saltan las carpetas ocultas y `node_modules`/`dist`, y no se siguen
los enlaces simbólicos.

- `--check` no escribe y sale con `1` si algún archivo no está formateado.
- `--stdin` lee de stdin y escribe en stdout; no admite ruta.
  `--stdin --check` sale con `1` si stdin no está formateado.
- Código no válido sale con `3`; un fallo interno del formateador con `1`; una
  ruta ausente con `2`.
- Formatear es idempotente, vuelve a leer su propia salida y nunca cambia el
  AST.
- Usa el modo de solo lectura del compilador, así que los errores semánticos no
  impiden formatear; los de sintaxis y las reglas de lectura de declaraciones
  siguen rechazando el archivo.

### `sam plan <file> [--flow <name>] [--json]`

```bash
sam plan repair.sb
sam plan repair.sb --flow Repair --json
```

Imprime el grafo estático de llamadas del flujo de entrada: todo `use` de agente
y todo `check` alcanzables. Incluye las dos ramas de un `if`; el cuerpo de un
`loop` o `for` aparece una vez con su `max_rounds` o iterador. No ejecuta nada,
así que nunca llama a un modelo, corre una comprobación ni toca un worktree.

Los prompts hechos solo de literales se resuelven; los que dependen de
parámetros o resultados aparecen como `<dynamic>` en la salida legible y como
`prompt: null` en JSON. La forma del JSON es `{ flow, agents, checks, steps }`,
donde los recuentos son puntos de llamada, no repeticiones.

Código no válido o flujo de entrada sin resolver sale con `3`; archivo ausente
con `2`.

### `sam compile <file> [-o <output>]`

```bash
sam compile review.sb -o dist/review.ts
sam compile review.sb > dist/review.ts

```

`--out` es la forma larga de `-o`.

### `sam ast <file>`

```bash
sam ast examples/full_pipeline.sb

```

Útil para revisar lo que entiende el parser antes de generar código.

## Referencia del lenguaje

### Comentarios

Los comentarios de línea empiezan con `//` y llegan hasta el final. Pueden ir en
su propia línea o después de una instrucción, y Sam los ignora al leer, así que
no cambian el AST. Un `//` dentro de una cadena o plantilla es texto, no un
comentario.

```sb
// Score an incoming ticket before it enters triage.
flow main(ticket: string) {
  // Ask the classifier for a structured verdict.
  let result = use Classifier<TicketScore>(ticket)

  if (!result.ok) {
    return "unclassified" // keep the ticket in the manual queue
  }

  return result.value
}
```

### Esquemas

Los esquemas definen contratos de objetos validados con Zod. Los tipos de campo
admitidos son `string`, `number`, `boolean`, `T[]` para listas con tipo,
`T[][]` anidadas y enumeraciones escritas como cadenas unidas con `|`. Los
elementos pueden ser primitivos u otro esquema, y el código generado usa
`z.array(...)` y `z.enum(...)` para validar cada valor.

```sb
schema Triage {
  verdict: "code_bug" | "test_wrong" | "spec_ambiguous",
  summary: string
}

schema SecurityAudit {
  has_vulnerabilities: boolean,
  risk_level: string,
  findings_count: number,
  verdicts: Triage[]
}

flow Review(verdict: "pass" | "fail") {
  // ...
}
```

Los valores de una enumeración deben ser únicos y no vacíos. El compilador emite
`z.enum([...])` y una unión de TypeScript, así que
`if (triage.verdict == "code_bug")` se comprueba contra los valores declarados.
Los parámetros de flujo declarados como enumeración solo aceptan uno de sus
valores en la línea de comandos; cualquier otro se rechaza antes de ejecutar.

### Proveedores

Un proveedor describe un endpoint HTTP compatible con OpenAI. Declara la conexión una vez y cítala desde uno o más agentes.

```sb
provider Groq {
  protocol: "openai-compatible",
  base_url: env("GROQ_BASE_URL"),
  api_key: env("GROQ_API_KEY"),
  strict_schema: true
}

```

| Propiedad | Obligatoria | Tipo | Qué es |
| --- | --- | --- | --- |
| `protocol` | Sí | Identificador o cadena | Protocolo. Hoy `openai-compatible`. |
| `base_url` | Sí | Cadena o `env("VAR")` | URL base de la API. Sam añade `/chat/completions`. |
| `api_key` | No | Cadena o `env("VAR")` | Se envía como `Authorization: Bearer <clave>`. Omítela en servidores locales sin autenticación. |
| `strict_schema` | No | Booleano | Activa el `response_format: { type: "json_schema", strict: true }` nativo con esquemas normalizados en vez de meter el JSON Schema en el prompt. Por defecto `false`. |

`base_url` debe apuntar a la raíz de la API, como `https://api.groq.com/openai/v1`, no a `/chat/completions`.

Qué proveedores y modelos están verificados con `strict_schema: true` frente a la alternativa `json_object`, cómo probar un endpoint y un flujo mínimo con Groq están en [`docs/model-compatibility.md`](./docs/model-compatibility.md).

### Agentes

Un agente declara cómo se ejecutan los prompts. Usa exactamente un modo: un `provider` HTTP o un `runner` local. Las propiedades `provider` y `runner` se excluyen.

#### Agentes con proveedor HTTP

```sb
agent Reviewer {
  provider: Groq,
  model: env("GROQ_MODEL"),
  system_prompt: "You are a concise code reviewer.",
  temperature: 0.2,
  max_tokens: 1500,
  reasoning_effort: "low",
  timeout: 60,
  retries: 2
}

```

| Propiedad | Obligatoria | Tipo | Qué es |
| --- | --- | --- | --- |
| `provider` | Sí | Identificador | Nombre de un `provider` declarado. |
| `model` | Sí | Cadena o `env("VAR")` | Modelo que se envía al proveedor. |
| `system_prompt` | No | Cadena o `env("VAR")` | Instrucciones que van antes de cada prompt. |
| `system_prompt_file` | No | Cadena | Archivo `.md` / `.markdown` relativo que se carga como prompt de sistema. No se puede usar junto a `system_prompt`. |
| `temperature` | No | Número | Temperatura de muestreo. |
| `max_tokens` | No | Número | Entero positivo que limita los tokens generados. |
| `reasoning_effort` | No | Identificador o cadena | Indicación de razonamiento para modelos con razonamiento oculto (`low`, `medium` o `high`). Los valores bajos dejan más de `max_tokens` para la respuesta. |
| `timeout` | No | Duración | Tiempo máximo. Escribe `60s` o `500ms`; un número suelto son segundos, con máximo 3600. |
| `retries` | No | Número | Reintentos ante `408`/`429`/`502`/`503`/`504` o fallos de red, con `Retry-After` y espera exponencial. Máximo `5` (6 intentos); los tiempos agotados no se reintentan. Por defecto `0`. |
| `max_input_chars` | No | Número | Límite de longitud del prompt de entrada. Si lo supera, falla con `INPUT_TOO_LARGE` antes de enviar. No cuenta el prompt de sistema. |

Los agentes con proveedor HTTP no usan `workspace` y lo rechazan.

`system_prompt_file` se resuelve respecto al archivo `.sb`, no a la carpeta
actual. Solo admite `.md` o `.markdown`, debe quedar dentro de la carpeta del
código (también tras seguir enlaces), ocupa 256 KiB como máximo y se rechaza si
parece binario, no es UTF-8 válido o contiene caracteres de control o de
inversión de dirección. Se carga al compilar y se incrusta en el TypeScript, así
que `sam ast` no lo lee. Trátalo como norma de confianza del operador: depurarlo
no hace seguras unas instrucciones no confiables.

#### Agentes con runner local

```sb
agent ReleaseSummarizer {
  runner: opencode,
  workspace: env("RELEASE_WORKSPACE"),
  system_prompt: "Summarize the release and return a ReleaseDecision JSON.",
  timeout: 60,
  model: "opencode/deepseek-v4.1-flash-free"
}

```

| Propiedad | Obligatoria | Tipo | Qué es |
| --- | --- | --- | --- |
| `runner` | Sí | Identificador | Estrategia de ejecución: `opencode` o `mock`. |
| `workspace` | Sí | Cadena o `env("VAR")` | Carpeta de trabajo del proceso. |
| `system_prompt` | No | Cadena o `env("VAR")` | Instrucciones que van antes de cada prompt. |
| `model` | No | Cadena o `env("VAR")` | Modelo que se pasa al runner. |
| `timeout` | No | Duración | Tiempo máximo. Escribe `60s` o `500ms`; un número suelto son segundos, con máximo 3600. |
| `max_input_chars` | No | Número | Límite de longitud del prompt de entrada. Si lo supera, falla con `INPUT_TOO_LARGE` antes de lanzar el proceso. |

Los runners locales son comandos de un solo uso (`claude -p`, `opencode run`),
así que Sam no mantiene un proceso abierto entre llamadas. El runtime sí tiene un
`RunnerSupervisor` que:

- sigue cada proceso hijo y mata todo su grupo por tiempo agotado, cancelación o
  salida normal, para que no queden procesos en segundo plano,
- puede limitar los procesos simultáneos por runner y modelo cuando el
  anfitrión define `maxConcurrentPerRunner`; **por defecto no hay límite**,
- libera el proceso en todos los caminos.

`sam run` cierra el runtime al acabar el flujo, lo que mata lo que quede. Quien
integre `@sam-lang/runtime` puede inyectar un supervisor con
`createRunnerSupervisor()` y llamar a `runtime.dispose()` al terminar.

#### Permisos de Claude Code

El runner `claude` deniega escribir en el espacio de trabajo salvo que el agente
lo declare. Por defecto un agente es de solo lectura: el runtime pasa
`--permission-mode plan` cuando el código no fija otro.

```sb
vcs Worktree {
  provider: git,
  mode: worktree
}

agent ClaudeReviewer {
  runner: claude,
  workspace: ".",
  model: "sonnet",
  permission_mode: "acceptEdits",
  max_turns: 4,
  capabilities: [Worktree],
  permissions {
    allowed_models: "sonnet, haiku",
    allow_writes: true,
    allow_paths: "src/**, tests/**",
    auth: "api_key"
  }
}
```

| Permiso | Por defecto | Qué es |
| --- | --- | --- |
| `allowed_models` | sin definir | Lista permitida separada por comas. Un `model` fuera de ella es error de compilación, y el runtime lo vuelve a comprobar tras resolver `env()`. |
| `allow_writes` | `false` | Necesario para que compile `acceptEdits` o `bypassPermissions`. Sin él, usa `permission_mode: "plan"`. |
| `allow_paths` | sin definir | Patrones separados por comas para `Edit`/`Write`. Obligatorio con `allow_writes`. Al terminar el runner, el runtime rechaza cualquier ruta cambiada fuera de la lista o en el conjunto siempre denegado (flujos de CI, `.env`, claves, secretos). |
| `auth` | `session` | `session` usa la sesión local de `claude.ai`. `api_key` espera `ANTHROPIC_API_KEY` y es obligatorio con `bare: true`; úsalo en CI y ejecuciones sin supervisión. |

Los agentes que escriben deben declarar además una capacidad `vcs` con
`mode: worktree`. La lista se comprueba contra el worktree desechable, y una
ejecución que la incumple se descarta en lugar de devolver un resultado parcial.

`permissions` solo es válido en `runner: claude`. Las opciones exclusivas de
Claude (`permission_mode`, `max_turns`, `fallback_model`, `allowed_tools`,
`disallowed_tools`, `max_budget_usd`, `bare`, `permissions`) se rechazan en
agentes con proveedor y en otros runners en vez de ignorarse sin avisar.

#### Capacidades VCS

Un agente local puede declarar un worktree aislado con una capacidad `vcs` de
nivel superior. El lenguaje nombra el tipo; `git` es su proveedor, así que otro
backend no cambiaría la gramática.

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  root: "..",
  base: "main",
  verify: ["bun test", "bun run typecheck"]
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Worktree]
}
```

| Propiedad | Por defecto | Qué es |
| --- | --- | --- |
| `provider` | obligatoria | Backend. Solo está `git`. |
| `mode` | `in-place` | `worktree` ejecuta el agente en una copia aparte. |
| `root` | `os.tmpdir()` | Carpeta de los worktrees. Las rutas relativas parten de la raíz del repositorio; admite `env("VAR")`. |
| `base` | `HEAD` | Commit o rama que se saca en el worktree. |
| `publish` | `none` | `commit` confirma, `push` además sube la rama a `origin`, `pr` además abre un pull request. Requiere `mode: worktree`. |
| `verify` | ninguna | Comandos que el runtime ejecuta en el worktree al terminar el agente. Solo hay éxito si todos salen con `0`. |

`vcs`, `forge` y `sandbox` son declaraciones según el contexto, no palabras
reservadas. `capabilities` es una lista de nombres declarados; como máximo una de
cada tipo por agente, y solo vale para runners locales. Un agente con
`allow_writes: true` debe citar un `vcs` con `mode: worktree`.

Cuando sale bien, el flujo recibe junto al valor del agente datos del worktree
que pone el runtime:

```sb
let res = use Fixer<Patch>(task)

if (!res.ok) {
  return res
}

return res.vcs   // { path, branch }
```

`path` y `branch` nunca vienen del modelo. El worktree se conserva para
revisarlo o publicarlo. `verify` es la barrera del runtime: el agente no puede
declarar una prueba superada que el runtime no haya visto. Si un comando de
verificación falla, el worktree se conserva, no se publica nada y la ejecución
falla con un `CAPABILITY_ERROR` rechazado:

```json
{
  "code": "CAPABILITY_ERROR",
  "outcome": "rejected",
  "command": "bun test",
  "exit_code": 1,
  "output_tail": "...",
  "worktree": { "path": "...", "branch": "sam/agent-Fixer-..." }
}
```

#### Forge y publicación

`publish: pr` requiere una capacidad `forge`. El forge se encarga de la llamada
del pull request, el repositorio y las credenciales; `git push` sigue moviendo
los objetos.

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  base: "main",
  publish: pr,
  verify: ["bun test"]
}

forge Origin {
  provider: github,
  auth: app
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Worktree, Origin]
}
```

| Propiedad | Por defecto | Qué es |
| --- | --- | --- |
| `provider` | obligatoria | Backend. Solo está `github`. |
| `auth` | `auto` | `app` usa `SAM_GITHUB_APP_*`, `token` usa `GH_TOKEN`/`GITHUB_TOKEN`, `auto` usa la app si está configurada y si no el token, `none` no exige token pero no quita el que haya en el entorno. |
| `repository` | de `origin` | `dueño/repositorio` de destino. |

`publish: pr` sin forge falla con `CAPABILITY_MISSING`. El runtime hace commit,
push y abre el pull request; un fallo devuelve `PUBLISH_FAILED` con la fase y
aplica la regla `keep` del worktree (por defecto lo conserva). El agente puede
aportar `commit_message`, `pr_title`, `pr_body` y `summary` en su JSON, pero
nunca la rama ni la URL.

Con `publish: pr` correcto, el flujo recibe además datos del forge que pone el
runtime:

```sb
return res.forge   // { pr_url, number?, draft? }
```

Las credenciales vienen del entorno, nunca del archivo `.sb`:

| Variable | La usa | Significado |
| --- | --- | --- |
| `GH_TOKEN` | `auth: token` / `auto` | Token preferido de GitHub. Se usa para la API de pull requests y la cabecera HTTPS del push. |
| `GITHUB_TOKEN` | `auth: token` / `auto` | Alternativa si falta `GH_TOKEN`. |
| `SAM_GITHUB_APP_ID` | `auth: app` / `auto` | ID de la GitHub App. |
| `SAM_GITHUB_APP_PRIVATE_KEY_FILE` | `auth: app` / `auto` | Ruta a la clave privada. |
| `SAM_GITHUB_APP_PRIVATE_KEY` | `auth: app` / `auto` | Clave privada en línea; `\n` se expande. |
| `SAM_GITHUB_APP_INSTALLATION_ID` | `auth: app` / `auto` | ID de instalación; si falta se descubre desde el repositorio. |
| `SAM_GITHUB_APP_REPOSITORY` | `auth: app` / `auto` | `dueño/repositorio`; si falta se lee de `origin`. |

`auth: auto` usa la GitHub App cuando hay alguna credencial `SAM_GITHUB_APP_*` y
si no `GH_TOKEN`/`GITHUB_TOKEN`. Una app incompleta o rota falla con
`GITHUB_APP_AUTH_FAILED` en vez de recurrir a un token. Sin app ni token, abrir
el pull request falla con `PUBLISH_FAILED`; `auth: app` sin app falla antes de
arrancar el agente con `CAPABILITY_ERROR`. Las credenciales solo se leen cuando
una ejecución abre un pull request con un forge sin `auth` o con `app` o `auto`;
las locales y los forges con `token`/`none` nunca leen `SAM_GITHUB_APP_*`.
`auth: app` inyecta `GH_TOKEN`, las identidades de commit (`GIT_AUTHOR_*`,
`GIT_COMMITTER_*`) y la `http.https://github.com/.extraheader` acotada, así
`git push` se autentica sin meter el token en la URL del remoto. `auth: token`
construye la misma cabecera desde `GH_TOKEN`/`GITHUB_TOKEN`. `auth: none` no
exige token antes de llamar a la API, pero no quita el que exista: si
`GH_TOKEN`/`GITHUB_TOKEN` está definido, el runtime lo envía igualmente.

Las peticiones envían `X-GitHub-Api-Version: 2026-03-10`, la versión actual de
la API REST de GitHub, para que el comportamiento no cambie cuando GitHub cambie
la predeterminada. Ver [`.env.example`](./.env.example) para una plantilla.

### Variables de entorno

`env("VAR_NAME")` se admite en `base_url` y `api_key` de proveedores; en `model`, `workspace`, `system_prompt`, `fallback_model`, `allowed_tools` y `disallowed_tools` de agentes; y en `base`, `root` y `repository` de capacidades. Los valores se resuelven con `Bun.env.VAR_NAME` al ejecutar, con cadena vacía si no existen.

Bun carga solo el `.env` de la carpeta actual. [`.env.example`](./.env.example) recoge las variables habituales para Groq, OpenRouter, OpenAI, Ollama y servidores propios compatibles con OpenAI.

### Flujos

Los flujos son procedimientos asíncronos con tipos. Admiten `let`, `if` / `else`, `return` anticipado, acceso a campos, comparaciones, llamadas a funciones, plantillas de texto e invocación de agentes.

```sb
private flow EvaluateSeverity(findings: number, maxAllowed: number) {
  let exceedsLimit = findings > maxAllowed

  if (exceedsLimit) {
    return "critical"
  }

  return "clean"
}

flow main(targetBranch: string) {
  let audit = use SecurityAuditor<SecurityAudit>(targetBranch)

  if (!audit.ok) {
    return "audit_failed"
  }

  return EvaluateSeverity(audit.value.findings_count, 5)
}

```

La respuesta de un agente puede pasarse directamente a otro. Las plantillas facilitan combinar un campo validado con más contexto:

```sb
flow main(input: string) {
  let draft = use Writer<Draft>(input)

  if (!draft.ok) {
    return draft
  }

  let review = use Reviewer<Review>(`Review this draft: ${draft.value.body}`)

  if (!review.ok) {
    return review
  }

  return review.value
}

```

Las plantillas admiten `${expresión}` con identificadores, acceso a campos y llamadas a flujos. Una plantilla sin interpolación se trata como una cadena normal.

### Comprobaciones del runtime

`check Nombre { run, cwd, timeout }` declara un comando que ejecuta el
**runtime**, no el agente. Invócalo desde un flujo con `check Nombre`; devuelve
`{ ok, exit_code, output_tail }`.

```sb
check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 120s
}

flow main() {
  let run = check Tests

  if (!run.ok) {
    return run.output_tail
  }

  return "passed"
}
```

| Propiedad | Obligatoria | Qué es |
| --- | --- | --- |
| `run` | Sí | Comando, ejecutado con la shell del sistema. |
| `cwd` | Sí | Carpeta de trabajo, relativa al proceso anfitrión o absoluta. |
| `timeout` | Sí | Límite estricto con unidades (`120s`, `500ms`); un número suelto son segundos. |

El agente nunca ejecuta el comando ni puede declarar otro código de salida. Un
tiempo agotado o un fallo al arrancar devuelve `ok: false` y `exit_code: -1`.
`output_tail` conserva los últimos 4.000 caracteres de stdout y stderr juntos,
que es lo que suele necesitar un bucle de reparación.

### Entradas desde archivos

`file("ruta/relativa")` lee un archivo de texto UTF-8 del espacio de trabajo y
devuelve su contenido. El espacio de trabajo es la carpeta del `.sb`, fijada al
compilar, así que la lectura no depende de la carpeta actual del proceso.

```sb
flow main() {
  let spec = file("spec.md")
  let review = use Reviewer<Review>(`Review this against the spec:\n${spec}`)

  if (!review.ok) {
    return review
  }

  return review.value
}
```

Las rutas deben ser relativas y resolverse dentro del espacio de trabajo,
enlaces incluidos. Las absolutas, los escapes con `..`, los archivos ausentes,
las carpetas y los archivos de más de 1 MiB fallan con `FileReadError`;
`sam run` informa `FILE_READ_ERROR` y sale con un código de error. Se quita el
BOM UTF-8 inicial.

### Bucles acotados

`loop with { max_rounds: N } { ... }` repite un cuerpo como máximo `N` veces y
devuelve `{ value, rounds, stop_reason }`. Úsalo en ciclos de escribir, probar y
corregir: el tope es obligatorio, así que un flujo no puede repetirse sin fin.

```sb
check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 120s
}

flow main(task: string) {
  let repair = loop with { max_rounds: 3 } {
    let run = check Tests

    if (run.ok) {
      stop "passed", run
    }

    let fix = use Fixer<Fix>(`Fix these failures:\n${run.output_tail}`)

    if (!fix.ok) {
      stop "budget"
    }
  }

  return repair
}
```

`stop "<motivo>"` termina el bucle al momento; `stop "<motivo>", <valor>` además
guarda un valor en `repair.value`. Si el cuerpo completa todas las rondas sin
`stop`, devuelve `stop_reason: "max_rounds"`. `passed`, `max_rounds` y `budget`
son los motivos habituales; `stop` admite cualquier cadena porque el flujo
decide qué significa cada resultado.

| Campo | Qué es |
| --- | --- |
| `value` | Valor pasado a `stop`; `undefined` si se alcanza el tope. |
| `rounds` | Rondas empezadas, entre `1` y `max_rounds`. |
| `stop_reason` | Motivo de `stop`, o `"max_rounds"`. |

`max_rounds` debe ser un entero positivo; puede ser una expresión, y el runtime
rechaza un valor menor que `1`. Un `return` dentro sale de todo el flujo.
`break` es solo para `for`; dentro de un bucle acotado usa `stop`. `continue`
salta el resto de la ronda.

### Trocear y recorrer

`chunk(text, maxChars)` parte una cadena larga en una lista ordenada de trozos, prefiriendo cortar por espacios y cortando en seco solo cuando una palabra supera el límite. Es una función síncrona del runtime, así que el compilador la importa sola y no le pone `await`.

`for <elemento> in <iterable>` recorre en secuencia una lista o cualquier iterable. Usa `break` para parar y `continue` para saltar a la siguiente. Ambas solo valen dentro de un bucle, y la variable existe solo en su cuerpo.

```sb
schema Finding {
  severity: string,
  summary: string
}

agent ChunkAuditor {
  runner: mock,
  workspace: ".",
  max_input_chars: 8000
}

flow main(doc: string) {
  for part in chunk(doc, 2000) {
    let finding = use ChunkAuditor<Finding>(part)

    if (!finding.ok) {
      continue
    }

    if (finding.value.severity == "critical") {
      return finding
    }

    if (finding.value.severity == "low") {
      continue
    }
  }

  return "no critical findings"
}
```

El iterable también puede ser una variable que ya tenga una lista:

```sb
flow ReviewAll(chunks: string[]) {
  for part in chunks {
    let finding = use ChunkAuditor<Finding>(part)

    if (!finding.ok) {
      break
    }
  }

  return "done"
}
```

#### Expresiones `for` y `yield`

Asignar un `for` a un `let` lo convierte en una expresión. El bucle sigue en secuencia y cada `yield` añade un valor a una lista nueva. `continue` descarta elementos, `break` para pero conserva lo reunido y `return` aborta todo el flujo.

```sb
schema ChunkSummary {
  summary: string
}

agent ChunkSummarizer {
  runner: mock,
  workspace: "."
}

flow Summarize(doc: string) {
  let summaries = for part in chunk(doc, 2000) {
    let result = use ChunkSummarizer<ChunkSummary>(part)

    if (!result.ok) {
      return result
    }

    yield result.value
  }

  return summaries
}
```

`summaries` es una lista nueva con un `ChunkSummary` validado por cada trozo, en el orden de entrada. Una expresión `for` debe tener al menos un `yield`, y `yield` solo vale dentro de ella.

### Invocar agentes

| Sintaxis | Resultado |
| --- | --- |
| `use Agent<Schema>(prompt)` | `Result<Schema, AgentError>` tras leer el JSON y validarlo con Zod. |
| `use unsafe Agent(prompt)` | `Result<string, AgentError>` con la salida tal cual. |

Las dos formas ofrecen `ok`, `value` y `error`, así que el flujo puede decidir con `if (!result.ok)`.

## Cómo se ejecuta

`sam run` hace estos pasos:

1. Lee el `.sb` y construye un AST con tipos.
2. Elige el flujo de entrada y convierte los argumentos.
3. Emite TypeScript con `useGlobalRuntime: true`.
4. Escribe la salida en `os.tmpdir()/sam-run-<uuid>.ts`.
5. Mete `z` y `createRuntime` en `globalThis`.
6. Importa el módulo e invoca el flujo de entrada. Cada llamada a un agente lanza un runner local o envía una petición HTTP al proveedor.
7. Borra el archivo temporal en un bloque `finally`.

Como el archivo generado vive fuera del proyecto, no depende de `node_modules` ni de la carpeta actual. El binario aporta las dependencias.

El archivo temporal se borra siempre, también cuando el flujo devuelve un `Result` fallido o lanza.

## Paquetes

| Paquete | De qué se encarga |
| --- | --- |
| [`@sam-lang/spec`](./packages/spec) | Contratos puros comunes al compilador y al runtime: runners, protocolos, modos de permiso. |
| [`@sam-lang/diagnostics`](./packages/diagnostics) | Contrato de diagnósticos, formato, supresiones e informe JSON con versión. |
| [`@sam-lang/analysis`](./packages/analysis) | Análisis sin conexión: configuración del proyecto, reglas y supresiones para `sam check` y editores. |
| [`@sam-lang/formatter`](./packages/formatter) | `sam fmt` determinista que conserva comentarios y directivas. |
| [`@sam-lang/lsp`](./packages/lsp) | Servidor de lenguaje privado, expuesto como `sam lsp`. |
| [`@sam-lang/cli`](./packages/cli) | Los comandos: `init`, `run`, `check`, `fmt`, `lsp`, `plan`, `compile` y `ast`. |
| [`@sam-lang/compiler`](./packages/compiler) | Lexer, parser, AST, generación, elección de entrada y conversión de argumentos. |
| [`@sam-lang/runtime`](./packages/runtime) | `createRuntime`, estrategias de runners y proveedores, ejecución, reintentos, tiempos y valores `Result`. |

El compilador es la implementación de referencia en TypeScript. Que Sam se compile a sí mismo sigue previsto para después de `1.0.0`.

El versionado, las superficies públicas estables, la congelación de ediciones y
las reglas de obsolescencia y actualización están en
[`docs/COMPATIBILITY.md`](./docs/COMPATIBILITY.md).

## Organización del repositorio

```text
.
├── packages/
│   ├── analysis/     # @sam-lang/analysis — shared offline analysis
│   ├── cli/          # @sam-lang/cli — Citty commands
│   ├── compiler/     # @sam-lang/compiler — lexer, parser, codegen
│   ├── diagnostics/  # @sam-lang/diagnostics — shared diagnostic contract
│   ├── formatter/    # @sam-lang/formatter — canonical .sb formatting
│   ├── lsp/          # @sam-lang/lsp — language server (sam lsp)
│   ├── runtime/      # @sam-lang/runtime — execution SDK
│   └── spec/         # @sam-lang/spec — shared pure contracts
├── editors/
│   └── vscode/       # Thin VS Code client and TextMate grammar
├── ci/
│   └── sam/          # Sam flows that automate this repository
├── examples/         # Sample .sb programs
├── .env.example      # Tracked template for provider credentials
├── .github/
│   └── workflows/
│       ├── ci.yml         # Linux/macOS/Windows tests, binary and flow checks
│       ├── pr-review.yml  # Advisory Sam review for pull requests
│       └── release.yml    # Tag-driven cross-platform binary releases
├── package.json      # Bun workspace root
└── bun.lock

```

## Desarrollo

```bash
bun install

bun test              # Unit and integration tests
bun run build         # Build all workspace packages
bun run build:bin     # Compile the standalone binary to dist/sam (or dist/sam.exe)

```

Las pruebas cubren el compilador, la generación de código, la elección de entrada, la conversión de argumentos, la ejecución directa, los códigos de salida, la resistencia del proveedor HTTP y la limpieza de archivos temporales.

### Ediciones y su guardián

Un programa puede empezar con `edition "2026"`. Si se omite, el parser usa `edition "2026"`, así que los programas existentes siguen compilando igual. Solo se aceptan las ediciones de `SUPPORTED_EDITIONS`; cualquier otra falla mostrando la lista.

Las ediciones son la frontera de compatibilidad, como en Rust: una palabra puede pasar a ser reservada en una edición nueva mientras los programas de una anterior siguen leyéndose. Como `edition "2026"` es anterior a la 1.0 y no tiene usuarios externos, la sintaxis nueva se añade directamente a 2026 en vez de crear una edición por cada palabra clave. `check` está reservada en 2026; después de la 1.0, una palabra reservada nueva deberá llegar en una edición nueva y las anteriores deberán seguir aceptándola como identificador.

La congelación y las reglas de actualización forman parte de
[`docs/COMPATIBILITY.md`](./docs/COMPATIBILITY.md) §2.1 y §3.

Los ejemplos congelados de compatibilidad están en [`tests/editions/2026/`](./tests/editions/2026). `basic-agent.sb` usa la edición por defecto y `explicit-edition.sb` declara `edition "2026"` y ejercita varios agentes, `strict_schema: true`, plantillas y `!res.ok`. `packages/compiler/src/editionFixtures.test.ts` los lee y compila en las pruebas normales, y [`.github/workflows/edition-guard.yml`](./.github/workflows/edition-guard.yml) repite esa validación en los pull requests que tocan el compilador, los ejemplos o el propio flujo.

[`ci/sam/edition-guard.sb`](./ci/sam/edition-guard.sb) es el flujo de Sam que revisa los cambios del compilador en busca de roturas de edición. En pull requests con el secreto `GROQ_API_KEY` envía un diff recortado a `LanguageArchitect`, publica `risk_level`, `summary` y `recommendation` en un único comentario marcado y hace fallar la comprobación cuando `affects_edition_2026` es `true`. Los forks y repositorios sin el secreto siguen ejecutando la validación determinista; solo se omite la revisión consultiva.

### Automatización propia

Sam ejecuta la automatización de su propio repositorio desde [`ci/sam/`](./ci/sam). El trabajo determinista de CI compila todos los flujos de esa carpeta, así que un fallo del compilador que rompa la automatización hace fallar las pruebas.

[`ci/sam/pr-review.sb`](./ci/sam/pr-review.sb) es un revisor consultivo de pull requests. Usa `strict_schema: true`, `max_tokens: 1200`, `reasoning_effort: "low"` y `retries: 3` contra Groq para devolver un `ChunkFinding` validado por cada trozo del diff (`verdict`, `risk`, `finding`, `suggested_test`). [`pr-review.yml`](./.github/workflows/pr-review.yml) pasa la descripción del PR y un diff recortado por variables de entorno, valida y presenta el JSON con pequeños scripts de Bun y crea o actualiza un único comentario marcado con `gh api`.

El flujo lee `GROQ_API_KEY` de los secretos y usa `openai/gpt-oss-20b` con `temperature: 0`. En borradores, forks y repositorios sin el secreto, la revisión se omite con un aviso. Es consultiva: nunca aprueba, fusiona ni bloquea. `ci.yml` sigue siendo la comprobación obligatoria.

Para instalar Sam en CI, manejar secretos y entradas no confiables, medir el uso y conocer los límites de tokens y coste que existen (y los que no), ver [`docs/ci-deployment.md`](./docs/ci-deployment.md). [`examples/groq_review.sb`](./examples/groq_review.sb) es el arranque rápido mínimo con Groq.

El diff se trata como dato no confiable. Los datos del pull request pasan a la shell por variables de entorno, el diff se limita a 20.000 bytes para no superar el límite de tokens por minuto del proveedor y el flujo solo se ejecuta en `pull_request` con permisos `contents: read` y `pull-requests: write`. El runtime de Sam maneja solo los límites de ritmo y fallos pasajeros con `Retry-After` y espera exponencial; si aun así la revisión no puede ejecutarse, el trabajo avisa y deja el mando a las comprobaciones deterministas.

Subir una etiqueta `v*` lanza la publicación, que compila los binarios de Linux, macOS y Windows, empaqueta la extensión de VS Code y lo adjunta todo a la versión en GitHub. Cada versión incluye además:

* `SHA256SUMS`: sumas de comprobación de cada binario, el `.vsix` y el SBOM.
* `SHA256SUMS.sigstore.json`: firma sin claves de [Sigstore](https://www.sigstore.dev/) sobre `SHA256SUMS`. La identidad que firma es la ejecución de `release.yml` (OIDC de GitHub); no hay clave de larga duración. El flujo verifica la firma antes de publicar.
* `sbom.spdx.json`: un SBOM SPDX del repositorio.
* Una atestación de procedencia de GitHub para los archivos de `SHA256SUMS`.

Para verificar una descarga, baja el archivo junto con `SHA256SUMS` y `SHA256SUMS.sigstore.json`, y después:

```bash
# 1. Signature: SHA256SUMS was produced by Sam's release workflow for a tag
#    (requires cosign: https://docs.sigstore.dev/cosign/system_config/installation/)
cosign verify-blob \
  --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github\.com/SammyBytes/Sam/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  SHA256SUMS

# 2. Integrity: your download matches the signed checksums
sha256sum --ignore-missing -c SHA256SUMS

# 3. Build provenance, an independent check (requires the GitHub CLI)
gh attestation verify sam-linux-x64 --repo SammyBytes/Sam
```

El paso 1 demuestra quién produjo la lista, el paso 2 liga tu archivo a ella y el paso 3 deja constancia de cómo se compiló. Juntos no demuestran que el código esté libre de defectos, y confían en GitHub Actions, Sigstore y los permisos del repositorio de quien lo mantiene. Fija la etiqueta que verificaste y no dependas de `latest`.

## Hoja de ruta

* **v0.4.0, ejecución directa** *(hecho)*: `sam run` con argumentos y stdin, elección del flujo de entrada, binarios para Linux, macOS y Windows, publicación por etiquetas y limpieza garantizada de temporales.
* **v0.5.0, proveedores** *(hecho)*: declaraciones `provider`, ejecución HTTP compatible con OpenAI, `env()`, salidas estructuradas con `strict_schema`, `retries` con `Retry-After`, `max_tokens`, `reasoning_effort` y compatibilidad total con `opencode` y `mock`.
* **v0.6.0, troceado e iteración** *(hecho)*: protecciones `max_input`, `chunk(text, maxChars)` en el runtime y bucles `for` con `break`, `continue` y validación de alcance.
* **v0.7.0, colecciones inmutables y concurrencia acotada** *(hecho)*: expresiones `for` con `yield` y concurrencia con `with { parallel: N, ordered: boolean }`, con cancelación a proveedores y runners, recogida ordenada o no y grupos anidados. Los bloques `parallel { ... }` quedan pendientes de revisión.
* **v0.8.0, estabilización y capacidades** *(hecho)*: permisos explícitos y unidades de duración; esquemas con listas y enumeraciones; declaraciones `check`; `loop` acotado con `stop`; lectura con `file()`; capacidades `vcs` y `forge` con worktrees, verificación y publicación; uso de tokens y coste por ejecución; limpieza con `RunnerSupervisor`; y códigos de salida estables. `isolate` se sustituyó por worktrees `vcs`.
* **Endurecimiento del runner Claude Code** *(hecho en v0.8.0)*: unidades de tiempo explícitas, bloques `permissions`, validación de la zona de escritura y limpieza del árbol de procesos. Una medición pequeña halló unos 0,08 $ de coste fijo por cada `claude -p` separado; juntar seis revisiones en una llamada costó cerca de una quinta parte que seis llamadas.
* **v0.9.0, herramientas y diagnósticos** *(hecho)*: contrato `@sam-lang/diagnostics`; `sam check` sin conexión con `--json` y `--strict`; reglas del proyecto y supresiones; `sam fmt` con `--check`, carpetas y `--stdin`; `sam run --dry-run`; salida `--json` completa; `sam plan` y `sam init`.
* **v0.10.0, soporte de editor** *(hecho)*: servidor LSP con diagnósticos, símbolos, información y formato; gramática TextMate; y cliente ligero de VS Code. El soporte de Zed llega en un parche posterior.
* **v0.11.0, autocompletado** *(hecho)*: autocompletado según el contexto en `sam lsp` para declaraciones, propiedades, valores, capacidades, agentes, comprobaciones y tipos.
* **v0.12.0, modelo semántico y navegación** *(hecho)*: modelo semántico determinista en `@sam-lang/compiler`; el LSP lo usa para información de referencias, ir a la definición, buscar referencias, renombrar y autocompletar.
* **v0.13.0, endurecimiento y versiones verificables** *(hecho)*: formateador, LSP y `@sam-lang/spec` más sólidos; política publicada de compatibilidad (obligatoria desde la 1.0); documentos de arquitectura y seguridad al día; tabla de compatibilidad de modelos y guía de coste en CI; `.vsix`; y versiones firmadas con Sigstore, con SBOM y procedencia.
* **v0.14.0, Antigravity y topes de tokens** *(hecho)*: runner `antigravity`; topes de tokens por agente y por ejecución, con agentes de relevo; y cambios de archivos sin git, sobre una copia de la carpeta.
* **v0.15.0, herramientas, límites y registros** *(hecho)*: herramientas MCP desde un flujo o un agente `claude`; llamadas `api`, aprobación humana y datos `sensitive`; `sam serve`; registro de auditoría; y comandos y web negados a los agentes salvo permiso.
* **v1.0.0, estable** *(previsto, sin fecha)*: solo cuando se cumplan los criterios de [`docs/COMPATIBILITY.md`](./docs/COMPATIBILITY.md#7-criterios-para-publicar-100), como más de un modelo verificado y una decisión sobre `sandbox`. Hasta entonces Sam sigue en `0.x` y puede cambiar entre versiones menores.

Sam Studio, un compilador escrito en Sam, el runtime web y el arnés de agentes integrado son trabajo posterior a la 1.0: primero se estabilizan las herramientas en TypeScript.

El analizador va a propósito en el compilador y sin conexión: nunca llama a un modelo. Sus reglas cubren `strict_schema`, claves literales, modelos fijos, tiempos y presupuestos absurdos, razonamiento (`reasoning_effort` con `max_tokens`) y `retries` por encima de 5. Sam no inyecta valores propios de un proveedor en tus flujos; el analizador señala los sospechosos.

Hay previstos dos documentos técnicos separados. El del repositorio vive junto al código y se versiona con él. Una edición posterior para la web lo ampliará con la historia del proyecto, para que evolucione a su ritmo.

Las primeras versiones trajeron el lexer, la lectura de esquemas y la generación Zod (`v0.1.x`), los agentes y la separación del runtime (`v0.2.0`), los flujos y el SDK (`v0.3.0`) y el troceado con iteración (`v0.6.0`).

## Licencia

Distribuido con licencia doble. Elige una:

* [MIT](./LICENSE-MIT)
* [Apache License 2.0](./LICENSE-APACHE)
