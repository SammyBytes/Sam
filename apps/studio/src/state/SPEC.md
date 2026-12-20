# state

Application state as Solid signals and stores.

## API

- `theme()` and `toggleTheme()` — current theme (`dark` default, `light`), applied
  as `data-theme` on `<html>`, remembered in `localStorage`, with a short
  cross-fade.

## What it does not do

- No telemetry. The only thing stored on disk is the theme choice.
