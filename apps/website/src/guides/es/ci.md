<!-- source: d56fd24901afb725 -->
# Despliegue en CI y límites de coste

Esta guía explica cómo ejecutar Sam sin supervisión en CI, cómo manejar secretos
y entradas no confiables, y los límites de coste y tamaño que existen en la
implementación actual. Para las fronteras de confianza y el tratamiento de datos
que hay detrás de estas recomendaciones, consulta
[`SECURITY_AND_DATA.md`](./SECURITY_AND_DATA.md). Para elegir proveedor, modelo
y `strict_schema`, mira [`model-compatibility.md`](./model-compatibility.md).
Para saber cómo se recogen los tokens y el coste, mira
[`usage-accounting.md`](./usage-accounting.md).

## 1. Instalar Sam en CI

### Binario ya compilado

Cada versión publica binarios autónomos para Linux, macOS y Windows (ver la
tabla de instalación en el [README](../README.md#instalación)). No necesitan
Bun, Node.js ni `node_modules` en la máquina. Fija una etiqueta de versión en
lugar de `latest` para que CI no cambie sin que lo sepas:

```bash
VERSION=v0.14.0
ASSET=sam-linux-x64

curl -fsSL -o "$ASSET" \
  "https://github.com/SammyBytes/Sam/releases/download/$VERSION/$ASSET"
curl -fsSL -o SHA256SUMS \
  "https://github.com/SammyBytes/Sam/releases/download/$VERSION/SHA256SUMS"
curl -fsSL -o SHA256SUMS.sigstore.json \
  "https://github.com/SammyBytes/Sam/releases/download/$VERSION/SHA256SUMS.sigstore.json"

cosign verify-blob \
  --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github\.com/SammyBytes/Sam/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
chmod +x "$ASSET"
sudo mv "$ASSET" /usr/local/bin/sam
sam --version
```

`SHA256SUMS` se firma con Sigstore sin claves, así que el paso de `cosign`
necesita [cosign](https://docs.sigstore.dev/cosign/system_config/installation/)
en la máquina. Cada versión publica además una atestación de procedencia de la
compilación y un SBOM; los pasos completos de verificación y lo que demuestra
cada uno están en el [README](../README.md#automatización-propia). El ejemplo
es para una máquina Linux x64; cambia el archivo según tu plataforma. Los
binarios siguen necesitando el CLI de `opencode` o `claude` en el `PATH` si tus
flujos usan esos runners locales. Los flujos que solo usan proveedores no
necesitan ningún runner.

### Compilar desde el código

Si ya tienes el repositorio y quieres probar ese código, usa Bun `1.4.2`, como
hace el CI del repositorio:

```bash
bun install --frozen-lockfile
bun run build:bin
./dist/sam --version
```

`dist/sam` (o `dist/sam.exe` en Windows) es el binario autónomo. Los flujos del
repositorio usan `bun packages/cli/src/cli.ts` para las comprobaciones
deterministas y un binario compilado para la prueba de humo y los trabajos con
IA; cualquiera de los dos vale mientras Bun esté instalado. No ejecutes
`bun run build:bin` en un trabajo que solo necesite el binario publicado.

### Comprobaciones antes de llamar a una IA

Separa la validación determinista de las llamadas que cuestan dinero:

```bash
sam check --strict ai/flow.sb
sam fmt --check ai/flow.sb
sam compile ai/flow.sb > /dev/null
sam plan ai/flow.sb
```

`sam check --strict` convierte los avisos en errores y sale con `3` ante
cualquier error. `sam fmt --check` falla sin escribir nada. `sam plan` imprime
el grafo estático de llamadas (puntos donde se llama a agentes y
comprobaciones, con las dos ramas de cada condición) y nunca ejecuta un flujo.
La lista de reglas y cómo silenciarlas está en
[`diagnostic.md`](./diagnostic.md).

`sam run` sigue siendo el único comando que ejecuta agentes y comprobaciones.
Trata un `Result` fallido aparte de un trabajo de CI fallido: los códigos de
salida son estables (`2` uso, `3` compilación, `4` agente, `5` tiempo agotado,
`6` proveedor, `7` permiso, `8` capacidad, `9` presupuesto, `10` archivo; ver el
[README](../README.md#códigos-de-salida)). Un paso de IA consultivo puede
capturar un fallo del proveedor y dar un aviso mientras las comprobaciones
deterministas siguen siendo obligatorias.

## 2. Secretos y entorno

### Referencia los secretos con `env()`

Nunca pongas una clave de API en un archivo `.sb`. `env("NOMBRE")` genera una
consulta `Bun.env.NOMBRE ?? ""` al ejecutar y deja el valor fuera de
`sam compile`, `sam ast` y el módulo temporal de ejecución. Un valor literal sí
acaba en el código generado y lo marca `lint/literal-secret` (severidad `error`
por defecto).

En GitHub Actions, pasa los secretos del repositorio o del entorno como
variables solo al trabajo o paso que los necesite:

```yaml
jobs:
  review:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    permissions:
      contents: read
    env:
      GROQ_API_KEY: ${{ secrets.GROQ_API_KEY }}
      GROQ_BASE_URL: https://api.groq.com/openai/v1
      GROQ_MODEL: openai/gpt-oss-20b
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - name: Skip when the key is absent
        if: env.GROQ_API_KEY == ''
        run: |
          echo "::notice::GROQ_API_KEY is not configured; skipping AI review."
      - name: Install Sam
        run: |
          # Download, verify and install the pinned binary as shown above.
          ./sam --version
      - name: Run the flow when configured
        if: env.GROQ_API_KEY != ''
        run: ./sam run examples/groq_review.sb --json -- "small diff"
```

Un paso que solo avisa de que se omite no detiene los siguientes; condiciona
cada paso que necesite el secreto con `if: env.GROQ_API_KEY != ''` (como en los
flujos del repositorio), o pon la llamada real en un trabajo aparte.

Las variables de `env()` que falten valen `""`; Sam no falla al arrancar por un
secreto ausente. Protégelo de forma explícita (como arriba) para que un
repositorio sin configurar omita el paso o falle a propósito en vez de hacer
una petición sin autenticar. Las peticiones a proveedores con `api_key` vacía no
envían la cabecera `Authorization`.

Bun además carga solo el `.env` de la carpeta de trabajo del proceso. No subas
`.env` al repositorio; inyecta las variables desde la plataforma de CI, o copia
[`.env.example`](../.env.example) solo en una máquina local desechable.

### Protege los secretos de pull requests no confiables

Los secretos del repositorio no son la única vía de fuga. Un flujo que descarga
y ejecuta el código de un pull request no confiable (`pull_request` o, peor,
`pull_request_target` descargando la rama del PR) puede filtrar cualquier
secreto de su entorno. Los flujos con IA de este repositorio lo resuelven así:

- se disparan con `pull_request` (no `pull_request_target`),
- limitan `permissions` a lo que el trabajo necesita (`contents: read`, y
  `pull-requests: write` solo para el revisor que publica comentarios),
- omiten el paso real de IA cuando `GROQ_API_KEY` está vacía, así los forks y
  los repositorios sin el secreto siguen ejecutando el CI determinista,
- mantienen la revisión con IA como consultiva, y
- fijan las acciones de terceros a un SHA de commit.

No imprimas secretos ni ejecutes `sam compile`/`sam ast` con secretos literales
en un registro público. Sam oculta la `apiKey` del proveedor en sus mensajes de
error, pero eso no cubre otros valores. El stderr de los runners, el `rawOutput`
de un `PARSE_ERROR`/`VALIDATION_ERROR` y la salida del modelo en el resultado
del flujo no se ocultan en general, así que restringe el acceso a los artefactos
`--json` y a los registros cuando las entradas o la salida puedan contener datos
sensibles.

`system_prompt_file` se lee al compilar y se incrusta en el código generado.
Trátalo como una entrada de confianza del operador; nunca lo apuntes a un
archivo que controle un colaborador no confiable o un pull request.

### GitHub App y credenciales de publicación

Añade credenciales de la forja solo cuando un flujo publique de verdad
(`publish: push` o `publish: pr`). Las ejecuciones locales y los forges con
`auth: token`/`auth: none` no leen `SAM_GITHUB_APP_*`. Si publicas, limita los
`permissions` del flujo y la instalación de la app al repositorio de destino;
ver [`agent-capabilities.md`](./agent-capabilities.md) y
[`github-app.md`](./github-app.md). Una app configurada pero rota falla con
`GITHUB_APP_AUTH_FAILED` en lugar de recurrir a un token personal.

## 3. Acotar la entrada y el coste

Sam tiene declaraciones locales que acotan una llamada de un agente, pero no una
cuenta global de gasto. La tabla dice qué se aplica y dónde.

| Control | Dónde se aplica | Qué hace en realidad |
| --- | --- | --- |
| `max_tokens` | Agentes con proveedor HTTP | Se envía como `max_tokens` en la petición. El parser lo rechaza para el runner `claude`; no acota la salida de `opencode` ni `mock`. El lint avisa fuera de 64..200000. |
| `reasoning_effort` | Proveedores HTTP; el runner `claude` lo convierte en `--effort` | Indicación `low`, `medium` o `high`. En proveedores con `max_tokens` por debajo de 512 y `medium`/`high`, el lint avisa (`lint/reasoning-budget`). |
| `max_input_chars` | Todos los agentes | Rechaza un prompt de entrada demasiado grande con `INPUT_TOO_LARGE` antes de la petición o el proceso. Cuenta solo el prompt de entrada, no el de sistema. |
| `timeout` | Todos los agentes; peticiones HTTP y procesos locales | Duración `60s`/`500ms`, o segundos sueltos hasta 3600; se admiten duraciones de hasta 24 horas. El tiempo agotado de un proveedor devuelve `TIMEOUT_ERROR` sin reintentar; un proceso local se mata con todo su árbol. |
| `retries` | Agentes con proveedor HTTP | Intentos extra ante `408`, `429`, `502`, `503`, `504` y fallos de transporte, con tope de `5` (6 intentos en total). Respeta `Retry-After` hasta 30 segundos y si no usa espera exponencial. Un tiempo agotado no se reintenta. Claude rechaza la propiedad; `opencode` y `mock` no se reintentan. |
| `max_budget_usd` | Solo runner `claude` | Se pasa a Claude Code como `--max-budget-usd`. Agotarlo devuelve `BUDGET_EXHAUSTED` (salida `9`), descarta el worktree aislado y no devuelve resultado parcial. Se rechaza en agentes con proveedor y en otros runners. |
| `max_turns`, `allowed_tools`, `disallowed_tools`, `permission_mode` | Runner `claude` | Acotan los turnos y las herramientas del agente. Por defecto `permission_mode: "plan"` (solo lectura) salvo que se acepte escribir. `fallback_model` puede cambiar el modelo y por tanto el coste. |
| `loop with { max_rounds: N }` | Bucles de flujo | Tope obligatorio en los bucles de reparación o reintento; `for` con `chunk(text, maxChars)` acota el reparto por el tamaño de entrada. `parallel: N` acota la concurrencia, no los tokens totales. |

`sam check --strict` convierte las heurísticas del analizador en una barrera de
CI: `lint/absurd-timeout` (más de 1 hora), `lint/absurd-max-tokens` (más de
200000 o menos de 64), `lint/reasoning-budget` (razonamiento `medium`/`high` con
`max_tokens` por debajo de 512), `lint/retries-clamped` (más de 5) y
`lint/unenforced-schema` (un `use` con esquema cuyo proveedor no tiene
`strict_schema: true`). Son avisos por defecto y se ajustan en `sam.toml`; no
cambian el comportamiento al ejecutar.

### Lo que Sam no impone

Ten presentes estos huecos al diseñar presupuestos de CI:

- No hay un tope global de dinero por ejecución ni al mes para proveedores HTTP,
  ni una opción `--max-cost`. `max_budget_usd` solo funciona con el runner
  `claude`.
- Sam no mantiene tabla de precios ni tokenizador. Los proveedores compatibles
  con OpenAI informan los tokens cuando la respuesta incluye `usage`, pero dejan
  `costUsd` en `null` (se imprime `cost unknown`); Claude y `opencode` solo
  informan coste cuando su propia salida JSON lo incluye. Usa además los límites
  de gasto de la cuenta del proveedor.
- Nada detiene una ejecución por **dinero** acumulado. Los tokens sí se pueden
  limitar, con `sam run --token-limit <n>` o el `token_limit` de un agente (ver
  [`agent-capabilities.md`](./agent-capabilities.md)); el gasto solo se conoce al
  terminar una llamada, así que la que cruza el límite acaba.
- Los reintentos solo registran el uso de la respuesta final correcta; los
  intentos fallidos no se cuentan. Un runner local que sale bien sin uso legible
  registra un valor a cero (`costUsd: 0`), que no demuestra que la llamada fuera
  gratis.
- `max_input_chars` no cuenta `system_prompt` ni `system_prompt_file`. Aun así
  consumen tokens de entrada.

## 4. Revisar tamaño y gasto antes y después

### Dry run

`sam run flow.sb --dry-run` compila y evalúa el flujo, pero sustituye los
agentes por simulaciones con la forma del esquema y las comprobaciones por
resultados sintéticos. Nunca arranca un proceso, una petición, una
comprobación, un worktree ni una publicación. Sí lee los archivos del espacio de
trabajo con `file()`.

El plan se imprime en stderr y `--json` incluye `dry_run.requests`. El uso se
marca como `estimated`: los tokens de entrada son
`ceil((inputPrompt.length + systemPrompt.length) / 4)`, los de salida `0` y el
coste `null`. Sirve para revisar la forma, no para estimar la factura.

Las ramas siguen los resultados sintéticos. Por defecto todos los agentes y
comprobaciones pasan; usa `--dry-run-agent` y `--dry-run-check` (ambos requieren
`--dry-run`) para revisar los caminos de fallo:

```bash
sam run flow.sb --dry-run
sam run flow.sb --dry-run --dry-run-check=Tests:fail
sam run flow.sb --dry-run --dry-run-agent=Fixer:fail --json
```

### Uso real

`sam run flow.sb --json` escribe un objeto JSON con `result`, `usage` (totales y
tokens, coste y fuente por agente) y, si los hay, los campos de error,
`stop_reason` o `dry_run`. Sin `--json`, `--report` imprime el resumen legible en
stderr para que stdout siga siendo el resultado. Usa `--json` en CI cuando
necesites leer o archivar el uso; `--report` se ignora con `--json` porque el
uso ya va dentro.

El formato y las reglas de cada runner están en
[`usage-accounting.md`](./usage-accounting.md). El uso es por ejecución y vive
solo en memoria; Sam no escribe ningún libro de gastos ni envía telemetría.

## 5. El CI del propio repositorio como referencia

Los flujos de este repositorio son ejemplos que funcionan:

- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ejecuta solo
  comprobaciones deterministas: tipos, `check:specs`, `sam check --strict` y
  `sam fmt --check` sobre cada archivo `.sb` versionado, compilación, pruebas y
  una prueba de humo del binario en Linux, macOS y Windows. No necesita modelo
  ni clave de API.
- [`.github/workflows/pr-review.yml`](../.github/workflows/pr-review.yml)
  instala el binario, toma `GROQ_API_KEY` de los secretos, omite el paso real si
  falta la clave, recorta el diff no confiable a 20.000 bytes antes de montar el
  prompt, pasa los datos del PR por variables de entorno y no por interpolación
  en la shell, ejecuta `sam run ci/sam/pr-review.sb` y valida la salida JSON con
  una segunda lista permitida. El trabajo tiene un máximo de 10 minutos y
  cancela las ejecuciones superadas. Nunca aprueba ni fusiona.
- [`.github/workflows/edition-guard.yml`](../.github/workflows/edition-guard.yml)
  siempre compila los ejemplos congelados de la edición; con el secreto
  configurado ejecuta además `ci/sam/edition-guard.sb` contra un diff recortado
  del compilador y solo falla cuando el modelo informa de un impacto en la
  edición 2026. Los fallos del proveedor son solo consultivos.

El arranque rápido mínimo con Groq es
[`examples/groq_review.sb`](../examples/groq_review.sb). Usa
`strict_schema: true`, `env()` para la clave y el modelo, `max_tokens: 1200`,
`reasoning_effort: "low"` y un tiempo máximo de 60 segundos con 2 reintentos.
Ejecútalo en local o en CI después de rellenar `.env` o definir esas variables:

```bash
cp .env.example .env
# Set GROQ_API_KEY; keep GROQ_MODEL=openai/gpt-oss-20b if it is the verified model.
sam check --strict examples/groq_review.sb
sam run examples/groq_review.sb --json -- "diff --git a/a.txt b/a.txt ..."
```

Pon `strict_schema: true` solo en un modelo y endpoint que hayas comprobado que
admiten el formato estricto `json_schema`; ver
[`model-compatibility.md`](./model-compatibility.md). Si tu proveedor lo
rechaza, déjalo sin poner y prueba la vía `json_object`, o silencia
`lint/unenforced-schema` a propósito después de comprobar el endpoint.
