# Proposal: `sam serve`, flows that wait for events

**Status: implemented** (Studio part pending). How to use it: [`../serve.md`](../serve.md).
Decisions: a webhook does not wait for the result, and one machine is enough.

## 1. Problem

A flow runs only when a person or a CI job starts it. To react to a new claim, a
webhook or the time of day, somebody has to write and host that glue.

## 2. Shape

`sam serve` is a long-running process that receives events and starts a flow for
each one. **The `.sb` file does not change:** the same flow works with `sam run`
and under `serve`. What triggers it is deployment, so it lives in `sam.toml`.

```toml
[serve]
host = "127.0.0.1"   # default
port = 8787
concurrency = 2      # default 1
queue_limit = 100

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

Triggers in the first version: **webhooks** and **schedules**.

## 3. Webhooks

```
POST /claims
Authorization: Bearer <secret>
Idempotency-Key: 6f1c...
{ "claimId": "8841" }
```

- The body is a JSON object whose keys are the parameters of `flow main`. A
  missing, unknown or wrongly typed key is `400` and nothing runs.
- The answer is `202 { "run": "<id>" }`. The flow runs afterwards.
- `GET /runs/<id>`, with the same secret, returns the state and, when finished,
  the `sam run --json` envelope.
- A full queue or the daily limit answers `429`. A repeated `Idempotency-Key`
  returns the first run instead of starting another.
- Providers that sign their webhooks use `auth = "hmac-sha256"` with
  `signature_header`, verified over the raw body. Senders that include a
  timestamp should also set `timestamp_header` to reject replays.

## 4. Running

- **One `sam run` process per event.** A crash, a leak or an exhausted budget
  stays inside that run, and everything `run` does behaves the same.
- An event is written to `.sam/serve/` **before** `202` is sent. After a
  restart, queued runs continue. A run that was in progress is marked
  `interrupted` and is **not** repeated, since it may already have written
  somewhere.
- A scheduled run is skipped, and logged, if the previous one of that schedule
  is still going. Schedules missed while stopped are not caught up.
- On `SIGINT` or `SIGTERM` it stops accepting, waits for running flows up to
  `shutdown_timeout`, then cancels them.
- `sam serve --check` validates the configuration and every flow, then exits.

## 5. Security

- **Every webhook needs a secret.** There is no anonymous route. Secrets come
  from the environment, are compared in constant time and are not passed to
  the runs.
- It listens on `127.0.0.1` by default and does not terminate TLS; expose it
  through a reverse proxy.
- **An event body is untrusted input** and reaches agents. A flow with an agent
  that can write files, or with a writing `api` call, starts only if its trigger
  says `allow_writes = true`. The same applies to `append` on a
  [`store`](./store.md) (proposed).
- Bodies are limited to 1 MiB. Stored events and results can hold sensitive
  data: files are `0600` and removed after `retention` (default 7 days).
- `token_limit` and `max_runs_per_day` bound what a flood of events can spend.

## 6. Not in this proposal

Message queues, file watching, several machines sharing one queue, a web
dashboard and installing itself as a system service.

## 7. Implementation

1. Configuration, `--check`, webhooks with bearer secret, queue and persistence,
   tested with the `mock` runner.
2. Schedules and HMAC signatures.
3. Studio: publish a flow to a server and see its runs.

## 8. Open decisions

1. Should a webhook be able to wait for the result and answer with it?
   Recommended: not in the first version; agent runs often outlast HTTP
   timeouts.
2. Is one machine enough for the first version? Recommended: yes.
