# Runtime `api` calls

Sends the HTTP request behind `call Name(args)`. Sam makes it, never a model:
the program fixes destination and credential, and only typed parameter values
vary. Full rules: [`docs/proposals/api-calls.md`](../../../../docs/proposals/api-calls.md).

## Contract

- `defineApi(definition)` registers the token as a secret, so no agent or check
  process inherits it.
- `createApiClient({ allowedHosts, onCall })` returns the `call` of one run. It
  returns a `Result` and never throws for a failed request.

## Guarantees

- `https` only, or `http` on this machine; no redirects.
- A path value stays one encoded segment; empty, `.` and `..` send nothing.
- At most 1 MiB is read, and only fields of `returns` reach the flow.
- Retries (429, 502, 503, 504, connection) repeat a write only with an
  idempotency key.
- Errors and call records hold names, status and duration, never bodies,
  values or headers.
