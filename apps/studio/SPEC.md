# @sam-lang/studio

Sam Studio: a desktop app (Tauri + SolidJS) that shows a `.sb` flow as a graph
and, in later phases, runs and edits it. This is a **host**, like `sam` and the
VS Code extension: it contains no compiler or runtime logic.

Status: scaffold with a design system. It opens a window, asks the bundled `sam`
for its version and renders a sample graph inside the final chrome. Loading real
flows arrives in the next changes.

## Usage

```bash
bun install --frozen-lockfile
bun run --cwd apps/studio tauri dev     # window + dev server
bun run --cwd apps/studio tauri build   # release binary
bun run --cwd apps/studio build         # frontend only
bun run --cwd apps/studio check:pins    # exact-version check
bun run --cwd apps/studio tokens         # regenerate src/tokens/tokens.css
bun run --cwd apps/studio check:tokens   # tokens.css matches tokens.json
bun run --cwd apps/studio check:boundaries  # folder rules and token usage
bun run --cwd apps/studio test           # token and boundary tests
```

The component gallery (every token and component) runs only in development:
`bun run --cwd apps/studio dev`, then open `http://localhost:1420/gallery`.


Needs Rust (see `src-tauri/rust-toolchain.toml`) and, on Linux,
`libwebkit2gtk-4.1-dev`, `libgtk-3-dev` and `librsvg2-dev`.

## API

- `src/` — Solid frontend (entry `main.tsx`), in layers. A folder may import
  only the folders to its left in this list; `scripts/check-boundaries.ts`
  enforces it:
  `tokens` → `styles`, `ui` → `graph` → `state` → app root. `gallery` is
  development only. Each folder has its own `SPEC.md`.
- `src-tauri/` — Rust shell. One command, `sam_version`, runs the sidecar.
- `scripts/solid-plugin.ts` — Bun plugin that compiles Solid 2.0 JSX with
  `@solidjs/compiler`. Used by `build.ts` and by the dev server (`bunfig.toml`).
- `scripts/prepare-sidecar.ts` — builds `dist/sam` and copies it to
  `src-tauri/binaries/sam-<target-triple>`, where Tauri's `externalBin` expects it.
- `scripts/check-pins.ts` — fails on any non-exact dependency version.

## What it guarantees

- The frontend does not import `@sam-lang/*`. It only talks to the `sam`
  sidecar, so the CLI is the single source of truth for plans, diagnostics and
  runs.
- The webview has no shell permission (`capabilities/default.json` grants only
  `core:default`). The sidecar is reachable solely through Rust commands.
- Every dependency is pinned to an exact version, and `bun.lock` and
  `Cargo.lock` are committed with their checksums. CI installs with
  `--frozen-lockfile` and builds with `cargo --locked`.
- No telemetry and no network access of its own. Fonts (Geist, OFL-1.1) are
  bundled, never fetched.
- Component CSS contains no literal colors, lengths, durations or easings:
  only `var(--token)`. CI fails otherwise.

## What it does not do

- It does not parse, compile or execute `.sb` itself.
- It does not support Windows in this version: Linux and macOS only.
- It does not update itself yet; signed updates come in a later change.

## Dependencies and errors

- Frontend: `solid-js` and `@solidjs/web` 2.0, `@dschz/solid-flow` (installed
  from JSR through its npm mirror, see the root `bunfig.toml`),
  `@tauri-apps/api`.
- Build: `@solidjs/compiler`, `@tauri-apps/cli`, Bun.
- `sam_version` returns an error string when the sidecar is missing or fails;
  the UI then shows "sam sidecar unavailable".

## Compatibility

- Private package, not published. Its interface with `sam` is the CLI contract
  (`sam plan --json`, `sam run --events`), versioned by `schema` in `run:start`.
