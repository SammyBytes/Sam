# `sam mcp`

| File | What it does |
| --- | --- |
| `index.ts` | The command and its exit codes |
| `sync.ts` | Reads the program, asks each server, writes `<file>.mcp.lock.json` |

## Rules

- `sync` starts local servers and sends tokens, so it says what it is about to do first.
- A host outside `[mcp] allowed_hosts` is refused before any token is read.
- The lock file is written only when every server answered and had every declared tool.
