# Stores

Four small programs that keep records between runs. They use the `mock` runner, so they cost nothing and call no
model. Run every command from the repository root.

| File | What it shows | Run |
| --- | --- | --- |
| `ci-history.sb` | `count` with filters, a `check` result saved | `bun run sam run examples/store/ci-history.sb main` |
| `once.sb` | a `unique` field, so an event is handled once | `bun run sam run examples/store/once.sb T-1 "Export is broken"` |
| `members.sb` | encrypted `sensitive` fields and `reads` | `bun run sam run examples/store/members.sb M-1 ada@example.com "Prefers mornings"` |
| `memory.sb` | `last(n)` as an agent's short memory | `bun run sam run examples/store/memory.sb "What did we decide?"` |

`members.sb` needs a key first. Keep it: without it the data cannot be read.

```bash
export STORE_KEY="$(openssl rand -hex 32)"
```

## Look at what was saved

The files are in `examples/store/.sam/store/`; delete that folder to start over.

```bash
bun run sam store list examples/store/once.sb
bun run sam store show examples/store/once.sb Handled
bun run sam store show examples/store/ci-history.sb History --where passed=false
bun run sam store show examples/store/members.sb Members            # private values shown as ***
bun run sam store show examples/store/members.sb Members --reveal
```

To protect every store of a project, whatever its programs say, add a `[store]` section to `sam.toml`
([Stores](../../README.md#stores)).
