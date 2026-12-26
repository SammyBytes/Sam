# Sam Studio

## What it does

- **Projects are folders** and hold one flow or several. The first is `main.ui.sb` (the drawing) and `main.sb`
  (the program); the others are `flows/<name>.ui.sb` and `.sb`, shown as tabs. A `flow.json` from an earlier
  version is read, and set aside as `.bak` on the first save. A `.sb` is written only when its flow is complete. Removing a flow
  renames its files to `.bak`.
- **Past runs:** the last 50 of each flow, in the project's `.sam-studio/runs/`, which git ignores by itself.
- **Git is not needed.** Where the project has a git history, agents that change files get their own branch;
  elsewhere `sam` copies the folder (`provider: directory`). Both are reviewed, applied or discarded the same way.
- **A step is a card.** Steps are added from a menu and joined by lines; lines never make a circle. Going round is
  what "Repeat" is for, and it has a maximum.
- **Each provider is its own kind of agent**, with its logo. Local tools offer the models actually installed.
- **Dry run** calls no AI. **Run** calls `sam run`, after saying what it can cost.
- **Agents that change files work on a copy** (`vcs { share: run }`): the steps that share it are framed, and each
  card shows its changes, to apply or discard.
- **Export** shows the program, the command that runs it outside Studio and the keys it needs as variables.
- **Keys** go to the system keychain. The interface learns only their names; `sam` gets them as environment
  variables when it runs, which agents and checks on the computer can read.
- **English and Spanish**, chosen in Settings, for the interface and for the flows made from then on.
- **First use:** examples that open ready with the agent found on the computer, a guide over them, a Help page.

## What is open over what

One stack (`ui/layers.ts`): Escape closes the last thing opened; a floating menu also closes on a press outside; while
a dialog is open the board's keys are off; a run that is going is stopped only with its own button. From the bottom
up: board, side panel, top bar and its menu, step picker, dialog, note (`--layer-*` in `styles/theme.css`).

## Layout

| Folder in `src/` | Holds |
| --- | --- |
| `core/` | the flow and its rules, providers, schemas, the `.sb`, examples. No interface, no browser state |
| `i18n/` | the editor's words |
| `ui/` | small pieces any feature uses |
| `state/` | the flow with undo, camera, motion, rehearsal, runs, branches, keys |
| `actions/` | what the person does on the canvas |
| `features/` | canvas, inspector, palette, schema builder, providers, run, guide, top bar |
| `menu/` | the window around the editor: projects, keys, settings, help, and the only bridges to Tauri |
| `styles/`, `tokens/` | how it looks; colours are named only in the tokens and the theme |

`bun run check:boundaries` enforces what may import what. The native side (`src-tauri/`) gives the window a fixed
set of commands and no shell.

## A `.sb` of your own

"Open .sb file…" shows any program, wherever it is (`core/source.ts`, `src-tauri/src/source.rs`).

- The text is what counts. The flow is drawn from it, left to right; statements without a card are shown as
  "Code" cards, as written.
- Only instructions, model and budget can be edited. The edit replaces that piece of text, is read back, and is
  refused unless it changed exactly what was asked. Anything else is put back and the file is not written.
- A change made outside is read within two seconds and is never written over.
- Running runs the file as it is. A key it names (`*_API_KEY`, `*_TOKEN`) is taken from the keychain; other
  variables must be in the environment Studio was opened from.
- Positions are kept only when asked, in a `.ui.sb` next to the file, which never replaces another drawing.
- Not yet: more than one flow (the first public one is drawn), adding, removing or connecting steps, export.

## Not yet

Importing hand-written `.sb` files, settings for publishing branches.
