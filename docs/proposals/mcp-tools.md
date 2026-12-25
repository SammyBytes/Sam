# Proposal: `mcp`, tools a flow or an agent may use

**Status: proposed, not implemented.** The compiler does not accept any of the
syntax below.

## 1. Problem

A flow often needs something another system holds: sometimes the program knows
which call to make, and sometimes the model should decide.
[MCP](https://modelcontextprotocol.io/) servers offer such tools. Sam cannot
declare them: with `claude`, `allowed_tools` can name a tool of a server
configured on that machine, so the program does not say what it depends on.

For a plain HTTP request, use [`api`](./api-calls.md).

## 2. Principle

**Only the tools the program names exist.** Nothing is inherited from the
machine, and a server that gains a tool does not widen anything.

## 3. Syntax

One `mcp` block per server says how to reach it and which of its tools may be
used.

```sb
mcp crm {
  command: "crm-mcp",                     // or url + token: env(...)
  env: "CRM_URL, CRM_TOKEN",
  read: "get_claim, search_claims",       // only look things up
  write: "add_note"                       // change something
}

agent Support {
  runner: claude,
  model: "sonnet",
  can_call: "crm.get_claim, crm.search_claims"   // the model decides
}

flow main(claimId: string) {
  let claim = call crm.get_claim<Claim>(id: claimId)   // the flow decides
  if (!claim.ok) { return claim }
  return use unsafe Support(claimId)
}
```

| Property | Meaning |
| --- | --- |
| `command` | Local server over stdio. Run directly, never through a shell. |
| `args` | Its arguments, split on spaces. |
| `env` | Names of the variables the server needs. |
| `url` | Remote server over HTTP. `https` only, except `localhost`. |
| `token` | `env()` only. Bearer token for `url`. |
| `read` | Tools that only look things up. |
| `write` | Tools that change something. |

- A server has `command` or `url`, not both.
- `read` and `write` list tool names one by one. **Wildcards are not accepted.**
  A tool in neither list does not exist for the flow or for any agent.
- `call server.tool<Schema>(name: value)` gives the same `ok` / `value` /
  `error` shape as `use`. Without `<Schema>` the value is the text returned.
- A `write` tool is never retried, and Studio asks before a run that can use one.
- `can_call` on an agent lists `server.tool` names. It is never ignored: a runner
  that cannot enforce it is a compile error.
- `mcp` is a contextual word, so existing programs keep compiling.

`read` is the word of whoever writes the program. Sam cannot check it: it
promises that only the listed tools are called, not that a `read` tool changes
nothing. For that, give the server a read-only credential.

**Trade-off:** arguments are typed by the server, so `sam check` cannot tell a
misspelled one. The call fails at run time, before it is sent. Declaring every
tool with its types would catch it earlier and was judged too long to write.

`call server.tool` and named arguments are new syntax; their cost in the parser
has not been estimated.

## 4. Enforcement: a filter owned by Sam

Runners' own permission options are not enough (see
[`research/mcp-runners.md`](./research/mcp-runners.md)). With Claude Code 2.1.358,
an `allow` rule in the settings let a tool run in `dontAsk` although it was not
in `--allowedTools`.

So an agent never connects to the real server. Sam connects to it, and offers the
agent a server of its own on `localhost`, with a new name and token on each run,
that publishes only the tools in `can_call`. It validates each call, keeps the
server's secrets, does not retry writes and records what was called. `call` and
the future tool loop use the same code directly.

The filter is **not built or tested**.

| Who calls | First version |
| --- | --- |
| The flow (`call`) | Supported. |
| HTTP providers | Needs a tool loop inside Sam: a lightweight agent. To be decided. |
| `claude` | Through the filter, once tested. |
| `opencode` | Compile error until tested. It allows everything by default. |
| `antigravity` | Compile error. Its `mcp(*)` denial stays. |

## 5. Security and data

- Tool results are untrusted input and can carry instructions. Do not combine
  tools with write access to the workspace without reviewing the risk.
- An agent with a shell can reach a system without Sam, using credentials it
  finds on the machine. `can_call` together with shell access is not read-only.
- `command` runs code on the machine, with the same trust as `check`. A new
  warning flags a package runner (`npx`, `bunx`, `uvx`) without a pinned
  version.
- The server process gets the variables named in `env` and `PATH`, nothing else.
  Agents do not get them.
- The filter listens on `localhost` only, needs the run's token and closes when
  the run ends.
- A server that fails to start fails the call. It never continues without its
  tools.

## 6. Offline commands

`sam check`, `compile`, `plan` and `run --dry-run` never start a server.
`sam plan` lists each server (command or host), its tools and each agent's.

## 7. Studio

Servers are added once and tools are ticked per agent. A card with tools shows
which system it can reach.

## 8. Not in this proposal

MCP resources and prompts, OAuth for remote servers, discovering tools from a
server, and exposing a Sam flow as an MCP server.

## 9. Implementation

1. Parser, validation, formatter, `check`, `plan`.
2. MCP client without new dependencies, and `call`, with a fake server for tests.
3. The tool loop for HTTP providers, if decided.
4. The filter and `claude`, after testing it against user settings.
5. `opencode`, then `antigravity`, each after its own tests.
6. Studio.

## 10. Decisions

Taken on 2026-12-25:

- `--strict-mcp-config` applies to **every** `claude` agent. Done in PR #211.
- One `mcp` block per server with `read` and `write` lists; agents use
  `can_call`.

Still open:

1. Is the lightweight agent built?
2. May `can_call` name a `write` tool? Recommended: not in the first version,
   since nothing can confirm it while the agent runs.
3. Should reports list each tool call? Recommended: yes, the filter sees them.
4. Should an organisation be able to restrict servers in `sam.toml`, together
   with the host allow-list of the `api` proposal?
