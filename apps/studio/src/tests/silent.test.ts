// A line between two agents is silent when the second receives nothing from the first.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { insert } from "../core/compose";
import { dataFor } from "../core/data";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { memoryOf } from "../core/rules";
import { toSb } from "../core/sb";
import { field } from "../core/schema";
import { silent } from "../core/silent";
import type { Flow, Step } from "../core/types";
import { bundles } from "../i18n";

type From = { id: string; out: string };

const ROOT = join(import.meta.dir, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

const START: From = { id: "start", out: "next" };
const after = (id: string, out = "next"): From => ({ id, out });

function add(flow: Flow, key: string, from: From, more: Partial<Step> = {}) {
  const made = insert(flow, key, { x: Object.keys(flow.steps).length * 200, y: 0 }, from);
  return { flow: patch(made.flow, made.id, { prompt: "", ...more }), id: made.id };
}

const agent = (flow: Flow, name: string, from: From, more: Partial<Step> = {}) => add(flow, "ai-claude", from, { name, ...more });

/** Start → Primero → Segundo. */
function pair(prompt: string, fields: Step["fields"] = []) {
  const first = agent(emptyFlow(), "Primero", START, { fields });
  const second = agent(first.flow, "Segundo", after(first.id), { prompt });
  return { flow: second.flow, first: first.id, second: second.id };
}

/** What each agent is handed in the written file, in the order they run. */
const calls = (flow: Flow) =>
  [...toSb(flow).matchAll(/let (\w+) = use (?:unsafe )?\w+(?:<\w+>)?\(([\s\S]*?)\)\n\s*if \(!/g)].map((m) => ({ value: m[1]!, feed: m[2]! }));

describe("a line between two agents", () => {
  test("is silent when the instructions name no field of the first", () => {
    const { flow, first, second } = pair("Haz un resumen", [field("titulo", "string")]);
    expect(silent(flow, first, second)).toBe(true);
  });

  test("is not silent when the instructions name a field of the first", () => {
    const { flow, first, second } = pair("Lee {Primero.titulo}", [field("titulo", "string")]);
    expect(silent(flow, first, second)).toBe(false);
  });

  test("counts the implicit answer of an agent with no fields", () => {
    const { flow, first, second } = pair("Lee {Primero.respuesta}");
    expect(silent(flow, first, second)).toBe(false);
  });

  test("is silent from the direct predecessor when only an earlier step is named", () => {
    const made = pair("");
    const third = agent(made.flow, "Tercero", after(made.second), { prompt: "Lee {Primero.respuesta}" });
    expect(silent(third.flow, made.second, third.id)).toBe(true);
    expect(silent(third.flow, made.first, made.second)).toBe(false);
  });
});

describe("a second agent with empty instructions", () => {
  test("receives along the line what the .sb passes it", () => {
    const { flow, first, second } = pair("");
    expect(dataFor(flow, second).at(-1)!.step.id).toBe(first);
    expect(silent(flow, first, second)).toBe(false);
    const [one, two] = calls(flow);
    expect(two!.feed).toBe(`${one!.value}.value`);
  });

  test("is silent from its predecessor when the .sb passes another step's data", () => {
    const made = pair("");
    const extra = agent(made.flow, "Extra", START);
    expect(dataFor(extra.flow, made.second).at(-1)!.step.id).toBe(extra.id);
    expect(silent(extra.flow, made.first, made.second)).toBe(true);
    const [added, , last] = calls(extra.flow);
    expect(last!.feed).toBe(`${added!.value}.value`);
  });

  test("is passed the last field of the first", () => {
    const { flow, first, second } = pair("", [field("titulo", "string"), field("nota", "string")]);
    const [one, two] = calls(flow);
    expect(silent(flow, first, second)).toBe(false);
    expect(two!.feed).toBe(`${one!.value}.value.nota`);
  });

  const odd: [string, string, boolean][] = [
    ["only spaces", "   \n ", true],
    ["a dollar before the data", "Lee ${Primero.respuesta}", false],
    ["spaces inside the braces", "Lee { Primero.respuesta }", true],
    ["another letter case", "Lee {primero.respuesta}", true],
    ["a name without braces", "Lee Primero.respuesta", true],
  ];

  test.each(odd)("agrees with the .sb on instructions with %s", (_, prompt, quiet) => {
    const { flow, first, second } = pair(prompt);
    const [one, two] = calls(flow);
    expect(silent(flow, first, second)).toBe(quiet);
    expect(two!.feed.includes(`${one!.value}.value`)).toBe(!quiet);
  });

  test("receives nothing when the repetition's memory gives it instructions", () => {
    const loop = add(emptyFlow(), "repeat", START);
    const inside = Object.values(loop.flow.steps).filter((s) => s.kind === "agent");
    const flow = inside.reduce((out, s) => patch(out, s.id, { prompt: "" }), loop.flow);
    const reviewer = inside.find((s) => s.fields.length > 0)!.id;
    const author = inside.find((s) => s.fields.length === 0)!.id;
    expect(memoryOf(flow, reviewer)).toBe("writes");
    expect(silent(flow, author, reviewer)).toBe(true);
    const [wrote, judged] = calls(flow);
    expect(judged!.feed).not.toContain(`${wrote!.value}.value`);
  });
});

/** A flow with every kind of step that is not an agent, each next to agents. */
function everyKind(): Flow {
  let flow = emptyFlow();
  const put = (key: string, from: From) => {
    const made = add(flow, key, from);
    flow = made.flow;
    return made.id;
  };
  const first = put("ai-claude", START);
  const check = put("check", after(first));
  const second = put("ai-claude", after(check));
  const approve = put("approve", after(second));
  const third = put("ai-claude", after(approve));
  const each = put("each", after(third));
  const fourth = put("ai-claude", after(each));
  const repeat = put("repeat", after(fourth));
  const fifth = put("ai-claude", after(repeat));
  const decide = put("if", after(fifth));
  const sixth = put("ai-claude", after(decide, "yes"));
  put("end", after(sixth));
  return flow;
}

test("a line with an end that is not an agent is never silent", () => {
  const flow = everyKind();
  const kindOf = (id: string) => flow.steps[id]!.kind;
  const others = flow.links.filter((l) => kindOf(l.from) !== "agent" || kindOf(l.to) !== "agent");
  const seen = new Set(others.flatMap((l) => [kindOf(l.from), kindOf(l.to)]));
  expect([...seen].sort()).toEqual(["agent", "approve", "check", "each", "end", "if", "repeat", "start"]);
  expect(others.filter((l) => silent(flow, l.from, l.to))).toEqual([]);
});

describe("how a silent line looks", () => {
  const said = (language: "en" | "es") => String(bundles[language].getMessage("silent-line")?.value ?? "");

  test("is explained in English and Spanish", () => {
    expect(said("en")).toBe("No data passes along this line. To pass it, open the next step and choose what it receives.");
    expect(said("es")).toBe("Por esta línea no pasan datos. Para pasarlos, abre el paso siguiente y elige qué recibe.");
  });

  test("is marked and titled on the canvas", () => {
    const wires = read("features/canvas/Wires.tsx");
    expect(wires).toContain("silent(");
    expect(wires).toContain("data-silent");
    expect(wires).toContain("<title>");
    expect(wires).toContain('tr("silent-line")');
  });

  test("takes the warning colour, giving way to a run", () => {
    const css = read("styles/canvas.css");
    expect(css).toMatch(/\.wire\[data-silent\] \.wire__line\s*\{[^}]*stroke:\s*var\(--status-warn\)/);
    expect(css.indexOf(".wire[data-silent]")).toBeGreaterThan(css.indexOf(".wire[data-feeds]"));
    expect(css.indexOf(".wire[data-silent]")).toBeLessThan(css.indexOf(".wire[data-past]"));
  });

  test("is mentioned in the spec", () => {
    expect(read("../SPEC.md")).toMatch(/amber[^.]*no data/i);
  });
});
