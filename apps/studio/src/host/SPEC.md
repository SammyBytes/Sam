# host

The only door between the app and the outside world. Everything else sees the
`SamHost` interface, never Tauri.

## API

- `SamHost` (`types.ts`): `samVersion()` reports the bundled `sam`; `openFlow()` asks for a `.sb` file; `loadFlow(path, flow?)`
  checks it and plans one flow, returning `LoadResult` (diagnostics plus a
  `PlanOutcome`).
- `tauriHost` (`tauri.ts`): calls the Rust commands `open_flow` and `load_flow`.
- `toLoadResult` (`load.ts`): turns sam's raw stdout and stderr into typed data.
- `createDemoHost` (`demo.ts`): two fixed samples, alternating on each Open, for a plain browser. A plan
  JSON stored in `localStorage["sam-demo-plan"]` replaces them, to look at any flow.

## What it guarantees

- A failed plan is a value (`outcome.ok === false`), not an exception, so the UI
  can show the message. When sam reports several public flows, `outcome.flows`
  lists their names.
- Diagnostics are returned even when there is no plan.
- Output that is not what sam promised becomes a readable error, not a crash.

## What it does not do

- It does not parse or run `.sb` itself; it only asks the `sam` sidecar.
- It holds no state and keeps no history.

## Errors

- `loadFlow` rejects only when the native side itself fails (sidecar missing,
  file unreadable). Source errors are in the result.
