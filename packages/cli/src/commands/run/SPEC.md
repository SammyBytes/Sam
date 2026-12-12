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
- `program.ts` — `prepareProgram` (parse, entry flow, coerción);
  `InvalidFlowArgsError` separa argumentos inválidos de errores de fuente.
- `execute.ts` — `executeProgram` (codegen, módulo temporal, runtime global,
  usage y `runtime.dispose()`).
- `output.ts` — `reportResult` (string, JSON o error con el exit code de su
  categoría).
- `run.ts` — solo orquesta; no contiene lógica de ninguno de los anteriores.

## Qué garantiza

- El fichero temporal se borra siempre, incluso si el flujo falla.
- El runtime se destruye siempre, así que no quedan procesos de runner vivos.
- Un `Result` fallido escribe su error en stderr y sale con el código estable de
  su categoría (`2` uso, `3` compilación, `4` agente, `5` timeout, `6`
  provider, `7` permisos, `8` capability, `9` presupuesto, `10` fichero).
- Un `check` con `ok: false` es dato, no un `Result` fallido: se imprime como
  JSON y el comando sale `0` si el flujo lo devuelve.
- Leer stdin solo ocurre si no hay argumentos posicionales y stdin no es TTY.

## Qué no hace

- No implementa el parser ni el runtime; los usa a través de sus paquetes.

## Dependencias y errores

- `@sam-lang/compiler`, `@sam-lang/runtime`, `citty`, `zod`.
- `MissingSourceFileError` e `InvalidFlowArgsError` -> exit `2`; errores de
  parseo/codegen -> exit `3`; errores de agente -> `errorCategory`. La tabla
  completa está en el README.

## Compatibilidad

- Cambiar la forma de `reportResult` o los exit codes es breaking para scripts.
