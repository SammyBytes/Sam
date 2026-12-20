# @sam-lang/compiler

The **bootstrap TypeScript compiler** for the Sam (`.sb`) DSL, version `0.13.0`.

> **Reference implementation:** this TypeScript compiler is the supported way
> to compile Sam today. A self-hosted compiler written in Sam (`.sb`) is
> post-1.0 work; if it ever replaces this package, that change will follow the
> [compatibility and deprecation policy](../../docs/COMPATIBILITY.md).

## What it does

It exposes the Lexer → Parser → Codegen pipeline plus the helpers used by direct
execution:

- `tokenize(source)` — lexer with line/column tracking.
- `Parser` — recursive-descent parser producing a typed AST for `provider`,
  `schema`, `agent`, `flow`, and `private flow` declarations, contextual
  `vcs`/`forge`/`sandbox` capabilities, including sequential `for` loops with
  `break` and `continue`, runtime `check` declarations, and bounded `loop`
  expressions with `stop`.
- `generateCode(ast, options?)` — emits TypeScript with Zod schemas,
  `createRuntime(...)` provider/agent configurations from `@sam-lang/runtime`,
  and async flow functions. Supports `useGlobalRuntime` for ephemeral execution
  and `sourceDir` for securely resolving `system_prompt_file` paths relative to
  the `.sb` file.
- `resolveEntryFlow(ast, requestedFlow?)` — applies `--flow`, `main()`, and
  single-public-flow entry resolution.
- `coerceCliArgs(flow, rawArgs, stdinText?)` — validates arity and coerces
  positional arguments to `string`, `number`, or `boolean`.
- `buildSemanticModel(ast)` — builds the shared semantic model of
  declarations, scopes, best-effort types and resolved references consumed by
  the LSP and editor tools.

Agent invocation is emitted as `sam.use(agent, prompt, schema)` or
`sam.useUnsafe(agent, prompt)`, so the generated code delegates process
execution, timeouts, output parsing, and schema validation to the runtime SDK.

## Usage

The command surface lives in `@sam-lang/cli`. From the monorepo root:

```bash
bun run sam run examples/opencode_smoke.sb
bun run sam compile ci/sam/pr-review.sb > /dev/null
bun run sam compile examples/full_pipeline.sb -o dist/release.ts
bun run sam ast examples/complex_program.sb
```

Check the CLI version:

```bash
bun run sam --version
# 0.13.0
```

Or import the API programmatically:

```ts
import { generateCode, Parser, tokenize } from "@sam-lang/compiler";

const ast = new Parser(tokenize(source)).parse();
const output = generateCode(ast);
```

Generated files import `zod` and `@sam-lang/runtime`. Inside the monorepo both
resolve through the workspace; outside it, install them alongside the generated
artifact. Direct execution instead injects both dependencies into `globalThis`.

## Tests

```bash
bun test
```

## Status

Version `0.13.0` is a pre-1.0 release: the documented behavior is intended to hold, but it is not yet frozen. It covers providers, schemas,
agents, flows, `let` / `if` / `else` / `return`, `for` / `break` / `continue`, bounded concurrency with `with { parallel, ordered }`,
runtime `check` commands, bounded `loop` expressions with `stop` and
`stop_reason`,
template literals, array types and literals, enum types written as string
literals joined with `|` (`verdict: "a" | "b"`), contextual `vcs`/`forge`
capabilities and `capabilities: [...]` references, the `chunk()` runtime
builtin, `file()` workspace reads,
`max_input_chars` prompt limits, safe and unsafe agent invocation, `env()`
expansion across provider and agent properties, sanitized `system_prompt_file`
Markdown loading, HTTP provider agent validation, entry flow resolution, and CLI
argument coercion used by `sam run`.

Additional provider protocols and richer model integrations are post-1.0 work.
This package remains the supported way to compile `.sb` files.
