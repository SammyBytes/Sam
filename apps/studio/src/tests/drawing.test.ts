// The drawing on disk is a `.ui.sb`; it must bring back the flow exactly.
import { expect, test } from "bun:test";
import { parseUi } from "@sam-lang/compiler/ui";
import { STARTERS, starter } from "../core/compose";
import { fromDrawing, toDrawing } from "../core/drawing";

test("every example comes back from its drawing as it was", () => {
  for (const { key } of STARTERS) {
    const flow = starter(key);
    const text = toDrawing(flow);
    expect(() => parseUi(text)).not.toThrow();
    // a value that is not there is not written, as JSON did
    expect(fromDrawing(text)).toEqual(JSON.parse(JSON.stringify(flow)));
  }
});

test("a JSON drawing from before is still read, and other files are not drawings", () => {
  const old = { name: "a", steps: { start: { id: "start" } }, links: [] };
  expect(fromDrawing(JSON.stringify(old))?.name).toBe("a");
  for (const text of ["{}", "flow main() {}", "", null]) expect(fromDrawing(text)).toBeNull();
});

test("an 'ask first' card keeps how long it waits", () => {
  const flow = starter(STARTERS[0]!.key);
  flow.steps.ask = { ...flow.steps.start!, id: "ask", kind: "approve", prompt: "Send it?", wait: 30 };
  expect(fromDrawing(toDrawing(flow))?.steps.ask).toMatchObject({ kind: "approve", prompt: "Send it?", wait: 30 });
});
