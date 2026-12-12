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

## What it guarantees

- Deterministic, collision-free variable names.
- The emitted code contains no secret values: only `env("NAME")`.
- Any runner it emits code for exists in `spec`.

## What it does not do

- It does not execute the code or resolve the environment.

## Dependencies and errors

- AST, `@sam-lang/spec`.
- `CodegenError` for properties that cannot be emitted.

## Compatibility

- Changing the emitted code in an observable way is breaking.
