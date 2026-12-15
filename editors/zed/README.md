# Sam for Zed

Language support for Sam (`.sb`) files in [Zed](https://zed.dev). The extension
provides syntax highlighting, brackets, indentation, outline and text objects
from a Tree-sitter grammar, and starts the official language server, `sam lsp`.
Parsing, diagnostics, symbols, hover and formatting all run in the Sam binary,
so Zed and `sam check` agree.

## Requirements

- Zed with extension support.
- The Sam CLI `0.10` or newer on `PATH`.

Check the binary in a terminal:

```bash
sam --version
```

`sam lsp` must be available; it ships with the CLI.

## Install the dev extension

The extension is not published to the Zed extension registry yet. Install it
from this repository:

1. Open the command palette and run **zed: install dev extension**.
2. Select `editors/zed`.
3. Open any `.sb` file.

Zed compiles the Tree-sitter parser and the Rust glue with the `wasm32-wasip2`
target. The first install downloads the WASI SDK if it is not available.

If Zed cannot find `sam`, install the CLI so the binary is on the `PATH` that
Zed inherits. On Linux, `~/.local/bin` is on `PATH` for most desktop sessions;
restart Zed from a terminal (`zed --foreground`) to debug extension startup.

## Features

- Syntax highlighting for editions, schemas, providers, agents, capabilities,
  checks, flows, statements, expressions, templates and `@ignore(...)`.
- Bracket matching, auto-indentation, outline symbols and text objects.
- Diagnostics from the same analysis used by `sam check`, including `sam.toml`
  rule severities and `@ignore(...)` suppressions.
- Document symbols for schemas, providers, agents, flows, checks and
  capabilities.
- Hover on declaration names with their kind, fields, properties or parameters.
- **Format Document** delegates to `sam fmt` and uses the canonical style.
- Full-document synchronization: edits are analyzed as you type.

## Current limits

- Hover and document symbols cover declarations only; references are not
  resolved yet.
- Formatting returns no edit while the file is invalid, matching `sam fmt`.
- The grammar lives in this repository (`tree-sitter-sam/`). Publishing to the
  Zed registry needs a pinned public grammar repository, so installation stays
  local for now.
- No registry publication. Install the dev extension from `editors/zed`.

## Development

The grammar is the source of truth for highlighting, brackets, indentation,
outline and text objects. Queries are copied into `languages/sam` for Zed:

```bash
cd editors/zed
bun run scripts/sync-queries.ts
```

Edit `tree-sitter-sam/grammar.js` or a query, then regenerate and test the
parser:

```bash
cd tree-sitter-sam
npx --yes tree-sitter-cli@latest generate
npx --yes tree-sitter-cli@latest test
```

Every `examples/**/*.sb` file must parse without `ERROR` or `MISSING` nodes:

```bash
cd tree-sitter-sam
for file in ../../../examples/*.sb ../../../examples/workflows/*.sb; do
  npx --yes tree-sitter-cli@latest parse "$file" | grep -E 'ERROR|MISSING'
done
```

Run the extension checks from the repository root:

```bash
bun test editors/zed
bunx tsc --noEmit -p editors/zed/tsconfig.json
```

Check the Rust glue against the Zed extension API:

```bash
cd editors/zed
cargo check --target wasm32-wasip2
```

The generated `tree-sitter-sam/src` files and `Cargo.lock` are committed so the
grammar and the extension build are reproducible.
