# features

Screens and panels. Each composes `ui`, `graph`, `state` and `domain`, and gets
everything else through props.

- `flow/` — `FlowScreen` picks what the main area shows: the empty state, the
  flow chooser (several public flows), the graph, or the problem when there is
  no plan.
- `diagnostics/` — `DiagnosticsPanel` lists `sam check` results.
- `toolbar/` — `Toolbar` shows the file, flow and `sam` version, and holds Open,
  Problems, reading direction, theme and Run (disabled until runs arrive).

## What it guarantees

- Never imports `host` or Tauri: native access goes through `state`.
- Opening works from the button and from Ctrl/Cmd+O (wired in `App.tsx`).

## What it does not do

- It does not run flows yet.
