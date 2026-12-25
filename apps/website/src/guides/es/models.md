<!-- source: 70ddf4642f50f522 -->
# Compatibilidad de modelos

Sam se comunica con endpoints HTTP compatibles con OpenAI mediante declaraciones
`provider`. Este documento describe los dos modos de esquema que Sam puede
pedir (`strict_schema: true` y el predeterminado `strict_schema: false`), qué
está verificado en este repositorio y cómo elegir para un modelo o endpoint que
aún no se ha verificado.

`strict_schema` es una propiedad de `provider` y solo se aplica a los agentes
con proveedor HTTP. Los agentes con runner local (`opencode`, `claude` o `mock`)
reciben su prompt y su esquema por la vía propia de cada runner, y Sam igualmente
lee y valida el JSON final con Zod. Consulta
[`agent-capabilities.md`](./agent-capabilities.md),
[`usage-accounting.md`](./usage-accounting.md) y el
[README](../README.md#proveedores) para la sintaxis de proveedores y agentes.

## 1. Qué envía cada modo

Para un `use Agent<Schema>(prompt)` con esquema, Sam construye la petición en
`packages/runtime/src/strategies/provider/openaiCompatibleStrategy.ts`:

| Modo | `response_format` | Esquema en el mensaje del usuario | Qué debe cumplir el endpoint |
| --- | --- | --- | --- |
| `strict_schema: false` (predeterminado) | `{ "type": "json_object" }` | Sí: Sam añade instrucciones y el JSON Schema después del prompt | El endpoint acepta `response_format: { "type": "json_object" }`; se espera que el modelo siga el prompt y devuelva JSON válido |
| `strict_schema: true` | `{ "type": "json_schema", "json_schema": { "name": "sam_output", "strict": true, "schema": ... } }` | No: el esquema no se repite en el prompt | El endpoint y el modelo aceptan el formato de respuesta estricto `json_schema` al estilo de OpenAI |

En modo estricto, Sam normaliza de forma recursiva el JSON Schema generado:
quita `$schema`, pone `additionalProperties: false` en cada objeto e incluye
todas las propiedades de cada objeto en `required`. Las pruebas del runtime
comprueban este formato en
`packages/runtime/src/strategies/provider/openaiCompatibleStrategy.test.ts`.

En ambos modos:

- Sam envía la petición a `<base_url>/chat/completions` y lee el contenido JSON
  de la primera opción. Quita una valla ` ```json ` que lo rodee, si la hay, y
  valida el valor con el esquema Zod generado.
- Una respuesta mal formada devuelve `PARSE_ERROR`; una respuesta bien escrita
  que no cumple el esquema devuelve `VALIDATION_ERROR`. El flujo recibe un
  `Result` con `ok: false`; el CLI imprime el error y sale según su categoría.
- No hay cambio automático de un modo a otro. Si una petición falla con un
  estado distinto de 2xx, Sam solo reintenta los estados reintentables y los
  fallos de transporte habituales (ver
  [`SECURITY_AND_DATA.md`](./SECURITY_AND_DATA.md) §2), no con otro valor de
  `strict_schema`.
- Solo hay esquema en `use Agent<Schema>(...)`. `use unsafe Agent(...)` no envía
  `response_format` ni esquema, y devuelve la cadena tal cual.

Si `strict_schema` se omite o es `false` y un agente usa un esquema,
`sam check` emite el aviso `lint/unenforced-schema`; `sam check --strict` lo
convierte en error. El aviso se asocia a la declaración del proveedor.

## 2. Tabla de compatibilidad

**Verificado en el repositorio** significa que hay un flujo o una prueba
incluidos que ejercitan esa combinación exacta. **No** significa que Sam haga
una prueba real contra el proveedor en CI en cada cambio:

- Los flujos de Groq (`pr-review.yml`, `edition-guard.yml`) omiten la llamada
  real cuando `GROQ_API_KEY` no está configurada, y son vías de aviso y
  automatización, no una prueba determinista de compatibilidad.
- Las pruebas unitarias usan un servidor simulado local y comprueban la forma de
  la petición; no pueden demostrar que un endpoint de terceros la acepte.

**Sin verificar** significa que no hay evidencia en este repositorio para esa
combinación de proveedor, modelo y modo. Trátala como desconocida y pruébala
antes de depender de ella en CI.

| Proveedor / modelo | `strict_schema: true` (`json_schema`) | `strict_schema: false` (`json_object` + esquema en el prompt) | Evidencia y notas |
| --- | --- | --- | --- |
| Groq `openai/gpt-oss-20b` | Verificado en el repositorio | Sin verificar | `ci/sam/pr-review.sb` y `ci/sam/edition-guard.sb` usan `strict_schema: true`; los flujos del repositorio los ejecutan en Groq con este modelo cuando `GROQ_API_KEY` está configurada. |
| Otros modelos de Groq | Sin verificar | Sin verificar | Mira la documentación de modelos de Groq y haz una llamada de prueba; no copies `strict_schema: true` a un modelo solo porque otro modelo de Groq lo admita. |
| OpenAI `gpt-4o-mini` | Sin verificar | Sin verificar | Solo aparece como ejemplo en [`.env.example`](../.env.example); ningún flujo ni prueba lo ejercita. |
| OpenRouter `anthropic/claude-3.5-sonnet` | Sin verificar | Sin verificar | Solo aparece como ejemplo en [`.env.example`](../.env.example); ningún flujo ni prueba lo ejercita. |
| Ollama local `llama3.2` | Sin verificar | Sin verificar | Solo aparece como ejemplo en [`.env.example`](../.env.example); ningún flujo ni prueba lo ejercita. |
| Cualquier otro endpoint compatible con OpenAI | Sin verificar | Sin verificar | Depende de la implementación del endpoint y del modelo que haya detrás. |
| Servidor simulado de las pruebas unitarias | Solo el formato | Solo el formato | `openaiCompatibleStrategy.test.ts` y `provider.test.ts` comprueban la petición y el manejo de la respuesta contra un servidor de pruebas; no es un modelo real. |

Los agentes con runner local (`opencode`, `claude`, `mock`) quedan fuera de esta
tabla: `strict_schema` es un ajuste exclusivo de proveedor y no se acepta en la
declaración de un agente. Claude recibe el esquema mediante `--json-schema`;
OpenCode recibe las instrucciones del esquema en su prompt.

## 3. Cómo elegir el modo

1. Empieza con `strict_schema: true` si la documentación del proveedor dice que
   admite `response_format` compatible con OpenAI con `type: "json_schema"` y el
   modelo concreto admite salidas estructuradas estrictas.
2. Si eso no está documentado o no has probado el modelo, deja `strict_schema`
   sin poner (`false`). Así se envía `type: "json_object"` más el esquema en el
   prompt. Confirma que el endpoint también acepta `json_object`.
3. Prueba el modo con una petición real antes de usarlo en CI:

   ```bash
   sam check --strict review.sb
   sam run review.sb --dry-run -- "small test input"
   sam run review.sb --json -- "small test input"
   ```

   Revisa el código de salida y la respuesta JSON. Un modo equivocado suele
   verse como `PROVIDER_HTTP_ERROR` con respuesta `400` (el endpoint rechazó la
   forma de la petición), o como `VALIDATION_ERROR`/`PARSE_ERROR` cuando el
   modelo no devolvió un JSON que encaje.
4. Si el endpoint rechaza `response_format` por completo, hoy no hay opción de
   protocolo para desactivarlo en un `use` con esquema. Usa un modelo o endpoint
   que acepte `json_object`, o usa `use unsafe` (que no envía `response_format`
   ni esquema) y valida la cadena en tu flujo o en el programa anfitrión. Sam no
   quita `response_format` por su cuenta sin avisarte.

Cuando esté comprobado que un proveedor no admite `json_schema` estricto y aun
así quieras usarlo, silencia la regla a propósito. Mejor una directiva acotada
que apagar la regla en todo el proyecto:

```sb
@ignore(lint/unenforced-schema)
provider Groq {
  protocol: "openai-compatible",
  base_url: env("GROQ_BASE_URL"),
  api_key: env("GROQ_API_KEY")
}
```

O configúralo en `sam.toml`:

```toml
[check.rules]
"lint/unenforced-schema" = "off"
```

No silencies la regla sin probar el endpoint; el aviso existe porque un endpoint
no estricto puede devolver texto o un JSON que ignora el esquema, y eso solo
falla al ejecutar.

## 4. Ejemplo rápido

[`examples/groq_review.sb`](../examples/groq_review.sb) es un flujo mínimo de
revisión con Groq. Usa `strict_schema: true` con el modelo verificado
`openai/gpt-oss-20b` cuando `.env` sigue [`.env.example`](../.env.example).

```bash
cp .env.example .env
# Set GROQ_API_KEY (and keep GROQ_MODEL=openai/gpt-oss-20b unless you verified another model).
sam check --strict examples/groq_review.sb
sam run examples/groq_review.sb --dry-run
sam run examples/groq_review.sb --json -- "diff --git a/a.txt b/a.txt ..."
```

Para el despliegue y los controles de coste de este ejemplo, consulta
[`ci-deployment.md`](./ci-deployment.md).
