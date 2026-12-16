# @sam-lang/lsp

Language Server Protocol server for Sam (`.sb`) editors. It is a private
package exposed by the published CLI as `sam lsp`, so editors only need the
`sam` binary. It speaks hand-written JSON-RPC 2.0 over stdio with no protocol
or runtime dependencies.

## Usage

```bash
sam lsp
```

The server reads `Content-Length` framed JSON-RPC messages from stdin and
writes framed responses and notifications to stdout. Logs and internal errors
go to stderr; stdout belongs to the protocol.

## Capabilities

- `textDocumentSync: 1` (full document synchronization).
- `documentSymbolProvider: true`.
- `hoverProvider: true`.
- `documentFormattingProvider: true`.
- `completionProvider` with `triggerCharacters: [":", "[", "\""]`.
- `positionEncoding: "utf-16"`.

Lifecycle requests and notifications: `initialize`, `initialized`, `shutdown`
and `exit`. `shutdown` returns `null`; `exit` after `shutdown` exits `0`, and
otherwise exits `1`. Requests after `shutdown` fail with `InvalidRequest`.
Unknown requests fail with `MethodNotFound`; unknown notifications are ignored.
Invalid JSON-RPC frames produce a `ParseError` response.

## Methods

- `textDocument/didOpen` — stores the full text and publishes diagnostics.
- `textDocument/didChange` — replaces the full text with the last content
  change and publishes diagnostics.
- `textDocument/didClose` — forgets the document and publishes an empty
  diagnostic list to clear the editor.
- `textDocument/documentSymbol` — returns every top-level declaration with its
  full range, name selection range and detail. Schema fields are `Field`
  children; agent, provider and capability properties are `Property` children.
  Declarations are: schema (`Struct`), agent (`Class`), flow and check
  (`Function`), provider and capability (`Object`). Returns `[]` when the
  source does not parse or the document is not open.
- `textDocument/hover` — returns Markdown for the declaration whose name
  contains the position, including its kind, name and fields/properties/
  parameters/command details. Returns `null` on any other position or when the
  document is not open or does not parse.
- `textDocument/completion` — returns contextual suggestions with a
  replacement range: top-level declarations, properties for the enclosing
  declaration, closed enum values, capability names inside
  `capabilities: [...]`, agent and check references inside flows, and schema
  types. Returns an empty list for unknown documents. Invalid source still gets
  structural suggestions; declared names fall back to a lexical scan.
- `textDocument/formatting` — returns a single full-document `TextEdit` with
  `formatSource` output, `[]` when already formatted, and `null` when the source
  is invalid (`DiagnosticError`) or the document is not open. The canonical
  style is fixed; formatting options are ignored.

`documentSymbol` and `hover` use `Parser.parseOnly()` so they still work while
a program has semantic errors. References (`use`/`check`) are not included in
v1.

## Diagnostics

Diagnostics come from `analyzeSource` in `@sam-lang/analysis`, the same
composition used by `sam check`: `sam.toml` discovery from the document's
directory, offline analyzer rules, configured severities and inline
suppressions. Parse or semantic errors become a single diagnostic and skip the
lint analyzer. The server never applies `--strict`.

`file:` URIs use their directory as `startDir` for `sam.toml` discovery. Other
URIs analyze with default rules and no config lookup. An invalid `sam.toml`
becomes one file-level error diagnostic with code `config/invalid`.

Each shared `Diagnostic` maps to an LSP diagnostic with 0-based UTF-16 ranges
(1-based diagnostics converted), severity `error`/`warning`/`info`/`hint` to
LSP `1`/`2`/`3`/`4`, `code` preserved, `source: "sam"`, and `help` appended to
`message` on a second line when present. Diagnostics without a span use a
zero-width range at the start of the document.

## What it guarantees

- Zero external dependencies; JSON-RPC framing, parsing and dispatch are
  local, deterministic code.
- Diagnostics match `sam check --json` for the same source and config (without
  strict promotion).
- Completion property names and enum values come from the compiler catalog and
  `@sam-lang/spec`, the same sources the parser validates against.
- Full-document formatting is deterministic and idempotent, matching
  `formatSource`.
- Internal errors never produce source diagnostics; formatter invariant
  failures become JSON-RPC `InternalError`.
- The server never reads the current working directory or environment for
  policy; only document text, its file URI and `sam.toml` ancestors.

## What it does not do

- It does not execute flows, call models or use the network.
- It does not implement incremental text edits, references, code actions or
  workspace symbol search.
- Completion is contextual, not type-aware: it does not resolve local variables
  inside flows or infer expression types, and it does not insert snippets.
- It does not apply `sam check --strict` severity promotion.

## Dependencies and errors

- `@sam-lang/analysis` for diagnostics and config.
- `@sam-lang/compiler` for parsing and AST types.
- `@sam-lang/diagnostics` for shared diagnostic types.
- `@sam-lang/formatter` for formatting.
- Node built-ins for file URI and path handling.

## Compatibility

- The advertised capabilities and method semantics are the editor contract.
- Diagnostic codes and severities follow `@sam-lang/analysis` and
  `@sam-lang/diagnostics`.
- The package is private; editor clients consume it only through `sam lsp`.
