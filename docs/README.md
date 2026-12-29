# Sam documentation

Maintained documentation for the current Sam toolchain. The [README](../README.md)
is the entry point for installation, the CLI reference and the language guide.

## Guides

| Document | Covers |
| --- | --- |
| [`architecture.md`](./architecture.md) | Layers, package boundaries, capability model, compiler and runtime lifecycle, and the host boundary. |
| [`COMPATIBILITY.md`](./COMPATIBILITY.md) | The compatibility contract Sam is working towards (SemVer rules, public surfaces, edition freeze, deprecation process), what applies while Sam is `0.x`, the `0.x → 1.0` migration guide and the criteria for `1.0.0`. |
| [`model-compatibility.md`](./model-compatibility.md) | Verified and unverified providers/models for `strict_schema` (`json_schema`) vs. `json_object`, how to choose, and the Groq quick-start. |
| [`ci-deployment.md`](./ci-deployment.md) | Installing Sam in CI, secret and untrusted-input handling, token/cost guardrails, dry-run estimates and what Sam does not enforce. |
| [`diagnostic.md`](./diagnostic.md) | Stable diagnostic shape, spans, codes, severities, `sam check --json` report and suppressions. |
| [`agent-capabilities.md`](./agent-capabilities.md) | `vcs`, `forge` and `sandbox` capability syntax, lifecycle, publish and `isolate` migration. |
| [`github-app.md`](./github-app.md) | Creating, configuring and verifying a GitHub App identity for commits and pull requests. |
| [`usage-accounting.md`](./usage-accounting.md) | Token and cost collection, per-runner sources and the `--report` / `--json` usage surfaces. |
| [`blind-testing.md`](./blind-testing.md) | Generating tests from a `SPEC.md` with agents that never see the implementation, and replaying them for free. |
| [`SECURITY_AND_DATA.md`](./SECURITY_AND_DATA.md) | Trust boundaries, network behavior, credentials, data handling, untrusted input and test coverage. |

## Proposals (not implemented)

- [`proposals/api-calls.md`](./proposals/api-calls.md): `api` and `call`, HTTP
  requests made by Sam with typed values.
- [`proposals/mcp-tools.md`](./proposals/mcp-tools.md): `mcp` servers and the
  tools each agent may use.
- [`proposals/early-return.md`](./proposals/early-return.md): `?`, stop a flow
  on a failed result.
- [`proposals/write-refusals.md`](./proposals/write-refusals.md): tell a writer
  its paths, and optionally let it correct a refused write.
- [`proposals/serve.md`](./proposals/serve.md): `sam serve`, flows started by
  webhooks and schedules.
- [`proposals/adapters.md`](./proposals/adapters.md): one internal model and
  one adapter per agent, with declared capabilities.
- [`proposals/store.md`](./proposals/store.md): `store`, records a flow keeps
  between runs (in progress).
- [`proposals/security.md`](./proposals/security.md): controls for AI risks,
  mapped to the OWASP lists.

## Package specifications

Each workspace package documents its own contract in its `SPEC.md`:

- [`@sam-lang/spec`](../packages/spec/SPEC.md)
- [`@sam-lang/compiler`](../packages/compiler/SPEC.md)
- [`@sam-lang/analysis`](../packages/analysis/SPEC.md)
- [`@sam-lang/formatter`](../packages/formatter/SPEC.md)
- [`@sam-lang/diagnostics`](../packages/diagnostics/SPEC.md)
- [`@sam-lang/lsp`](../packages/lsp/SPEC.md)
- [`@sam-lang/runtime`](../packages/runtime/SPEC.md)
- CLI command specs: [`run`](../packages/cli/src/commands/run/SPEC.md),
  [`check`](../packages/cli/src/commands/check/SPEC.md),
  [`fmt`](../packages/cli/src/commands/fmt/SPEC.md),
  [`plan`](../packages/cli/src/commands/plan/SPEC.md) and
  [`init`](../packages/cli/src/commands/init/SPEC.md)

## Historical design documents

These documents record earlier design work and are **not** current
specifications. Some paths, line references and proposals in them are obsolete;
use the maintained guides above and the source under `packages/` instead.

- [`analysis_v0.7.0.md`](./analysis_v0.7.0.md) — analysis written before the
  `v0.7.0` immutable collections and bounded concurrency work.
- [`PROPOSAL_v0.7.0.md`](./PROPOSAL_v0.7.0.md) — original `v0.7.0` proposal.
- [`v0.7.0-immutable-collections-concurrency.md`](./v0.7.0-immutable-collections-concurrency.md)
  — `v0.7.0` design draft; shipped milestones are summarized in the CHANGELOG
  and README.
