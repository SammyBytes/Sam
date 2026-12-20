# gallery

Development-only page that shows every token and component in every state:
colors, type, space, radius, buttons, fields, status, panels, motion, icons.

Open it with `bun run dev` at `http://localhost:1420/gallery`. It is registered
only in `scripts/dev.ts` and is never part of `bun run build`.

## What it guarantees

- It uses the real components and tokens, so a change there shows up here.
- A theme button switches dark and light to check both.
