# pipeline

Compone las etapas del compilador con el patrón Composite: una etapa y un grupo
de etapas se tratan igual.

## Uso

```ts
const compiler = sequence("compiler", lex, parse, validate, emit);
const output = compiler.run(source);
```

## API

- `Pass<TIn, TOut>` — contrato de una etapa (`name`, `run`).
- `pass(name, fn)` — etapa a partir de una función.
- `PassSequence` / `sequence` — grupo que también es un `Pass`.

## Qué garantiza

- Las etapas se ejecutan en orden; la primera que falla detiene la cadena.
- La lista de etapas se copia: mutar el array original no cambia el pipeline.
- Un grupo se puede anidar como cualquier etapa.

## Qué no hace

- No conoce etapas concretas ni el AST. Solo depende del contrato `Pass`.

## Dependencias y errores

- Sin dependencias. Propaga el error de la etapa que falla.

## Compatibilidad

- Cambiar `Pass` o `PassSequence` es breaking para el compilador.
