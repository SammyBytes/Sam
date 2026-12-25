# Runtime data privacy

Keeps chosen values away from models. Rules:
[`docs/proposals/security.md`](../../../../docs/proposals/security.md), S4.

## Contract

- `sensitive(schema)` marks a field. The runtime learns the marked values of
  every `api` response and agent answer that uses that schema.
- Every prompt and system prompt has those values replaced by placeholders such
  as `<nationalId_1>`; answers get the real values back.
- `createProtector(target)` adapts the operator's tool, which also sees every
  text bound for a model. If it fails, the model is not called.

## Limits

Sam keeps no lists of names or patterns. Unmarked free text goes as it is
without a protector. A model with tools or file access can read data that never
passed through Sam, and files it writes keep the placeholders.
