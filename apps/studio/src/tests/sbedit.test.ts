import { describe, expect, test } from "bun:test";
import { Parser, tokenize } from "../../../../packages/compiler/src";
import { apply, diff, insert, target } from "../core/sbview/edit";
import { toView, type Item, type Step } from "../core/sbview/translate";

const SOURCE = `edition "2027"

// the writer
agent Writer {
  runner: claude,
  model: env("MODEL"), // chosen outside
  workspace: ".",
  system_prompt: "Say \\"model: x\\" politely.",
  max_turns: 8,
  timeout: 300s
}

check Tests { run: "bun test", cwd: ".", timeout: 60 }

flow main(topic: string) {
  let draft = use unsafe Writer(topic)
  if (!draft.ok) {
    return draft
  }
  let ok = approve "Send it?" (draft.value)
  let t = check Tests
  return t
}
`;
// the tree as `sam ast` hands it over, after a trip through JSON
const parse = (text: string) => JSON.parse(JSON.stringify(new Parser(tokenize(text)).parse()));
const program = parse(SOURCE);
const all = (items: Item[]): Step[] => items.flatMap((i) => (i.type === "step" ? [i] : all(i.type === "loop" ? i.body : [...i.yes, ...i.no])));
const steps = all(toView(program).flows[0]!.items);
const named = (name: string) => steps.find((s) => s.name === name)!;

describe("changing a .sb", () => {
  test("only what was touched is rewritten", () => {
    const next = apply(SOURCE, program, { "agent:Writer|max_turns": 3, "agent:Writer|timeout": 90, "agent:Writer|system_prompt": 'Line one\nsay "hi"' });
    expect(next).toContain("max_turns: 3,");
    expect(next).toContain("timeout: 90s");
    expect(next).toContain('system_prompt: "Line one\\nsay \\"hi\\"",');
    expect(next).toContain("// the writer");
    expect(next).toContain('model: env("MODEL"), // chosen outside');
    expect(diff(SOURCE, next).filter((l) => l.mark === "+")).toHaveLength(3);
    parse(next);
  });

  test("a value the file takes from outside is locked", () => {
    const fields = target(program, named("Writer"))!.fields;
    expect(fields.find((f) => f.name === "model")).toEqual({ name: "model", value: null, locked: 'env("MODEL")' });
    expect(fields.find((f) => f.name === "timeout")!.value).toBe(300);
    expect(target(program, named("Tests"))!.fields.find((f) => f.name === "timeout")!.value).toBe(60);
    expect(fields.find((f) => f.name === "max_budget_usd")!.value).toBeNull();
  });

  test("a value the file did not say is added, on many lines or on one", () => {
    const next = apply(SOURCE, program, { "agent:Writer|max_budget_usd": 0.5 });
    expect(next).toContain("timeout: 300s,\n  max_budget_usd: 0.5\n}");
    parse(next);
    const one = apply(SOURCE, program, { "check:Tests|run": "bun run all" });
    expect(one).toContain('check Tests { run: "bun run all", cwd: ".", timeout: 60 }');
  });

  test("a question is changed where it is asked", () => {
    const step = named("Send it?");
    const next = apply(SOURCE, program, { [`approve:${step.spot}|message`]: "Really?" });
    expect(next).toContain('approve "Really?" (draft.value)');
  });

  test("a step is added after another, past the guard that belongs to it", () => {
    const next = insert(SOURCE, program, named("Writer").spot!, { kind: "check", name: "Tests" })!;
    expect(next).toContain("return draft\n  }\n  let check1 = check Tests?\n");
    parse(next);
    const asked = insert(SOURCE, program, named("Tests").spot!, { kind: "approve", question: "Go on?" })!;
    expect(asked).toContain('let approval1 = approve "Go on?" (t)');
    parse(asked);
  });
});
