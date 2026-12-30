# Stores

Keeps the records of a flow between runs. Design:
[`docs/proposals/store.md`](../../../../docs/proposals/store.md).

## Contract

- `createStores(host)` runs `append`, `latest`, `last` and `count` on a
  `StoreDefinition`, with the `memory` or `sqlite` backend.
- Filters are equality only; every read is one pass, newest first.
- A record that does not match the schema is not saved. A kept record that no
  longer matches fails the operation and is left as it is.
- With `unique`, the test and the write happen in one transaction, against an
  index (`keys`) that holds an HMAC of the value when the store is encrypted.
- The file stays inside the workspace, links included, and is created `0600`.
- `sensitive` fields, or whole records under `[store] encrypt = "all"`, are
  sealed with AES-256-GCM (`seal.ts`, `codec.ts`); in the first case each record
  is also signed whole. A file with records keeps its level of protection, its
  private fields and its owner: a program that changes them does not open it.
- The key variable is registered as a secret, so agents and checks do not
  inherit it. Values written, filtered by or read are kept from models, even
  when the operation fails, except in a `use` with `reads` naming that field.

## Limits

Deleted, repeated or reordered records are not detected. A process of the same
user can delete the file, and read a key from the shell that exported it or a
`.env` file; on Linux it cannot read it from Sam (`engine/harden.ts`).
A granted value goes to the model of that step, its fallback and its relay.
