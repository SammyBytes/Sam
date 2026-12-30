# Sam (`.sb`)

[![Version](https://img.shields.io/badge/version-0.15.0-blue.svg)](https://github.com/SammyBytes/Sam/releases)
[![Runtime](https://img.shields.io/badge/runtime-Bun-000000.svg?logo=bun&logoColor=white)](https://bun.sh)
[![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-green.svg)](./LICENSE-MIT)

Sam is a declarative DSL for orchestrating AI agents with schema-validated outputs. Write typed `.sb` flows and execute them directly with `sam run`, or ship them as portable standalone binaries.

Maintained guides live in [`docs/`](./docs/README.md): architecture, compatibility, model compatibility, CI deployment and cost guardrails, diagnostics, capabilities, GitHub App setup, usage accounting and security/data handling.

---

## Overview

Sam treats agent orchestration as a language problem, not a shell-script problem. A `.sb` program describes four things explicitly:

- **Providers** — connection details and protocol capabilities for OpenAI-compatible HTTP APIs.
- **Schemas** — strict contracts for the data an agent must return.
- **Agents** — executors backed by either a local CLI runner or an HTTP provider, with a prompt, timeout, token limits, and retry policies.
- **Flows** — typed procedures with variables, conditionals, sequential `for` loops, `for` expressions that collect `yield`ed values, early returns, and safe or unsafe agent invocation.

The toolchain is built with **Bun**, **TypeScript**, **Citty**, and **Zod**. Programs are parsed into a typed AST, emitted as temporary TypeScript, validated at runtime, and executed through the `@sam-lang/runtime` SDK.

## Your first program

A Sam program combines a contract, an executor, and a procedure. Create `review.sb`:

```sb
schema CodeReview {
  approved: boolean,
  risk_level: string,
  summary: string
}

agent Reviewer {
  runner: opencode,
  model: "opencode/deepseek-v4.1-flash-free",
  workspace: ".",
  system_prompt: "You are a concise code reviewer. Return the requested JSON.",
  timeout: 60
}

flow main(diff: string) {
  let review = use Reviewer<CodeReview>(diff)

  if (!review.ok) {
    return review
  }

  return review.value
}

```

Each block has one job:

* **`schema CodeReview`** declares the exact JSON shape the agent must return. Sam generates a Zod schema and validates the response before the flow can use it.
* **`agent Reviewer`** declares how to run the agent: which runner, which model, which workspace, and an optional system prompt and timeout.
* **`flow main(diff: string)`** is the entry point. It receives the diff, invokes the agent with `use`, checks the `Result`, and returns the validated object.

## Calling an HTTP provider

Agents can call an OpenAI-compatible API directly instead of spawning a local CLI. Declare a `provider`, point an `agent` at it, and keep the rest of the flow unchanged. Create `review.sb`:

```sb
provider Groq {
  protocol: "openai-compatible",
  base_url: env("GROQ_BASE_URL"),
  api_key: env("GROQ_API_KEY"),
  strict_schema: true
}

schema CodeReview {
  approved: boolean,
  risk_level: string,
  summary: string
}

agent Reviewer {
  provider: Groq,
  model: env("GROQ_MODEL"),
  system_prompt: "You are a concise code reviewer. Return the requested JSON.",
  temperature: 0.2,
  max_tokens: 1500,
  reasoning_effort: "low",
  timeout: 60,
  retries: 2
}

flow main(diff: string) {
  let review = use Reviewer<CodeReview>(diff)

  if (!review.ok) {
    return review
  }

  return review.value
}

```

Copy the environment template, fill in your key, and run the program:

```bash
cp .env.example .env
# Edit .env and set GROQ_API_KEY.
sam run review.sb "diff --git a/src/auth.ts b/src/auth.ts"

```

`env("VAR_NAME")` reads from `Bun.env`, and Bun loads `.env` from the current working directory automatically. `.env` is gitignored; use [`.env.example`](./.env.example) as the tracked template.

## Installation

### Prerequisites

* [Bun](https://bun.sh/) `>= 1.4.2` when building from source. Prebuilt binaries are self-contained.
* The CLI of each local runner you use on your `PATH`: `opencode` for `opencode`, `claude` for `claude` and `agy` for `antigravity`. The `mock` runner requires no external binary.
* An OpenAI-compatible API key for HTTP provider agents. Local servers such as Ollama do not require one.

### Install a prebuilt binary (no clone)

Download the asset for your platform from the [Releases](https://github.com/SammyBytes/Sam/releases) page. Release assets are self-contained: they do **not** require Bun, Node.js, or `node_modules`.

Asset names follow the runner OS and architecture, for example:

| Platform | Asset |
| --- | --- |
| Linux x64 | `sam-linux-x64` |
| Linux arm64 | `sam-linux-arm64` |
| macOS Apple Silicon | `sam-darwin-arm64` |
| macOS Intel | `sam-darwin-x64` |
| Windows x64 | `sam-windows-x64.exe` |

Replace the asset name below with the one you downloaded.

#### Linux

```bash
chmod +x sam-linux-x64
mkdir -p ~/.local/bin
mv sam-linux-x64 ~/.local/bin/sam

export PATH="$HOME/.local/bin:$PATH"
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
# For zsh, append the same line to ~/.zshrc instead.

sam --version

```

To install system-wide instead:

```bash
sudo install -m 0755 sam-linux-x64 /usr/local/bin/sam

```

#### macOS

```bash
chmod +x sam-darwin-arm64
xattr -d com.apple.quarantine sam-darwin-arm64 2>/dev/null || true

mkdir -p ~/.local/bin
mv sam-darwin-arm64 ~/.local/bin/sam

echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
export PATH="$HOME/.local/bin:$PATH"

sam --version

```

Use `sam-darwin-x64` on Intel Macs. If macOS still blocks the binary, open **System Settings → Privacy & Security** and allow it explicitly.

#### Windows

Download `sam-windows-x64.exe`, then run PowerShell:

```powershell
Unblock-File .\sam-windows-x64.exe

$binDir = Join-Path $env:USERPROFILE ".local\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null
Move-Item .\sam-windows-x64.exe (Join-Path $binDir "sam.exe")

$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($userPath -notlike "*$binDir*") {
    [Environment]::SetEnvironmentVariable("Path", "$userPath;$binDir", "User")
}
$env:Path = "$env:Path;$binDir"

sam --version

```

Open a new terminal after changing the user `PATH`. Windows resolves `sam.exe` automatically, so the command is simply `sam`.

### Build from source

Linux and macOS:

```bash
git clone https://github.com/SammyBytes/Sam.git
cd Sam
bun install
bun run build:bin

mkdir -p ~/.local/bin
cp dist/sam ~/.local/bin/sam

sam --version
# 0.15.0

```

Add `~/.local/bin` to your `PATH` using the commands shown in the Linux or macOS section above.

Windows PowerShell:

```powershell
git clone https://github.com/SammyBytes/Sam.git
cd Sam
bun install
bun run build:bin

$binDir = Join-Path $env:USERPROFILE ".local\bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null
Copy-Item .\dist\sam.exe (Join-Path $binDir "sam.exe")

```

Add `%USERPROFILE%\.local\bin` to the user `PATH` as shown in the Windows section above.

The generated binary is self-contained: it bundles the CLI, compiler, runtime, Zod, and Citty, and runs on Linux, macOS, or Windows without a runtime `node_modules`.

## Editor support

The [`editors/vscode`](./editors/vscode) extension adds Sam language support to
Visual Studio Code: syntax highlighting, diagnostics from `sam check`, document
symbols, hover, contextual completion, go to definition, find references,
rename and **Format Document** through `sam fmt`. It is a thin client for
`sam lsp`, so the editor and the CLI share the same analysis.

Each [GitHub Release](https://github.com/SammyBytes/Sam/releases/latest)
includes a `sam-vscode-<version>.vsix` asset whose version matches the `sam`
binary. Download it and install it from the command line:

```bash
code --install-extension sam-vscode-0.15.0.vsix
```

Or use **Extensions → … → Install from VSIX…** in VS Code. Set `sam.serverPath`
when the binary is not on `PATH`. To build the `.vsix` from source instead, run
`bun run package` in `editors/vscode`. See the
[extension README](./editors/vscode/README.md) for settings, features and
current limits.

## Running programs

### Direct execution

Run a `.sb` file without a separate compile step:

```bash
sam run review.sb "diff --git a/src/auth.ts b/src/auth.ts"

```

Flow parameters are positional and coerced to their declared types (`string`, `number`, `boolean`). A flow with a single `string` parameter can also receive input from stdin:

```bash
git diff | sam run review.sb

```

The flow prints JSON for object results, raw text for string results, and exits with code `1` when it returns a failed `Result`.

### Entry point resolution

Sam chooses the entry flow deterministically:

1. An explicit `--flow` / `-f` override.
2. A public `flow main()`.
3. The only public flow in the file.
4. Otherwise, an actionable ambiguity error.

Private flows can be called by other flows in the same file, but never invoked directly.

## CLI Reference

```text
sam <command> [options]

```

| Command | Description |
| --- | --- |
| `sam init [dir]` | Create a minimal, runnable `.sb` project. |
| `sam run <file> [args]` | Compile and execute a `.sb` file directly. |
| `sam check <file>` | Analyze a `.sb` file without running it. |
| `sam fmt <path> [--check]` | Format a file or directory, check it, or format stdin. |
| `sam lsp` | Run the language server over stdio for editors. |
| `sam plan <file>` | Print the static call graph of a flow without running it. |
| `sam compile <file> [-o <output>]` | Compile a `.sb` file to TypeScript. Prints to stdout when `-o` is omitted. |
| `sam ast <file>` | Print the parsed AST as JSON. |
| `sam stats [dir]` | Compare the recorded runs of each flow. |
| `sam serve [dir] [--check]` | Run flows on webhooks and schedules, or only validate them. |
| `sam approvals [dir]` | Show what `sam serve` runs are waiting to have approved. |
| `sam approve <id> [dir]` | Approve a waiting question. |
| `sam deny <id> [dir]` | Deny a waiting question. |
| `sam audit <file>` | Check that a run's audit record was not edited. |
| `sam mcp sync <file>` | Write the lock file with the types of a program's MCP tools. |
| `sam store list <file>` | Show a program's stores and how many records each keeps. |
| `sam store show <file> <name>` | Print the newest records, private values hidden. |
| `sam store export <file> <name>` | Print every record as JSON lines. |
| `sam store delete <file> <name>` | Delete records. |
| `sam copies` | Review, apply or discard the copies of a folder left by agents. |
| `sam --version` | Print the CLI version. |
| `sam --help` | Show global or command-specific help. |

### `sam init [dir]`

```bash
sam init
sam init my-project
```

Creates `main.sb` and `.env.example` in `dir` (the current directory by
default), creating parent directories as needed. The template uses the `mock`
runner, so `sam run main.sb "hello"` works without credentials, and it already
passes `sam check --strict` and `sam fmt --check`.

Existing files are never overwritten: if either target exists, nothing is
written and the command exits `2`. Write failures exit `1`.

### `sam run <file> [args]`

| Option / Argument | Description |
| --- | --- |
| `<file>` | Path to the `.sb` source file. Required. |
| `[args...]` | Positional flow arguments, coerced to the declared parameter types. |
| `--flow`, `-f` | Select a specific public flow instead of automatic resolution. |
| `--token-limit` | No further agent starts once the run has used that many tokens. |
| `--on-token-limit` | At `--token-limit`: `stop` (default) or `warn` and go on. |
| `--report` | Print token and cost usage to stderr, keeping stdout as the flow result. |
| `--json` | Print the run envelope as one JSON object. |
| `--dry-run` | Record planned agent and check calls without executing them. |
| `--dry-run-check` | Synthetic check outcome: `pass`, `fail`, or comma-separated `Name:outcome`. |
| `--dry-run-agent` | Synthetic agent outcome: `pass`, `fail`, or comma-separated `Name:outcome`. |
| `--dry-run-api` | Synthetic `api` call outcome: `pass`, `fail`, or comma-separated `Name:outcome`. |
| `--dry-run-approve` | Synthetic answer to `approve`: `pass` or `fail`. |
| `--events` | Stream run events as NDJSON on stdout. Cannot be combined with `--json`. |
| `--events-verbose` | Like `--events`, with prompts, outputs and the result in the events, private values replaced. |
| `--reveal` | With `--events-verbose`: keep private values as they are. |
| `--no-stdin` | Never read the flow input from stdin. |
| `--args-stdin` | Read the flow arguments from stdin as a JSON array of strings. |
| `--approve-stdin` | For hosts: write `approve` questions to stdout and read the answers from stdin. |
| `--` | Pass values that begin with `-` as flow arguments. |

If no flow arguments are provided and stdin is not a TTY, a single `string` parameter is populated from stdin.

Usage is collected by the runtime for each agent call. Costs are only shown when
the runner reports them; otherwise the report says `cost unknown`.

`--dry-run` still compiles and evaluates the flow, but agents return
schema-shaped mocks, checks return `{ ok: true, exit_code: 0 }`, and no runner
process, provider request, worktree or publish operation starts. The plan is
printed to stderr; `--json` adds a `dry_run.requests` array and labels the usage
as `estimated`.

Branches follow the synthetic results, so the plan is the path that would run
with those results. The default is everything passing; use `--dry-run-check` and
`--dry-run-agent` to force failures and inspect the other branch:

```bash
# Every check fails, so a repair loop reaches the agent.
sam run repair.sb --dry-run --dry-run-check=fail "fix"

# Only `Tests` fails; every other check passes.
sam run repair.sb --dry-run --dry-run-check=Tests:fail

# Checks fail and the agent's own Result fails, reaching `stop "budget"`.
sam run repair.sb --dry-run --dry-run-check=fail --dry-run-agent=Fixer:fail
```

Entries are comma-separated. `pass` or `fail` alone changes the default for that
kind; `Name:outcome` overrides one declaration. Unknown names and malformed
outcomes exit `2`. These flags require `--dry-run`.

`--json` emits `{ result, usage, error?, stop_reason?, dry_run? }`. The top-level
`error` repeats a failed `Result` error, `stop_reason` appears when the flow
returns a bounded-loop object, and `dry_run` appears only with `--dry-run`.

#### Exit codes

`sam run` prints a failed `Result` as JSON on stderr and exits with a stable
code. Scripts should branch on the code, not the message.

| Code | Meaning |
| --- | --- |
| `0` | Success. |
| `1` | Unexpected/internal failure. |
| `2` | Invalid usage: missing file, bad flags or invalid flow arguments. |
| `3` | The `.sb` source could not be parsed or generated. |
| `4` | The agent, runner or workspace failed. |
| `5` | The runner exceeded its declared timeout. |
| `6` | A provider or remote API failed. |
| `7` | A model, permission or write-scope check rejected the run. |
| `8` | A capability, worktree or publish operation failed. |
| `9` | The runner reported budget exhaustion, or a token limit was reached. |
| `10` | A `file("...")` read failed. |

The same mapping applies to `sam compile` and `sam ast` for codes `2` and `3`.
The runtime exports `errorCategory(code)` and the CLI exports `ExitCode` so
hosts do not hard-code strings.

### `sam check <file>`

```bash
sam check review.sb
sam check review.sb --json
sam check review.sb --strict
sam check review.sb --config ./ci/sam.toml
```

Runs the offline analyzer. It never calls a model or the network.

- Diagnostics go to `stderr`; `--json` emits the versioned `DiagnosticReport`
  on `stdout`.
- `--strict` promotes warnings to errors.
- Exit code is `0` when no error remains and `3` when one does. A missing file
  or an invalid config exits `2`.

Initial rules:

| Code | Severity | Finds |
| --- | --- | --- |
| `lint/literal-secret` | error | `api_key` written as a string literal. |
| `lint/hardcoded-model` | warning | `model` written as a string literal. |
| `lint/absurd-timeout` | warning | An agent `timeout` above one hour. |
| `lint/absurd-max-tokens` | warning | An agent `max_tokens` above 200000 or below 64. |
| `lint/reasoning-budget` | warning | `reasoning_effort: medium`/`high` with `max_tokens` below 512. |
| `lint/retries-clamped` | warning | An agent `retries` above the runtime limit of 5. |
| `lint/unenforced-schema` | warning | A schema-backed `use` whose provider lacks `strict_schema: true`. |
| `lint/unpinned-package` | warning | An `mcp` server that runs a package without an exact version. |
| `lint/rule-of-two` | warning | Untrusted text and sensitive data reach a step that can also write or send, with no `approve`. |
| `lint/store-key-reach` | warning | An encrypted store in a program with an agent that may run commands. |
| `lint/private-grant` | warning | A `use` with `reads`, which sends private values to that step's model. |
| `lint/model-chosen-target` | warning | An `api` path parameter taken from agent output, so the model picks which record is used. |

#### Configuration

`sam check` looks for `sam.toml`, starting in the checked file's directory and
walking up to the filesystem root. Use `--config` to point at another file.

```toml
[check.rules]
"lint/hardcoded-model" = "off"
"lint/*"               = "warning"
```

Accepted severities are `off`, `error`, `warning`, `info` and `hint`. Codes can
be exact or a `lint/*` prefix. Because `[check]` is a table, a single `sam.toml`
can later hold `[fmt]` and `[lsp]` sections too.

Inline suppressions use `@ignore(...)`:

```sb
api_key: "literal" @ignore(lint/literal-secret)

@ignore(lint/hardcoded-model)
model: "gpt-test"
```

A trailing directive applies to its own line; a standalone directive applies to
the next line. A directive without codes is ignored, so `@ignore()` alone cannot
hide every rule.

### `sam fmt <path> [--check]`

```bash
sam fmt review.sb
sam fmt .
sam fmt --check .
sam fmt --stdin < review.sb
```

Formats `review.sb` in place using two-space indentation and canonical spacing.
Comments, blank lines inside blocks and `@ignore(...)` directives are preserved,
and string/template escapes are never rewritten. The style is fixed; there are
no per-project formatting modes yet.

A directory is walked recursively in sorted order. Only `.sb` files are
formatted; hidden directories and `node_modules`/`dist` are skipped, and
symlinks are not followed.

- `--check` writes nothing and exits `1` when any file is not formatted.
- `--stdin` reads source from stdin and writes the result to stdout; it does not
  accept a path. `--stdin --check` exits `1` when stdin is unformatted.
- Invalid source exits `3`; an internal formatter failure exits `1`; a missing
  path exits `2`.
- Formatting is idempotent, re-parses its own output and never changes the
  parsed AST.
- It parses with the compiler's parse-only mode, so semantic errors do not
  block formatting; syntax errors and declaration-level parse rules still
  reject the source.

### `sam plan <file> [--flow <name>] [--json]`

```bash
sam plan repair.sb
sam plan repair.sb --flow Repair --json
```

Prints the static call graph of the entry flow: every `use` agent and `check`
reachable from it. Both sides of an `if` are included; a `loop` or `for` body
appears once with its `max_rounds` or iterator. Nothing executes, so a plan
never calls a model, runs a check or touches a worktree.

Prompts built only from literals are resolved; prompts that depend on flow
parameters or results appear as `<dynamic>` in human output and as `prompt:
null` in JSON. The JSON shape is `{ flow, agents, checks, steps }`, where counts
are call sites, not loop repetitions.

Invalid source or an unresolvable entry flow exits `3`; a missing file exits
`2`.

### `sam compile <file> [-o <output>]`

```bash
sam compile review.sb -o dist/review.ts
sam compile review.sb > dist/review.ts

```

Use `--out` as the long form of `-o`.

### `sam stats [dir]`

With `[metrics]` in `sam.toml`, every `sam run` adds one line to `.sam/metrics/runs.jsonl`: flow, Sam version,
and for each step its model, outcome, retries, duration, tokens and reported cost. No prompts or answers are kept.

```bash
sam stats                 # success, first-try success, retries, time and cost per step
sam stats --by-version    # apart for each Sam version and change of the .sb file
sam stats -f Fix --json
sam stats --last 20       # only the 20 newest runs of each flow
```

With `--last`, the `runs` of `--json` counts only the runs selected.

A cost shown as `?` was not reported by the runner; `+` marks a total that leaves some calls out.

### `sam store <list|show|export|delete> <file> [name]`

Shows and deletes what the [stores](#stores) of a program keep. `show` and `export` print private values as `***`
unless `--reveal` is given. `delete` takes `--where field=value`; without it, it removes everything, even records
that can no longer be read.

### `sam serve [dir]`

The same `.sb` file works with `sam run` and `sam serve`. Webhooks and schedules are configured in `sam.toml`. Every
webhook needs a secret, the server listens on `127.0.0.1` by default, each event runs as its own `sam run`, and a flow
that can write starts only with `allow_writes = true`.

```bash
sam serve --check   # validate the configuration and every flow
sam serve
```

By default `approve` is denied at once. With `[serve.approval]`, a run waits for a person, who answers with
`sam approvals`, then `sam approve <id>` or `sam deny <id>`. See [`docs/serve.md`](./docs/serve.md) before exposing it.

### `sam audit <file>`

`[audit]` in `sam.toml` records every `sam run` in its own file under `.sam/audit`: agent calls, `api` and MCP calls,
checks and approvals, with hashes chained so that an edit shows. `content = true` also keeps what was sent and
answered, after data protection. A flow cannot opt out, and `sam compile` refuses such a project.

```toml
[audit]
content = false
```

`sam audit <file>` verifies one record.

### `sam ast <file>`

```bash
sam ast examples/full_pipeline.sb

```

Useful for inspecting parser output before code generation.

## Language Reference

### Comments

Line comments start with `//` and run to the end of the line. They can appear on
their own line or after a statement, and Sam ignores them when parsing, so they
do not change the resulting AST. A `//` inside a string or template literal is
literal text, not a comment.

```sb
// Score an incoming ticket before it enters triage.
flow main(ticket: string) {
  // Ask the classifier for a structured verdict.
  let result = use Classifier<TicketScore>(ticket)

  if (!result.ok) {
    return "unclassified" // keep the ticket in the manual queue
  }

  return result.value
}
```

### Schema

Schemas define Zod-validated object contracts. Supported field types are
`string`, `number`, `boolean`, `T[]` for typed lists, nested `T[][]`, and enums
written as string literals joined with `|`. Elements may be primitives or
another schema, and the generated code uses `z.array(...)` and `z.enum(...)` so
each value is validated.

```sb
schema Triage {
  verdict: "code_bug" | "test_wrong" | "spec_ambiguous",
  summary: string
}

schema SecurityAudit {
  has_vulnerabilities: boolean,
  risk_level: string,
  findings_count: number,
  verdicts: Triage[]
}

flow Review(verdict: "pass" | "fail") {
  // ...
}
```

Enum values must be unique and non-empty. The compiler emits
`z.enum([...])` and a TypeScript union, so `if (triage.verdict == "code_bug")`
is checked against the declared values. Flow parameters declared as enums
accept only one of their values on the command line; any other value is
rejected before the flow runs.

A string, number, boolean or enum field can be marked `unique` (`id: string unique`). A `store` refuses a record
that repeats it, and a list of that schema (`items: Item[]`) with a repeated value does not validate.

A field marked `optional` may be absent. Reading it takes a default, so a missing value never reaches a prompt:

```sam
schema Member {
  id: string,
  note: string optional
}

agent Writer {
  runner: mock,
  workspace: "."
}

flow main(member: Member) {
  return use unsafe Writer(`Notes: ${member.note ?? "none"}`)
}
```

`??` gives the right side when the left is absent or `null`, also when a record on the way is (`a.b.c ?? "x"`).
Where the type of a value cannot be told, a name that is optional in some schema needs the default too.

### Provider

Providers describe an OpenAI-compatible HTTP endpoint. Declare the connection once and reference it from one or more agents.

```sb
provider Groq {
  protocol: "openai-compatible",
  base_url: env("GROQ_BASE_URL"),
  api_key: env("GROQ_API_KEY"),
  strict_schema: true
}

```

| Property | Required | Type | Description |
| --- | --- | --- | --- |
| `protocol` | Yes | Identifier or string | Wire protocol. Currently `openai-compatible`. |
| `base_url` | Yes | String or `env("VAR")` | API base URL. Sam appends `/chat/completions`. |
| `api_key` | No | String or `env("VAR")` | Sent as `Authorization: Bearer <key>`. Omit for local servers that do not require authentication. |
| `strict_schema` | No | Boolean | Enables native `response_format: { type: "json_schema", strict: true }` with normalized object schemas instead of prompt-injected JSON schemas. Defaults to `false`. |

`base_url` should point at the API root, such as `https://api.groq.com/openai/v1`, not at `/chat/completions`.

For which providers/models are verified with `strict_schema: true` versus the prompt-injected `json_object` fallback, how to test an endpoint, and a minimal Groq flow, see [`docs/model-compatibility.md`](./docs/model-compatibility.md).

### Agent

Agents declare how prompts are executed. An agent uses exactly one execution mode: an HTTP `provider` or a local CLI `runner`. The `provider` and `runner` properties are mutually exclusive.

#### HTTP provider agents

```sb
agent Reviewer {
  provider: Groq,
  model: env("GROQ_MODEL"),
  system_prompt: "You are a concise code reviewer.",
  temperature: 0.2,
  max_tokens: 1500,
  reasoning_effort: "low",
  timeout: 60,
  retries: 2
}

```

| Property | Required | Type | Description |
| --- | --- | --- | --- |
| `provider` | Yes | Identifier | Name of a declared `provider`. |
| `model` | Yes | String or `env("VAR")` | Model name sent to the provider. |
| `system_prompt` | No | String or `env("VAR")` | Instructions prepended to every prompt. |
| `system_prompt_file` | No | String | Relative `.md` / `.markdown` file loaded as the system prompt. Mutually exclusive with `system_prompt`. |
| `temperature` | No | Number | Sampling temperature sent with the request. |
| `max_tokens` | No | Number | Positive integer capping generated output tokens (`max_tokens` in the request payload). |
| `reasoning_effort` | No | Identifier or string | Reasoning budget hint for models that expose hidden reasoning (`low`, `medium`, or `high`). Lower values leave more of the `max_tokens` budget for the actual output. |
| `timeout` | No | Duration | Request timeout. Write `60s` or `500ms`; a bare number is seconds and must be at most 3600. The runtime converts it to milliseconds. |
| `retries` | No | Number | Non-negative integer specifying retry attempts on transient HTTP `408`/`429`/`502`/`503`/`504` or network failures using `Retry-After` and exponential backoff. Capped at `5` (6 total attempts); timeouts are not retried. Defaults to `0`. |
| `max_input_chars` | No | Number | Positive integer cap on the input prompt length. Longer prompts fail with `INPUT_TOO_LARGE` before the request is sent. The system prompt is not counted. |

`workspace` is not used by HTTP provider agents and is rejected if present.

`system_prompt_file` is resolved relative to the `.sb` file, not the current
working directory. It only accepts `.md` or `.markdown` files, must stay inside
the source directory (including after symlink resolution), is limited to 256
KiB, and is rejected if it looks binary, is invalid UTF-8, or contains control
or bidirectional override characters. The file is loaded during compilation and
embedded in the generated TypeScript, so `sam ast` does not read it. Treat the
file as trusted operator policy; sanitization does not make untrusted
instructions safe.

#### Local CLI runner agents

```sb
agent ReleaseSummarizer {
  runner: opencode,
  workspace: env("RELEASE_WORKSPACE"),
  system_prompt: "Summarize the release and return a ReleaseDecision JSON.",
  timeout: 60,
  model: "opencode/deepseek-v4.1-flash-free"
}

```

| Property | Required | Type | Description |
| --- | --- | --- | --- |
| `runner` | Yes | Identifier | Execution strategy: `claude`, `opencode`, `antigravity` (the Antigravity CLI, `agy` 1.6 or later) or `mock`. |
| `workspace` | Yes | String or `env("VAR")` | Working directory for the spawned process. |
| `system_prompt` | No | String or `env("VAR")` | Instructions prepended to every prompt. |
| `model` | No | String or `env("VAR")` | Model passed to the runner. |
| `permission_mode` | No | `"plan"` or `"acceptEdits"` | An `opencode` agent writes only with `permission_mode: "acceptEdits"` **and** `permissions { allow_writes: true }` (with a `vcs` in `worktree` mode); otherwise it can only read and search. |
| `permissions` | No | Block | Required to write (`allow_writes`, `allow_paths` and a `vcs` in `worktree` mode), and, from edition `2027`, to run commands (`allow_commands`) or reach the web (`allow_web`). |
| `timeout` | No | Duration | Execution timeout. Write `60s` or `500ms`; a bare number is seconds and must be at most 3600. The runtime converts it to milliseconds. |
| `max_input_chars` | No | Number | Positive integer cap on the input prompt length. Longer prompts fail with `INPUT_TOO_LARGE` before the process is spawned. The system prompt is not counted. |

Local runners are one-shot commands (`claude -p`, `opencode run`, `agy` in print mode), so Sam does
not keep a warm process between calls. The runtime does own a
`RunnerSupervisor` that:

- tracks every child process and kills the whole process group on timeout,
  abort or normal exit, so background grandchildren do not survive,
- can bound concurrent child processes per runner and model when the host sets
  `maxConcurrentPerRunner`; it is **unbounded by default**,
- releases the process handle on every path.

`sam run` disposes the runtime after the flow, which kills anything still
tracked. Hosts that embed `@sam-lang/runtime` can inject a supervisor with
`createRunnerSupervisor()` and call `runtime.dispose()` when the run ends.

#### Token limits and fallbacks

`token_limit` is how many tokens an agent may use in one run. At the limit, `on_token_limit: "stop"` (the default)
refuses the call with `TOKEN_LIMIT_REACHED`, and `"warn"` makes it anyway. `fallback` names the agent that takes the
calls from then on. It needs its own `token_limit` and gets no more freedom than the agent it replaces. See
[token limits and fallbacks](./docs/agent-capabilities.md#token-limits-and-fallbacks).

```sb
edition "2027"

schema Summary {
  text: string
}

agent Writer {
  runner: claude,
  workspace: ".",
  token_limit: 40000,
  fallback: Backup
}

agent Backup {
  runner: antigravity,
  workspace: ".",
  token_limit: 20000,
  on_token_limit: "stop"
}

flow main(task: string) {
  let summary = use Writer<Summary>(task)?
  return summary
}
```

#### Claude Code permissions

The `claude` runner denies workspace writes unless the agent declares them. A
read-only agent is the default: the runtime passes `--permission-mode plan`
when the source does not set one.

```sb
vcs Worktree {
  provider: git,
  mode: worktree
}

agent ClaudeReviewer {
  runner: claude,
  workspace: ".",
  model: "sonnet",
  permission_mode: "acceptEdits",
  max_turns: 4,
  capabilities: [Worktree],
  permissions {
    allowed_models: "sonnet, haiku",
    allow_writes: true,
    allow_paths: "src/**, tests/**",
    auth: "api_key"
  }
}
```

| Permission | Default | Description |
| --- | --- | --- |
| `allowed_models` | unset | Comma-separated allow-list. A `model` outside the list is a compile error, and the runtime re-checks it after `env()` resolution. |
| `allow_writes` | `false` | Required before `acceptEdits` or `bypassPermissions` compiles. Without it, set `permission_mode: "plan"`. |
| `allow_paths` | unset | Comma-separated globs for `Edit`/`Write`. Required with `allow_writes`. Sam adds the list to what the agent receives. After the runner exits, the runtime rejects any changed path outside the list or in the always-denied set (CI workflows, `.env`, keys, secrets). |
| `allow_commands` | `false` in `2027` | Lets the agent run shell commands. Needs `allow_writes`. A command can write outside the agent's copy, where `allow_paths` is not checked: grant it only for work you would run yourself. |
| `allow_web` | `false` in `2027` | Lets the agent search and read the web. Without it, a granted command can still use the network. |
| `auth` | `session` | `session` uses the local `claude.ai` login. `api_key` expects `ANTHROPIC_API_KEY` and is required for `bare: true`; use it for CI and unattended runs. |

Write-capable agents must also declare a `vcs` capability with
`mode: worktree`. The allow-list is checked against the disposable worktree, and
a violating run is discarded instead of returning a partial result.

`permissions` is valid on `claude`, `opencode` and `antigravity` agents (`auth` on `claude` only). The other options
(`max_turns`, `fallback_model`, `allowed_tools`, `disallowed_tools`, `max_budget_usd`, `bare`) are Claude-only and are
rejected elsewhere instead of being silently ignored. With `edition "2027"`, commands and the web are denied to all three
unless granted (`2026`, or no edition, keeps them as before, except a shell for an `opencode` agent that cannot write), by
rules Sam passes on each call, and checked with the real agents (Claude Code 2.1.358, OpenCode 2.4.5, agy 1.6.3).

#### VCS capabilities

A local agent can declare an isolated worktree with a top-level `vcs`
capability. The language names the kind; `git` is its provider, so another
backend would not change the grammar.

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  root: "..",
  base: "main",
  verify: ["bun test", "bun run typecheck"]
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Worktree]
}
```

| Property | Default | Description |
| --- | --- | --- |
| `provider` | required | VCS backend. Only `git` is implemented. |
| `mode` | `in-place` | `worktree` runs the agent in a separate checkout. |
| `root` | `os.tmpdir()` | Folder for worktrees. Relative paths resolve from the repository root; `env("VAR")` is accepted. |
| `base` | `HEAD` | Commit or branch to check out into the worktree. |
| `publish` | `none` | `commit` commits the worktree, `push` also pushes the branch to `origin`, `pr` also opens a pull request. Requires `mode: worktree`. |
| `verify` | none | Commands the runtime runs in the worktree after the agent finishes. The run only succeeds if every command exits `0`. |
| `verify_retries` | `0` | How many times (up to 5) a failed `verify` is sent back to the same agent, in the same worktree. Requires `verify`. |

`vcs`, `forge` and `sandbox` are contextual declarations, not reserved
keywords. `capabilities` is a list of declared names; at most one capability
per kind is allowed on an agent, and it is only valid for local runners. An
agent with `allow_writes: true` must reference a `vcs` capability with
`mode: worktree`.

On success the flow receives runtime-owned worktree data next to the agent
value:

```sb
let res = use Fixer<Patch>(task)

if (!res.ok) {
  return res
}

return res.vcs   // { path, branch }
```

`path` and `branch` never come from the model. The worktree is kept on success
so the caller can inspect or publish it. `verify` is the runtime's gate: the
agent cannot report a passing test that the runtime did not observe. When a
verification command fails, the worktree is kept, nothing is published, and the
run fails with a rejected `CAPABILITY_ERROR`:

```json
{
  "code": "CAPABILITY_ERROR",
  "outcome": "rejected",
  "command": "bun test",
  "exit_code": 1,
  "output_tail": "...",
  "worktree": { "path": "...", "branch": "sam/agent-Fixer-..." }
}
```

With `verify_retries`, a failing command does not end the run yet: the agent is asked again with its original
prompt, the command, its exit code and the end of its output, and `verify` runs again. The agent needs no shell
for this, and nothing is published until every command passes. Each retry is a full model call, with its own
`max_budget_usd`; `token_limit` is checked once for the whole call. A change outside `allow_paths` is never
retried. The output of the command goes through the same data protection as a prompt; it is text a model reads,
so treat what your tests print as untrusted.

#### Forge and publish

`publish: pr` requires a `forge` capability. The forge owns the pull request
call, the repository and the credentials; `git push` still moves the objects.

```sb
vcs Worktree {
  provider: git,
  mode: worktree,
  base: "main",
  publish: pr,
  verify: ["bun test"]
}

forge Origin {
  provider: github,
  auth: app
}

agent Fixer {
  runner: opencode,
  workspace: ".",
  capabilities: [Worktree, Origin]
}
```

| Property | Default | Description |
| --- | --- | --- |
| `provider` | required | Forge backend. Only `github` is implemented. |
| `auth` | `auto` | `app` uses `SAM_GITHUB_APP_*`, `token` uses `GH_TOKEN`/`GITHUB_TOKEN`, `auto` uses the app when configured and otherwise the token, `none` skips the token requirement without removing an existing token from the environment. |
| `repository` | from `origin` | `owner/repo` target for the pull request. |

`publish: pr` without a forge fails with `CAPABILITY_MISSING`. The runtime
commits, pushes and opens the pull request; a failed commit, push or API call
returns `PUBLISH_FAILED` with the stage and applies the worktree `keep` policy
(the default keeps it for inspection). The agent can contribute
`commit_message`, `pr_title`, `pr_body` and `summary`
in its JSON, but it never supplies the branch or the URL.

On success with `publish: pr` the flow also receives runtime-owned forge data:

```sb
return res.forge   // { pr_url, number?, draft? }
```

Forge credentials come from the environment, never from the `.sb` file:

| Variable | Used by | Meaning |
| --- | --- | --- |
| `GH_TOKEN` | `auth: token` / `auto` | Preferred GitHub token. Also used for the pull request API and the scoped HTTPS push header. |
| `GITHUB_TOKEN` | `auth: token` / `auto` | Fallback when `GH_TOKEN` is unset. |
| `SAM_GITHUB_APP_ID` | `auth: app` / `auto` | GitHub App ID. |
| `SAM_GITHUB_APP_PRIVATE_KEY_FILE` | `auth: app` / `auto` | Path to the App private key. |
| `SAM_GITHUB_APP_PRIVATE_KEY` | `auth: app` / `auto` | Inline private key; `\n` is expanded. |
| `SAM_GITHUB_APP_INSTALLATION_ID` | `auth: app` / `auto` | Installation ID; discovered from the repository when omitted. |
| `SAM_GITHUB_APP_REPOSITORY` | `auth: app` / `auto` | `owner/repo`; otherwise read from `origin`. |

`auth: auto` uses the GitHub App when any `SAM_GITHUB_APP_*` credential is
configured and otherwise uses `GH_TOKEN`/`GITHUB_TOKEN`. A configured but
incomplete or broken app fails with `GITHUB_APP_AUTH_FAILED` instead of falling
back to a token. With no app configured and no token, opening the pull request
fails with `PUBLISH_FAILED`; `auth: app` with no app configured fails before
the agent starts with `CAPABILITY_ERROR`. Credentials are read only when a run
opens a pull request through a forge with `auth` unset, `app` or `auto`;
local-only runs and forges using `auth: token`/`none` never read
`SAM_GITHUB_APP_*`. `auth: app` injects `GH_TOKEN`, commit identities
(`GIT_AUTHOR_*`, `GIT_COMMITTER_*`) and the scoped
`http.https://github.com/.extraheader`, so `git push` authenticates without
embedding the token in the remote URL. `auth: token` builds the same
scoped push header from `GH_TOKEN`/`GITHUB_TOKEN`. `auth: none` skips the
pre-API token requirement but does not strip an existing token: if
`GH_TOKEN`/`GITHUB_TOKEN` is set, the runtime still sends it.

Requests send `X-GitHub-Api-Version: 2026-03-10`, the current GitHub REST API
version, so behavior does not drift when GitHub changes its unversioned
default. See [`.env.example`](./.env.example) for a copyable template.

### Environment variables

`env("VAR_NAME")` is supported for provider `base_url` and `api_key`; agent `model`, `workspace`, `system_prompt`, `fallback_model`, `allowed_tools` and `disallowed_tools`; capability `base`, `root` and `repository`; `api` `base_url` and `token`; and `mcp` `token` and `env`. Values resolve through `Bun.env.VAR_NAME` at runtime, falling back to an empty string when unset, except in `mcp`, where a missing variable is an error.

Bun loads `.env` from the current working directory automatically. [`.env.example`](./.env.example) lists common provider variables for Groq, OpenRouter, OpenAI, Ollama, and custom OpenAI-compatible servers.

### Flows

Flows are typed async procedures. They support `let`, `if` / `else`, early `return`, member access, comparisons, function calls, template literals, and agent invocation.

```sb
private flow EvaluateSeverity(findings: number, maxAllowed: number) {
  let exceedsLimit = findings > maxAllowed

  if (exceedsLimit) {
    return "critical"
  }

  return "clean"
}

flow main(targetBranch: string) {
  let audit = use SecurityAuditor<SecurityAudit>(targetBranch)

  if (!audit.ok) {
    return "audit_failed"
  }

  return EvaluateSeverity(audit.value.findings_count, 5)
}

```

Agent responses can be passed directly to another agent. Template literals make it easy to combine a validated field with additional context:

```sb
flow main(input: string) {
  let draft = use Writer<Draft>(input)

  if (!draft.ok) {
    return draft
  }

  let review = use Reviewer<Review>(`Review this draft: ${draft.value.body}`)

  if (!review.ok) {
    return review
  }

  return review.value
}

```

Template literals support `${expression}` interpolation using identifiers, member access, and flow calls. A template without interpolation is treated as a plain string.

### Publishing results

`publish Name(title, body)` turns what a flow worked out into something that stays: a pull request from the
worktree the run shared (`vcs` with `share: run`), or a Markdown file (`document`). Sam does it, not a model, and it
never merges. See [agent capabilities](docs/agent-capabilities.md#publish-what-a-flow-leaves-behind).

### Runtime checks

`check Name { run, cwd, timeout }` declares a command that the **runtime**
runs, not the agent. Invoke it from a flow with `check Name`; it returns
`{ ok, exit_code, output_tail }`.

```sb
check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 120s
}

flow main() {
  let run = check Tests

  if (!run.ok) {
    return run.output_tail
  }

  return "passed"
}
```

| Property | Required | Description |
| --- | --- | --- |
| `run` | Yes | Command line, executed through the platform shell. |
| `cwd` | Yes | Working directory, relative to the host process or absolute. |
| `timeout` | Yes | Hard limit with explicit units (`120s`, `500ms`); bare numbers are seconds. |

The agent never runs the command and cannot report a different exit code. A
timeout or a failure to start the process returns `ok: false` and
`exit_code: -1`. `output_tail` keeps the last 4,000 characters of combined
stdout and stderr, which is what a repair loop usually needs.

### File inputs

`file("relative/path")` reads a UTF-8 text file from the workspace and returns
its contents. The workspace is the directory of the `.sb` file, resolved when
the program is compiled, so the read never depends on the process current
directory.

```sb
flow main() {
  let spec = file("spec.md")
  let review = use Reviewer<Review>(`Review this against the spec:\n${spec}`)

  if (!review.ok) {
    return review
  }

  return review.value
}
```

Paths must be relative and must resolve inside the workspace, symlinks
included. Absolute paths, `..` escapes, missing files, directories and files
above 1 MiB fail with a `FileReadError`; `sam run` reports a
`FILE_READ_ERROR` and exits with code `10`. A leading UTF-8 BOM is removed from
the returned text.

### Bounded loops

`loop with { max_rounds: N } { ... }` repeats a body at most `N` times and
returns `{ value, rounds, stop_reason }`. Use it for write → run → fix cycles:
the cap is mandatory, so a flow cannot loop forever.

```sb
check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 120s
}

flow main(task: string) {
  let repair = loop with { max_rounds: 3 } {
    let run = check Tests

    if (run.ok) {
      stop "passed", run
    }

    let fix = use Fixer<Fix>(`Fix these failures:\n${run.output_tail}`)

    if (!fix.ok) {
      stop "budget"
    }
  }

  return repair
}
```

`stop "<reason>"` ends the loop immediately; `stop "<reason>", <value>` also
stores a value in `repair.value`. A body that finishes all rounds without
`stop` returns `stop_reason: "max_rounds"`. `passed`, `max_rounds` and `budget`
are the conventional reasons; `stop` accepts any string because the flow decides
what each outcome means.

| Field | Description |
| --- | --- |
| `value` | Value passed to `stop`; `undefined` when the cap is reached. |
| `rounds` | Rounds actually started, between `1` and `max_rounds`. |
| `stop_reason` | Reason from `stop`, or `"max_rounds"`. |

`max_rounds` must be a positive integer; it can be an expression, and the
runtime rejects a value below `1`. A `return` inside a bounded loop exits the
whole flow. `break` is for `for` loops only; inside a bounded loop use `stop`.
`continue` skips the rest of the current round.

### Chunking and loops

`chunk(text, maxChars)` splits a long string into an ordered array of pieces, preferring whitespace boundaries and only hard-cutting when a single token exceeds the limit. It is a synchronous runtime builtin, so the compiler imports it from `@sam-lang/runtime` automatically and does not wrap it in `await`.

`for <item> in <iterable>` iterates sequentially over an array or any iterable. Use `break` to stop early and `continue` to skip the rest of the current iteration. Both statements are only valid inside a loop, and the loop variable is scoped to the loop body.

```sb
schema Finding {
  severity: string,
  summary: string
}

agent ChunkAuditor {
  runner: mock,
  workspace: ".",
  max_input_chars: 8000
}

flow main(doc: string) {
  for part in chunk(doc, 2000) {
    let finding = use ChunkAuditor<Finding>(part)

    if (!finding.ok) {
      continue
    }

    if (finding.value.severity == "critical") {
      return finding
    }

    if (finding.value.severity == "low") {
      continue
    }
  }

  return "no critical findings"
}
```

The iterable can also be a variable that already holds an array:

```sb
flow ReviewAll(chunks: string[]) {
  for part in chunks {
    let finding = use ChunkAuditor<Finding>(part)

    if (!finding.ok) {
      break
    }
  }

  return "done"
}
```

#### For-expressions and `yield`

Assigning a `for` loop to a `let` turns it into an expression. The loop still runs sequentially, and each `yield` appends a value to a new array. `continue` filters items without yielding, `break` stops the loop but keeps what was already collected, and `return` aborts the whole flow.

```sb
schema ChunkSummary {
  summary: string
}

agent ChunkSummarizer {
  runner: mock,
  workspace: "."
}

flow Summarize(doc: string) {
  let summaries = for part in chunk(doc, 2000) {
    let result = use ChunkSummarizer<ChunkSummary>(part)

    if (!result.ok) {
      return result
    }

    yield result.value
  }

  return summaries
}
```

`summaries` is a new array containing one validated `ChunkSummary` per chunk, in input order. A `for` expression must contain at least one `yield`, and `yield` is only valid inside a `for` expression.

### Agent invocation

| Syntax | Result |
| --- | --- |
| `use Agent<Schema>(prompt)` | `Result<Schema, AgentError>` after JSON parsing and Zod validation. |
| `use unsafe Agent(prompt)` | `Result<string, AgentError>` with raw agent output. |

Both forms expose `ok`, `value`, and `error`, so flows can branch with `if (!result.ok)`.

### API calls, sensitive data and approval

An `api` declares one request to another system, and `call` makes it from a flow, with no model. It uses `https`, or
`http` on this machine, and follows no redirects. In `sam.toml`, `[api] allowed_hosts` limits where it may go.

The values of a `sensitive` field, in `api` responses, MCP tool results and agent answers that use the schema, never reach a model:
prompts carry a placeholder, and `call` and the result get the real value back.

`approve "question" (data)` asks a person. The question is fixed in the source, and with nobody to answer the result
is `APPROVAL_DENIED`.

```sam
edition "2027"

schema Member {
  id: string,
  name: string,
  email: string sensitive
}

api GetMember(memberId: string) {
  method: "GET",
  base_url: env("API_URL"),
  path: "/members/{memberId}",
  token: env("API_TOKEN"),
  returns: Member
}

api SendReminder(memberId: string, member: Member) {
  method: "POST",
  base_url: env("API_URL"),
  path: "/members/{memberId}/reminders",
  token: env("API_TOKEN"),
  body: member
}

flow main(memberId: string) {
  let member = call GetMember(memberId)?
  let ok = approve "Send the reminder?" (member.name)
  if (!ok.ok) {
    return ok
  }
  return call SendReminder(member.id, member)
}
```

`approve` alone does not bind the data shown to what is sent later. To enforce it, a project sets:

```toml
[approval]
required = true
```

Then Sam asks before every `api` call that is not a `GET`, every `publish` and every `mut` MCP tool, and the program
cannot opt out. It does not cover what an agent does with its own tools.

Unmarked free text goes to the model as it is, unless `sam.toml` names your own data protector, a URL or a command:

```toml
[data]
protector = "https://dlp.internal/protect"
```

If the protector fails, the model is not called. See [sensitive data](./docs/SECURITY_AND_DATA.md#sensitive-data) for
its format and limits, the [proposals](./docs/proposals/) for the design, and [`examples/api`](./examples/api) for a
local server and a flow to try.

### Stores

A `store` keeps records between runs. Its operations are `append`, `latest`, `last(n)` and `count`; filters are
equality only. `?` stops the flow on a failure.

```sam
schema Result {
  branch: string,
  passed: boolean
}

store History {
  provider: sqlite,
  schema: Result,
  keep: 500
}

flow main(branch: string) {
  let failures = History.count(branch: branch, passed: false)?
  History.append(branch: branch, passed: true)?
  return failures
}
```

`sqlite` writes `.sam/store/<name>.db` and needs `keep`. A field marked `unique` in the schema cannot repeat
among kept records: `id: string unique`.

Fields marked `sensitive` are encrypted with the secret named by `encryption_key: env("STORE_KEY")`. A project can
demand more in `sam.toml`, which a program cannot weaken:

```toml
[store]
encrypt = "all"           # every value, not only the private ones
key_env = "STORE_KEY"     # for stores that name no key
directory = "/var/lib/sam/claims"
```

A model receives a placeholder for each private value. One step can be given the real one, in the source:
`use Writer<Reply>(member.value.note) reads [Members.email]`.

Encryption protects a copied or cached file. It does not stop a process of the same user, such as an agent that runs
commands, from deleting it ([limits](./docs/proposals/store.md)).

On Linux, agents and checks cannot read Sam's environment or memory, where the
keys are. A run fails with `POLICY_CHANGED` when a `sam.toml` is written while an
agent or a `check` runs, and `sam serve` refuses runs after one changes until it
is restarted.

### MCP servers

A program names the servers and each tool that exists for it; `mut` marks a tool that changes something. A flow calls
them, and a `claude` agent can be given some ([proposal](./docs/proposals/mcp-tools.md)).

```sam
mcp github {
  url: "https://api.githubcopilot.com/mcp/",
  token: env("GITHUB_TOKEN"),
  tools: [issue_read, mut add_issue_comment]
}

flow main(number: number) {
  let issue = github.issue_read(method: "get", owner: "SammyBytes", repo: "Sam", issue_number: number)?
  github.add_issue_comment(owner: "SammyBytes", repo: "Sam", issue_number: number, body: "Seen", approve: true)?
  return issue
}
```

1. `sam mcp sync flow.sb` writes `flow.mcp.lock.json` with each tool's types. Review and commit it. It starts local
   servers and sends tokens, so run it only on programs you trust.
2. `sam check` and `sam run` check arguments against that file. A run also stops if the server no longer offers what was reviewed.

A call gives the usual result: `ok`, `value`, `error`. `approve: true` asks a person first, as `[approval] required`
does for every `mut` tool. In `sam.toml`, `[mcp] allowed_hosts = ["api.githubcopilot.com"]` limits where a remote
server may be. What a tool returns is untrusted input, like any other data from outside.

To let the model decide, list tools in the agent's `capabilities`. It sees those and no others, whatever the settings
of your machine allow, and never the server's token. A `mut` tool cannot be given to an agent.

```sam
agent Triage {
  runner: claude,
  workspace: ".",
  capabilities: [github.issue_read]
}
```

### Stopping on failure with `?`

A `?` after `use`, `call`, `check`, `publish` or an MCP tool call ends the flow with that result when it failed,
and otherwise gives its value. A `check` has no `value`, so its whole result is kept. It cannot be used inside a parallel `for`.

```sam
let spec = use Specifier<Spec>(task)?
let design = use Architect<Design>(spec.scope)?
```

### What a flow can reach

A flow uses the names it declares (parameters, `let`, loop variables) and calls `file`, `chunk` and other flows,
nothing else: no JavaScript object, function or method is reachable, so a program cannot read the environment.
Secrets are named with `env()` in declarations, never inside a flow or a template string, and `file()` refuses
`.env`, `.envrc` and `*.env` files. A `check` runs a shell command and an agent with commands can run its own: review those as code.

## Execution Model

`sam run` performs the following steps:

1. Reads and parses the `.sb` file into a typed AST.
2. Resolves the entry flow and coerces CLI arguments.
3. Emits TypeScript with `useGlobalRuntime: true`.
4. Writes the output to `os.tmpdir()/sam-run-<uuid>.ts`.
5. Injects `z` and `createRuntime` into `globalThis`.
6. Dynamically imports the module and invokes the entry flow. Agent calls either spawn a local runner or send an HTTP request to the configured provider.
7. Removes the temporary file in a `finally` block.

Because the generated file lives outside the project, it has no dependency on the caller's `node_modules` or working directory. The standalone binary supplies both runtime dependencies.

The temporary file is always removed, including when the flow returns a failed `Result` or throws.

## Packages

| Package | Responsibility |
| --- | --- |
| [`@sam-lang/spec`](./packages/spec) | Pure contracts shared by the compiler and runtime: runner kinds, provider protocols, permission modes. |
| [`@sam-lang/diagnostics`](./packages/diagnostics) | Shared diagnostic contract, formatting, suppression bridge and versioned JSON report. |
| [`@sam-lang/analysis`](./packages/analysis) | Host-facing offline analysis: project config, lint rules and suppressions shared by `sam check` and editor hosts. |
| [`@sam-lang/formatter`](./packages/formatter) | Deterministic `sam fmt` implementation with comment and directive preservation. |
| [`@sam-lang/lsp`](./packages/lsp) | Private language server exposed as `sam lsp`: diagnostics, document symbols, hover, completion, navigation, rename and formatting over stdio. |
| [`@sam-lang/cli`](./packages/cli) | Citty command surface: the commands in the [CLI Reference](#cli-reference). |
| [`@sam-lang/compiler`](./packages/compiler) | Lexer, parser, AST, codegen, entry resolution, and CLI argument coercion. |
| [`@sam-lang/runtime`](./packages/runtime) | `createRuntime`, local runner and HTTP provider strategies, process/HTTP execution, retries, timeouts, and `Result` values. |

The compiler is the reference implementation in TypeScript. Self-hosting remains planned for after `1.0.0`.

SemVer, the stable public surfaces, the edition freeze and the deprecation and
upgrade rules are documented in [`docs/COMPATIBILITY.md`](./docs/COMPATIBILITY.md).

## Repository Layout

```text
.
├── packages/
│   ├── analysis/     # @sam-lang/analysis — shared offline analysis
│   ├── cli/          # @sam-lang/cli — Citty commands
│   ├── compiler/     # @sam-lang/compiler — lexer, parser, codegen
│   ├── diagnostics/  # @sam-lang/diagnostics — shared diagnostic contract
│   ├── formatter/    # @sam-lang/formatter — canonical .sb formatting
│   ├── lsp/          # @sam-lang/lsp — language server (sam lsp)
│   ├── runtime/      # @sam-lang/runtime — execution SDK
│   └── spec/         # @sam-lang/spec — shared pure contracts
├── editors/
│   └── vscode/       # Thin VS Code client and TextMate grammar
├── ci/
│   └── sam/          # Sam flows that automate this repository
├── examples/         # Sample .sb programs
├── .env.example      # Tracked template for provider credentials
├── .github/
│   └── workflows/
│       ├── ci.yml         # Linux/macOS/Windows tests, binary and flow checks
│       ├── pr-review.yml  # Advisory Sam review for pull requests
│       └── release.yml    # Tag-driven cross-platform binary releases
├── package.json      # Bun workspace root
└── bun.lock

```

## Development

```bash
bun install

bun test              # Unit and integration tests
bun run build         # Build all workspace packages
bun run build:bin     # Compile the standalone binary to dist/sam (or dist/sam.exe)

```

The test suite covers the compiler frontend, code generation, entry resolution, CLI argument coercion, direct execution, failure exit codes, HTTP provider resilience, and ephemeral file cleanup.

### Editions and the edition guard

Sam programs may start with an `edition "2026"` or `edition "2027"` header. When the header is omitted, the parser defaults to `edition "2026"`, so existing programs keep compiling unchanged. Only editions listed in `SUPPORTED_EDITIONS` are accepted; anything else fails with the supported list.

In `edition "2027"`, which `sam init` writes, an agent runs no shell commands and reaches no web unless it says so with `permissions { allow_commands: true, allow_web: true }`. `allow_commands` also needs `allow_writes`, and a command can write outside the agent's copy, where `allow_paths` does not reach.

Editions are the compatibility boundary, as in Rust: a word can become reserved in a new edition while programs that declare an older edition keep parsing. `check` is reserved in 2026; after 1.0, a new reserved word must ship in a new edition and older editions must keep accepting it as an identifier.

The edition freeze and upgrade rules are part of
[`docs/COMPATIBILITY.md`](./docs/COMPATIBILITY.md) §2.1 and §3.

Frozen compatibility fixtures live in [`tests/editions/2026/`](./tests/editions/2026). `basic-agent.sb` relies on the default edition, while `explicit-edition.sb` declares `edition "2026"` and exercises multiple agents, `strict_schema: true`, template interpolation, and `!res.ok` handling. `packages/compiler/src/editionFixtures.test.ts` parses and compiles every fixture as part of the normal test suite, and [`.github/workflows/edition-guard.yml`](./.github/workflows/edition-guard.yml) runs the same deterministic validation on pull requests that touch the compiler, the fixtures, or the guard flow.

[`ci/sam/edition-guard.sb`](./ci/sam/edition-guard.sb) is the Sam flow that audits compiler diffs for edition breakage. On pull requests with the `GROQ_API_KEY` secret it sends a truncated compiler diff to `LanguageArchitect`, posts the `risk_level`, `summary`, and `recommendation` as a single marked comment, and fails the check when `affects_edition_2026` is `true`. Forks and repositories without the secret still run the deterministic fixture validation; only the advisory audit is skipped.

### Internal automation

Sam runs its own repository automation from [`ci/sam/`](./ci/sam). The deterministic CI job compiles every flow in that directory, so a compiler regression that breaks the repository's own automation fails the normal test job.

[`ci/sam/pr-review.sb`](./ci/sam/pr-review.sb) is an advisory pull request reviewer. It uses `strict_schema: true`, `max_tokens: 1200`, `reasoning_effort: "low"`, and `retries: 3` against Groq to return one schema-validated `ChunkFinding` per diff chunk (`verdict`, `risk`, `finding`, `suggested_test`). [`pr-review.yml`](./.github/workflows/pr-review.yml) passes the PR description and a truncated diff through environment variables, validates and renders the JSON with small Bun scripts, and creates or updates a single marked comment with `gh api`.

The workflow reads `GROQ_API_KEY` from repository secrets and uses `openai/gpt-oss-20b` with `temperature: 0`. For drafts, forks, and repositories without the secret, the review is skipped with a workflow notice. The review is advisory: it never approves, merges, or blocks a pull request. `ci.yml` remains the required check.

For installing Sam in CI, managing secrets and untrusted input, measuring usage, and the token/cost guardrails that exist (and the ones that do not), see [`docs/ci-deployment.md`](./docs/ci-deployment.md). [`examples/groq_review.sb`](./examples/groq_review.sb) is the minimal Groq quick-start flow using `strict_schema: true`.

The diff is treated as untrusted data. Pull request metadata is passed to the shell through environment variables instead of direct expression interpolation, the diff is capped at 20,000 bytes to stay inside the provider's token-per-minute limit, and the workflow runs only on `pull_request` with `contents: read` and `pull-requests: write` permissions. Rate limits and transient provider failures are handled natively by the Sam runtime with `Retry-After` and exponential backoff; if the advisory review still cannot run, the job reports a warning and leaves the deterministic checks in charge.

Pushing a `v*` tag triggers the release workflow, which builds Linux, macOS, and Windows binaries, packages the VS Code extension, and attaches everything to the GitHub Release. Each release also includes:

* `SHA256SUMS`: checksums for every binary, the `.vsix` and the SBOM.
* `SHA256SUMS.sigstore.json`: a [Sigstore](https://www.sigstore.dev/) keyless signature over `SHA256SUMS`. The signing identity is the `release.yml` workflow run (GitHub OIDC); there is no long-lived signing key. The workflow verifies this signature before it publishes.
* `sbom.spdx.json`: an SPDX SBOM of the repository.
* A GitHub build provenance attestation for the files listed in `SHA256SUMS`.

To verify a downloaded release, download the asset together with `SHA256SUMS` and `SHA256SUMS.sigstore.json`, then:

```bash
# 1. Signature: SHA256SUMS was produced by Sam's release workflow for a tag
#    (requires cosign: https://docs.sigstore.dev/cosign/system_config/installation/)
cosign verify-blob \
  --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github\.com/SammyBytes/Sam/\.github/workflows/release\.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  SHA256SUMS

# 2. Integrity: your download matches the signed checksums
sha256sum --ignore-missing -c SHA256SUMS

# 3. Build provenance, an independent check (requires the GitHub CLI)
gh attestation verify sam-linux-x64 --repo SammyBytes/Sam
```

Step 1 proves who produced the checksum list, step 2 ties your file to it, and step 3 records how the artifact was built. Together they do not prove the source code is free of defects, and they trust GitHub Actions, Sigstore and the maintainer's repository permissions. Pin the tag you verified and do not rely on `latest`.

## Roadmap

* **v0.4.0 — Direct Execution** *(Done)*: `sam run` with positional arguments and stdin pipelines, smart entry point resolution, standalone compiled binaries for Linux/macOS/Windows, tag-driven releases, and guaranteed temporary-file cleanup.
* **v0.5.0 — Providers** *(Done)*: top-level `provider` declarations, OpenAI-compatible HTTP execution, `env()` expansion, `strict_schema` structured outputs, native `retries` with `Retry-After` backoff, `max_tokens` limits, `reasoning_effort` budgets, and full backward compatibility with local `opencode` and `mock` runners.
* **v0.6.0 — Chunking & Sequential Iteration** *(Done)*: `max_input` context safeguards, native `chunk(text, maxChars)` splitting builtin in `@sam-lang/runtime`, and sequential `for <item> in <iterable>` loops with `break`, `continue`, and loop-scope validation.
* **v0.7.0 — Immutable Collection & Bounded Concurrency** *(Done)*: immutable `for` expressions with `yield` (`let results = for ...`) and bounded concurrency on loops via `with { parallel: N, ordered: boolean }`, including abort-signal propagation to HTTP providers and local runners, ordered/unordered collection, and nested pools. Structured fan-out `parallel { ... }` blocks are pending review for a later release.
* **v0.8.0 — Stabilization & Capabilities** *(Done)*: explicit agent permissions and duration units; typed list and enum schemas; `check` declarations and expressions; bounded `loop` with `stop`; workspace `file()` reads; `vcs` and `forge` capabilities with worktrees, verify gates and publish; run-scoped token and cost usage; `RunnerSupervisor` process cleanup; and stable CLI exit codes. The `isolate` property was removed in favour of `vcs` worktrees.
* **Claude Code runner hardening** *(Done in v0.8.0)*: explicit timeout units, `permissions` blocks, write-scope validation and process-tree cleanup. A small benchmark found about $0.08 of fixed overhead per separate `claude -p` call; batching six reviews into one call cost about one fifth of six separate calls.
* **v0.9.0 — Tooling & Diagnostics** *(Done)*: a standalone `@sam-lang/diagnostics` contract shared by the compiler, CLI and editor host; offline `sam check` with `--json` and `--strict`; project rules and inline suppressions; `sam fmt` with `--check`, directory walking and `--stdin`; `sam run --dry-run` with selectable synthetic outcomes; a complete `sam run --json` envelope; `sam plan` for a static call graph; and `sam init`.
* **v0.10.0 — Editor Support** *(Done)*: an LSP server with diagnostics, symbols, hover and formatting; a TextMate grammar; and a thin VS Code client. Zed support ships in a follow-up patch.
* **v0.11.0 — Editor Completion** *(Done)*: contextual completion in `sam lsp` for declarations, properties, enum values, capability names, agent and check references, and schema types. The parser and completion share one catalog, so suggestions match validation.
* **v0.12.0 — Shared Semantic Model & Navigation** *(Done)*: a deterministic semantic model in `@sam-lang/compiler` for declarations, lexical scopes, best-effort types and resolved references. The LSP consumes it for reference hovers, go to definition, find references and single-document rename, and for local binding and `use Agent<Schema>` completion.
* **v0.13.0 — Hardening & Verifiable Releases** *(Done)*: formatter, LSP and `@sam-lang/spec` hardening; a published compatibility, deprecation and migration policy (binding from 1.0); refreshed architecture and security docs; a model compatibility matrix and CI cost guide; VS Code `.vsix` distribution; and releases signed with Sigstore, with SBOM and provenance.
* **v0.14.0 — Antigravity & Token Limits** *(Done)*: the `antigravity` runner; token limits per agent and per run, with fallback agents; and file changes without git, on a copy of the folder.
* **v0.15.0 — Tools, limits and records** *(Done)*: MCP tools from a flow or a `claude` agent; `api` calls, human approval and `sensitive` data; `sam serve`; an audit record; and commands and the web denied to agents unless granted.
* **v1.0.0 — Stable** *(Planned, not scheduled)*: cut only when the criteria in [`docs/COMPATIBILITY.md`](./docs/COMPATIBILITY.md#7-criteria-for-cutting-100) hold, such as more than one verified model and a decided `sandbox`. Until then Sam stays `0.x` and may change between minor releases.

Sam Studio, a self-hosted compiler written in Sam, the web runtime and the embedded agent harness are post-1.0 work: the TypeScript toolchain is stabilized first.

The analyzer is intentionally compiler-side and offline: it never calls a model. Its rules cover `strict_schema` adoption, literal API keys, hardcoded model names, absurd timeouts and token budgets, reasoning budgets (`reasoning_effort` with `max_tokens`), and `retries` above the runtime limit of 5. Sam does not inject provider-specific defaults into flows; the analyzer flags suspicious values instead.

Whitepapers are planned as two separate deliverables. The repository-level technical whitepaper lives next to the code and is versioned with it. A later website edition expands it into the project's long-form history, so it can evolve independently of the release cadence.

Earlier releases delivered the lexer, schema parsing and Zod codegen (`v0.1.x`), agent declarations and the runtime split (`v0.2.0`), flows plus the runtime SDK (`v0.3.0`), and chunking with sequential iteration (`v0.6.0`).

## License

Distributed under a dual license. Choose either:

* [MIT](./LICENSE-MIT)
* [Apache License 2.0](./LICENSE-APACHE)
