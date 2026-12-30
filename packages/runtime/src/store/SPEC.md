# Stores

Keeps the records of a flow between runs. Design:
[`docs/proposals/store.md`](../../../../docs/proposals/store.md).

## Contract

- `createStores(host)` runs `append`, `latest`, `last` and `count` on a
  `StoreDefinition`, with the `memory` or `sqlite` backend.
- Filters are equality only; every read is one pass, newest first.
- A record that does not match the schema is not saved. A kept record that no
  longer matches fails the operation and is left as it is.
- With `unique`, the test and the write happen in one transaction.
- The file stays inside the workspace, links included, and is created `0600`.

## Limits

`sensitive` fields, encryption and grants are not implemented; the compiler
refuses a store whose schema has them.
