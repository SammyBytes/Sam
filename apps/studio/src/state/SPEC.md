# state

Application state as Solid signals.

## API

- `theme()` and `toggleTheme()` — current theme (`dark` default, `light`), applied
  as `data-theme` on `<html>`, remembered in `localStorage`, with a short
  cross-fade.
- `direction()` and `toggleDirection()` — whether flows read top to bottom (`down`,
  default) or left to right (`right`); remembered in `localStorage`.
- `createSamStatus(host)` — whether the bundled `sam` answers, and its version.
- `createFlowSession(host)` — the flow on screen:
  - `open()` asks for a `.sb` file and loads it; nothing happens on cancel.
  - `pickFlow(name)` plans another flow of the same file.
  - `result()` is the last `LoadResult`; `graph()` is its laid-out plan, or
    `null` when there is no plan; `busy()` and `failure()` tell loading and
    native errors apart from source errors.

## What it guarantees

- Source errors (bad syntax, no flow) are part of `result()`, not `failure()`.
  `failure()` is only for native errors, such as a missing sidecar.
- Loading again replaces the previous result only when it succeeds.

## What it does not do

- It never touches Tauri; it only calls the `SamHost` it is given.
- No telemetry. The only thing stored on disk is the theme choice.

- `createRunSession(host, flow)` — `state()` (a `RunState`), `failure()`, `running()`,
  `start(input, dryRun)`, `cancel()`, `clear()`, `dismissFailure()`. Events of a run
  that was cancelled or replaced are ignored. A stream that ends without `run:end`
  leaves the run `cancelled`, never `running`.

- `createFileDrop(host, { open, canOpen })` — opening a flow by dropping it. `over()`
  is `open`, `refuse` or `null` while a file is dragged; `rejected()` says why a drop
  did nothing (not a `.sb`, or a run is in progress) until `dismiss()`. With several
  files the first `.sb` is opened. `createFlowSession` gains `openPath(path)`.

- `startup()`, `setStartup(value)` — what to do on start: `empty` (default) or `last`
  (reopen the last flow). `lastFile()`, `rememberFile(path)`, `forgetFile()` — the last
  flow opened; examples are never remembered. All stored in `localStorage` only.
  `createFlowSession.openPath(path)` resolves to `false` when the host failed to load.
  `host/testing.ts` has `stubHost(overrides)` for tests.

- `createProjectCreator(host, flow)` — `create(name)` checks the name, asks the host to make
  the project and opens its flow; `busy()`, `error()`, `clearError()`. `createFlowSession.close()`
  returns to the start screen. `sidebarOpen()` and `toggleSidebar()` remember whether the left
  menu is expanded.

- `createCommands(deps)` — a function returning every command as of now (the list changes with a run in
  progress and with the cards of the open flow: "Go to <card>"). It is the one place shortcuts are defined.
  `createRunSession` now also holds `input()` and `setInput`, shared by the
  toolbar and the palette.
- `commandUses()` and `recordCommandUse(id)` — how many times each command was run from the palette; `localStorage` only, never sent anywhere.

- `createRunSession` also records the events of the last run (up to 20 000) for replay: `total`, `count`, `time`,
  `isLive` (cards follow the run) , `scrubTo(n)`, `goLive`, `togglePlay` (from the shown moment; from the start at
  the end), `cycleSpeed` (1×/2×/4×), `jumpToFailure`. `state()` is the shown moment. Nothing is written to disk;
  a new run or `clear()` forgets the old one.

- `FlowSession.unset()` — of the variables the open flow reads, the ones not set for the app (names only). Reading the file or the environment failing means no warning, never an error.
- `FlowSession.cardAtLine(line)` — the card a line of the open file belongs to (`null` if unknown or the file could not be read).

- `FlowSession.arrange` (`createArrangeSession`) — whether the person is arranging (`editing`), the saved positions (`load` before a flow is shown, `forget` on close), `spotsById(plan, direction)`, `place` (after a drag: saved at once next to the file; a failing write is ignored), `reset` (back to the automatic layout, removes the file when nothing is left; `resets()` counts them so a drawn canvas follows) and `moved`.

- `createWorkspace(host)` — several flows open at once. Each tab has its own `FlowSession` and `RunSession`, so cards, selection, arrangement and run result stay as left. `flow` and `run` always mean the tab being looked at (the rest of the app does not know about tabs); `flow.open`/`openPath` open a file in its own tab (or show its tab if already open; a file that cannot be read still gets a tab that says why) and `flow.close` goes to the start screen, which is not a tab and keeps the others. `closeTab` stops its run first and shows the neighbour; `step(±1)` goes round the ends. `FlowSession.unsaved()` is false until the editor can change the file.

- Runs at once: every tab has its own run, so several flows can run at the same time, up to `maxRuns` (a preference, 1 to 6, default 3). A run that would pass the limit does not start and says why. `createRunSession(host, flow, canStart)` takes the check; `createWorkspace(host, { maxRuns })` supplies it.
- Changing tab is a short cross-fade of the canvas (`withTransition`, View Transitions) where the platform has them and the person has not asked for less motion; otherwise it is a plain change. The window's WebKitGTK on Linux may not have them: nothing breaks, there is just no fade.
- `go to tab` commands: one per open tab, Ctrl/Cmd+1 to 9 and 0 for the first ten. "Next tab" is Control+Tab and "Previous tab" Control+Shift+Tab.

- `createEditing(host, flow)` (inside `FlowSession.editing`) — changes to the open flow. `edit(make)` turns `make(text, ast)`'s edits into new text, has `host.inspectText` check it, and only then takes it (text and plan on screen change together); a refusal leaves everything as it was and is kept in `problem` in plain words. Changes are queued so two quick ones never interleave. Undo/redo are whole-text snapshots (200). `save()` writes the text (`host.writeFlow`); `unsaved()` is "text differs from what is on disk", so undoing back to the saved text is not unsaved. With the auto-save preference on, a change is saved 0.8 s later. `ensureAst()` reads sam's AST once when editing starts. Closing the flow forgets history.

- `guide.tourSeen/markTourSeen` — whether the tour was taken or closed (kept on this computer); only the start screen's invitation depends on it.

- `arrange.carry(oldPlan, newPlan)` runs on every new result of the same file (`flow.ts`), saves the carried positions in the layout file, and `arrange.expect` can name where the next new card goes. After the first change to the shape of a flow the cards stay where the person sees them; "Reset layout" returns to the automatic drawing. `createFlowSession` and `createWorkspace` take `cell` (the grid position function) from the app root.

- `arrange.drafts/addDraft/moveDraft/removeDraft`: the loose steps of a flow, saved in the layout file.
