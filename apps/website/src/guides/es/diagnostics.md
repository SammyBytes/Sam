<!-- source: 0dee2b6af0df7d0d -->
# Contrato de diagnósticos

Estado: implementado. Este documento describe el formato estructurado de
diagnósticos que comparten el compilador, `sam check` y el editor, implementado
en el paquete `@sam-lang/diagnostics`. Las fases actuales del compilador emiten
los códigos generales `syntax` y `semantic`; las reglas de lint emiten códigos
concretos `lint/...`.

## 1. Objetivo

Todo problema que Sam señale sobre el código fuente debe tener una sola forma
legible por máquina. El CLI puede imprimirlo, `--json` puede serializarlo, el
LSP puede convertirlo sin traducir nada y las reglas se pueden filtrar por un
identificador estable.

El formato es independiente del analizador sintáctico y del runtime a propósito:

- `@sam-lang/diagnostics` no tiene dependencias ni hace entrada/salida.
- El compilador y el analizador producen diagnósticos.
- El CLI y el LSP los consumen.

## 2. Lo que no pretende

- No hay recuperación de errores de sintaxis en el parser. Quien produce puede
  devolver uno o varios diagnósticos; el formato admite ambos, pero el parser
  actual se detiene en el primer error.
- No hay telemetría de ejecución. El uso, el coste y los fallos de los agentes
  se quedan en los tipos de resultado del runtime. Los diagnósticos describen
  solo el análisis del código.
- No hay campos propios de un editor. Las severidades, rangos y URI del LSP los
  calcula el adaptador del editor; no se guardan en el contrato.
- No decide la presentación. El CLI elige stderr, color y formato; el
  diagnóstico lleva los datos.

## 3. Modelo de datos

```ts
export type DiagnosticSeverity = "error" | "warning" | "info" | "hint";

export interface SourcePosition {
  /** 1-based line. */
  line: number;
  /** 1-based column, counted in UTF-16 code units. */
  column: number;
}

export interface SourceSpan {
  start: SourcePosition;
  /** Exclusive end. A zero-width span has end === start. */
  end: SourcePosition;
}

export interface RelatedInformation {
  message: string;
  span?: SourceSpan;
  /** Only when the location lives in another file. */
  file?: string;
}

export interface Diagnostic {
  /** Stable identifier, e.g. "syntax", "semantic" or "lint/literal-secret". */
  code: string;
  severity: DiagnosticSeverity;
  /** One sentence. Never embeds line or column. */
  message: string;
  /** Primary location. Omitted for file-level findings. */
  span?: SourceSpan;
  /** Optional actionable suggestion. */
  help?: string;
  related?: readonly RelatedInformation[];
}
```

`Diagnostic` no tiene campo `file`. El archivo pertenece al contenedor, así que
el mismo diagnóstico puede mostrarlo el CLI o asignarse a una URI del LSP sin
reescribirlo.

`span` es opcional y se omite en los hallazgos sobre el archivo completo. Los
diagnósticos del compilador creados con `syntaxError`/`semanticError` llevan un
rango de un carácter cuando el mensaje antiguo contiene `line N[, column M]` o
cuando se pasa un rango explícito; los del analizador llevan el rango del nodo
del AST correspondiente. Un diagnóstico sin ubicación es válido y se muestra a
nivel de archivo.

## 4. Posiciones

- Las líneas y columnas **empiezan en 1**, porque es lo que ya cuenta el lexer y
  lo que una persona espera en una terminal.
- Las columnas cuentan **unidades de código UTF-16**, igual que los índices de
  cadenas de JavaScript y el valor predeterminado del LSP
  (`positionEncoding: "utf-16"`).
- `start` está incluido y `end` excluido.
- El adaptador del LSP resta 1 a ambas coordenadas y mantiene el final excluido.
- Un rango de ancho cero es válido, por ejemplo para un token que falta.

## 5. Códigos

Los códigos son identificadores estables con la forma `fase/regla` cuando son
concretos, o el nombre general de una fase mientras un grupo de productores no
se haya dividido:

| Productor | Códigos que emite hoy |
|---|---|
| lexer, parser (lectura de declaraciones y validación al leer) | `syntax` |
| validador semántico | `semantic` |
| analizador | `lint/literal-secret` (`error` por defecto), `lint/hardcoded-model`, `lint/absurd-timeout`, `lint/absurd-max-tokens`, `lint/reasoning-budget`, `lint/retries-clamped`, `lint/unenforced-schema` (todos `warning` por defecto) |
| servidor LSP | `config/invalid` cuando no se puede cargar el `sam.toml` del proyecto |
| generación de código | Aún sin códigos estructurados; sus fallos lanzan errores normales (por ejemplo `SystemPromptFileError`), que `sam run` presenta como fallos de compilación con código de salida `3` |

