# A morning brief on Telegram

`/resumen` in Telegram, or a daily time, starts `summary.sb` through `sam serve`. The flow reads the open issues, pull
requests and recent CI runs of a repository with `api`, one `claude` agent writes a short brief in Spanish, and the bot
sends it back. Nothing is written to GitHub.

```
Telegram <-- long polling --> bot (Bun + grammY) -- 127.0.0.1 --> sam serve --> GitHub, claude
```

No port is opened to the internet.

## Set up

1. Ask [@BotFather](https://t.me/BotFather) for a bot token.
2. Install, and copy the settings:

   ```bash
   bun install                       # at the repository root
   cd examples/telegram
   bun install
   cp .env.example .env              # fill it in; .env is ignored by git
   ```

   `GITHUB_TOKEN` needs only read access to the repository (`gh auth token` also works for a try).

3. In one terminal `bun run serve`, in another `bun run bot`. Run both from `examples/telegram`, so they read `.env`.
4. Send `/start` to the bot. With `TELEGRAM_CHAT_ID` empty it answers with your chat number: put it in `.env` and
   restart the bot. From then on only that chat is answered.

## Cost

One `claude` call per brief. A run on this repository with `sonnet` cost $0.085. The agent is capped at $0.40 and the
webhook at 20 runs a day (`sam.toml`).

## What to know

- The machine must be on, with both processes running. A daily time that passes while they are stopped is skipped.
- Issue and pull request titles are untrusted text. The agent has no tools and works in the empty `sandbox/` folder,
  so it cannot read `.env`. Keep it that way.
- `sam serve` keeps results for 7 days in `.sam/serve/`.

## Try the flow without Telegram or a model

```bash
bun ../../packages/cli/src/cli.ts run summary.sb --dry-run owner repo
bun test .
```
