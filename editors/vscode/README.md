# Sam for VS Code

Language support for Sam (`.sb`) files. The extension is a thin client for the
official language server, `sam lsp`: parsing, diagnostics, symbols, hover,
completion and formatting all run in the Sam binary, so editors and `sam check`
agree.

## Requirements

- Visual Studio Code `1.91` or newer.
- The Sam CLI `0.12` or newer on `PATH`, or an absolute path configured in
  `sam.serverPath`.

Check the binary version in a terminal:

```bash
sam --version
```

## Install

Download `sam-vscode-<version>.vsix` from the
[latest GitHub Release](https://github.com/SammyBytes/Sam/releases/latest).
The extension version matches the Sam CLI version (`sam --version`). Install it
from the command line:

```bash
code --install-extension sam-vscode-0.13.0.vsix
```

Or use **Extensions → … → Install from VSIX…** in VS Code. When the extension
is available on the Visual Studio Marketplace, it can also be installed by its
ID, `sam-lang.sam-vscode`.

Reload the window after installing. Opening any `.sb` file activates the
language server.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `sam.serverPath` | `sam` | Executable used to start `sam lsp`. Relative paths resolve from the first workspace folder. |

If the binary is not on `PATH`, set an absolute path in `settings.json`:

```json
{
  "sam.serverPath": "/home/you/.local/bin/sam"
}
```

Then run **Developer: Reload Window**.

## Features

- Syntax highlighting from the published TextMate grammar (`source.sam`).
- Diagnostics from the same analysis used by `sam check`, including
  `sam.toml` rule severities and `@ignore(...)` suppressions.
- Document symbols for schemas, providers, agents, flows, checks and
  capabilities, including fields and properties.
- Hover on declarations and references; references to local bindings show
  their inferred type.
- Contextual completion for declarations, declaration properties, closed enum
  values, capability names, agent and check references, schema types inside
  `use Agent<...>`, and visible local bindings and parameters.
- Go to definition, find references and rename for declarations and local
  bindings referenced in the current file.
- **Format Document** delegates to `sam fmt` and uses the canonical style.
- Full-document synchronization: edits are analyzed as you type.

## Current limits

- Navigation and rename stay within the current document.
- Completion and hover use best-effort types, not full type inference: they do
  not resolve member types, arbitrary calls or capability list entries, and
  never insert snippets.
- Formatting returns no edit while the file is invalid, matching `sam fmt`.
- The extension starts one language server per VS Code window.
- The `.vsix` is distributed as a GitHub Release asset; Marketplace
  publication is optional for maintainers.

## Development

From the repository root:

```bash
bun install
cd editors/vscode
bun run typecheck
bun run build
```

The bundle is written to `editors/vscode/dist/extension.js`. It embeds
`vscode-languageclient` and keeps only the `vscode` module external, which is
provided by the VS Code extension host.

Package the extension locally:

```bash
bun run package
```

This runs the build and produces `sam-vscode-<version>.vsix` in this directory.
The artifact is gitignored; the release workflow packages it and attaches it to
the GitHub Release. Stable tags also publish to the Visual Studio Marketplace
when the repository secret `VSCE_PAT` is configured for the `sam-lang`
publisher; without that secret the Marketplace step is skipped and the `.vsix`
release asset is still uploaded.
