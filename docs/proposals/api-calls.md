# Proposal: `api`, HTTP calls made by Sam

**Status: implemented in the compiler and CLI** (Studio card pending). The
`[api] allowed_hosts` list is applied by `sam run`; the output of `sam compile`
run on its own does not read `sam.toml`.

## 1. Problem

A flow can reason about data, but it cannot fetch it or deliver the result. A
`check` runs a fixed command string, so `curl` cannot take values from the flow.
Today every integration needs a wrapper script around `sam run`.

## 2. Principle

**Sam makes the request, not the model.** The program fixes the destination and
the credential. A model can only influence values that the program passes in,
and every one of them is typed.

## 3. Syntax

```sb
schema Claim {
  id: string,
  customer: string,
  text: string
}

schema Reply {
  subject: string,
  body: string
}

schema Receipt {
  id: string
}

api GetClaim(claimId: string) {
  method: "GET",
  base_url: env("CRM_URL"),
  path: "/claims/{claimId}",
  token: env("CRM_TOKEN"),
  returns: Claim
}

api SendReply(claimId: string, reply: Reply) {
  method: "POST",
  base_url: env("CRM_URL"),
  path: "/claims/{claimId}/replies",
  token: env("CRM_TOKEN"),
  body: reply,
  returns: Receipt,
  idempotency_header: "Idempotency-Key"
}

flow main(claimId: string) {
  let claim = call GetClaim(claimId)
  if (!claim.ok) { return claim }

  let draft = use Writer<Reply>(claim.value.text)
  if (!draft.ok) { return draft }

  return call SendReply(claimId, draft.value)
}
```

| Property | Required | Meaning |
| --- | --- | --- |
| `method` | yes | `GET`, `POST`, `PUT`, `PATCH` or `DELETE`. |
| `base_url` | yes | A literal or `env()`. `https` only; `http` is accepted for `localhost` and `127.0.0.1`. |
| `path` | yes | A literal. `{name}` is replaced by the parameter of that name. |
| `token` | no | `env()` only. Sent as `Authorization: Bearer <token>`. |
| `token_header` | no | Sends the raw token in this header instead. |
| `body` | no | The parameter sent as the JSON body. Not allowed with `GET`. |
| `returns` | no | Schema of the JSON response. Without it the value is empty. |
| `timeout` | no | Default `30s`. |
| `retries` | no | Default `0`, maximum 5. |
| `idempotency_header` | no | Header that carries a key generated once per `call` and repeated on its retries. |
| `max_calls` | no | Maximum calls in one run. Default `100`. |

`api` and `call` are **contextual** words, recognised only at the start of a
declaration and before a name in an expression. A program that uses them as
identifiers keeps compiling, so edition `2026` is enough
([`COMPATIBILITY.md`](../COMPATIBILITY.md) §2.1).

## 4. Semantics

- `call Name(args)` gives the same `ok` / `value` / `error` shape as `use`. A
  failure does not stop the run; the flow decides.
- A placeholder accepts `string` or `number`. The value is percent-encoded as a
  single path or query segment. Empty, `.` and `..` fail before any request.
- **Redirects are not followed**, so the token never reaches another host.
- A success is a `2xx` status. A response over 1 MiB, or one that does not
  match `returns`, is a failure. Fields not declared in `returns` are dropped
  before the value reaches the flow.
- Retries happen on `429`, `502`, `503`, `504` and connection errors. A method
  other than `GET` is retried only when `idempotency_header` is set.
- Exceeding `max_calls` fails the call without sending it.

## 5. Security and data

- A literal `token` is an error (`lint/literal-secret`).
- **Token variables are removed from the environment of agent and check
  processes.** Today a runner inherits all of `process.env`, so without this an
  agent with a shell could read the token.
- The token is redacted from errors, reports and logs. Reports record the name,
  method, status and duration of each call, never bodies.
- A response is untrusted input. Passing it to an agent allows prompt injection;
  give such agents no write access and no tools.
- New warning `lint/model-chosen-target`: a path placeholder comes from agent
  output, so the model picks which record is read or changed.
- **Limit:** this restricts `call` only. It does not stop an agent that already
  has network access through its own runner from reaching the network.

## 6. Offline commands

- `sam check` and `sam compile` never make requests.
- `sam run --dry-run` sends nothing and returns a synthetic value matching
  `returns`. `--dry-run-api` selects `pass` or `fail`, like `--dry-run-agent`.
- `sam plan` lists every `api`: method, destination (or the variable that holds
  it), credential variable and the steps that call it. `--json` adds an `apis`
  field.

## 7. Studio

A "Call an API" card, visually distinct when the method writes. A run that will
write shows the destinations and asks for confirmation. Rehearsal sends
nothing.

## 8. Not in this proposal

Webhooks that start a flow, OAuth authorisation flows, file uploads,
pagination, streaming and non-JSON bodies.

## 9. Implementation

1. Parser, validation, formatter, `check`, `plan`; `run` rejects `api` as not
   yet supported.
2. Runtime, dry run, environment stripping, redaction and `--json` records,
   tested against a local server, including redirect and token-leak cases.
3. Studio card and confirmation.

## 10. Decisions

Taken on 2026-12-25:

1. `sam.toml` can hold a host allow-list that is enforced at run time, whatever
   a `.sb` file says. Part of step 2.
2. The CLI needs no extra flag for writing calls: CI has nobody to confirm, and
   `sam plan` shows them.

Still open: corporate proxies and private certificate authorities must be tested
before this is advertised for them.