El texto `SyntaxError`/`SemanticError` del mensaje de error antiguo no es un
código: `formatDiagnostic` imprime el identificador general `syntax` o
`semantic`.

Reglas:

- Un código nunca se renombra ni se reutiliza con otro significado.
- Si una regla cambia de significado, recibe un código nuevo.
- Las fases del compilador pueden empezar con un código general (`syntax`,
  `semantic`). Las reglas de lint usan códigos concretos desde el principio.
- La configuración puede apuntar a un código exacto o a un prefijo (`lint/*`).

## 6. Severidad

`Diagnostic.severity` es la severidad **efectiva** que produce quien emite.

- Los diagnósticos del lexer, el parser y el validador son `error`.
- Las reglas del analizador son `warning` por defecto, salvo
  `lint/literal-secret`, que es `error`.
- `sam check --strict` convierte los avisos en errores en el programa anfitrión
  antes de serializar o calcular el código de salida.
- `--json` siempre refleja la severidad efectiva.

El analizador no sabe nada de `--strict`; la política es cosa del anfitrión (CLI
o LSP).

## 7. Puente de errores

Los productores existentes lanzan instancias de `Error`. El contrato añade:

```ts
export class DiagnosticError extends Error {
  readonly diagnostic: Diagnostic;
  constructor(
    diagnostic: Diagnostic,
    options?: { cause?: unknown; message?: string },
  );
}
```

El paquete ofrece además el puente común que usan todos los productores:

```ts
export function createDiagnosticError(
  code: string,
  message: string,
  options?: { span?: SourceSpan; help?: string; cause?: unknown; message?: string },
): DiagnosticError;

export function syntaxError(message: string, span?: SourceSpan): never;
export function semanticError(message: string, span?: SourceSpan): never;
export function spanFromMessage(message: string): SourceSpan | undefined;
```

`createDiagnosticError` es genérico y siempre crea un diagnóstico `error`. Hoy
no lo produce nadie en el runtime; las reglas del analizador construyen los
valores `Diagnostic` directamente. `syntaxError` emite el código `syntax` y
`semanticError` el código `semantic`; ambos conservan el mensaje antiguo y
sacan de él la ubicación cuando no se da un rango explícito. Al mensaje
estructurado se le quitan el prefijo `SyntaxError:`/`SemanticError:` y los
sufijos `line N, column M` repetidos.

Durante la migración, un productor puede pasar `message` para conservar la
cadena actual, mientras `diagnostic` lleva los datos estructurados. Cuando todas
las pruebas y quienes lo llaman usen `diagnostic`, se podrá quitar.

`DiagnosticError.message` es por defecto `formatDiagnostic(diagnostic)`.

## 8. Salida para personas

`formatDiagnostic(diagnostic, { file })` produce una línea determinista y notas
opcionales:

```text
review.sb:3:5: error [syntax]: Unexpected token '}' for property 'model'.
  help: expected an agent name
  note: declared here (3:1)
```

Sin rango, la ubicación es el archivo:

```text
review.sb: error [lint/hardcoded-model]: Agent 'Reviewer' hardcodes the model 'gpt-test'.
  help: Use an environment variable or a provider so the model can change per environment.
```

Las ubicaciones relacionadas se muestran como
`note: <mensaje> (<línea>:<columna>)`, precedidas de `<archivo>: ` cuando
`related.file` está definido.

Reglas:

- El contrato no lleva colores; decide el anfitrión.
- `stdout` es para resultados; los diagnósticos van a `stderr`.
- El orden es determinista: línea inicial, columna inicial, código, mensaje. Los
  diagnósticos sin rango van antes que los ubicados (las coordenadas que faltan
  cuentan como `0`).

## 9. `sam check --json`

El informe lleva versión:

```ts
export interface DiagnosticFile {
  file: string;
  diagnostics: readonly Diagnostic[];
}

export interface DiagnosticSummary {
  error: number;
  warning: number;
  info: number;
  hint: number;
}

export interface DiagnosticReport {
  version: 1;
  files: readonly DiagnosticFile[];
  summary: DiagnosticSummary;
}
```

Ejemplo:

```json
{
  "version": 1,
  "files": [
    {
      "file": "review.sb",
      "diagnostics": [
        {
          "code": "lint/literal-secret",
          "severity": "error",
          "message": "API key is written literally; use env(\"ANTHROPIC_API_KEY\")",
          "span": {
            "start": { "line": 7, "column": 14 },
            "end": { "line": 7, "column": 57 }
          },
          "help": "Declare the key in the environment and reference it."
        }
      ]
    }
  ],
  "summary": { "error": 1, "warning": 0, "info": 0, "hint": 0 }
}
```

Este formato es de `sam check`. `sam run --json` tiene el suyo (`result`,
`usage`, y opcionalmente `error`, `stop_reason` y `dry_run`) porque describe una
ejecución, no un análisis estático.

