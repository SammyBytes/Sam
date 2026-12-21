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

## Running

`runFlow({ path, flow?, args, dryRun }, onLine)` runs `sam run --events-verbose`
(arguments after `--`) and calls `onLine` with each stdout line. It returns
`{ finished, cancel }`; `finished` rejects with sam's message when the run could not
start. `cancel` stops sam and the agent processes it started (the whole process
group). One run at a time. Content (prompts, outputs) stays on this machine: it is
shown in the details panel and never logged or sent anywhere.

## Dropping files

`onFileDrag(handler)` calls `handler({ type, paths })` with `enter`, `leave` or `drop`
while files are dragged over the window, and returns a function that stops
listening. In the app the paths are real (Tauri gives them; a browser never does).
The demo host uses file names instead and loads its samples by name.

`listExamples()` gives the absolute paths of the example flows bundled with the app
(Tauri resources under `examples/`; empty when there are none). `loadFlow` fails
with "<path> no longer exists." when the file is gone.

`createProject(name)` asks where (native folder dialog), runs `sam init <folder>/<name>`
and returns the path of its `main.sb`, or `null` when the person cancels. It fails with
sam's message when files already exist (sam never overwrites).

- `readFlow(path)` gives the text of a flow; `unsetEnv(names)` gives the names, out of those asked, that are not set or are empty. Values never cross the boundary.
- `runFlow` starts `sam run` with `--no-stdin`: the window keeps its stdin open and never writes to it, and sam would wait for it forever when there is no input.
- `readLayout(path)` / `writeLayout(path, text | null)` — the card positions of a `.sb` file. The native side derives `<file>.layout.json` itself from a `.sb` path: nothing else can be read or written through them; `null` removes the file.
- `runFlow` gives each run its own id and `cancel` stops only that run, so several can be in progress. The native side keeps a ceiling of 8 as a guard; the real limit is a preference of the window.
- `inspectText(path, text, flow?)` checks, plans and returns sam's AST of text that is not saved yet; the native side writes it to a hidden sibling of the file (`.<name>.studio-edit.sb`, so relative paths inside the flow resolve as they will once saved) and removes it at once. `writeFlow(path, text)` replaces an existing `.sb` file whole or not at all (temp file + rename). The browser demo cannot edit.
