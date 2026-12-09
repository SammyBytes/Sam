# run

Comando `sam run`: lee el `.sb`, prepara el flujo y lo ejecuta en un módulo
temporal.

## Uso

```bash
sam run review.sb "diff"
git diff | sam run review.sb
```

## API

- `args.ts` — `extractFlowArgs`.
- `input.ts` — `readSource`, `readPipedStdin`, `MissingSourceFileError`.
- `program.ts` — `prepareProgram` (parse, entry flow, coerción).
- `execute.ts` — `executeProgram` (codegen, módulo temporal, runtime global).
- `output.ts` — `reportResult` (string, JSON o error con exit code 1).
- `run.ts` — solo orquesta; no contiene lógica de ninguno de los anteriores.

## Qué garantiza

- El fichero temporal se borra siempre, incluso si el flujo falla.
- Un `Result` fallido escribe su error en stderr y sale con código 1.
- Leer stdin solo ocurre si no hay argumentos posicionales y stdin no es TTY.

## Qué no hace

- No implementa el parser ni el runtime; los usa a través de sus paquetes.

## Dependencias y errores

- `@sam-lang/compiler`, `@sam-lang/runtime`, `citty`, `zod`.
- `MissingSourceFileError` -> mensaje y exit 1.

## Compatibilidad

- Cambiar la forma de `reportResult` o los exit codes es breaking para scripts.
