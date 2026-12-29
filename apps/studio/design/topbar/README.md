# Top bar: five directions

Mock-ups made by five Haiku agents (`topbar.sb`). `kit.html` owns the look (type, colours, icons, canvas);
each agent only composes the navigation from `brief.md`. They are explorations, not the product.

| Key | Capture | Layout |
| --- | --- | --- |
| 1 Calma | `shots/1-calma.png` | One slim header, history and zoom bottom left |
| 2 Pestañas | `shots/2-pestanas.png` | Flows as tabs inside the only header |
| 3 Flotante | `shots/3-flotante.png` | No header, three small floating panels |
| 4 Centro | `shots/4-centro.png` | Editor / Historial switch, run buttons bottom centre |
| 5 Dock | `shots/5-dock.png` | Every action in one bottom dock |

Run again (from this folder, costs about 0.50 USD): `bun shots.ts` in one terminal and
`DIRECTOR_MODEL=haiku sam run topbar.sb --no-stdin --report --token-limit 600000` in another.
