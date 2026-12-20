# Compatibility, deprecation and migration policy

This document defines the compatibility contract Sam is working towards, which
changes count as breaking, how features are deprecated, and how to upgrade.

> **Status: pre-1.0.** Sam is currently `0.x`. The contract in §2–§5 is the one
> that becomes binding at `1.0.0`; it is published now so changes can be made
> with it in mind, but it is **not yet a guarantee**. What applies today is in
> §1. The conditions for cutting `1.0.0` are in §7.

The version follows [Semantic Versioning](https://semver.org/):
`MAJOR.MINOR.PATCH`. The binary (`sam --version`), the workspace packages and
the VS Code extension share one version number.

## 1. Version rules

- **MAJOR** — a breaking change to any stable surface listed in §2.
- **MINOR** — a backwards-compatible addition. Existing programs, commands,
  configuration and integrations keep working without edits.
- **PATCH** — a backwards-compatible fix. No new syntax, flags, diagnostic
  codes or output changes beyond correcting a behavior that violated the
  documented contract.

**Today (`0.x`):** this policy is not binding. A `0.x` minor release may break
compatibility, while patch releases stay compatible within the same minor line.
Every breaking change is listed in the CHANGELOG, and the project aims to
follow the rules below already, so that `1.0.0` does not need to change
behavior. From `1.0.0` the rules below apply as written.

## 2. Stable public surfaces

The following surfaces are the ones that will be stable from `1.0.0`. Each
entry states what will count as breaking and what as additive.

### 2.1 `.sb` language and editions

Stable: the `2026` edition's grammar, declarations, properties, enum values,
type system, flow and expression semantics, runtime behavior of capabilities
and generated program behavior.

- **Additive (minor):** a new optional declaration, property, enum value or
  built-in that does not change the meaning of a valid program and does not
  reject a previously accepted source file.
- **Breaking (major or new edition):** removing or renaming syntax, properties
  or values; changing the meaning of an existing construct; changing the set of
  keywords; or rejecting a program that was valid in the same edition.
- The `edition "2026"` header is frozen for the entire `1.x` line. Programs
  that omit it continue to default to `2026`.
- A new reserved word or other breaking syntax change must ship in a new
  edition (for example `edition "2027"`). Older editions remain accepted for
  all `1.x` releases, so a `2026` program never stops parsing because a newer
  edition exists.
- A new edition may be introduced in a minor release as an opt-in addition.
  Changing the default edition is a major change.
- Analysis rules are not language semantics. A new lint rule that could fail
  `sam check --strict` on previously clean source may only ship in a minor
  release as `info` or `hint` severity or behind an explicit configuration
  opt-in. Promoting such a rule to `warning` or `error` by default is a major
  change.

### 2.2 Command-line interface

Stable: command names (`init`, `run`, `check`, `fmt`, `lsp`, `plan`,
`compile`, `ast`), documented flags and positional arguments, exit codes, the
stdout/stderr split, and the documented JSON envelopes:

- `sam run --json`: `{ result, usage, error?, stop_reason?, dry_run? }` and the
  exit-code table in the README (`0`–`10`).
- `sam check --json`: the versioned `DiagnosticReport` (`version: 1`).
- `sam plan --json`: `{ flow, agents, checks, steps }`.
- `sam fmt`: `--check` and `--stdin` behavior and exit codes.
- `sam --version` and `sam --help`.

- **Additive (minor):** a new command, a new optional flag, a new optional
  JSON field, or a new exit code for a newly added failure case. Existing
  invocations keep their behavior.
- **Breaking (major):** removing or renaming a command, flag or JSON field;
  changing a documented exit code or the meaning of a JSON field; moving
  machine-readable output between stdout and stderr; changing which inputs are
  accepted in a way that breaks existing scripts.
- Human-readable messages, help wording and progress output are not part of
  the contract; branch on exit codes and `--json` instead.

### 2.3 Diagnostics and configuration

Stable: diagnostic codes, their default severity, the 1-based end-exclusive
span convention with UTF-16 code-unit columns, `DiagnosticReport` `version: 1`,
the `--strict` promotion of warnings to errors, and the `[check.rules]` keys and
severity values (`off`, `error`, `warning`, `info`, `hint`) in `sam.toml`.

- **Additive (minor):** a new diagnostic code, a new optional diagnostic field,
  a new optional `sam.toml` key, or a new lint rule that follows §2.1's
  `--strict` rule.
- **Breaking (major):** removing a code or reusing one with a different
  meaning; changing a default severity or the `--strict` semantics; changing
  the span convention; or changing the report envelope. Changing the report
  envelope always requires bumping its `version`, even inside a major release.
- `error`/`warning`/`info`/`hint` severities follow the same mapping in the CLI
  and the language server.

### 2.4 Formatter

Stable: `formatSource` and `isFormatted` from `@sam-lang/formatter`, the
canonical output for `edition "2026"`, idempotence, AST preservation, and
preservation of comments, `@ignore(...)` directives and string/template
escapes.

- **Additive (minor):** formatting for new syntax added in the same release, or
  new public exports.
- **Breaking (major):** changing the canonical output for existing valid
  `2026` source in a way that rewrites previously formatted files or breaks
  `sam fmt --check` baselines. This is a formatting change rather than a
  semantic one, but it is still treated as breaking for CI users.
- A fix for output that violated a documented guarantee (lost comment, changed
  AST, non-idempotent output) is a patch or minor fix, not a breaking change,
  and is recorded in the CHANGELOG.
- Internal modules and the exact printer layout are not public API.

### 2.5 Language server

Stable: the capabilities advertised by `initialize`, the supported methods and
notifications, `textDocumentSync: 1` (full synchronization),
`positionEncoding: "utf-16"`, diagnostic conversion and configuration lookup,
formatting parity with `formatSource`, and the documented method semantics in
[`packages/lsp/SPEC.md`](../packages/lsp/SPEC.md).

- **Additive (minor):** a new method, a new advertised capability, a new
  optional result field, or support for a new trigger character. Existing
  clients keep working.
- **Breaking (major):** removing or renaming a capability or method; changing
  position encoding, synchronization kind, range conventions, diagnostic
  mapping or return shapes; or changing rename/formatting semantics.
- Features listed as non-goals in the LSP SPEC (incremental sync, cross-file
  navigation or rename, code actions, snippets) are not part of the contract
  until a release adds them as documented capabilities.

### 2.6 Public packages

The workspace manifests mark these packages as publishable (no `private` flag
and `publishConfig.access: "public"`):

| Package | Stable public API |
| --- | --- |
| `@sam-lang/spec` | Constants and types: runner kinds, provider protocols, permission modes, capability kinds/providers/modes, `CAPABILITY_REQUIRES`, limits. |
| `@sam-lang/diagnostics` | `Diagnostic` and `SourceSpan` types, `DiagnosticSeverity`, formatting helpers, suppression bridge and report construction. |
| `@sam-lang/formatter` | `formatSource`, `isFormatted`, `FormatterInvariantError`. |
| `@sam-lang/runtime` | `createRuntime`, `Runtime` and agent/provider/capability config types, results, error codes and `errorCategory`. |
| `@sam-lang/cli` | The `sam` command surface and its documented exit codes. |

- **Additive (minor):** new exports, new optional fields or arguments, new
  error codes, and widened accepted input that does not change existing
  behavior.
- **Breaking (major):** removing or renaming an export, changing a required
  argument or return shape, changing an error code or exit-code category, or
  changing the meaning of a constant or type.
- Internal modules and path-level subpath exports not documented in the
  package `SPEC.md` may move in any release.
- The release workflow distributes the standalone `sam` binary and the
  `sam-vscode-<version>.vsix` extension from GitHub Releases. Stable tags may
  also publish the extension to the Visual Studio Marketplace when the
  `VSCE_PAT` secret is configured. npm package publication, if enabled later,
  uses the same version and this same policy.

The following workspace packages are private (`private: true`) and are not
published as npm packages:

- `@sam-lang/compiler` — the reference compiler, consumed by the CLI, runtime
  tooling and language server.
- `@sam-lang/analysis` — offline analysis used by `sam check` and `sam lsp`.
- `@sam-lang/lsp` — the language server, exposed only through `sam lsp`.

`sam-vscode` is the VS Code extension. It shares the release version with the
CLI, is distributed as a `.vsix` release asset (and optionally through the
Visual Studio Marketplace), and its editor contract is the language server
surface in §2.5.

Their internal APIs may change without a package-level SemVer guarantee, but
any behavior they expose through the `sam` binary, `sam lsp` or a public
package follows the surfaces above. The compiler AST and semantic model remain
the shared internal contract between the compiler, formatter and LSP; changes
are coordinated in the same release line.

## 3. Deprecation policy

Deprecation applies to stable surfaces. When a public surface will be removed:

1. Announce it in the CHANGELOG under **Deprecated** and in the relevant SPEC
   or README section, naming the replacement and the migration.
2. Keep the old behavior working for the rest of the current major line. A
   surface deprecated in `1.x` is removed no earlier than the next major
   release.
3. Emit a deprecation warning where the toolchain already has a channel for it
   (a diagnostic, CLI warning or `@deprecated` JSDoc), without making the
   deprecated use fail by default.
4. Do not remove a deprecated surface in a patch or minor release.

Language syntax is deprecated per edition: a construct in `edition "2026"` is
never removed from that edition. Its replacement lands in a new edition, and
`2026` programs keep compiling for the entire `1.x` line. Removing an old
edition from the supported list requires a major release, after at least one
minor release of deprecation notice.

Security vulnerabilities are the only exception: a vulnerable behavior may be
disabled sooner than the normal window when keeping it would put users at
risk. The advisory and CHANGELOG entry must explain the impact and the
replacement.

## 4. Upgrading across `0.x` and to 1.0

`1.0.0` is intended to accept the documented contracts of the last `0.x`
release without source changes, but Sam is not stable before `1.0.0`: check the
CHANGELOG for changes between `0.x` lines. These steps apply to any `0.x`
upgrade and to the move to `1.0.0`.

1. **Update everything together.** Install the new `sam` binary and, if you
   use the editor extension, the matching VS Code extension. Confirm
   `sam --version` is the version you expect.
2. **Declare the edition (optional but recommended).** Add `edition "2026"` as
   the first line of each `.sb` file. Omitting it still defaults to `2026`.
   Make sure no identifier named `check` is used as a declaration or binding;
   `check` became reserved in edition `2026` before `1.0.0`.
3. **Run `sam check --strict`.** Fix new findings and verify `sam.toml` with
   `[check.rules]` entries is accepted. An invalid config fails with
   `config/invalid` and exit code `2`.
4. **Run `sam fmt --check`.** Commit the canonical output if files change.
   Since `0.12.0` the formatter uses parse-only mode, so semantic errors no
   longer block formatting; syntax errors and declaration-level parse rules
   still reject the source.
5. **Exercise the flows without side effects.** Run `sam run --dry-run <file>`
   and the test suite, and make sure scripts branch on exit codes or `--json`
   rather than human-readable text.
6. **Check removed experiments.** The `isolate` agent property never shipped in
   a release; use a `vcs` capability with `mode: worktree` instead. Any other
   syntax or flag removed before `1.0.0` is listed in the CHANGELOG.
7. **Review package imports if you embed Sam.** Imports of `@sam-lang/spec`,
   `@sam-lang/diagnostics`, `@sam-lang/formatter`, `@sam-lang/runtime` or
   `@sam-lang/cli` follow §2.6; private packages are not a supported external
   API.

## 5. Upgrading within 1.x (once `1.0.0` is released)

- **Patch (`1.x.y` → `1.x.z`):** drop-in. No source, flag or configuration
  changes are required. CI may still pick up bug fixes that change a
  previously incorrect diagnostic range or formatting output, as described in
  §2.
- **Minor (`1.x` → `1.y`):** existing behavior is preserved; new capabilities,
  commands, flags, packages exports or opt-in syntax may be available. Review
  the CHANGELOG for new optional features and for deprecation notices.
- **Major (`1.x` → `2.0`):** breaking changes are allowed only here and only
  after the deprecation window in §3. Edition `2026` programs remain valid for
  all `1.x` releases; a `2.0` release may retire an edition only after it has
  been deprecated in the `1.x` line.

A consumer that must stay on a previous contract can pin the major line
(`1.x`) and upgrade patch/minor versions freely within it.

## 6. Security and supported versions

Security fixes target the latest supported minor line; see
[`.github/SECURITY.md`](../.github/SECURITY.md) for the current table and
reporting process. Compatibility and deprecation follow this document once it
is binding.

## 7. Criteria for cutting `1.0.0`

`1.0.0` is a promise, not a milestone for features. It will be released when
the project is willing to keep the contract above for the whole `1.x` line.
These conditions are a working draft, to be reviewed before they are final:

1. **More than one verified provider/model.** The
   [model compatibility matrix](./model-compatibility.md) has at least two
   independent endpoints verified with `strict_schema: true`; today only one is.
2. **`sandbox` is decided.** It is either implemented and tested, or removed
   from the grammar and `@sam-lang/spec`; it is not left parsed but rejected.
3. **Use outside this repository.** At least one project other than Sam itself
   has run Sam in CI without needing a breaking change to its flows. *Met as of
   `0.13.0`: reported by the maintainer; keep watching it as Sam changes.*
4. **A stable stretch.** The surfaces in §2 go unchanged in a breaking way for
   several consecutive minor releases (proposed: three).
5. **Tracking issues re-audited.** #13 is reviewed so that nothing it lists as
   required for adoption is still open.

Until all of them hold, releases stay `0.x`.
