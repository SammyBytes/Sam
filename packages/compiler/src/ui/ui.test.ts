import { expect, test } from "bun:test";
import { isUiFile, parseUi, printUi, type UiDocument } from "./index";

const drawing: UiDocument = {
  name: "Review",
  steps: {
    start: { kind: "start", x: 40, y: -8.5, fields: [] },
    "a-1": { kind: "agent", prompt: "Read {Input.text}\nsay `ok` \\ ${x}\r\ndone \\r", cond: { ref: "", op: "true" }, standIn: null, memory: false },
  },
  links: [{ from: "start", out: "next", to: "a-1" }],
};

test("what is written reads back the same", () => {
  expect(parseUi(printUi(drawing))).toEqual(drawing);
});

test("a key without a value is left out", () => {
  const text = printUi({ name: "a", steps: { s: { kind: "end", was: undefined as never } }, links: [] });
  expect(text).not.toContain("was");
});

test("comments, an edition and missing commas are fine", () => {
  const read = parseUi(`// mine\nedition "2026"\nui "x" { step s { kind: "start" x: 1, } }`);
  expect(read.steps.s).toEqual({ kind: "start", x: 1 });
});

test.each([
  ["flow main {}", "Expected 'ui'"],
  [`ui "x" {\n step s { kind: "start" }\n link s.next -> gone\n}`, "Line 3: A link names 'gone'"],
  [`ui "x" { step s { kind: "a" } step s { kind: "a" } }`, "written twice"],
  [`ui "x" { step s { x: 1 } }`, "needs a 'kind'"],
  [`ui "x" { step s { kind: "a", __proto__: {} } }`, "reserved"],
  [`ui "x" { step s { kind: "a`, "never closed"],
  [`ui "x" {} more`, "Nothing may follow"],
])("says what is wrong with %j", (source, message) => {
  expect(() => parseUi(source)).toThrow(message);
});

test("a drawing is told by its name", () => {
  expect([isUiFile("a/main.ui.sb"), isUiFile("main.sb"), isUiFile("ui.sb")]).toEqual([true, false, false]);
});
