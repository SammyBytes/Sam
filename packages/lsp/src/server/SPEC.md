# Language server

Transport-agnostic: JSON-RPC messages in, messages out through the host.

| File | Holds |
| --- | --- |
| `index.ts` | Lifecycle and dispatch |
| `features.ts` | One entry per language request |
| `documents.ts` | Open documents and their diagnostics |
| `params.ts` | Checked reading of what the client sends |

Client input is never trusted: a wrong shape answers `InvalidParams`.
