import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { editSource, readSource } from "../core/source";

const text = `edition "2026"

// kept as written
schema Verdict {
  approved: boolean,
  notes: string
}

agent Reviewer {
  runner: claude,
  model: "sonnet",   // the cheap one is not enough
  workspace: ".",
  max_budget_usd: 0.25
}

flow main(change: string) {
  let verdict = use Reviewer<Verdict>(\`Check this:
\${change}\`)
  if (!verdict.ok) {
    return verdict
  }
  if (verdict.value.approved) {
    return change
  }
  let fix = use unsafe Reviewer(verdict.value.notes)
  return fix.value
}
`;

test("a hand written file is drawn left to right", () => {
  const { flow } = readSource(text);
  const by = Object.values(flow.steps);
  expect(by.map((s) => s.kind).sort()).toEqual(["agent", "agent", "end", "end", "if", "start"]);
  expect(flow.steps.verdict!.prompt).toContain("Check this:\n{");
  expect(flow.steps.verdict!.x).toBeGreaterThan(flow.steps.start!.x);
});

test("an edit changes its own piece and nothing else", () => {
  const { flow } = readSource(text);
  const change = (id: string, more: object) => editSource(text, flow, { ...flow, steps: { ...flow.steps, [id]: { ...flow.steps[id]!, ...more } } });
  expect(change("verdict", { model: "opus" })).toEqual({ text: text.replace('"sonnet"', '"opus"') });
  expect(change("verdict", { budget: 0.5 })).toEqual({ text: text.replace("0.25", "0.5") });
  expect(change("verdict", { prompt: flow.steps.verdict!.prompt.replace("Check this:", "Look at this:") })).toEqual({ text: text.replace("Check this:", "Look at this:") });
  expect(change("fix", { prompt: "Do it again" })).toEqual({ text: text.replace("(verdict.value.notes)", "(`Do it again`)") });
  expect(editSource(text, flow, flow)).toEqual({ text });
});

test("what cannot be written is refused, not guessed", () => {
  const { flow } = readSource(text);
  const without = { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).filter(([k]) => k !== "fix")) };
  expect(editSource(text, flow, without)).toEqual({ error: "unsupported" });
  expect(editSource(text, flow, { ...flow, links: [] })).toEqual({ error: "unsupported" });
  expect(editSource(text, flow, { ...flow, steps: { ...flow.steps, verdict: { ...flow.steps.verdict!, prompt: "a `tick`" } } })).toEqual({ error: "unsupported" });
});

// every program of the repository is opened, and left byte for byte as it was
const root = join(import.meta.dir, "../../../..");
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === "node_modules" || e.name.startsWith(".") ? [] : e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith(".sb") && !e.name.endsWith(".ui.sb") ? [join(dir, e.name)] : []));
test("every .sb of the repository opens, and an edit touches only its line", () => {
  let edited = 0;
  for (const file of ["examples", "ci", "apps", "scripts", "tests"].flatMap((d) => files(join(root, d)))) {
    const sb = readFileSync(file, "utf8");
    const { flow, refs } = readSource(sb);
    expect([file, editSource(sb, flow, flow)]).toEqual([file, { text: sb }]);
    for (const [id, info] of Object.entries(refs)) {
      if (!info.prompt || !flow.steps[id]!.prompt) continue;
      const out = editSource(sb, flow, { ...flow, steps: { ...flow.steps, [id]: { ...flow.steps[id]!, prompt: `${flow.steps[id]!.prompt} more` } } });
      if ("text" in out) {
        edited++;
        expect([file, out.text.slice(0, info.prompt[0]), out.text.slice(out.text.length - (sb.length - info.prompt[1]))]).toEqual([file, sb.slice(0, info.prompt[0]), sb.slice(info.prompt[1])]);
      } else expect([file, id, out.error]).toEqual([file, id, "unsupported"]);
    }
  }
  expect(edited).toBeGreaterThan(20);
});
