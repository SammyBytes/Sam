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
- `definitionProvider: true`.
- `referencesProvider: true`.
- `renameProvider: { prepareProvider: true }`.
- `documentFormattingProvider: true`.
- `completionProvider` with `triggerCharacters: [":", "[", "\"", "<"]`.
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
- `textDocument/hover` — resolves the symbol at the position through the
  semantic model. A reference to a declaration shows the declaration summary; a
  reference to a local binding shows its kind, name and inferred type. A
  declaration or binding name shows its own summary. Resolves declarations,
  schema references, agent and check references, and local variables. Returns
  `null` on any other position or when the document is not open or does not
  parse.
- `textDocument/definition` — returns the declaration or binding name range for
  the symbol at the position, including when invoked on the declaration itself.
  Returns `null` for unknown documents, unresolved names or positions with no
  symbol.
- `textDocument/references` — returns every resolved reference to the symbol at
  the position, optionally including the declaration name range. Supports local
  variables, schemas, agents, checks and flow parameters.
- `textDocument/rename` and `textDocument/prepareRename` — returns a
  `WorkspaceEdit` renaming the symbol name and every resolved reference in the
  document, or the identifier range to prepare an editor rename. Rejects names
  that are not valid Sam identifiers with `InvalidParams`; returns `null` when
  no symbol resolves. Only the current document is edited; cross-file rename is
  not implemented.
- `textDocument/completion` — returns contextual suggestions with a
  replacement range: top-level declarations, properties for the enclosing
  declaration, closed enum values, capability names inside
  `capabilities: [...]`, agent and check references, schema types inside
  `use Agent<...>`, declarations, and visible local bindings and parameters.
  Returns an empty list for unknown documents. Invalid source still gets
  structural suggestions; declared names fall back to a lexical scan.
- `textDocument/formatting` — returns a single full-document `TextEdit` with
  `formatSource` output, `[]` when already formatted, and `null` when the source
  has a syntax error (`DiagnosticError`) or the document is not open. Semantic
  errors do not block formatting. The canonical
  style is fixed; formatting options are ignored. The edit range covers the
  whole document in UTF-16 code units and does not count a trailing `\r` from a
  CRLF line terminator.

`documentSymbol`, `hover`, `definition`, `references`, `rename` and
`prepareRename` use `Parser.parseOnly()` and the shared semantic model so they
still work while a program has semantic errors. Unresolved names have no target
and are not renamed or navigated.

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
- Completion, hover, definition, references and rename consume
  `buildSemanticModel` from `@sam-lang/compiler`; the language server does not
  build its own symbol table.
- Rename edits a single document and validates the new name as an identifier.
- Full-document formatting is deterministic and idempotent, matching
  `formatSource`.
- Internal errors never produce source diagnostics; formatter invariant
  failures become JSON-RPC `InternalError`.
- The server never reads the current working directory or environment for
  policy; only document text, its file URI and `sam.toml` ancestors.

## What it does not do

- It does not execute flows, call models or use the network.
- It does not implement incremental text edits, code actions, cross-file
  navigation or workspace symbol search.
- Completion and hover use the semantic model's best-effort types, not full
  type inference: member access (`value.field`), calls other than builtins and
  capability list entries are not resolved, and suggestions never insert
  snippets.
- It does not apply `sam check --strict` severity promotion.

## Dependencies and errors

- `@sam-lang/analysis` for diagnostics and config.
- `@sam-lang/compiler` for parsing, AST types and `buildSemanticModel`.
- `@sam-lang/diagnostics` for shared diagnostic types.
- `@sam-lang/formatter` for formatting.
- Node built-ins for file URI and path handling.

## Compatibility

- The advertised capabilities and method semantics are the editor contract.
- Diagnostic codes and severities follow `@sam-lang/analysis` and
  `@sam-lang/diagnostics`.
- The package is private; editor clients consume it only through `sam lsp`.

The shared SemVer, deprecation and migration policy is in
[docs/COMPATIBILITY.md](../../docs/COMPATIBILITY.md).
