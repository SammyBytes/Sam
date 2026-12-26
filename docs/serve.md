# `sam serve`: flows that wait for events

The same `.sb` file works with `sam run` and `sam serve`. What starts it is
deployment, so it lives in `sam.toml`.

```toml
[serve]
host = "127.0.0.1"        # default
port = 8787               # default
concurrency = 2           # default 1
queue_limit = 100         # default
shutdown_timeout = "30s"  # default
retention = "7d"          # default

[[serve.webhook]]
path = "/claims"
file = "claims.sb"
secret_env = "CLAIMS_SECRET"
token_limit = 200000
max_runs_per_day = 500

[[serve.schedule]]
name = "morning-report"
cron = "0 7 * * *"
timezone = "America/Santo_Domingo"
file = "report.sb"
```

```bash
export CLAIMS_SECRET="$(openssl rand -hex 32)"
sam serve --check   # validate the configuration and every flow
sam serve
```

## Webhooks

```bash
curl -X POST http://127.0.0.1:8787/claims \
  -H "Authorization: Bearer $CLAIMS_SECRET" \
  -H "Idempotency-Key: 6f1c" \
  -d '{"claimId":"8841"}'
# 202 {"run":"<id>"}

curl http://127.0.0.1:8787/runs/<id> -H "Authorization: Bearer $CLAIMS_SECRET"
# {"run":"<id>","state":"done","exitCode":0,"result":{…the sam run --json envelope…}}
```

The body's keys are the parameters of `flow main`: `string`, `number`,
`boolean`, enums and lists of them. A missing, unknown or wrongly typed key is
`400` and nothing runs. A repeated `Idempotency-Key` returns the first run.

Providers that sign their webhooks use:

```toml
auth = "hmac-sha256"
signature_header = "X-Signature"   # hex, optionally prefixed with "sha256="
timestamp_header = "X-Timestamp"   # optional, in seconds; signs "<time>.<body>"
```

A signed event is known by its signature, so an identical one starts no second
run while its record is kept. Set `timestamp_header` when the sender has one: it rejects events replayed more
than five minutes later. `GET /runs/<id>` always takes the secret as a bearer.

## Waiting for approval

By default `approve` is denied at once. To make runs wait for a person:

```toml
[serve.approval]
secret_env = "APPROVER_SECRET"   # not the secret of any webhook
timeout = "1h"                   # default; at most "7d"
```

```bash
sam approvals          # the question, the exact data and when it expires
sam approve <id>
sam deny <id>
```

Run them in the project folder with `APPROVER_SECRET` set. They are plain
requests to the server (`GET /approvals`, `POST /approvals/<id>` with
`{"approved": true}`), so another tool can answer too.

- An unanswered question is denied after `timeout`, so no run waits for ever.
- A waiting run holds one of the `concurrency` places. With the default of 1,
  everything else queues behind it.
- Stopping the server denies what is waiting.
- Whoever holds the secret can approve. It is not passed to runs, but keep it
  out of any `.env` an agent can read.

## What to know before exposing it

- It does not do TLS. Put it behind a reverse proxy.
- Secrets need at least 16 characters and are not passed to the runs.
- An event body is untrusted input. A flow that may write starts only if its
  trigger says `allow_writes = true`. It may write if it has a `publish`, a non-`GET` `api`, an MCP tool marked `mut`,
  or an agent that is not certainly read-only: read-only means `runner: mock`, an HTTP provider, or
  `permission_mode: "plan"`, without capabilities, `allow_web` or writing tools.
- Nobody is at a terminal, so `approve` denies, unless runs are told to wait
  (see below).
- Events and results are kept in `.sam/serve/`, readable by the owner only, and
  removed after `retention`.
- `token_limit` and `max_runs_per_day` bound what a flood of events can spend.
  Set both.

## Restarts and schedules

Queued runs continue after a restart. A run that was going is marked
`interrupted` and is not repeated, since it may already have written somewhere.
A schedule is skipped while its previous run is still going, and schedules
missed while stopped are not caught up.
