# Parser: `agent`

Parses and validates one `agent` declaration.

| File | Holds |
| --- | --- |
| `index.ts` | `parseAgent`, the declaration itself |
| `values.ts` | Reading a value, including `permissions` and `capabilities` |
| `properties.ts` | The table of properties: add a property here |
| `types.ts` | The shape each value must have |
| `rules.ts` | Rules across properties |
| `runnerRules.ts` | What each runner can guarantee |

Every rule fails at compile time with the agent's name and line; nothing is
silently ignored.
