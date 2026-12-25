# Sam website

Astro, static, in English (`/`) and Spanish (`/es/`), published to GitHub Pages.

```sh
bun run --filter @sam-lang/website dev     # http://localhost:4321/Sam/
bun run --filter @sam-lang/website build   # → apps/website/dist
```

- Words: `src/i18n/*.ftl` (Fluent), the same keys in both languages. Playground examples: `src/data/cases.ts` and `src/cases/`.
- **After a release**, update `src/data/releases.ts`: the download page links straight to those files.
- `public/studio-*.jpg` are screenshots of Sam Studio.
- `/playground/` is Studio's own editor, built into `public/studio/` by `scripts/studio.ts` (not committed).
- Guides are the repository's documents (`src/data/guides.ts`), plus `src/guides/start.*.md`.
- `critico/` is a Sam flow that criticises the page's text (open the folder in Sam Studio). Running it costs money.
- Publishing needs Pages turned on once: repository Settings → Pages → Source: GitHub Actions.
