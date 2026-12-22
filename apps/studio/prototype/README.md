# Studio prototype: designing a flow

The design of how composing agent flows should feel, approved on a clickable prototype. It is separate from the Studio
app (nothing in `src/` imports it), keeps one flow in the browser and calls no AI: **Ensayar** is a rehearsal with
example answers. [`SPEC.md`](SPEC.md) says how it behaves and how it is laid out.

```sh
cd apps/studio
bun prototype/serve.ts                      # http://localhost:1430
bun test --conditions browser prototype     # rules, provider moves, key server, layering
prototype/journeys/run.sh /tmp/shots        # walks the interface in headless Chromium and takes screenshots
```

Keys written in "Conexiones" are saved to `prototype/.env` (git-ignored; `SAM_ENV_DIR` moves it). The server listens on
localhost only and never sends a value back to the page.

`critic/` is a strict design critic written in Sam. `bun apps/studio/prototype/critic/review.ts "note"` (from the
repository root, with the server running and `chromium` installed) takes screenshots of `journeys/tour.json` and asks
one Claude call to tear them apart (set `SAM_CRITIC_MODEL` to use a model other than `sonnet`). **It costs money**
(capped by `max_budget_usd` in `critic.sb`).

`menu/` compares three ways to lay out the app menu (<http://localhost:1430/menu>). `review.ts "note" --menu` has it
reviewed by `critic/panel.sb`: four reviewers in parallel and a judge, five paid Claude calls (at most 2.15 USD).

Provider logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT, see `core/logos.ts`); each one is
the trademark of its owner.
