# graph

Draws a laid-out flow with Solid Flow, read only.

## API

- `FlowCanvas({ graph })` — pans and zooms; nodes cannot be dragged or connected.
  It builds its stores once, so a new `graph` must remount it: `FlowScreen` keys it
  on the graph object, and `createFlowSession` returns a new object per load.
- `NodeCard` — the one node component. Agents show their provider's logo
  (Claude, OpenAI) or a generic icon; other kinds show an icon from `KIND_ICON`.
  A new node kind is one entry there.
- `brands.ts` — SVG path data for the provider logos, with their licenses.
- `LoopFrame` and `frames.ts` — a dashed frame around each loop card and its body
  (`graph.groups`), padded one step more per nesting level, drawn behind the cards.
- `metrics.ts` — column and row spacing, derived from the card and space tokens.
- `flow-theme.css` — maps Solid Flow's `--xy-*` variables onto design tokens.

## What it guarantees

- Positions are `col * PITCH_X`, `row * PITCH_Y`; the layout itself is pure and
  lives in `domain/layout.ts`.
- The logos are marks of their owners, used only to say which provider a step
  uses.

## What it does not do

- It does not read files or talk to `sam`.
- It does not know about status or runs yet.
