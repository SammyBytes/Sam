# ui

The design system's components: `Button`, `Badge`, `Panel`, `Field`, `Icon`,
`Card`. They know nothing about flows, graphs or Tauri.

## API

Import from `./ui` (`index.ts`):

- `Button` — `variant` primary | secondary | ghost | signal, `size` sm | md | lg,
  `icon`, `label` (required for icon-only), `disabled`, `onClick`.
  `signal` is reserved for starting a run.
- `Badge` — `status` idle | running | ok | error | warn. `running` pulses.
- `Panel` — raised surface, optional `title` and `actions`.
- `Field` — labelled text input with `hint`, `error`, `disabled`, `onInput`.
- `Icon` — stroke icons from a fixed set; decorative unless given `label`.
- `Card` — square rounded card: `mark` on top, `title` below, optional
  one-line `detail`, `selected`. Long text is cut with an ellipsis and shown in
  the tooltip.

## What it guarantees

- Each component has one `.tsx` and one `.css` file, and styles only itself.
- CSS uses semantic tokens only (`check:boundaries` fails on literals).
- Keyboard focus is always visible. Disabled controls are not focusable.
- Only `transform`, `opacity` and colors animate.

## What it does not do

- No state outside its props, no data fetching, no imports from other layers
  except `tokens`.

- `Card` takes `status` (`running`, `ok`, `failed`) and `note`; `Field` takes `hideLabel`. Icons `plus`, `home`, `panel`, `sliders`.

- `Segmented` — a short row of exclusive views (tabs inside a panel): `options`, `value`, `onChange`, `label` for assistive technology; `role=tablist`.

- `Field` can offer `suggestions` (one-line fields): Ctrl+Space or the down arrow opens a list that narrows as the person types, arrows and Enter pick, Esc closes; it is a combobox for assistive technology, and any other text can still be typed.
