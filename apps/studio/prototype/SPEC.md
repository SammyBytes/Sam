# Studio prototype

## What it decides

- **A step is a card.** Steps are added from a menu and joined by lines; lines never make a circle. Going round is what
  "Repetir" is for, and it has a maximum.
- **Each provider is its own kind of agent**, with its logo and colour. Models are buttons, plus one for any other name.
  Nothing is chosen from a dropdown.
- **What an agent answers is built from buttons**: every kind of field is in sight (text, number, yes/no, choices,
  object). No syntax to remember.
- **The design is portable.** Moving an agent, or every agent, to another provider keeps instructions, answers, lines
  and decisions. What the destination cannot do (change files, read the project, cap spend, keep notes between turns) is
  listed before moving, set aside and restored on the way back.
- **Keys** are pasted where they are missed, saved to a local `.env` and only ever reported by name.

## Layout

| Folder | Holds | May import |
| --- | --- | --- |
| `core/` | the flow and its rules, providers, schemas, `.sb` preview, made-up answers. No interface, no browser state | `core` |
| `ui/` | small pieces any feature uses | `core` |
| `state/` | the flow with undo, camera, motion, rehearsal, keys | `core` |
| `actions/` | what the person does on the canvas | `state`, `core`, `features` |
| `features/` | canvas, inspector, palette, schema builder, providers, run, top bar | anything above |
| `styles/` | one sheet per component | |
| `server/` | the key server | `server` |

`tests/architecture.test.ts` enforces the table.

## Not yet

Real runs, saving to `.sb` files, projects, history and several flows at once. The `.sb` shown is a preview; the Studio
app in `src/` is still what runs flows.
