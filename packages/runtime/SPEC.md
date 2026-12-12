# @sam-lang/runtime

Ejecuta agentes y flujos: estrategias locales, proveedores HTTP, capacidades,
concurrencia y resultados tipados.

## Uso

```ts
import { createRuntime } from "@sam-lang/runtime";

const sam = createRuntime(agents, providers, { workspace: process.cwd() }, capabilities);
const result = await sam.use("Reviewer", "texto", schema);
const spec = await sam.file("spec.md");
```

## API

- `createRuntime` — construye el runtime con los agentes declarados, el
  workspace de `file()` y las capabilities registradas.
- `use` / `useUnsafe` — invocación de agente. En éxito, el `Result` puede traer
  `vcs: { path, branch }` cuando una capability `vcs` creó un worktree y
  `forge: { pr_url, number? }` cuando `publish: pr` abrió un pull request.
  `forgeFetch` y `forgeApiBaseUrl` permiten inyectar el cliente HTTP del forge.
- `vcs` — adaptador `git`: prepara un worktree bajo `root` (relativo al repo
  root), hace checkout de `base` y conserva path/branch para el flujo. Si la
  capability declara `verify`, el runtime ejecuta cada comando en el worktree
  antes de dar éxito; un fallo conserva el worktree y devuelve
  `CAPABILITY_ERROR` con `outcome: "rejected"`. `publish: commit|push` hace
  commit y push del branch; `publish: pr` requiere una capability `forge` y
  devuelve `res.forge.pr_url`.
- `file` — lee un archivo de texto relativo al workspace con `readWorkspaceFile`;
  lanza `FileReadError` si la ruta escapa o el archivo no es válido.
- `mapParallel` — pool acotado y ordenado.
- `createRunnerSupervisor` — registra procesos locales y mata el grupo completo
  en timeout, abort o salida. La concurrencia es ilimitada por defecto; con
  `maxConcurrentPerRunner` se acota por runner y modelo. `createRuntime` crea uno
  si no se inyecta `runnerSupervisor`; `runtime.dispose()` libera los procesos
  que sigan vivos.
- `runCheck` — ejecuta un comando declarado con `check` y devuelve
  `{ ok, exit_code, output_tail }`; aplica el timeout y nunca lanza por fallos
  esperados.
- `createUsageCollector` / `FlowUsageReport` — tokens y coste por agente y por
  ejecución, sin cambiar la firma de `use`. `getUsageReport()` y `resetUsage()`
  los exponen; ver `src/usage/SPEC.md`.
- `Result`, `AgentError`, `FlowError` — resultados y errores tipados.
- `errorCategory(code)` — clasifica un `error.code` en una categoría estable
  (`usage`, `agent`, `timeout`, `provider`, `permission`, `capability`,
  `budget`, `file`, `internal`) para que los hosts mapeen exit codes sin
  duplicar listas.

## Qué garantiza

- Los errores siempre son `Result` tipados; no hay excepciones silenciosas.
- Cada error lleva un `code` estable; `errorCategory` nunca falla ante un código
  nuevo (cae en `internal`).
- La cancelación se propaga a HTTP y a procesos hijos.
- Tras un `dispose`, no queda ningún proceso hijo iniciado por Sam. Los runners
  actuales son one-shot: el supervisor no reutiliza sesiones, solo limpia y
  opcionalmente acota concurrencia.

## Qué no hace

- No parsea `.sb` ni decide qué agente usar. Eso es del compilador y el host.
- No aplica presupuestos ni presenta informes; recoge los datos y el host los
  formatea.
- No define exit codes: define categorías. El CLI traduce categorías a números.

## Dependencias y errores

- `@sam-lang/spec`, `zod`.
- Códigos en `errors.ts`; categorías en `errorCategory`. La tabla de exit codes
  del CLI está en el README.

## Compatibilidad

- Cambiar `Runtime`, `AgentConfig` o los códigos de error es breaking.
