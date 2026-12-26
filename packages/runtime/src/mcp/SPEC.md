# `mcp`: the client side

Talks to the servers an `mcp` declaration names. Used by `sam mcp sync` and by the calls a flow makes.

| File | What it does |
| --- | --- |
| `client.ts` | Version negotiation and `tools/list` |
| `stdio.ts` | A local server, one JSON message per line |
| `http.ts` | A remote server, JSON or an event stream |
| `headers.ts` | Arguments a stateless server wants repeated as headers |
| `caller.ts` | A run's tool calls: lock comparison, approval, result |
| `filter.ts` | The server an agent talks to: the granted tools only |
| `lock.ts` | The reviewed shape of each declared tool |

## Rules

- A local server is run directly, never through a shell, with `PATH` and the variables named in `env` only. Its
  log is discarded.
- A redirect is not followed, so a token never reaches another host.
- Everything a server says is data. Its words are cut short and stripped of the token before they are printed.
- Messages, pages and waiting time are bounded.
