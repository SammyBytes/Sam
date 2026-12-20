# tokens

The only place where colors, lengths, type, durations and easings are defined.
Everything else uses them through CSS variables.

## API

- `tokens.json` — source of truth, W3C DTCG shape, three tiers:
  `primitive` (raw scales), `semantic` (shared roles), `theme.dark` and
  `theme.light` (surface, border, text, accent, status, focus, shadow, glow).
- `generate.ts` — `renderCss(file)` builds `tokens.css`; run `bun run tokens`.
- `tokens.css` — generated and committed. Never edited by hand.

## What it guarantees

- A reference `{color.ink.950}` becomes `var(--color-ink-950)`.
- Dark is the default (`:root`). `[data-theme="light"]` redefines only theme
  tokens, and both themes define exactly the same names.
- Text tokens meet WCAG AA (4.5:1) on every surface in both themes; status
  colors and the focus ring meet 3:1.
- Under `prefers-reduced-motion: reduce`, every duration and the stagger are 0.
- `check:tokens` fails when `tokens.css` is out of date.

## What it does not do

- It does not import anything. It has no runtime code.
- Components never use `primitive` color names; they use theme tokens.

## Errors

- An unknown reference makes the tokens test fail, not the browser.
