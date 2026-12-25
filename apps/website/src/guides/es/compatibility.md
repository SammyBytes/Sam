<!-- source: 102790dfbc51de11 -->
# Política de compatibilidad, obsolescencia y migración

Este documento define el contrato de compatibilidad hacia el que trabaja Sam,
qué cambios cuentan como rotura, cómo se retiran funciones y cómo actualizar.

> **Estado: antes de la 1.0.** Sam está hoy en `0.x`. El contrato de §2 a §5 es
> el que pasará a ser obligatorio en `1.0.0`; se publica ya para que los cambios
> se hagan teniéndolo en cuenta, pero **todavía no es una garantía**. Lo que se
> aplica hoy está en §1. Las condiciones para publicar `1.0.0` están en §7.

La versión sigue el [versionado semántico](https://semver.org/):
`MAJOR.MINOR.PATCH`. El binario (`sam --version`), los paquetes del espacio de
trabajo y la extensión de VS Code comparten un mismo número.

## 1. Reglas de versión

- **MAJOR**: un cambio que rompe cualquier superficie estable de §2.
- **MINOR**: una adición compatible hacia atrás. Los programas, comandos,
  configuración e integraciones existentes siguen funcionando sin tocarlos.
- **PATCH**: una corrección compatible. Sin sintaxis, opciones, códigos de
  diagnóstico ni cambios de salida, salvo corregir un comportamiento que
  incumplía el contrato documentado.

**Hoy (`0.x`):** esta política no es obligatoria. Una versión menor `0.x` puede
romper la compatibilidad, mientras que los parches siguen siendo compatibles
dentro de la misma línea menor. Cada rotura se anota en el CHANGELOG, y el
proyecto intenta cumplir ya las reglas de abajo para que `1.0.0` no tenga que
cambiar el comportamiento. A partir de `1.0.0` se aplican tal como están
escritas.

## 2. Superficies públicas estables

Estas son las superficies que serán estables desde `1.0.0`. Cada apartado dice
qué contará como rotura y qué como adición.

### 2.1 Lenguaje `.sb` y ediciones

Estable: la gramática, declaraciones, propiedades, valores de enumeraciones,
sistema de tipos, semántica de flujos y expresiones, comportamiento de las
capacidades en ejecución y comportamiento del programa generado de la edición
`2026`.

- **Adición (menor):** una declaración, propiedad, valor o función integrada
  nueva y opcional que no cambie el significado de un programa válido ni rechace
  un archivo antes aceptado.
- **Rotura (mayor o edición nueva):** quitar o renombrar sintaxis, propiedades o
  valores; cambiar el significado de algo existente; cambiar el conjunto de
  palabras clave; o rechazar un programa válido en la misma edición.
- La cabecera `edition "2026"` queda congelada en toda la línea `1.x`. Los
  programas que la omiten siguen usando `2026`.
- Una palabra reservada nueva u otra rotura de sintaxis debe llegar en una
  edición nueva (por ejemplo `edition "2027"`). Las ediciones anteriores se
  siguen aceptando en todas las `1.x`, así que un programa `2026` nunca deja de
  leerse porque exista una edición más nueva.
- Una edición nueva puede llegar en una versión menor como algo opcional.
  Cambiar la edición predeterminada es un cambio mayor.
- Las reglas de análisis no son semántica del lenguaje. Una regla de lint nueva
  que pueda hacer fallar `sam check --strict` en código antes limpio solo puede
  llegar en una versión menor como `info` o `hint`, o activándose a propósito en
  la configuración. Pasarla a `warning` o `error` por defecto es un cambio
  mayor.

### 2.2 Interfaz de línea de comandos

Estable: los nombres de los comandos (`init`, `run`, `check`, `fmt`, `lsp`,
`plan`, `compile`, `ast`), las opciones y argumentos documentados, los códigos
de salida, el reparto entre stdout y stderr y los formatos JSON documentados:

- `sam run --json`: `{ result, usage, error?, stop_reason?, dry_run? }` y la
  tabla de códigos de salida del README (`0` a `10`).
- `sam check --json`: el `DiagnosticReport` con versión (`version: 1`).
- `sam plan --json`: `{ flow, agents, checks, steps }`.
- `sam fmt`: el comportamiento y los códigos de `--check` y `--stdin`.
- `sam --version` y `sam --help`.

- **Adición (menor):** un comando nuevo, una opción nueva, un campo JSON
  opcional nuevo o un código de salida para un caso de fallo recién añadido. Las
  llamadas existentes se comportan igual.
- **Rotura (mayor):** quitar o renombrar un comando, opción o campo JSON;
  cambiar un código de salida documentado o el significado de un campo; mover la
  salida para máquinas entre stdout y stderr; cambiar qué entradas se aceptan de
  forma que rompa scripts.
- Los mensajes para personas, los textos de ayuda y el progreso no forman parte
  del contrato; decide según los códigos de salida y `--json`.

### 2.3 Diagnósticos y configuración

Estable: los códigos de diagnóstico, su severidad por defecto, la convención de
rangos que empiezan en 1 con final excluido y columnas en unidades UTF-16,
`DiagnosticReport` `version: 1`, la conversión de avisos en errores con
`--strict`, y las claves `[check.rules]` y severidades (`off`, `error`,
`warning`, `info`, `hint`) de `sam.toml`.

- **Adición (menor):** un código nuevo, un campo opcional nuevo, una clave nueva
  opcional en `sam.toml` o una regla de lint que cumpla la norma de `--strict`
  de §2.1.
- **Rotura (mayor):** quitar un código o reutilizarlo con otro significado;
  cambiar una severidad por defecto o el efecto de `--strict`; cambiar la
  convención de rangos; o cambiar el formato del informe. Cambiar ese formato
  siempre exige subir su `version`, incluso dentro de una versión mayor.
- Las severidades `error`/`warning`/`info`/`hint` significan lo mismo en el CLI
  y en el servidor de lenguaje.

### 2.4 Formateador

Estable: `formatSource` e `isFormatted` de `@sam-lang/formatter`, la salida
canónica para `edition "2026"`, la idempotencia, la conservación del AST y la
conservación de comentarios, directivas `@ignore(...)` y escapes de cadenas y
plantillas.

- **Adición (menor):** formato para sintaxis añadida en la misma versión, o
  exportaciones públicas nuevas.
- **Rotura (mayor):** cambiar la salida canónica de código `2026` válido de modo
  que reescriba archivos ya formateados o rompa las comprobaciones
  `sam fmt --check`. Es un cambio de formato y no de significado, pero se trata
  como rotura para quien usa CI.
- Corregir una salida que incumplía una garantía documentada (comentario
  perdido, AST cambiado, salida no idempotente) es un parche o versión menor, no
  una rotura, y se anota en el CHANGELOG.
- Los módulos internos y la disposición exacta del impresor no son API pública.

### 2.5 Servidor de lenguaje

Estable: las capacidades que anuncia `initialize`, los métodos y notificaciones
admitidos, `textDocumentSync: 1` (sincronización completa),
`positionEncoding: "utf-16"`, la conversión de diagnósticos y la búsqueda de
configuración, el mismo formato que `formatSource` y la semántica documentada de
los métodos en [`packages/lsp/SPEC.md`](../packages/lsp/SPEC.md).

- **Adición (menor):** un método, una capacidad anunciada, un campo opcional en
  un resultado o un carácter disparador nuevos. Los clientes existentes siguen
  funcionando.
- **Rotura (mayor):** quitar o renombrar una capacidad o método; cambiar la
  codificación de posiciones, el tipo de sincronización, las convenciones de
  rango, la conversión de diagnósticos o la forma de las respuestas; o cambiar
  el comportamiento de renombrar o formatear.
- Lo que la SPEC del LSP marca como fuera de alcance (sincronización
  incremental, navegación o renombrado entre archivos, acciones de código,
  fragmentos) no forma parte del contrato hasta que una versión lo añada como
  capacidad documentada.

### 2.6 Paquetes públicos

Los manifiestos marcan estos paquetes como publicables (sin `private` y con
`publishConfig.access: "public"`):

| Paquete | API pública estable |
| --- | --- |
| `@sam-lang/spec` | Constantes y tipos: tipos de runner, protocolos de proveedor, modos de permiso, tipos, proveedores y modos de capacidades, `CAPABILITY_REQUIRES`, límites. |
| `@sam-lang/diagnostics` | Tipos `Diagnostic` y `SourceSpan`, `DiagnosticSeverity`, utilidades de formato, puente de supresiones y construcción del informe. |
| `@sam-lang/formatter` | `formatSource`, `isFormatted`, `FormatterInvariantError`. |
| `@sam-lang/runtime` | `createRuntime`, `Runtime` y los tipos de configuración de agentes, proveedores y capacidades, resultados, códigos de error y `errorCategory`. |
| `@sam-lang/cli` | Los comandos de `sam` y sus códigos de salida documentados. |

- **Adición (menor):** exportaciones, campos o argumentos opcionales y códigos
  de error nuevos, y aceptar más entradas sin cambiar lo que ya funciona.
- **Rotura (mayor):** quitar o renombrar una exportación, cambiar un argumento
  obligatorio o la forma de un resultado, cambiar un código de error o de salida,
  o el significado de una constante o tipo.
- Los módulos internos y las rutas no documentadas en la `SPEC.md` del paquete
  pueden moverse en cualquier versión.
- El flujo de publicación distribuye el binario `sam` y la extensión
  `sam-vscode-<version>.vsix` desde GitHub Releases. Las etiquetas estables
  también pueden publicar la extensión en el Marketplace de Visual Studio cuando
  está configurado el secreto `VSCE_PAT`. La publicación en npm, si se activa
  más adelante, usará la misma versión y esta política.

Estos paquetes son privados (`private: true`) y no se publican en npm:

- `@sam-lang/compiler`: el compilador de referencia, que usan el CLI, las
  herramientas del runtime y el servidor de lenguaje.
- `@sam-lang/analysis`: el análisis sin conexión que usan `sam check` y
  `sam lsp`.
- `@sam-lang/lsp`: el servidor de lenguaje, disponible solo con `sam lsp`.

`sam-vscode` es la extensión de VS Code. Comparte la versión con el CLI, se
distribuye como `.vsix` en las publicaciones (y opcionalmente en el Marketplace)
y su contrato de editor es el del servidor de lenguaje de §2.5.

Sus API internas pueden cambiar sin garantía de versión por paquete, pero todo
comportamiento que expongan a través del binario `sam`, de `sam lsp` o de un
paquete público sigue las superficies anteriores. El AST y el modelo semántico
del compilador siguen siendo el contrato interno entre compilador, formateador y
LSP; sus cambios se coordinan en la misma línea de versiones.

## 3. Política de obsolescencia

Se aplica a las superficies estables. Cuando una vaya a retirarse:

1. Anunciarlo en el CHANGELOG bajo **Deprecated** y en la SPEC o el README
   correspondiente, indicando el sustituto y cómo migrar.
2. Mantener el comportamiento antiguo durante el resto de la versión mayor. Algo
   declarado obsoleto en `1.x` no se quita antes de la siguiente mayor.
3. Emitir un aviso donde las herramientas ya tengan un canal para ello (un
   diagnóstico, un aviso del CLI o `@deprecated` en JSDoc), sin que usarlo falle
   por defecto.
4. No quitar nada obsoleto en un parche o versión menor.

La sintaxis se declara obsoleta por edición: algo de `edition "2026"` nunca se
quita de esa edición. Su sustituto llega en una edición nueva, y los programas
`2026` siguen compilando en toda la línea `1.x`. Retirar una edición antigua
exige una versión mayor, tras al menos una versión menor avisando.

La única excepción son las vulnerabilidades de seguridad: un comportamiento
vulnerable puede desactivarse antes del plazo normal cuando mantenerlo pondría
en riesgo a los usuarios. El aviso de seguridad y el CHANGELOG deben explicar el
impacto y el sustituto.

## 4. Actualizar entre `0.x` y a la 1.0

La intención es que `1.0.0` acepte sin cambios en el código los contratos
documentados de la última `0.x`, pero Sam no es estable antes de `1.0.0`: revisa
en el CHANGELOG los cambios entre líneas `0.x`. Estos pasos sirven para
cualquier actualización `0.x` y para el paso a `1.0.0`.

1. **Actualízalo todo a la vez.** Instala el binario `sam` nuevo y, si usas la
   extensión del editor, la de VS Code a juego. Confirma que `sam --version` es
   la que esperas.
2. **Declara la edición (opcional, pero recomendable).** Añade `edition "2026"`
   como primera línea de cada `.sb`. Si la omites se usa `2026`. Asegúrate de
   que ninguna declaración o variable se llame `check`; `check` pasó a ser
   palabra reservada en la edición `2026` antes de `1.0.0`.
3. **Ejecuta `sam check --strict`.** Corrige lo nuevo y comprueba que se acepta
   el `sam.toml` con entradas `[check.rules]`. Una configuración no válida falla
   con `config/invalid` y código `2`.
4. **Ejecuta `sam fmt --check`.** Si cambian archivos, sube la salida canónica.
   Desde `0.12.0` el formateador solo necesita leer la sintaxis, así que los
   errores semánticos ya no impiden formatear; los errores de sintaxis y las
   reglas de lectura de declaraciones siguen rechazando el archivo.
5. **Prueba los flujos sin efectos.** Ejecuta `sam run --dry-run <archivo>` y
   las pruebas, y comprueba que tus scripts deciden según los códigos de salida
   o `--json` y no según texto para personas.
6. **Revisa los experimentos retirados.** La propiedad de agente `isolate` nunca
   llegó a publicarse; usa una capacidad `vcs` con `mode: worktree`. Cualquier
   otra sintaxis u opción retirada antes de `1.0.0` figura en el CHANGELOG.
7. **Revisa tus importaciones si integras Sam.** Las de `@sam-lang/spec`,
   `@sam-lang/diagnostics`, `@sam-lang/formatter`, `@sam-lang/runtime` o
   `@sam-lang/cli` siguen §2.6; los paquetes privados no son una API externa
   admitida.

## 5. Actualizar dentro de 1.x (cuando exista `1.0.0`)

- **Parche (`1.x.y` → `1.x.z`):** se cambia sin más. No requiere tocar código,
  opciones ni configuración. CI puede notar correcciones que cambien un rango de
  diagnóstico o una salida de formato antes incorrectos, como explica §2.
- **Menor (`1.x` → `1.y`):** se conserva el comportamiento; puede haber
  capacidades, comandos, opciones, exportaciones o sintaxis opcional nuevas.
  Revisa el CHANGELOG para ver novedades y avisos de obsolescencia.
- **Mayor (`1.x` → `2.0`):** solo aquí se permiten roturas, y solo tras el plazo
  de §3. Los programas de la edición `2026` siguen siendo válidos en todas las
  `1.x`; una `2.0` solo puede retirar una edición si ya se declaró obsoleta en
  la línea `1.x`.

Quien deba quedarse en un contrato anterior puede fijar la versión mayor (`1.x`)
y actualizar parches y menores libremente dentro de ella.

## 6. Seguridad y versiones admitidas

Las correcciones de seguridad van a la última línea menor admitida; consulta
[`.github/SECURITY.md`](../.github/SECURITY.md) para la tabla vigente y cómo
informar. La compatibilidad y la obsolescencia seguirán este documento cuando
sea obligatorio.

## 7. Criterios para publicar `1.0.0`

`1.0.0` es una promesa, no un hito de funciones. Se publicará cuando el proyecto
esté dispuesto a mantener el contrato anterior durante toda la línea `1.x`.
Estas condiciones son un borrador, pendiente de revisión:

1. **Más de un proveedor o modelo verificado.** La
   [tabla de compatibilidad de modelos](./model-compatibility.md) tiene al menos
   dos endpoints independientes verificados con `strict_schema: true`; hoy solo
   hay uno.
2. **`sandbox` está decidido.** Se implementa y se prueba, o se quita de la
   gramática y de `@sam-lang/spec`; no se queda leído pero rechazado.
3. **Uso fuera de este repositorio.** Al menos un proyecto distinto de Sam lo ha
   usado en CI sin necesitar cambios que rompan sus flujos. *Cumplido desde
   `0.13.0`: lo informa quien mantiene el proyecto; se sigue vigilando según
   cambie Sam.*
4. **Un periodo estable.** Las superficies de §2 pasan varias versiones menores
   seguidas sin cambios que rompan (propuesta: tres).
5. **Seguimiento revisado.** Se revisa #13 para que no quede abierto nada de lo
   que señala como necesario para adoptarlo.

Mientras no se cumplan todas, las versiones siguen siendo `0.x`.
