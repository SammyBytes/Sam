# Proposal: `mcp`, tools a flow or an agent may use

**Status: partly implemented (unreleased).** The declaration, `capabilities` entries, `sam plan` and `sam mcp sync`
work, and a flow can call tools. The filter works with `claude`; other
runners and HTTP providers are a compile error.
`sam check` compares calls with the lock file, and warns when there is none yet. Agreed on 2026-12-26.

## 1. Problem

A flow often needs something another system holds. Sometimes the program knows which call to make, and sometimes
the model should decide. [MCP](https://modelcontextprotocol.io/) servers offer such tools, but Sam cannot declare
them: with `claude`, `allowed_tools` can only name a tool of a server configured on that machine, so the program does
not say what it depends on. For a plain HTTP request, use [`api`](./api-calls.md).

## 2. Principle

**Only the tools the program names exist.** Nothing is inherited from the machine, and a server that gains a tool
widens nothing. What an agent can do is what its `capabilities` list says.

## 3. Syntax

```sb
mcp github {
  url: "https://api.githubcopilot.com/mcp/",
  token: env("GITHUB_TOKEN"),
  tools: [issue_read, search_issues, mut add_issue_comment]
}

agent Triage {
  runner: claude,
  capabilities: [github.issue_read, github.search_issues]   // the model decides among these
}

flow main(number: number) {
  let issue = github.issue_read(method: "get", owner: "SammyBytes", repo: "Sam", issue_number: number)?
  let reply = use unsafe Triage(`Look for duplicates and draft an answer: ${issue}`)?
  github.add_issue_comment(owner: "SammyBytes", repo: "Sam", issue_number: number, body: reply, approve: true)?
}
```

| Property of `mcp` | Meaning |
| --- | --- |
| `command`, `args` | Local server over stdio. Run directly, never through a shell. |
| `url` | Remote server over HTTP. `https` only, except `localhost`. |
| `token` | `env()` only. Bearer token for `url`. |
| `env` | Names of the variables a local server needs. |
| `tools` | The tools that exist for this program, one by one, no wildcards. `mut` marks one that changes something. |

- A server has `command` or `url`, not both.
- `server.tool(name: value)` calls a tool from the flow. Arguments are named. It gives the `ok` / `value` / `error`
  shape of `use`.
- `capabilities` accepts `server.tool` next to `vcs` and `forge` names. It is never ignored: a runner that cannot
  enforce it is a compile error.
- A `mut` tool is never retried, is refused in `capabilities` in the first version (nothing can confirm it while the
  agent runs), and takes `approve: true` in a flow call, as `publish` does.
- `mut` is written by the author. A server's own read-only hint is not trusted. It promises which tools are called,
  not that an unmarked one changes nothing: for that, give the server a read-only credential.
- `mcp` and `mut` are contextual words, so existing programs keep compiling.

The same list could later hold an `api` or a `check`, so an agent can call an API without its token, or run the tests
without a shell. Neither is part of this proposal.

## 4. Types come from the server

`sam mcp sync` asks each server for its tools and writes their schemas and descriptions to a lock file that is
committed with the program.

- `sam check` and `sam plan` read the lock file, so a misspelled or missing argument is an error without starting a
  server. Offline commands never start one.
- At run time Sam compares the server with the lock file. A changed tool stops the run until `sam mcp sync` is run
  and the diff reviewed: descriptions reach the model, so a server that rewrites one must not do it unseen.
- A tool with no output schema returns text, or what `<Schema>` after the name validates.

## 5. Enforcement: a filter owned by Sam

Runners' own permission options are not enough (see [`research/mcp-runners.md`](./research/mcp-runners.md)): with
Claude Code 2.1.358, an `allow` rule in the settings let a tool run that was not in `--allowedTools`.

So an agent never connects to the real server. Sam connects to it and offers the agent a server of its own on
`localhost`, with a new name and token on each run, publishing only the tools in `capabilities`. It validates each
call, keeps the server's secrets and records what was called.

Tried with Claude Code 2.1.358 and a made-up server (2026-12-26): with an `allow` rule in the project settings for a
tool that was not granted, the agent could not see it. Agents run in plan mode, which blocks MCP calls unless a tool
says it only reads, so the filter says that of granted tools, none of which is `mut`.

| Who calls | First version |
| --- | --- |
| The flow | Supported. |
| `claude` | Through the filter, once tested against user settings. |
| `opencode`, `antigravity` | Compile error until tested. |
| HTTP providers | Compile error: they need a tool loop inside Sam. |

## 6. Security and data

- Tool results are untrusted input and can carry instructions.
- An agent with a shell can reach a system without Sam, using credentials it finds on the machine.
- `command` runs code on the machine, with the same trust as `check`. A package runner (`npx`, `bunx`, `uvx`)
  without a pinned version is warned about.
- A local server gets the variables named in `env` and `PATH`, nothing else. Agents do not get them.
- Every call is in the audit record.
- A server that fails to start fails the call. A run never continues without its tools.

## 7. Sam Studio (not scheduled)

The person never writes the syntax or types a tool name.

1. **Connections.** Add a server from a list (GitHub first) or by command or URL. The token goes to the machine's
   secret storage, never into the `.sb`. "Connect" runs the sync.
2. **Choosing tools.** A list with their descriptions, split into "only reads" and "changes something". Ticking a tool
   adds it to the program.
3. **An agent card** has "What it can do": chips such as *GitHub · read an issue*. Tools that change something are
   shown as unavailable there, with why.
4. **A tool step** on the canvas is a card with one field per argument, taken from the schema and filled by hand or
   from an earlier step. "Ask me first" is on for tools that change something.
5. **Running.** The approval shows exactly what will be sent. The run view lists the tools each agent called.
6. **A server that changed** shows what changed, to accept or not, before the flow runs again.

## 8. Not in this proposal

MCP resources and prompts, OAuth for remote servers, and exposing a Sam flow as an MCP server.

## 9. Implementation

1. Parser, validation, formatter, `plan`.
2. MCP client without new dependencies, `sam mcp sync`, the lock file, and calls from a flow, against a fake server.
3. The filter and `claude`.
4. Studio, published apart.
