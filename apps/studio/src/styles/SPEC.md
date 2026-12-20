# styles

Global CSS: `base.css` (reset, body, theme cross-fade, scrollbars) and
`fonts.css` (Geist and Geist Mono, latin and latin-ext, bundled as woff2).

## What it guarantees

- Imports `tokens` first, so every later rule can use variables.
- Fonts are bundled and loaded from the app itself; no network request.
- `body.is-theming` adds a short color transition while the theme changes.

## What it does not do

- It holds no component styles; those live next to each component.
