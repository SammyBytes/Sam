# Proposal: controls for AI risks

**Status: S1 to S5 are implemented; S6 and S7 are proposed.** S2 follows values inside one flow only. Current guarantees are in
[`SECURITY_AND_DATA.md`](../SECURITY_AND_DATA.md).

## 1. Stance

Prompt injection has no reliable prevention, and OWASP says so. The goal is:
**a model that has been fooled still cannot do harm.** Controls are enforced by
Sam's code, never by asking a model.

Sam has an advantage: it sees the whole flow before running it.

## 2. References

[OWASP Top 10 for LLM Applications 2026](https://genai.owasp.org/top-10-for-llm-applications-2026/)
and [for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/).
They are risk guides, not a certification. Sam documents its controls against
them and does not claim compliance.

## 3. Controls

### S1. No inherited secrets or tools

Agents and checks receive only the variables they need; `claude` runs with
`--strict-mcp-config`. Covers ASI03 and ASI04. Details in
[`api-calls.md`](./api-calls.md) and [`mcp-tools.md`](./mcp-tools.md).

### S2. Rule of two

A step is dangerous when it has all three: **untrusted input**, **sensitive
data**, and **a way to change or send something**. The compiler follows values
through the flow and reports it.

- *Untrusted:* flow arguments from an event, `api` and tool results, files,
  records read from a [`store`](./store.md) (proposed), and anything an agent produced after reading them.
- *Sensitive:* fields marked `sensitive`, and results of a source declared so.
- *Change or send:* workspace writes, writing `api` calls, tools, network.

```
error: agent 'Support' reads untrusted text from GetClaim, sees sensitive data
       and can send it with crm.reply. Remove one, or approve it with `approve`.
```

It is a warning first and an error under `--strict`
([`COMPATIBILITY.md`](../COMPATIBILITY.md) §2.1). The analysis is conservative
and can report flows that are safe. Covers LLM01, ASI01, ASI02.

### S3. Human approval

```sb
let ok = approve "Send this reply?" (draft.value)
if (!ok.ok) { return ok }
call SendReply(claimId, draft.value)
```

Shows the **exact data** that will be used, not a model's summary of it.
Without a terminal or an approver it denies. Under `serve` the run waits until
someone answers through an authenticated request. Covers LLM03 and ASI09.

### S4. Sensitive data

Sam keeps **no lists of names, numbers or patterns**. Finding personal data is
the operator's job and their tools'. Sam supplies two points:

**a. Declared fields.** The author of the flow marks them:

```sb
schema Claim {
  claimId: string,
  nationalId: string sensitive,
  account: string sensitive,
  text: string
}
```

When a value of that schema reaches a model, each marked field is replaced by a
placeholder (`<nationalId_1>`). Sam restores the real value in `api` calls and
in the result. No detection, so it is deterministic.

**b. The operator's protector.** Free text, such as `text` above, cannot be
covered by marking. The operator plugs in their own tool, configured outside
the program:

```toml
[data]
protector = "https://dlp.internal/protect"   # or a local command
on_error = "deny"
```

It receives every text bound for a model and returns it with replacements and
their mapping. If it fails, the call does not happen. It is an adapter, so
changing tools changes no flow.

**Limits:** without a protector, free text goes as it is. A model with tools or
file access can read data that never passed through Sam. A model may also
infer a value from its context. Covers LLM02.

### S5. Audit record

One append-only entry per step: run, agent, model, adapter, tools and `api`
calls, approvals and who gave them, and hashes of inputs and outputs. Content
is stored only if the operator enables it, and after protection. Entries are
chained by hash so that edits show. Covers ASI09 and ASI10.

### S6. Sandbox

Network off and only the working copy mounted, as proposed in
[PR #138](https://github.com/SammyBytes/Sam/pull/138). Covers ASI05.

### S7. Output hygiene

Schemas validate every value that drives a branch or a call. Invisible Unicode
is removed from untrusted input. Covers LLM01 and LLM10.

## 4. Coverage

| Risk | Control | Left open |
| --- | --- | --- |
| LLM01, ASI01 injection, goal hijack | S2, S3, S7 | Injection itself |
| LLM02 disclosure | S4, S1 | Undeclared free text without a protector |
| LLM03, ASI02 agency, tool misuse | S2, S3, strict tools | What a tool does on its server |
| ASI03, ASI04 identity, supply chain | S1, pinned versions | Per-agent identities |
| LLM06, ASI08 consumption, cascades | Existing round and token limits | Daily caps outside `serve` |
| LLM07 misinformation | Reviewer agents, `check` | No truth guarantee |
| ASI05 code execution | S6 | Until S6, only read-only mode |
| ASI09 over-trust | S3, S5 | Reviewer fatigue |
| ASI06, ASI07 | Values are typed; with [`store`](./store.md) (proposed), records read back count as untrusted | Intent is not validated; a stored injection persists |

LLM04, LLM05, LLM08 and LLM09 are not addressed here.

## 5. How each is proven

Every control has tests that try to break it: a planted instruction in a fake
`api` response, a token the agent tries to read, a protector that fails, an
approval with no approver. A control without such a test is not documented as
one.

## 6. Order

S1, then S3 and S4a, then S2, S4b and S5, then S6. All of them build on
[`adapters.md`](./adapters.md): a control counts only where the adapter
enforces it.

## 7. Decisions

Taken on 2026-12-25:

1. S2 starts as a warning, until its false positives are known.
2. An organisation can require S3 and S5 in `sam.toml`, and a flow cannot opt
   out.
