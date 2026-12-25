# ui

The `.ui.sb` format: the drawing of a flow, as Sam Studio keeps it next to the program it writes.

```sb
ui "Review" {
  step start {
    kind: "start"
    x: 40
    y: 80
  }
  link start.next -> reviewer
}
```

- Grammar: `[edition "…"] ui <name> { (step <id> { key: value … } | link <id>.<out> -> <id>)* }`.
  Values are strings (`"…"`, or backticks for several lines), numbers, `true`, `false`, `null`, lists and
  records. Commas are optional, `//` starts a comment.
- Checked: unique step ids and keys, every step has a `kind`, links name steps that exist. The other keys
  belong to the editor and are kept as they come.
- It is not a program: `sam check` validates it, and `sam compile`, `run` and `fmt` leave it alone.
- `parseUi(printUi(d))` gives `d` back. It imports nothing.
