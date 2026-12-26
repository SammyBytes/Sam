import { expect, test } from "bun:test";
import { blocks, spans } from "../core/markdown";

test("the shapes agents answer with", () => {
  const read = blocks("# Title\nA **bold** word\nand `code`.\n\n- one\n  - inside\n2. not in the same list\n\n```js\n<b> **kept**\n```\n> said\n> twice\n---\n| a | b |\n|---|:-:|\n| 1 | *2* |");
  expect(read.map((b) => b.kind)).toEqual(["heading", "paragraph", "list", "code", "quote", "rule", "table"]);
  expect(read[2]).toMatchObject({ ordered: false, items: [{ depth: 0 }, { depth: 1 }, { depth: 0 }] });
  expect(read[3]).toEqual({ kind: "code", text: "<b> **kept**" });
});

test("names with underscores and stray marks stay as written", () => {
  expect(spans("max_rounds_here * 2 * 3")).toEqual([{ kind: "text", text: "max_rounds_here * 2 * 3" }]);
});

test("an unfinished fence and HTML are only text", () => {
  expect(blocks("```\nopen")).toEqual([{ kind: "code", text: "open" }]);
  expect(blocks("<img src=x onerror=alert(1)>")[0]).toMatchObject({ kind: "paragraph", spans: [{ kind: "text" }] });
});

test("a link stays as written, and a round bullet is a list", () => {
  expect(spans("[a](http://b)")).toEqual([{ kind: "text", text: "[a](http://b)" }]);
  expect(blocks("• uno")[0]).toMatchObject({ kind: "list", ordered: false });
});
