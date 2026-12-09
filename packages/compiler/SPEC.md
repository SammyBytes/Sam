# @sam-lang/compiler

Convierte un programa `.sb` en TypeScript: léxico, parseo, validación y
generación de código. No ejecuta nada.

## Uso

```ts
import { Parser, generateCode, tokenize } from "@sam-lang/compiler";

const ast = new Parser(tokenize(source)).parse();
const ts = generateCode(ast, { sourceDir: "." });
```

## API

- `tokenize` / `lexer` — texto a tokens.
- `Parser` / `parser` — tokens a AST tipado.
- `generateCode` / `codegen` — AST a TypeScript.
- `resolveEntryFlow`, `coerceCliArgs` — selección de flujo y argumentos.

## Qué garantiza

- Depende solo de `@sam-lang/spec` y `zod`; nunca del runtime.
- Mismo AST y mismo código para la misma entrada.

## Qué no hace

- No ejecuta flujos, no lee entorno ni red. Eso vive en el runtime y el host.

## Dependencias y errores

- `@sam-lang/spec`, `zod`.
- `SyntaxError` / `ValidationError` con línea y nombre de declaración.

## Compatibilidad

- Cambiar el AST público o el TypeScript emitido es breaking.
