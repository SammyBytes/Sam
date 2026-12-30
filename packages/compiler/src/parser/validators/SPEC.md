# Parser: semantic validation

Rules that need the whole program. The first one broken stops compilation.

| File | Checks |
| --- | --- |
| `validator.ts` | The order in which everything below runs |
| `declarations.ts` | One name per declaration |
| `capabilities.ts`, `fallbacks.ts`, `api.ts` | Those declarations |
| `types.ts` | Type names and enums |
| `names.ts` | A flow uses only what it declares, and calls only builtins and flows |
| `optional.ts` | Every read of an `optional` field has a `??` default |
| `flow/` | Statements, expressions, loops and builtins inside flows |

A new expression needs a case in `flow/expressions.ts`.
