# Studio prototype: designing a flow

A clickable proposal for how composing agent flows should feel. It is separate from the Studio app (nothing in
`src/` imports it), keeps one flow in the browser and calls no AI: **Ensayar** is a rehearsal with example answers.

```sh
cd apps/studio
bun prototype/serve.ts   # http://localhost:1430
```

- `providers.ts` who can do a step · `schema.ts`, `schema-editor.tsx` typed answers · `env.ts`, `connections.tsx` keys
- `serve.ts` also saves the keys written in "Conexiones" to `prototype/.env` (git-ignored; `SAM_ENV_DIR` moves it). It
  listens on localhost only and never sends a value back to the page.
- `model.ts` the flow and its rules · `sb.ts` the `.sb` it stands for (a preview) · `run.ts` the rehearsal
- `app.tsx`, `cards.tsx`, `inspector.tsx`, `editor.tsx`, `run-panel.tsx`, `actions.ts`, `state.ts`, `style.css` the interface
- `critic/` a strict design critic written in Sam. `bun apps/studio/prototype/critic/review.ts "note"` (from the
  repository root, with the server running and `chromium` installed) takes screenshots of `journey.json` and asks
  one Claude call to tear them apart (set `SAM_CRITIC_MODEL` to use a model other than `sonnet`). **It costs money** (capped by `max_budget_usd` in `critic.sb`).
  `drive.ts keys.json <out>` types with real key presses, which the journey's inserted text does not exercise.
