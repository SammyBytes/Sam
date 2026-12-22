# graph

Draws a laid-out flow with Solid Flow, read only.

## API

- `FlowCanvas({ graph, direction })` — pans and zooms; nodes cannot be dragged or
  connected. `direction` is `down` (top to bottom, the default) or `right`: the
  flow runs along grid `col`, lanes stack along `row`. It builds its stores once,
  so a new `graph` or `direction` must remount it: `FlowScreen` keys it on both,
  and `createFlowSession` returns a new object per load.
- `NodeCard` — the one node component. Agents show their provider's logo
  and color (Anthropic, OpenCode, OpenAI, OpenRouter, Groq, Ollama) or a generic icon; other kinds show an icon from `KIND_ICON`.
  A new node kind is one entry there.
- `brands.ts` — SVG path data for the provider logos, with their licenses.
- `LoopFrame` and `frames.ts` — a dashed frame around each loop card and its body
  (`graph.groups`), padded one step more per nesting level, drawn behind the cards,
  with room underneath for the return arrow.
- Every edge has an arrowhead. Each loop also draws a dashed arrow from every end
  of its body back to the loop card, labelled "next round" (loop) or "next item"
  (for), so a loop reads as repeating. Those arrows leave and enter by the
  invisible bottom handles of `NodeCard`.
- A flow that fits the window readably (zoom ≥ 0.7) is fitted to it; a longer one
  opens at its start at a readable zoom, to be panned.
- `metrics.ts` — card spacing (`PITCH`) and `cellPosition(col, row, direction)`,
  derived from the card and space tokens.
- `flow-theme.css` — maps Solid Flow's `--xy-*` variables onto design tokens.

## What it guarantees

- Positions are `col * PITCH_X`, `row * PITCH_Y`; the layout itself is pure and
  lives in `domain/layout.ts`.
- The logos are marks of their owners, used only to say which provider a step
  uses.

## What it does not do

- It does not read files or talk to `sam`.
- It does not know about status or runs yet.

- `RunContext` gives cards the run state; `NodeCard` shows status, a pulsing ring while
  running and a corner note. `Follow` glides the camera to each call as it starts,
  keeping the zoom (no glide with reduced motion). `FlowCanvas` reports clicks through
  `onSelect(id | null)`.
- `HoverPreview` — over a card that has run: what the call was asked, then what it
  answered (or why it failed), or "Working…" while it runs. Text is cut at 280
  characters (a constant for now, to become a setting); the details panel shows all.
  It shows what sam streams (prompt, output); sam does not stream a model's reasoning.

- `FlowCanvas` takes `focus`: each new request `{ id }` glides the camera to that card (reduced motion: no glide).
- `FlowCanvas` can arrange: with `arranging()` the cards drag, loop frames follow their cards while dragging, `onArranged` gets where every card is when a drag ends, `spots` are the saved positions to open with and `resets()` puts every card back on its grid cell.

- Every arrow between cards is an `AddEdge`: the usual arrow plus, while the flow is being edited, a "+" next to the card it leads to. Clicking it asks the editor (through `AddContext`) to open the search at that place; the new step goes on the way into that card (`addStep(..., "before")`).

- A `slot` card (dashed, quiet) is an empty branch or body while editing; clicking it opens the search to add a step inside. The graph is only rebuilt when it is drawn differently, so turning editing on does not reset the view.

- New steps are cards with id `draft:<id>` (dashed, with a remove button), added to and removed from the canvas as the list changes without rebuilding the flow. While editing, the free ends of the cards are shown and can be dragged: a connection is valid only between a loose step and a card of the flow (either way round); `onConnect(from, to)` tells the editor. `screen.flowPointAt` turns a point of the window into a canvas point.

- The canvas never removes anything by itself: Delete and Backspace report the selected ids through `onRemove` (`onBeforeDelete` always refuses), so what is drawn is what the file says.

- The canvas is built once per flow and then updated in place (`sync.ts`): unchanged cards, the camera and the selection stay; only a card standing on new ground animates in (none with reduced motion).

- While editing, a step card shows a toolbar on hover or focus (open, duplicate, delete, more); right click opens the same menu (several picked cards: the wrap menu).

- Lines between cards are smooth curves. A decision card has two outputs labelled `true` and `false`; lines leave from the matching one, and dragging from one to a new step puts it on that side (no question asked). The return lines of loops stay square.
