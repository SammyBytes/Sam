# Sam website

Astro, static, in English (`/`) and Spanish (`/es/`), published to GitHub Pages.

```sh
bun run --filter @sam-lang/website dev     # http://localhost:4321/Sam/
bun run --filter @sam-lang/website build   # → apps/website/dist
```

- Words: `src/i18n/*.ftl` (Fluent), the same keys in both languages. Playground examples: `src/data/cases.ts` and `src/cases/`.
- **After a release**, update `src/data/releases.ts`: the download page links straight to those files.
- **Blog:** one post per release, the same file name in `src/posts/en/` and `src/posts/es/` (header: `date`, `version`, `title`, `summary`).
- **Roadmap:** `src/data/roadmap.ts`. When the plan changes, add a revision and a place for every feature, with its `road-rev-<id>` message, so the move shows on the page instead of replacing the past.
- **The growing tree** on the roadmap page: published versions in `src/data/history.ts` (add one per release, with its `hist-<id>` message); layout in `src/data/grow.ts`, shapes in `src/data/bark.ts`, drawing and dragging in `src/scripts/grow.ts`.
- `public/studio-*.jpg` are screenshots of Sam Studio.
- `/playground/` is Studio's own editor, built into `public/studio/` by `scripts/studio.ts` (not committed).
- Guides are the repository's documents (`src/data/guides.ts`), plus `src/guides/start.*.md`.
- Spanish versions of those documents are in `src/guides/es/`. When a document changes, its Spanish page says it may be behind until the translation is updated, along with the `source:` line at its top (`sha256sum <document> | cut -c1-16`).
- `critico/` is a Sam flow that criticises the page's text (open the folder in Sam Studio). Running it costs money.
- Publishing needs Pages turned on once: repository Settings → Pages → Source: GitHub Actions.
