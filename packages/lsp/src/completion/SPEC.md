# LSP completion

`completionAt(text, position, program)` returns what fits at the cursor.

| File | Holds |
| --- | --- |
| `index.ts` | Chooses which list applies |
| `items.ts` | The lists |
| `text.ts` | Reads the position from the text, which may not parse |
| `symbols.ts` | Declared names |
