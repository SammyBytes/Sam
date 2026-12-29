## Problem

A flow cannot keep history or query it later. Without it there are no decisions
based on the past, no autonomy based on verified results, and an edge device
forgets everything on restart.

## Proposal

A `store` capability (kind) with swappable providers. Syntax to be defined:

```sb
store History {
  provider: sqlite,
  path: "data.db"
}
```

The interface is small on purpose, so it can fit a microcontroller: `append`,
`last(n)` and aggregates (average, min, max) over a window. No SQL is exposed.
Records follow a `schema`.

## Security

Builds on `sensitive` and the runtime data privacy layer
(`packages/runtime/src/privacy/SPEC.md`).

- `sensitive` fields are encrypted at rest.
- **Deny by default:** a model that receives stored records gets placeholders
  for `sensitive` fields.
- A specific step can be granted access to named fields, in the source, so the
  grant is visible in review. Syntax to be defined, for example
  `reads: [History.email]`. Other steps keep getting placeholders.
- A grant sends the real value to that step's model provider. The compiler and
  the docs must say so.
- The encryption key is never passed to agent or check processes. Placeholders
  do not help if an agent can read the database and its key.
- Grants are per field and per step, not per agent or per flow.
- Audit records say which step read which field, never the value.
- Aggregates over `sensitive` fields are treated as sensitive.
- Define how long records are kept and how to delete them.

Open questions: where the key lives (system keychain, environment, device),
key rotation, and whether free text needs the operator's protector.

## Phases

1. `store` with `memory` (tests) and `sqlite` (`bun:sqlite`) providers in the
   current runtime, including the security rules above. Useful even if the edge
   work does not continue.
2. Aggregates and retention (limit by count or age).
3. `libsql`, when replication or sync is needed.
4. `flash` for microcontrollers: circular log (Zephyr FCB), fixed-size records,
   sync with sequence number and acknowledgement.
5. Read-only MCP server on the central host. It never returns `sensitive` values.

## Acceptance criteria (phase 1)

- [ ] `store` is declared and the compiler validates its properties.
- [ ] `append` and `last(n)` work with `memory` and `sqlite`, under the same tests.
- [ ] `sqlite` data persists between runs.
- [ ] A record that does not match the `schema` is not saved.
- [ ] Changing provider does not require changing the flow logic.
- [ ] `sensitive` fields are not readable in the database file.
- [ ] A step without a grant never sends a `sensitive` value to a model (test).
- [ ] A grant for an unknown field or store is a compile error.
- [ ] The `sam` binary stays self-contained.

## Risks

- Exposing queries the microcontroller cannot support.
- Flash wear from writing every reading.
- Losing unsynced records when the log fills up: it must be recorded.

## Out of scope

A `files` capability (Google Drive, Proton Drive), model training and the Studio
interface (separate issue).
