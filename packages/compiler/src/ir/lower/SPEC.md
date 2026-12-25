# Lowering

AST of one flow to `FlowIR`.

| File | Holds |
| --- | --- |
| `index.ts` | `lowerFlow` |
| `statement.ts`, `expression.ts` | One case per node type |
| `loops.ts` | The four loop forms; helper names are taken here in source order |
| `names.ts` | Collision-free, deterministic helper names |

A new statement or expression needs a case here and in each backend.
