# CI deployment and cost guardrails

This guide covers running Sam unattended in CI, handling secrets and untrusted
input, and the cost and size limits that exist in the current implementation.
For the trust boundaries and data-handling details behind these
recommendations, see [`SECURITY_AND_DATA.md`](./SECURITY_AND_DATA.md). For
provider/model choices and `strict_schema`, see
[`model-compatibility.md`](./model-compatibility.md). For how token and cost
numbers are collected, see [`usage-accounting.md`](./usage-accounting.md).

## 1. Install Sam in CI

### Prebuilt binary

Each release publishes self-contained binaries for Linux, macOS and Windows
(see the installation table in the [README](../README.md#installation)). They
do not need Bun, Node.js or `node_modules` on the runner. Pin a release tag
rather than `latest` so CI does not change under you:

```bash
VERSION=v0.14.0
ASSET=sam-linux-x64

curl -fsSL -o "$ASSET" \
  "https://github.com/SammyBytes/Sam/releases/download/$VERSION/$ASSET"
curl -fsSL -o SHA256SUMS \
  "https://github.com/SammyBytes/Sam/releases/download/$VERSION/SHA256SUMS"
curl -fsSL -o SHA256SUMS.sigstore.json \
  "https://github.com/SammyBytes/Sam/releases/download/$VERSION/SHA256SUMS.sigstore.json"

cosign verify-blob \
  --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github\.com/SammyBytes/Sam/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
chmod +x "$ASSET"
sudo mv "$ASSET" /usr/local/bin/sam
sam --version
```

`SHA256SUMS` is signed with Sigstore keyless signing, so the `cosign` step
needs [cosign](https://docs.sigstore.dev/cosign/system_config/installation/) on
the runner. The release also publishes a build-provenance attestation and an
SBOM; the full verification steps and what each one proves are in the
[README](../README.md#internal-automation). The example above is for a
Linux x64 runner; substitute the asset for your platform. Prebuilt binaries
still need the `opencode` or `claude` CLI on `PATH` if your flows use those
local runners. Provider-only flows do not need a local runner binary.

### Build from source

If you already check out this repository and want to test the code in the
checkout, use Bun `1.4.2` as the repository CI does:

```bash
bun install --frozen-lockfile
bun run build:bin
./dist/sam --version
```

`dist/sam` (or `dist/sam.exe` on Windows) is the standalone binary. The
repository workflows use `bun packages/cli/src/cli.ts` for deterministic checks
and a compiled binary for the smoke test and AI jobs; either works as long as
Bun is installed. Do not run `bun run build:bin` in a job that only needs the
published binary.

### Preflight checks before an AI call

Keep deterministic validation separate from calls that spend money:

```bash
sam check --strict ai/flow.sb
sam fmt --check ai/flow.sb
sam compile ai/flow.sb > /dev/null
sam plan ai/flow.sb
```

`sam check --strict` turns lint warnings into errors and exits `3` on any
error. `sam fmt --check` fails without writing. `sam plan` prints the static
call graph (agent and check call sites, both sides of conditionals) and never
runs a flow. See [`diagnostic.md`](./diagnostic.md) for the rule list and
suppression configuration.

`sam run` remains the only command that executes agents and checks. Treat a
failed `Result` separately from a failed CI job: exit codes are stable (`2`
usage, `3` compile, `4` agent, `5` timeout, `6` provider, `7` permission, `8`
capability, `9` budget, `10` file; see the [README](../README.md#exit-codes)).
An advisory AI step can catch a provider failure and report a warning while
deterministic checks stay required.

## 2. Secrets and environment

### Reference secrets with `env()`

Never put an API key in a `.sb` file. `env("NAME")` emits a runtime
`Bun.env.NAME ?? ""` lookup and keeps the value out of `sam compile`, `sam ast`
and the temporary run module. A literal is emitted into generated code and is
flagged by `lint/literal-secret` (default severity `error`).

In GitHub Actions, pass repository or environment secrets as environment
variables only to the job or step that needs them:

```yaml
jobs:
  review:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    permissions:
      contents: read
    env:
      GROQ_API_KEY: ${{ secrets.GROQ_API_KEY }}
      GROQ_BASE_URL: https://api.groq.com/openai/v1
      GROQ_MODEL: openai/gpt-oss-20b
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - name: Skip when the key is absent
        if: env.GROQ_API_KEY == ''
        run: |
          echo "::notice::GROQ_API_KEY is not configured; skipping AI review."
      - name: Install Sam
        run: |
          # Download, verify and install the pinned binary as shown above.
          ./sam --version
      - name: Run the flow when configured
        if: env.GROQ_API_KEY != ''
        run: ./sam run examples/groq_review.sb --json -- "small diff"
```

A skipped notice step does not stop later steps by itself; gate every step that
needs the secret with `if: env.GROQ_API_KEY != ''` (as in the repository
workflows), or put the live call in a separate job.

Missing `env()` variables resolve to `""`; Sam does not fail at startup for an
absent secret. Guard explicitly (as above) so an unconfigured repository skips
or fails deliberately instead of making an unauthenticated request. Provider
requests with an empty `api_key` send no `Authorization` header.

Bun also loads `.env` from the process working directory automatically. Do not
commit `.env`; inject variables through the CI platform, or copy
[`.env.example`](../.env.example) only on a disposable local machine.

### Protect secrets from untrusted pull requests

Repository secrets are not the only exposure path. A workflow that checks out
and runs code from an untrusted pull request (`pull_request` or, worse,
`pull_request_target` with a checkout of the PR head) can leak any secret
present in its environment. The repository's own AI workflows address this by:

- triggering on `pull_request` (not `pull_request_target`),
- limiting `permissions` to what the job needs (`contents: read`, and
  `pull-requests: write` only for the comment-posting reviewer),
- skipping the live AI step when `GROQ_API_KEY` is empty, so forks and
  repositories without the secret still run deterministic CI,
- keeping the AI review advisory, and
- pinning third-party actions to commit SHAs.

Do not echo secrets or run `sam compile`/`sam ast` with literal secrets in a
public log. Sam redacts the configured provider `apiKey` from provider error
messages, but that redaction does not cover other values. Child runner stderr,
`rawOutput` in a `PARSE_ERROR`/`VALIDATION_ERROR`, and model output in the
flow result are not generally redacted, so keep `--json` artifacts and logs
access-controlled when inputs or runner output may contain sensitive data.

`system_prompt_file` is read at compile time and embedded in generated code.
Treat it as trusted operator input; never point it at a file controlled by an
untrusted contributor or pull request.

### GitHub App and publishing credentials

Only add forge credentials when a flow actually publishes (`publish: push` or
`publish: pr`). Local-only runs and `auth: token`/`auth: none` forges do not
read `SAM_GITHUB_APP_*`. If you do publish, scope the workflow `permissions`
and the app installation to the target repository; see
[`agent-capabilities.md`](./agent-capabilities.md) and
[`github-app.md`](./github-app.md). A configured-but-broken app fails with
`GITHUB_APP_AUTH_FAILED` instead of falling back to a personal token.

## 3. Bounding input and cost

Sam has local declarations that bound a single agent call, but no global
spending account. The table lists what is enforced and where.

| Control | Where it applies | What it actually does |
| --- | --- | --- |
| `max_tokens` | HTTP provider agents | Sent as `max_tokens` in the chat-completions request. The parser rejects it for the `claude` runner; it does not bound `opencode` or `mock` process output. Lint warns outside 64..200000. |
| `reasoning_effort` | HTTP provider agents; `claude` runner maps it to `--effort` | `low`, `medium` or `high` hint. For providers with `max_tokens` below 512 and `medium`/`high`, lint warns (`lint/reasoning-budget`). |
| `max_input_chars` | Every agent (provider and local runners) | Rejects an oversized input prompt with `INPUT_TOO_LARGE` before the request or process starts. Counts only the input prompt, not the system prompt. |
| `timeout` | Every agent; HTTP requests and local processes | `60s`/`500ms` duration, or bare seconds up to 3600; durations up to 24 hours are accepted. A provider timeout returns `TIMEOUT_ERROR` without retrying; a local process is killed as a process tree. |
| `retries` | HTTP provider agents | Extra attempts on `408`, `429`, `502`, `503`, `504` and transport failures, capped at `5` (6 total attempts). Honors `Retry-After` up to 30 seconds and uses exponential backoff otherwise. A timeout is not retried. Claude rejects the property; `opencode` and `mock` process runs are not retried. |
| `max_budget_usd` | `claude` runner only | Passed to Claude Code as `--max-budget-usd`. Budget exhaustion returns `BUDGET_EXHAUSTED` (exit `9`), discards an isolated worktree and returns no partial result. Rejected on provider agents and other runners. |
| `max_turns`, `allowed_tools`, `disallowed_tools`, `permission_mode` | `claude` runner | Bound agent turns and tool use. The default is `permission_mode: "plan"` (read-only) unless writes are explicitly acknowledged. `fallback_model` can change the model and therefore cost. |
| `loop with { max_rounds: N }` | Flow loops | Mandatory cap on repair/retry loops; `for` with `chunk(text, maxChars)` bounds fan-out by input size. `parallel: N` bounds concurrency, not total tokens. |

`sam check --strict` turns the analyzer's heuristics into a CI gate:
`lint/absurd-timeout` (above 1 hour), `lint/absurd-max-tokens` (above 200000 or
below 64), `lint/reasoning-budget` (`medium`/`high` reasoning with `max_tokens`
below 512), `lint/retries-clamped` (above 5), and `lint/unenforced-schema` (a
schema-backed `use` whose provider lacks `strict_schema: true`). These are
warnings by default and can be tuned in `sam.toml`; they do not change runtime
behavior.

### What Sam does not enforce

Be explicit about the gaps when designing CI budgets:

- There is no global per-run or monthly dollar cap for HTTP providers, and no
  `--max-cost` flag. `max_budget_usd` only works for the `claude` runner.
- Sam does not maintain a price table or a tokenizer. OpenAI-compatible
  providers report token counts when the response includes `usage` but leave
  `costUsd` as `null` (printed as `cost unknown`); Claude and `opencode` report
  cost only when their own JSON output includes it. Use the provider account's
  own spending limits alongside these controls.
- Nothing stops a run on cumulative **money**. Tokens can be capped, with
  `sam run --token-limit <n>` or an agent's `token_limit` (see
  [`agent-capabilities.md`](./agent-capabilities.md)); spend is only known when
  a call ends, so the call that crosses the limit finishes.
- Retries record usage only for the final successful response; failed attempts
  are not counted. A local runner that succeeds without a parseable usage
  envelope records a zeroed fallback (`costUsd: 0`), which is not evidence that
  the call was free.
- `system_prompt` and `system_prompt_file` are not counted by
  `max_input_chars`. They still consume input tokens.

## 4. Checking size and spend before and after a run

### Dry run

`sam run flow.sb --dry-run` compiles and evaluates the flow, but replaces
agents with schema-shaped mocks and checks with synthetic results. It never
starts a runner process, provider request, check, worktree or publish
operation. It still reads workspace files through `file()`.

The plan is printed to stderr, and `--json` includes `dry_run.requests`. Usage
is marked `estimated`: input tokens are
`ceil((inputPrompt.length + systemPrompt.length) / 4)`, output tokens are `0`,
and cost is `null`. This is a rough shape check, not a billing estimate.

Branches follow the synthetic outcomes. The default is every agent and check
passing; use `--dry-run-agent` and `--dry-run-check` (both require `--dry-run`)
to inspect failure paths:

```bash
sam run flow.sb --dry-run
sam run flow.sb --dry-run --dry-run-check=Tests:fail
sam run flow.sb --dry-run --dry-run-agent=Fixer:fail --json
```

### Actual usage

`sam run flow.sb --json` writes one JSON object containing `result`, `usage`
(totals plus per-agent token buckets and cost/source) and any error,
`stop_reason` or `dry_run` fields. Without `--json`, `--report` prints the
human usage summary to stderr so stdout remains the flow result. Use `--json`
in CI when you need to parse or archive usage; `--report` is ignored when
`--json` is set because usage is already in the envelope.

The format and per-runner extraction rules are in
[`usage-accounting.md`](./usage-accounting.md). Usage is per run and in-memory
only; Sam writes no usage ledger and sends no telemetry.

## 5. Repository CI reference

This repository's own workflows are working examples of the pattern:

- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs deterministic
  checks only: typecheck, `check:specs`, `sam check --strict` and
  `sam fmt --check` over every tracked `.sb` file, compile, tests, and a
  standalone binary smoke test on Linux, macOS and Windows. It requires no
  model or API key.
- [`.github/workflows/pr-review.yml`](../.github/workflows/pr-review.yml)
  installs the binary, sets `GROQ_API_KEY` from secrets, skips the live step
  when the key is absent, caps the untrusted diff at 20,000 bytes before
  building the prompt, passes PR metadata through environment variables rather
  than shell interpolation, runs `sam run ci/sam/pr-review.sb`, and validates
  the JSON output with a second allowlist check. The job has a 10-minute
  timeout and cancels superseded runs. It never approves or merges.
- [`.github/workflows/edition-guard.yml`](../.github/workflows/edition-guard.yml)
  always compiles the frozen edition fixtures; with the secret configured it
  additionally runs `ci/sam/edition-guard.sb` against a truncated compiler diff
  and fails only when the model reports an edition-2026 impact. Provider
  failures remain advisory.

The minimal Groq quick-start is
[`examples/groq_review.sb`](../examples/groq_review.sb). It uses
`strict_schema: true`, `env()` for the key and model, `max_tokens: 1200`,
`reasoning_effort: "low"`, and a 60-second timeout with 2 retries. Run it
locally or in CI after filling `.env` or configuring the same environment
variables:

```bash
cp .env.example .env
# Set GROQ_API_KEY; keep GROQ_MODEL=openai/gpt-oss-20b if it is the verified model.
sam check --strict examples/groq_review.sb
sam run examples/groq_review.sb --json -- "diff --git a/a.txt b/a.txt ..."
```

Only set `strict_schema: true` for a model/endpoint you have verified supports
strict `json_schema` response formats; see
[`model-compatibility.md`](./model-compatibility.md). If your provider rejects
that format, leave `strict_schema` off and test the `json_object` path, or
suppress `lint/unenforced-schema` deliberately after verifying the endpoint.