`sam check` sale con `0` cuando no queda ningún `error` efectivo y con `3`
(`Compile`) cuando queda al menos uno. Un archivo que no existe o una
configuración no válida salen con `2` (`Usage`). Sin `--json`, los diagnósticos
se imprimen en `stderr` con `formatDiagnostic`.

## 10. Correspondencia con el LSP

| Diagnóstico | LSP |
|---|---|
| `span.start` / `span.end` | `Range` con línea y carácter menos 1; sin rango se usa `0:0–0:0` |
| `severity` | `1..4` para error, warning, info, hint |
| `code` | `Diagnostic.code` como cadena |
| `message` | `diagnostic.message`, seguido de `\n<help>` cuando hay `help` |
| `related` | Aún sin convertir; `LspDiagnostic` no tiene campo `relatedInformation` |
| `file` del contenedor | URI en `publishDiagnostics` |
| productor | `source: "sam"` |

El LSP reutiliza `analyzeSource` y convierte los diagnósticos comunes sin
reinterpretar los códigos. Si no se puede cargar la configuración del proyecto,
publica un diagnóstico `config/invalid` a nivel de archivo en lugar de lanzar un
error.

## 11. Supresiones y configuración

El contrato se puede filtrar por `code` y severidad; la configuración también
puede cambiar la severidad o apagar (`off`) un diagnóstico. El anfitrión aplica
la política antes de emitir.

### Configuración del proyecto

`sam check` busca `sam.toml` empezando en la carpeta del archivo revisado y
subiendo hasta encontrar uno o llegar a la raíz del disco. Usa
`--config <ruta>` para indicar otro archivo.

```toml
# Rules for this project.
[check.rules]
"lint/literal-secret"  = "error"
"lint/hardcoded-model" = "off"
"lint/absurd-timeout"  = "warning"
"lint/*"               = "warning"
```

- Severidades admitidas: `off`, `error`, `warning`, `info`, `hint`.
- Los códigos se comparan exactos o por un prefijo de espacio de nombres
  terminado en `/*`.
- Una coincidencia exacta gana a un prefijo; los prefijos largos ganan a los
  cortos.
- Un archivo, una regla o una severidad no válidos salen con `2` (`Usage`) antes
  del análisis.
- `[check]` es una tabla, así que más adelante `[fmt]` y `[lsp]` pueden vivir en
  el mismo archivo.

### Supresiones en línea

```sb
api_key: "literal" @ignore(lint/literal-secret)

@ignore(lint/hardcoded-model)
model: "gpt-test"
```

- Un `@ignore(...)` al final se aplica a la línea que lo contiene.
- Una directiva sola en su línea se aplica a la línea siguiente.
- Los códigos se separan con comas y pueden ser exactos o un prefijo
  (`lint/*`).
- Una directiva sin códigos se ignora, así que `@ignore()` no puede ocultar
  todas las reglas.
- Las marcas dentro de cadenas, plantillas y comentarios `//` no son directivas.
- El lexer tapa las directivas antes de separar los tokens, así que la gramática
  y las posiciones no cambian.

### Orden

1. El analizador produce los diagnósticos.
2. `sam.toml` aplica `off` o una severidad nueva.
3. Las supresiones en línea quitan los que coincidan.
4. `--strict` convierte en errores los avisos que queden.

Un diagnóstico suprimido o configurado como `off` no se emite ni cuenta en
`summary`.

## 12. Compatibilidad

- Añadir campos opcionales es compatible.
- Cambiar `SourceSpan`, el significado de un código o el formato del informe
  rompe la compatibilidad y exige subir la `version` del informe.
- Los códigos son API pública desde la primera versión.
- `DiagnosticError` es la vía de migración; los productores no deberían depender
  del texto del mensaje antiguo una vez que las pruebas cubran `diagnostic`.

Estas reglas forman parte de la política común de
[`COMPATIBILITY.md`](./COMPATIBILITY.md) §2.3.

## 13. Organización del paquete

```text
packages/diagnostics/
  package.json
  tsconfig.json
  SPEC.md
  src/
    index.ts
    types.ts
    error.ts
    bridge.ts
    bridge.test.ts
    format.ts
    report.ts
    diagnostics.test.ts
```

- `types.ts`: el contrato.
- `error.ts`: `DiagnosticError` e `isDiagnosticError`.
- `bridge.ts`: `createDiagnosticError`, `syntaxError`, `semanticError` y
  `spanFromMessage`. Las fases del compilador lo usan mediante `syntaxError` y
  `semanticError`; el runtime no usa diagnósticos.
- `format.ts`: formato para personas y orden determinista.
- `report.ts`: resumen y construcción de `DiagnosticReport`.
- `index.ts`: exportaciones públicas.
