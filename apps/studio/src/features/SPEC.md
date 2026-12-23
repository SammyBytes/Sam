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

- `toolbar/RunMeter` — run state, tokens and (when a provider reported prices) cost.
  Run/Stop, a dry-run toggle and the flow input live in the toolbar; Esc stops a run.
- `node/NodePanel` — details of the picked card, or of the call the run is at: its
  settings, status, time, tokens, error message, what it was asked and answered.

- `drop/DropOverlay` — covers the window while a file is dragged, saying whether dropping opens it.

- `flow/EmptyState` — open a flow, reopen the last one, or try a bundled example.
- `preferences/PreferencesPanel` — the app's preferences: language (English or Spanish, for the menu and this panel), menu layout, what happens on start, saving and runs at the same time.

- `sidebar/Sidebar` — the left menu (Ctrl/Cmd+B collapses it to icons): "+" (new project
  or open a flow), Home, pinned and recent projects (a project is a folder; each row opens
  it, and its menu pins it or takes it off the list without touching files), and the
  examples. Opening is disabled while a run is in progress. Its words are in `i18n/`.
  Three layouts, chosen in Preferences, the palette or with Ctrl/Cmd+Shift+1 to 3: a sidebar (default), a
  rail of icons with a panel of projects beside it, or a bar above the flow with a project switcher.
- `project/NewProjectDialog` — asks for a project name, then where to put it.

- `palette/CommandPalette` — Ctrl/Cmd+K: type to find a command or a card; arrows choose, Enter runs,
  Esc closes and returns the focus to where it was. Before typing it offers the five most used commands; typing shows every match, best first, in a list always five rows tall (so the box stays centered). The backdrop blurs the app behind it (tokens `surface-scrim`, `size-blur`, also used by the new-project dialog and the drop overlay). Announced as a combobox over a listbox.
- `flow/Timeline` — after a run ends: play/pause, a slider over its events, time, speed, jump to the failure and "End" to return to the final state. Hidden while a run is in progress.

- `toolbar/Toolbar` shows "N variables missing" (hover or focus for the names and what to do) when the flow reads variables that are not set. It does not block Run: a branch may never reach the agent that needs them.
- `diagnostics/DiagnosticsPanel` — each problem that belongs to a card is a button: it closes the list and shows that card (camera and details). Problems that belong to none stay as text.
- `toolbar/Toolbar` has a pencil button to arrange the cards (also "Arrange the cards" in the palette); while arranging and when some card was moved, "Reset layout" appears.
- `tabs/TabBar` — one tab per open flow (file name, path on hover, a dot when unsaved, a close button); `role=tablist`. Hidden until a flow is open. Ctrl/Cmd+W closes the tab; "Next tab" and "Previous tab" are in the palette.
- `preferences/PreferencesPanel` also sets "Runs at the same time" (1 to 6).
- Editing: the pencil is now "Edit the flow" (move cards and change settings). In the details panel an agent card shows its settings in three groups (Model, Instructions, Limits) as fields: every setting the agent can have is a field, empty meaning "use the default" (fill to set, clear to remove), saved when the person leaves the field, a refused change says why; the Model group has "Where it runs" (On this computer: Claude Code, OpenCode or Practice with no AI; Online: a provider, the file's own or one of OpenAI, Groq, OpenRouter that Studio declares when chosen) and offers model suggestions on Ctrl+Space; Undo/Redo and Save appear in the header while editing or when unsaved; Ctrl/Cmd+S saves, Ctrl/Cmd+Z and Shift+Z undo and redo (not inside a text box). Preferences: "Saving changes" (automatic by default).
- `guide/GuidePanel` (the "Guide" item of the menu, also in the palette) — the four things to know, the shortcuts and a button for the tour. `guide/tour.startTour(actions)` plays `domain/guide.TOUR` over the app with Driver.js (loaded when asked; popover drawn with the tokens; no animation under reduced motion): it asks the app, through `actions`, for a flow on screen, editing on and a helper picked, and `finish` puts editing back as it was. The start screen invites people who have not taken it. Parts of the screen the tour points at carry `data-tour`.
- Editing a decision, loop or for-each card (`node/StepSettings`): its condition, its most rounds, how many items at the same time; an agent used by several cards says so ("changing it changes all of them").
- "What it uses" (`library/LibraryPanel`): the open flow's providers (a variable that is not set is flagged), agents (how each runs, how many cards use it, "Show" goes to its card) and answer shapes. One side panel is open at a time (preferences, guide or this one).
- "Add a step" (`add/AddPanel`, shown while editing): the file's agents, checks, Decision, For each and Loop. Press and drag one onto the canvas (pointer events, so it works in the app window; Escape cancels): onto a card it is added right after it, onto empty space at the end of the flow; a click adds it after the picked card. The target card is outlined while dragging.
- Wrapping (`add/WrapMenu`, FlowScreen): while editing, shift/ctrl-click picks cards (outlined) and a right click on a card opens a menu at the pointer: put the picked cards inside For each item, Repeat until it works, or Only if. That is how the border of a for/loop/decision is drawn. "New agent" in the Add panel takes a name and adds the agent and a call to it; the agent panel has a Name field that renames it everywhere.
- `add/AddMenu`: the search opened by a "+" on an arrow: agents, checks, Decision, For each, Loop; typing narrows it, a name that matches no agent can be created on the spot ("Create agent …"); arrows, Enter and Escape work. `domain/addable` is the list it and the Add panel share.
- `node/RemoveStep` (panel, while editing; Delete too): a step with nothing inside and nothing using its result is removed at once; otherwise the panel says what would be lost and offers "Remove it and what is inside", "Remove only it, keep the steps" (when possible) or Cancel. Undo brings it back.
- Free canvas (`flow/ties.ts`, `add/ConnectMenu`): dropping a step from the Add panel on empty space (or clicking it) leaves it on the canvas, not connected. Dragging from a card's end to a loose step writes it into the file right after that card (inside it, asking which side, for a decision, loop or for-each; the Run card puts it first); dragging from a loose step to a card puts it right before that card. The step keeps the place where it was left. New steps are removed with their x.
- Removing the selection (`flow/removing.ts`, `flow/RemoveDialog`): new steps just go; steps of the flow are removed from the file in one change (one undo), asking first for more than one or when something would be lost. Run is never removed.
- Card actions (`flow/actions.ts`, `flow/CardMenu`): open (Enter), rename agent (Space), duplicate (Ctrl/Cmd+D), copy (Ctrl/Cmd+C), paste after (Ctrl/Cmd+V), put inside, tidy up, delete. Keys act on the one picked card and are ignored inside boxes, buttons, menus and dialogs.
