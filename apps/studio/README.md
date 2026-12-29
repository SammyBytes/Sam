# Sam Studio

A desktop app (Tauri + SolidJS) to draw flows of AI agents and run them with `sam` on a project folder. What it
does and how it is laid out: [`SPEC.md`](SPEC.md).

To run agents you need at least one installed and signed in (Claude Code, Antigravity, OpenCode or Ollama), or
an API key of an online provider. **Claude Desktop is not enough:** Sam runs Claude Code, the command-line
program. The same account and subscription work for both.

```sh
cd apps/studio
bun run tauri dev      # the app
bun run dev            # the interface alone, in a browser, with made-up data (no AI is called)
bun run test && bun run typecheck && bun run check:boundaries
(cd src-tauri && cargo test --locked)
```

`critic/` is a strict design critic written in Sam: `bun apps/studio/critic/review.ts "note"` (from the repository
root, with `bun run dev` running and `chromium` installed) takes screenshots and asks Claude to tear them apart.
**It costs money**, capped by `max_budget_usd` in `critic.sb`.

Provider logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT, see `src/core/logos.ts`); each
one is the trademark of its owner.

## Updates and releasing

The app updates itself. How a version is published, and what to do with the signing key, is in
[`docs/studio-updates.md`](../../docs/studio-updates.md).
