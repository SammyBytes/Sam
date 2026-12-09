# lexer

Convierte el texto `.sb` en una lista de tokens con línea y columna.

## Uso

```ts
const tokens = tokenize('agent A { runner: mock }');
```

## API

- `tokenize(source: string): Token[]`
- `Token`, `TokenKind` — tipos compartidos con el parser.
- `Scanner` — cursor interno de caracteres.

## Qué garantiza

- Los comentarios `//`, los strings y los templates no se confunden.
- Todo token lleva la línea de origen para los errores.

## Qué no hace

- No valida gramática ni construye AST. Eso es del parser.

## Dependencias y errores

- Sin dependencias. Emite `SyntaxError` con línea y carácter inesperado.

## Compatibilidad

- Añadir un token es compatible; renombrarlo o cambiar su forma es breaking.
