# Proposal: `store`, records a flow keeps between runs

**Status: part of phase 1 is implemented:** the declaration, `append`, `latest`,
`last`, `count`, `keep`, `unique` and both providers. Also
encrypted `sensitive` fields, `[store]` in `sam.toml`, grants and `sam store`.
Not yet: phases 2 to 5. Tracked in
[#323](https://github.com/SammyBytes/Sam/issues/323); Studio cards in
[#324](https://github.com/SammyBytes/Sam/issues/324).

## 1. Problem

A flow forgets everything when it ends. It cannot skip work it already did, decide
from what happened before, or keep what a device measured.

## 2. Where it has to work

| Place | Typical question | What it demands |
| --- | --- | --- |
| CI | Has this check failed the last times on this branch? | Filters; no server; a single file that can be cached |
| Server (`sam serve`) | Did I already handle this event? | Safe with concurrent runs; bounded growth |
| Personal use | What did I note about this? Delete it. | No setup; see and delete records |
| Microcontroller (later) | What is the average of the last readings? | Fixed memory; no SQL, no indexes |

The last row sets the rule: **every operation is one pass over a bounded log.**

## 3. Declaration

```sb
schema Result {
  branch: string,
  passed: boolean,
  summary: string
}

store History {
  provider: sqlite,
  schema: Result,
  keep: 500
}
```

| Property | Required | Meaning |
| --- | --- | --- |
| `provider` | yes | `memory` (lives for one run) or `sqlite`. |
| `schema` | yes | Shape of every record. |
| `keep` | with `sqlite` | Most records kept; the oldest are dropped. |
| `keep_for` | no | Longest age, such as `30d` (needs a new duration unit). |
| `path` | no | A `.db` file inside the project. Default `.sam/store/<name>.db`. |
| `encryption_key` | if the schema has `sensitive` fields | `env()` only. |

`store` is a contextual word, like `api`, so edition `2026` is enough.

## 4. Operations

Written like an MCP tool call, `Name.operation(...)`. Each returns `ok`, `value`,
`error`, so `?` works.

| Operation | `value` | Phase |
| --- | --- | --- |
| `append(record)` or `append(field: x, ...)` | empty | 1 |
| `latest(field: x, ...)` | the newest match; `error` `STORE_NOT_FOUND` if none | 1 |
| `last(n, field: x, ...)` | up to `n` matches, newest first | 1 |
| `count(field: x, ...)` | how many match | 1 |
| `avg(field, last: n, ...)`, `min`, `max`, `sum` | a number; `STORE_NOT_FOUND` if none | 2 |

- Filters are optional and mean equality; several must all match. There is no
  `or`, ordering or free query.
- `append` with named fields must give every field of the schema. It exists
  because the language has no object literals.
- `latest` exists because the language cannot index a list.
- `n` is a literal from 1 to 1000, so memory is known before the run.
- A field marked `unique` in the schema (`id: string unique`) cannot repeat among
  kept records: appending a repeated value fails with `STORE_DUPLICATE` and writes
  nothing. The test and the write are one step, so two runs cannot both win. A
  record dropped by `keep` no longer counts.
- There is no `update` or `delete` in a flow. A new record replaces the old
  meaning, and `latest` reads it. Deleting is a person's action (§7).

## 5. Examples

CI, stop calling a flaky test a new failure:

```sb
check Tests { run: "bun test", cwd: ".", timeout: 120s }

flow main(branch: string) {
  let run = check Tests
  let failures = History.count(branch: branch, passed: false)?
  History.append(branch: branch, passed: run.ok, summary: run.output_tail)?

  if (run.ok) { return "passed" }
  if (failures > 2) { return "failing for a while" }
  return "new failure"
}
```

Server, handle each event once:

```sb
schema Ticket { id: string unique }
store Seen { provider: sqlite, schema: Ticket, keep: 10000 }

flow main(id: string) {
  let first = Seen.append(id: id)
  if (!first.ok) { return first }
  return use Triage<Answer>(id)
}
```

This records the event *before* the work, so a failed run is not repeated. A flow
that prefers to retry appends after the work and may then do it twice.

## 6. Private data

- `sensitive` fields are encrypted one by one (AES-256-GCM, built into the
  binary), with a key derived from a secret of at least 16 characters. Without
  it every operation fails; nothing is ever written in clear.
- Records read from a store join the run's vault, so models get placeholders.
- A step may be granted a field, visible in the source:

```sb
let draft = use Writer<Reply>(member.value.note) reads [Members.email]
```

  That step's provider receives the real value, and so does its fallback or relay
  if it has one. The compiler warns, and the audit record names the step and the
  fields, never the values. A value also marked by an `api` response stays hidden;
  a model repeating it does not count as another source. The operator's
  `protector` still sees every prompt and may replace the value.
- What is appended to a `sensitive` field is hidden from then on, wherever it
  came from.
- The key variable is never passed to agent or check processes.
- Filters and `unique` fields work on encrypted fields: Sam decrypts while it scans, and
  keeps no index of them. Today only `string` fields can be sensitive, so
  aggregates never touch them.

A private value cannot be saved in a field that is not marked: the append fails
with `STORE_PRIVATE_VALUE`, since every later run would read it as plain text.
`chunk()` never cuts one in two. A value a model rewrites (spelled out, translated)
is no longer recognised.

Each value of a `unique` field is indexed (an HMAC of it when encrypted), so
`append` does not read every record. A database Sam did not write is refused
untouched, and two stores of a program cannot share a file.

A file with records also keeps which fields are private and which store it belongs
to. A program that drops or adds a `sensitive` mark, or points another store at the
file, fails with `STORE_PROTECTION_ERROR`; to change the marks, move the records to
a new store.

Without `encrypt = "all"` the other fields are readable in the file, but every
record is signed whole: changing one, or joining it with another's private
values, fails the read.

**Limits:** an agent that can run commands or read files may reach a key kept in a
file. Records without `sensitive` marks are stored in clear.

### Hardening, set by the operator

Whoever deploys can demand more than the flow asks, in `sam.toml`:

```toml
[store]
encrypt = "all"                      # "sensitive" (default) or "all"
key_env = "SAM_STORE_KEY"            # wins over the key a program names
directory = "/var/lib/sam/claims"    # outside the project
allow_grants = false                 # no step ever receives a private value
```

- These are floors: a `.sb` file cannot weaken them.
- `encrypt = "all"` encrypts each record whole, so the file holds no field
  values. Sam does this itself: the SQLite in Bun has no file encryption. The
  number of records, their sizes and the store name remain visible.
- Each encrypted record is authenticated and bound to its store: a changed,
  forged record, one from another store, or a private value moved to another field,
  fails the read. A deleted, repeated
  or reordered record, or an old copy of the file, is **not** detected.
- A store with records keeps the level it was written with. Asking for more or
  less fails with `STORE_PROTECTION_ERROR`, so editing `sam.toml` cannot
  downgrade it.
- Files are created `0600`, in a directory `0700`.

**What a file cannot do:** stop other programs of the same user. Permissions and
encryption protect a copied, committed or cached file, and other users of the
machine. An agent that runs commands as the same user can delete the file, and
may find the key where Sam cannot hide it: the shell that exported it, or a
`.env` file. On Linux Sam keeps its own environment and memory unreadable to
them. For the rest, use an agent without commands (`lint/store-key-reach` warns),
or run agents as another user or in a sandbox
([PR #138](https://github.com/SammyBytes/Sam/pull/138)).

## 7. Command line

```
sam store list <file>
sam store show <file> <name> [--limit n]
sam store delete <file> <name> [--where field=value]
sam store export <file> <name>
```

`show` and `export` mask `sensitive` fields unless `--reveal` is given. `delete`
asks first; `--yes` skips the question. Without `--where` it decodes nothing, so
it also works when the key is lost or the schema changed.

## 8. Built for AI flows

The program sees four operations. Underneath, without settings:

- **No query language**, so a model or a stored text cannot inject one.
- Transactions, prepared statements, WAL and a busy timeout.
- Deleted data is overwritten (`secure_delete`), and freed space is returned.
- A versioned internal format that Sam upgrades itself.
- Bounded answers: a record is at most 64 KiB, and one read returns at most
  1 MiB, so memory cannot silently fill a prompt.
- What is read reaches a model as untrusted data, with private fields hidden.
- Indexes are added only if measurements show the need: `keep` bounds the scan,
  and an index over encrypted values would reveal which records are equal.

Search by meaning (embeddings) is not included. It costs model calls and does
not fit a microcontroller; it would be a separate proposal.

## 9. Behaviour

- **Stored text is untrusted input.** An agent answer saved today reaches a model
  tomorrow, so an injection can persist. The rule-of-two analysis treats store
  reads like `api` results. This also ends the statement in
  [`security.md`](./security.md) that Sam keeps no memory between runs.
- `sam run --dry-run` uses an empty `memory` store and writes nothing.
- `sqlite` runs in WAL mode with a busy timeout. A network file system is not
  supported.
- **Schema changes:** a removed field is ignored. An added or retyped field makes reads
  and writes fail with `STORE_SCHEMA_MISMATCH`; adding or removing the first
  `sensitive` mark, with `STORE_PROTECTION_ERROR`.
  Nothing is converted or deleted on its own.
- `sam plan` lists each store, its file, the operations and every grant.
- Under `serve`, `append` counts as writing and needs `allow_writes`.

## 10. By environment

- **CI:** runners are thrown away. Cache or upload the file; jobs that run at the
  same time each get a copy and the last one saved wins. Sharing needs `libsql`.
- **Server:** keep `.sam/` on persistent disk and back it up with the key.
- **Personal:** nothing to configure unless there are `sensitive` fields. Studio
  may keep the key in the system keychain.
- **Microcontroller:** a `flash` provider over a circular log. It will need a
  maximum length for every string (open in
  [`c-backend.md`](../design/c-backend.md)), may have no clock, so no
  `keep_for`, and refuses `sensitive` fields until the host can encrypt.

## 11. Phases

1. `memory` and `sqlite`, with the `[store]` hardening; `append`, `latest`, `last`, `count`; `keep`, `unique`;
   encryption and grants; `sam store`.
2. Aggregates, `keep_for`, time filters.
3. `libsql`, for sharing between machines.
4. `flash`.
5. Read-only MCP server that never returns `sensitive` values.

## 12. Decisions

Taken on 2026-12-29:

1. The encryption key is an environment variable named in the file. A system
   keychain is used only by Studio.
2. `keep` is required with `sqlite`, so no store grows without limit.
3. `append` under `serve` needs `allow_writes`.
4. The default file sits in the project, where CI can cache it. An agent that can
   write there can delete it, and alter records unless `encrypt = "all"`;
   `directory` moves it out.
5. Record time is not readable from a flow in phase 1.
