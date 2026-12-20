# Model compatibility

Sam talks to OpenAI-compatible HTTP endpoints through
`provider` declarations. This document describes the two schema modes Sam can
request (`strict_schema: true` and the default `strict_schema: false`), what is
verified in this repository, and how to choose for a model or endpoint that has
not been verified yet.

`strict_schema` is a `provider` property and only applies to HTTP provider
agents. Local runner agents (`opencode`, `claude` or `mock`) receive their
prompt and schema through the runner-specific path, and Sam still parses and
validates the final JSON with Zod. See
[`agent-capabilities.md`](./agent-capabilities.md),
[`usage-accounting.md`](./usage-accounting.md) and the
[README](../README.md#provider) for the surrounding provider and agent syntax.

## 1. What the two modes send

For a schema-backed `use Agent<Schema>(prompt)`, Sam builds the request in
`packages/runtime/src/strategies/provider/openaiCompatibleStrategy.ts`:

| Mode | `response_format` | Schema in the user message | What has to be true on the endpoint |
| --- | --- | --- | --- |
| `strict_schema: false` (default) | `{ "type": "json_object" }` | Yes: Sam appends instructions and the JSON Schema after the prompt | The endpoint accepts `response_format: { "type": "json_object" }`; the model is expected to follow the prompt and return valid JSON |
| `strict_schema: true` | `{ "type": "json_schema", "json_schema": { "name": "sam_output", "strict": true, "schema": ... } }` | No: the schema is not duplicated in the prompt | The endpoint and model accept OpenAI-style strict `json_schema` response formats |

In strict mode Sam normalizes the generated JSON Schema recursively: it removes
`$schema`, sets `additionalProperties: false` on every object, and lists every
object property in `required`. The runtime tests assert this wire format in
`packages/runtime/src/strategies/provider/openaiCompatibleStrategy.test.ts`.

In both modes:

- Sam sends the request to `<base_url>/chat/completions` and parses the JSON
  content of the first choice. It strips one surrounding ` ```json ` fence if
  present, then validates the parsed value with the generated Zod schema.
- A malformed response returns `PARSE_ERROR`; a syntactically valid response
  that does not match the schema returns `VALIDATION_ERROR`. The flow receives
  `Result` with `ok: false`; the CLI prints the error and exits according to
  the error category.
- There is no automatic fallback between modes. If a request fails with a
  non-2xx status, Sam retries only the normal retryable statuses and transport
  failures (see [`SECURITY_AND_DATA.md`](./SECURITY_AND_DATA.md) §2), not with
  a different `strict_schema` value.
- A schema is present only for `use Agent<Schema>(...)`. `use unsafe Agent(...)`
  sends no `response_format` and no schema, and returns the raw string.

If `strict_schema` is omitted or `false` and an agent uses a schema, `sam check`
emits the warning `lint/unenforced-schema`; `sam check --strict` promotes it to
an error. The warning is attached to the provider declaration.

## 2. Compatibility matrix

**Verified in repo** means that the repository contains a checked-in workflow or
test that exercises that exact combination. It does **not** mean Sam runs a live
provider test in CI on every change:

- The Groq workflows (`pr-review.yml`, `edition-guard.yml`) skip the live call
  when `GROQ_API_KEY` is not configured, and they are advisory/automation
  paths, not a deterministic provider compatibility test.
- Unit tests use a local mock server and assert the request payload shape; they
  cannot prove that a third-party endpoint accepts it.

**Unverified** means there is no evidence in this repository for that
provider/model/mode combination. Treat it as unknown and test it before relying
on it in CI.

| Provider / model | `strict_schema: true` (`json_schema`) | `strict_schema: false` (`json_object` + schema in prompt) | Evidence and notes |
| --- | --- | --- | --- |
| Groq `openai/gpt-oss-20b` | Verified in repo | Unverified | `ci/sam/pr-review.sb` and `ci/sam/edition-guard.sb` set `strict_schema: true`; the repository workflows run them on Groq with this model when `GROQ_API_KEY` is configured. |
| Other Groq models | Unverified | Unverified | Check Groq's model documentation and make a test call; do not copy `strict_schema: true` to a model just because another Groq model supports it. |
| OpenAI `gpt-4o-mini` | Unverified | Unverified | Listed only as an example in [`.env.example`](../.env.example); no repository workflow or test exercises it. |
| OpenRouter `anthropic/claude-3.5-sonnet` | Unverified | Unverified | Listed only as an example in [`.env.example`](../.env.example); no repository workflow or test exercises it. |
| Local Ollama `llama3.2` | Unverified | Unverified | Listed only as an example in [`.env.example`](../.env.example); no repository workflow or test exercises it. |
| Any other OpenAI-compatible endpoint | Unverified | Unverified | Depends on the endpoint implementation and the model behind it. |
| Local mock server in unit tests | Wire format only | Wire format only | `openaiCompatibleStrategy.test.ts` and `provider.test.ts` assert the payload and response handling against a test server; this is not a real model. |

Local runner agents (`opencode`, `claude`, `mock`) are outside this matrix:
`strict_schema` is a provider-only setting and is not accepted on agent
declarations. Claude receives the schema through `--json-schema`; OpenCode
receives schema instructions in its prompt.

## 3. Choosing a mode

1. Start with `strict_schema: true` if the provider documentation says it
   supports OpenAI-compatible `response_format` with `type: "json_schema"` and
   the specific model supports strict structured outputs.
2. If that support is not documented or you have not tested the model, leave
   `strict_schema` omitted (`false`). That sends `type: "json_object"` plus the
   schema in the prompt. Confirm the endpoint accepts `json_object` as well.
3. Test the mode with a real request before using it in CI:

   ```bash
   sam check --strict review.sb
   sam run review.sb --dry-run -- "small test input"
   sam run review.sb --json -- "small test input"
   ```

   Inspect both the exit code and the JSON envelope. A wrong mode typically
   shows up as `PROVIDER_HTTP_ERROR` with a `400` response (the endpoint
   rejected the request shape), or as `VALIDATION_ERROR`/`PARSE_ERROR` when the
   model did not return matching JSON.
4. If the endpoint rejects `response_format` altogether, a schema-backed `use`
   has no protocol option to disable it today. Use a model/endpoint that
   accepts `json_object`, or use `use unsafe` (which sends no `response_format`
   or schema) and validate the raw string in your flow or host. Sam does not
   silently drop `response_format` for you.

When a provider is verified not to support strict `json_schema` but you still
want to use it, suppress the lint rule deliberately. Prefer a scoped directive
over turning the rule off for the whole project:

```sb
@ignore(lint/unenforced-schema)
provider Groq {
  protocol: "openai-compatible",
  base_url: env("GROQ_BASE_URL"),
  api_key: env("GROQ_API_KEY")
}
```

Or configure it in `sam.toml`:

```toml
[check.rules]
"lint/unenforced-schema" = "off"
```

Do not suppress the rule without testing the endpoint; the warning exists
because a non-strict endpoint can return prose or schema-ignoring JSON that only
fails at runtime.

## 4. Quick start example

[`examples/groq_review.sb`](../examples/groq_review.sb) is a minimal Groq
review flow. It uses `strict_schema: true` with the verified
`openai/gpt-oss-20b` model when `.env` follows [`.env.example`](../.env.example).

```bash
cp .env.example .env
# Set GROQ_API_KEY (and keep GROQ_MODEL=openai/gpt-oss-20b unless you verified another model).
sam check --strict examples/groq_review.sb
sam run examples/groq_review.sb --dry-run
sam run examples/groq_review.sb --json -- "diff --git a/a.txt b/a.txt ..."
```

For deployment and cost controls around this example, see
[`ci-deployment.md`](./ci-deployment.md).
