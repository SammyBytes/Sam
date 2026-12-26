# `api` and `call`, end to end

`reminder.sb` reads a made-up member from a local server and, once a person agrees, writes a reminder back. It uses no
model, agent or paid service.

| File | What it is |
| --- | --- |
| `server.ts` | The service, on `127.0.0.1` only |
| `reminder.sb` | The flow: one read, one write |
| `sam.toml` | The host the flow may reach, and approval for every write |

Run every command from the repository root.

## Start the server

```bash
export API_TOKEN="$(openssl rand -hex 16)"
echo "$API_TOKEN"   # the other terminal needs the same one
bun examples/api/server.ts
```

## Run the flow

In a second terminal:

```bash
export API_TOKEN="<the token from the first terminal>"
export API_URL=http://127.0.0.1:4180
bun run sam run examples/api/reminder.sb
```

Sam shows the request it is about to send. Answer `y`.

The write needs someone to answer: a terminal, or `sam serve` as below. Without one it ends in `APPROVAL_DENIED` and
nothing is sent.

## Approve through `sam serve`

Add this to `sam.toml`:

```toml
[serve]

[serve.approval]
secret_env = "APPROVER_SECRET"

[[serve.webhook]]
path = "/reminder"
file = "reminder.sb"
secret_env = "REMINDER_SECRET"
allow_writes = true
```

With `API_TOKEN` and `API_URL` set as above, start it:

```bash
export REMINDER_SECRET="$(openssl rand -hex 32)"
export APPROVER_SECRET="$(openssl rand -hex 32)"
echo "$REMINDER_SECRET $APPROVER_SECRET"   # for the next terminal
bun run sam serve examples/api
```

In another terminal, set the same two secrets, then:

```bash
curl -X POST http://127.0.0.1:8787/reminder -H "Authorization: Bearer $REMINDER_SECRET" -d '{}'
bun run sam approvals examples/api
bun run sam approve <id> examples/api
curl http://127.0.0.1:8787/runs/<run> -H "Authorization: Bearer $REMINDER_SECRET"
```

`sam serve` keeps events and results in `examples/api/.sam/`, which git ignores. See [`serve.md`](../../docs/serve.md).

## Try it without sending anything

```bash
bun run sam run examples/api/reminder.sb --dry-run
bun run sam run examples/api/reminder.sb --dry-run --dry-run-api SendReminder:fail
```

Neither sends a request. The second shows how the flow reports a failed write.

## What `sensitive` does here

`sensitive` hides the marked values from models. This flow uses none, so the result still holds the real values, and the
approval question shows the real body to the person answering.

## Use another port

The host and port must match `allowed_hosts` exactly, so change all three together: `API_PORT` for the server,
`API_URL` for the flow, and `allowed_hosts` in `sam.toml`.
