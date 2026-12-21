# domain/rewrite — change a `.sb` file without rewriting it

Status: the property operations (`setProperty`, `addProperty`, `removeProperty`) and the edit core (`applyEdits`, `invert`) are built (E2a); declarations, statements and `inspectText` are next. Tests: plain, property (seeded, against the real `sam`) and 19 saved blind cases (`scripts/blind/cases/studio-rewrite.json`, replayed free). Layer: `domain` (pure: text in, text out; no host, no UI).

## Why

The editor writes `.sb` files people also edit by hand and keep in git. So an edit must change
**only the text of what was edited** and leave comments, order, blank lines and the author's style
alone. Regenerating the file from the AST would lose all of that. Studio never keeps a second copy of
the flow: the file's text is the only source of truth.

## What it relies on (verified against `sam ast` on `examples/studio_tour.sb`)

- Every declaration (`provider`, `schema`, `agent`, `check`, `flow`) has `span` (keyword → closing
  brace) and `nameSpan`. Every property (`AgentProperty`, `ProviderProperty`) and schema field has `span`
  from the name through the value.
- Statements have `span`: `let`, `if`, `for` (plus `iteratorSpan`), `loop` expression, `return`, `stop`,
  `continue`, `yield`. `use` has `agentSpan` and `schemaSpan`; `check` expressions have `span`.
- Spans are 1-based line/column in UTF-16 units, exclusive end. Comments are not in the AST, which is
  exactly why editing by ranges keeps them.
- Not covered: most expressions (literals, member access, unary) have no span. An edit that replaces
  an expression (an `if` condition, a `use` input) locates it from the statement span plus the text
  around it, and refuses when it cannot do so unambiguously.

## Model

```
type Edit = { from: number; to: number; text: string }   // offsets in the source string
applyEdits(source, edits) -> string                      // edits must not overlap; applied back to front
```

An operation returns `Edit[]` (usually one). The AST comes from sam, never from a parser of ours:
`SamHost.inspectText(text)` writes the text to a temp file next to nothing important (the app cache
directory), runs `sam check --json` / `sam ast` / `sam plan` on it and returns `{ diagnostics, ast, plan }`.
This is how unsaved text is checked without touching the real file.

## Operations (first set)

Properties (declaration blocks)
- `setProperty(block, name, valueText)` — replaces the value of an existing property, keeping the name,
  the separator and the trailing comma/comment as they were.
- `addProperty(block, name, valueText)` — appends a property after the last one, with the block's
  indentation and comma style; if the last property has no trailing comma, one is added to it.
- `removeProperty(block, name)` — removes the property and its comma, and the line if it is left empty.

Declarations
- `addDeclaration(kind, text)` — inserts after the last declaration of the same kind, else before the
  first `flow`, separated by one blank line.
- `removeDeclaration(kind, name)` — only when nothing refers to it (the caller checks `usedBy`).

Statements (`path` = block + index list, e.g. `Tour › then › 2`)
- `insertStatement(path, index, text)` — at the indentation of its siblings; into an empty block it
  indents one level deeper than the block's opening line.
- `removeStatement(path)` — with its line, and its leading comment lines when attached (no blank line
  between the comment and the statement).
- `moveStatement(from, to)` — remove + insert in one `Edit[]`; refuses a move into itself.
- `setCondition(path, text)`, `setUseInput(path, text)`, `setForOptions(path, {parallel, ordered})`,
  `setLoopRounds(path, n)` — replace the located part only.

Later (not in E0): rename an agent/provider/schema with its uses; wrap statements in `if`/`loop`.

## Guarantees (each is a test)

1. **Locality.** Everything outside the edited range is byte-identical, including comments, blank
   lines, line endings (LF or CRLF as found) and trailing whitespace.
2. **Round trip.** `ast(apply(op))` equals `ast(source)` changed only by the operation (spans ignored,
   as the formatter's own equality does).
3. **Undo.** Applying the inverse edits gives back the original text exactly.
4. **Validity.** A change is committed only if `sam check` reports no new error on the result; otherwise
   nothing changes and the person sees sam's message next to the field.
5. **No silent guess.** If a location is ambiguous (the same text twice on a line, a span missing) the
   operation fails with a reason; it never edits something nearby.
6. **Style.** Indentation unit (2 spaces, 4, tab) and quote style are read from the file, not assumed.
7. **Unicode.** Spans are UTF-16 offsets, so text with accents, emoji and CJK edits correctly.
8. **Secrets.** A provider `api_key` value is only ever `env("NAME")`; the rewriter refuses a literal
   (sam's own `lint/literal-secret` agrees).

## Identity after an edit

Plan ids are `Flow:line:col`, so any edit that moves text changes them. After each committed edit
Studio re-plans the new text and keeps the selection by **path** (block + index), not by id, and keeps
card positions in `.layout.json` by path too.

## Undo / redo

A stack of whole-file snapshots (strings), capped at 200: simple and exact, files are small. Saving
writes the text and clears nothing; "unsaved" is `text !== lastSaved`.

## Tests

- **Plain tests (written with the code):** one per guarantee and per operation, on small fixtures,
  plus the real examples (`studio_tour.sb`, `studio_live.sb`, `full_pipeline.sb`) edited and re-parsed.
- **Property test:** random sequences of operations on the examples; after every step the result
  checks clean and undoing all steps returns the original byte for byte.
- **Blind cases (paid, needs the owner's go-ahead):** an agent that sees only this SPEC writes edge
  cases (comments in odd places, CRLF, no trailing comma, empty blocks, nested loops, unicode). Estimate
  based on the earlier domain/layout run (about 0.75 USD): roughly 0.6–0.9 USD for 4 batches with
  sonnet at `max_budget_usd: 0.5` per call. Not run until confirmed.

## Open questions

- Edit properties inside `with { … }` of `for`/`loop`: spans exist for `for` and `loop` as a whole,
  not for the options; locate by scanning from the statement start. If that proves fragile, ask the
  compiler to add an `optionsSpan` (a small additive change, with its own spec and test).
- `else` branches: `IfStatement` shows `thenBranch`; confirm how `else` and `else if` are spanned before
  `insertStatement` supports them.
- Where temp files go on each OS, and cleaning them up after each inspection.
