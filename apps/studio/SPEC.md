# Sam Studio

## What it does

- **"Call an API" card**: method, URL (`{step.field}` data after the server name), body (data or typed text), one
  header carrying a saved key (`STUDIO_API_<NAME>`, written only as `env("…")`) and answer fields for later cards.
  Written as `api` and `call`; a failed call ends the flow. A card with a problem is left out of the `.sb`, and the
  no-cost version makes no call. A flow from someone else can send a saved `STUDIO_API_*` key to their address.
- **MCP servers** (groundwork, no screen yet): a flow declares each one with an address or a command and the tools
  the project may use, written as `mcp`; a Claude agent gets the granted ones in `capabilities`. A token is a saved
  key (`STUDIO_MCP_<NAME>`, written only as `env("…")`). `sam mcp sync` leaves its lock file in the project folder;
  it must be confirmed first, since it starts the named command or sends the key to the named address, and it is
  refused while the flow has problems. A normal run is not confirmed: a flow from someone else can send a saved
  `STUDIO_MCP_*` key to their address, or start their command.
- **Projects are folders** and hold one flow or several. The first is `flow.json` and `main.sb`; the others are
  `flows/<name>.json` and `.sb`, shown as tabs. A `.sb` is written only when its flow is complete. Removing a flow
  renames its files to `.bak`.
- **Past runs:** the last 50 of each flow, in the project's `.sam-studio/runs/`, which git ignores by itself.
- **Git is not needed.** Where the project has a git history, agents that change files get their own branch;
  elsewhere `sam` copies the folder (`provider: directory`). Both are reviewed, applied or discarded the same way.
- **A step is a card.** Steps are added from a menu and joined by lines; lines never make a circle. Going round is
  what "Repeat" is for, and it has a maximum.
- **Passing data:** an agent's panel lists what every earlier step answers, to switch on or off. Each switch writes
  or removes `{Step.field}` in the instructions, and shows an example of what will arrive.
- **Private fields:** a text or list of texts in an agent's answer can be locked, written as `sensitive`. The agent
  that answers sees the value; later models get a placeholder. A model with tools or file access can still read data
  that never passed through Sam, and files it writes keep the placeholder.
- **Missing data shows on the board:** a card marks the received values its summary cuts off; a line between two
  agents turns amber when no data passes along it.
- **Each provider is its own kind of agent**, with its logo. Local tools offer the models actually installed.
- **Dry run** calls no AI. **Run** calls `sam run`, after saying what it can cost.
- **Agents that change files work on a copy** (`vcs { share: run }`): the steps that share it are framed, and each
  card shows its changes, to apply or discard.
- **Commands and the web are granted card by card.** New flows are written in edition 2027, where an agent on this
  computer has neither until its switch is on; commands also need it to change files, so OpenCode cannot have them.
  A closed card shows what it was granted. Flows saved without an edition are written as before.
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

## Not yet

Importing hand-written `.sb` files, settings for publishing branches.
