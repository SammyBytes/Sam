# codegen

Convierte el AST en TypeScript ejecutable por el runtime de Sam.

## Uso

```ts
const ts = generateCode(ast, { sourceDir: ".", useGlobalRuntime: true });
```

## API

- `generateCode(ast, options?)` — punto de entrada.
- `generateAgent`, `generateProvider`, `generateSchema`, `generateFlow`.
- `systemPromptFile` — carga y sanea un prompt en compilación.

## Qué garantiza

- Nombres de variables deterministas y sin colisiones.
- El código emitido no contiene valores de secretos: solo `env("NOMBRE")`.
- Cualquier runner sobre el que se emite código existe en `spec`.

## Qué no hace

- No ejecuta el código ni resuelve el entorno.

## Dependencias y errores

- AST, `@sam-lang/spec`.
- `CodegenError` para propiedades imposibles de emitir.

## Compatibilidad

- Cambiar el código emitido de forma observable es breaking.
