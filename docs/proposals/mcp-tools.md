# Proposal: `mcp`, tools an agent may use

**Status: proposed, not implemented.** The compiler does not accept any of the
syntax below.

## 1. Problem

An agent often needs to look something up while it works, and the model should
decide when. [MCP](https://modelcontextprotocol.io/) servers provide such
tools. Sam cannot declare them: with `claude`, `allowed_tools` can name a tool
of a server configured on that machine, so the program does not say what it
depends on and behaves differently elsewhere.

When Sam makes a call the program already knows about, use
[`api`](./api-calls.md) instead. It is cheaper and predictable.

## 2. Principle

**An agent gets exactly the tools the program names.** Nothing is inherited from
the machine.

## 3. Syntax

```sb
mcp crm {
  command: "crm-mcp",
  args: "--read-only",
  env: "CRM_URL, CRM_TOKEN"
}

mcp knowledge {
  url: "https://knowledge.example.com/mcp",
  token: env("KNOWLEDGE_TOKEN")
}

agent Support {
  runner: claude,
  model: "sonnet",
  tools: "crm.get_claim, crm.search_claims, knowledge.search"
}
```

| Property | Meaning |
| --- | --- |
| `command` | Local server over stdio. Run directly, never through a shell. |
| `args` | Its arguments, split on spaces. |
| `env` | Names of the variables the server needs. |
| `url` | Remote server over HTTP. `https` only, except `localhost`. |
| `token` | `env()` only. Bearer token for `url`. |

A server has `command` or `url`, not both. `tools` on an agent lists
`server.tool` names; **wildcards are not accepted**, so a server that gains a
tool does not widen any agent. `mcp` is a contextual word, so existing programs
keep compiling.

## 4. Support by runner

| Runner | First version |
| --- | --- |
| `claude` | Supported. |
| `antigravity` | Compile error. Its `mcp(*)` denial stays. |
| `opencode` | Compile error. |
| HTTP providers | Compile error. They need a tool loop inside Sam: a later proposal. |

`tools` is never silently ignored.

## 5. Claude mapping

- `--mcp-config` with a temporary file (mode `0600`, deleted after the call)
  holding only the servers that agent uses, with variables by reference, so no
  secret appears in the arguments or the file.
- `--allowedTools mcp__<server>__<tool>` for each listed tool.
- `--strict-mcp-config` **on every `claude` agent**, with or without `tools`.

Today Sam passes neither MCP flag, so Claude loads whatever servers the machine
has configured. Whether an agent can actually call them depends on that
machine's permission settings. The last point closes this, and it is a
behaviour change: a program that relies on an inherited server through
`allowed_tools` must declare it. It needs a CHANGELOG entry.

**To verify before implementing** (none of these has been tested): that listed
MCP tools are callable under `--permission-mode plan`; that unlisted tools are
refused even when the user's settings allow them; and that `--mcp-config`
expands variable references.

## 6. Security and data

- A tool may change a remote system, and Sam cannot tell from its name. Read
  only agents are **read-only for your files, not for the tools you give them**.
  Documentation and Studio must say so.
- Tool results are untrusted input and can carry instructions. Do not combine
  tools with write access to the workspace without reviewing the risk.
- `command` runs code on the machine, with the same trust as `check`. A new
  warning flags a package runner (`npx`, `bunx`, `uvx`) without a pinned
  version.
- Server variables must be present in the runner process for Claude to start
  the server, so an agent with a shell could read them. Sam removes from each
  agent's environment the variables of the servers it does not use.
- A server that fails to start fails the agent call. It never continues without
  its tools.

## 7. Offline commands

`sam check`, `compile`, `plan` and `run --dry-run` never start a server.
`sam plan` lists each server (command or host) and each agent's tools.

## 8. Studio

Servers are added once and tools are ticked per agent. A card with tools shows
which system it can reach.

## 9. Not in this proposal

MCP resources and prompts, OAuth for remote servers, discovering tools from a
server, and exposing a Sam flow as an MCP server.

## 10. Implementation

1. A test of the three points in §5 with the real CLI. It costs model calls.
2. Parser, validation, formatter, `check`, `plan`.
3. Claude runtime, strict configuration, environment handling and a fake MCP
   server for tests.
4. Studio.

## 11. Decisions

Taken on 2026-12-25: `--strict-mcp-config` applies to **every** `claude` agent,
with or without `tools`.

Still open:

1. Should reports list each tool call? It needs Claude's streaming output.
   Recommended: yes, after step 3, since auditors will ask.
2. Should an organisation be able to restrict servers in `sam.toml`, together
   with the host allow-list of the `api` proposal?
