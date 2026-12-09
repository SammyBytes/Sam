# parser

Convierte tokens en el AST tipado de Sam y valida la estructura del programa.

## Uso

```ts
const ast = new Parser(tokenize(source)).parse();
const flow = resolveEntryFlow(ast);
```

## API

- `Parser` — `parse(): ProgramNode`.
- `parse*` por declaración: schema, provider, agent, flow.
- `validators` — reglas de alcance, control de flujo y llamadas.

## Qué garantiza

- Un AST estable por edición del lenguaje.
- Errores con línea y nombre de la declaración que falla.

## Qué no hace

- No genera código ni ejecuta. Tampoco lee ficheros: el parser recibe texto.

## Dependencias y errores

- `@sam-lang/spec`, lexer.
- `SyntaxError`, `ValidationError`.

## Compatibilidad

- Cambiar la forma del AST es breaking para codegen y para `sam ast`.
