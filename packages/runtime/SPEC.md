# @sam-lang/runtime

Ejecuta agentes y flujos: estrategias locales, proveedores HTTP, capacidades,
concurrencia y resultados tipados.

## Uso

```ts
import { createRuntime } from "@sam-lang/runtime";

const sam = createRuntime(agents, providers, { workspace: process.cwd() });
const result = await sam.use("Reviewer", "texto", schema);
const spec = await sam.file("spec.md");
```

## API

- `createRuntime` — construye el runtime con los agentes declarados y, si se
  indica, el workspace de `file()`.
- `use` / `useUnsafe` — invocación de agente.
- `file` — lee un archivo de texto relativo al workspace con `readWorkspaceFile`;
  lanza `FileReadError` si la ruta escapa o el archivo no es válido.
- `mapParallel` — pool acotado y ordenado.
- `runCheck` — ejecuta un comando declarado con `check` y devuelve
  `{ ok, exit_code, output_tail }`; aplica el timeout y nunca lanza por fallos
  esperados.
- `Result`, `SamError` — resultados y errores.

## Qué garantiza

- Los errores siempre son `Result` tipados; no hay excepciones silenciosas.
- La cancelación se propaga a HTTP y a procesos hijos.

## Qué no hace

- No parsea `.sb` ni decide qué agente usar. Eso es del compilador y el host.

## Dependencias y errores

- `@sam-lang/spec`, `zod`.
- Códigos en `errors.ts` (`AGENT_*`, `INPUT_TOO_LARGE`, `WORKSPACE_NOT_FOUND`).

## Compatibilidad

- Cambiar `Runtime`, `AgentConfig` o los códigos de error es breaking.
