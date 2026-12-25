# codegen

Turns the AST into TypeScript executable by the Sam runtime.

## Usage

```ts
const ts = generateCode(ast, { sourceDir: ".", useGlobalRuntime: true });
```

## API

- `generateCode(ast, options?)` — entry point.
- `generateAgent`, `generateProvider`, `generateSchema`, `generateFlow`.
- `systemPromptFile` — loads and sanitizes a prompt at compile time.

## Layout

`index.ts` orders the sections; `declarations.ts` has one emitter per kind of
declaration (add new kinds there); `imports.ts` and `runtimeCall.ts` write the
header and the `createRuntime` line.

Flows are lowered to the IR (`../ir`) first; `generators/flow/emit*.ts` only
write that IR as TypeScript. Decisions about names, loops and `return` belong in
the lowering, not here.

## What it guarantees

- Deterministic, collision-free variable names.
- The emitted code contains no secret values: only `env("NAME")`.
- Any runner it emits code for exists in `spec`.

- `instrument: true` tags each agent call and `check` with its node id and
  emits control-flow markers, for `sam run --events`. It is off by default; with
  it off the output is identical to previous versions, so compiled binaries
  carry no instrumentation.
## What it does not do

- It does not execute the code or resolve the environment.

## Dependencies and errors

- AST, `@sam-lang/spec`.
- `CodegenError` for properties that cannot be emitted.

## Compatibility

- Changing the emitted code in an observable way is breaking.
