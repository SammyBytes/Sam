import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Parser, tokenize } from "../../../../packages/compiler/src";
import { SHAPES, layout, type Cards, type Drawing, type Point } from "../core/sbview/layout";
import { SIDES, route } from "../core/sbview/route";
import { toView, type Item, type Step } from "../core/sbview/translate";

const EXAMPLES = join(import.meta.dir, "../../../../examples");
const view = (source: string) => toView(new Parser(tokenize(source)).parse() as never);
const fixture = view(readFileSync(join(import.meta.dir, "fixtures/review-gate.sb"), "utf8"));
const steps = (items: Item[]): Step[] => items.flatMap((i) => (i.type === "step" ? [i] : i.type === "loop" ? steps(i.body) : [...steps(i.yes), ...steps(i.no)]));

type Rect = [number, number, number, number];
/** What a wire may not cross: each step's square and its title. */
const solid = ({ shape, nodes }: Drawing): Rect[] => nodes.flatMap(({ x, y }) => [
  [x + shape.inset, y, x + shape.w - shape.inset, y + shape.box] as Rect,
  ...(shape.named ? [[x + 4, y + shape.box + 4, x + shape.w - 4, y + shape.h - 8] as Rect] : []),
]);
const CARDS = Object.keys(SHAPES) as Cards[];
const crosses = ([ax, ay]: Point, [bx, by]: Point, [l, t, r, b]: Rect) => Math.max(ax, bx) > l + 1 && Math.min(ax, bx) < r - 1 && Math.max(ay, by) > t + 1 && Math.min(ay, by) < b - 1;

function legible(d: Drawing): void {
  for (const [i, a] of d.nodes.entries()) for (const b of d.nodes.slice(i + 1)) expect(Math.abs(a.x - b.x) >= d.shape.w || Math.abs(a.y - b.y) >= d.shape.h, `${a.step.name} over ${b.step.name}`).toBe(true);
  for (const { points: wire } of d.wires) for (let i = 1; i < wire.length; i++) {
    // every piece is level or upright
    expect(wire[i - 1]![0] === wire[i]![0] || wire[i - 1]![1] === wire[i]![1]).toBe(true);
    for (const rect of solid(d)) expect(crosses(wire[i - 1]!, wire[i]!, rect), `wire ${JSON.stringify(wire)} over ${rect}`).toBe(false);
  }
}

describe("a hand-written .sb, read to be drawn", () => {
  const flow = fixture.flows[0]!;

  test("keeps the parallel loop, the optional steps, the branch and the repetition", () => {
    const parallel = flow.items[1]!;
    expect(parallel.type === "loop" && [parallel.loop, parallel.at]).toEqual(["parallel", "3"]);
    expect(steps(flow.items).filter((s) => s.when).map((s) => s.name)).toEqual(["Dependencies", "Security", "Design", "Database", "Readability", "Concurrency", "Logging", "Docs", "Tester", "GetTask"]);
    expect(flow.items.some((i) => i.type === "branch" && i.no[0]?.type === "loop" && i.no[0].loop === "repeat")).toBe(true);
    expect(flow.items.at(-1)).toMatchObject({ kind: "end" });
  });

  test("keeps what each step was told and what stops the flow", () => {
    const architect = steps(flow.items).find((s) => s.name === "Architect")!;
    expect(Object.fromEntries(architect.details.map((d) => [d.label, d.value]))).toMatchObject({ input: "input", answers: "findings", model: 'env("REVIEW_MODEL")', max_turns: "8", "on error": "stops the flow" });
  });

  test("keeps the lines that call nothing", () => {
    expect(flow.other).toContain("let input = `Diff: ${diffFile}`");
  });

  test("never reads a loop over its own pieces as a condition", () => {
    const looped = view(`agent A {\n runner: mock,\n workspace: "."\n}\nflow main(text: string) {\n  for part in chunk(text, 4000) {\n    if (text == "x") {\n      let r = use unsafe A(part)\n    }\n  }\n  return text\n}\n`);
    expect(looped.flows[0]!.items[1]).toMatchObject({ type: "loop", loop: "each" });
  });
});

const odd = view(`agent A {\n runner: mock,\n workspace: "."\n}\nflow main(text: string, go: boolean) {\n  let wrapped = for once in chunk(text, 4000) {\n    if (go) {\n      if (text == "x") {\n        let a = use unsafe A(text)\n        yield a.value\n      } else {\n        let b = use unsafe A(text)\n      }\n    }\n  }\n  for part in chunk(use unsafe A(text).value, 100) {\n    let c = use unsafe A(part)\n  }\n  if (go) {\n  } else {\n    let d = use unsafe A(text)\n  }\n  return text\n}\n`).flows[0]!;

describe("what is easy to lose", () => {
  test("an outer condition stays on a branch inside it", () => {
    expect(odd.items[1]).toMatchObject({ type: "branch", when: "go" });
  });

  test("a call that makes the list is a step of its own", () => {
    expect(odd.items.slice(2, 4).map((i) => i.type)).toEqual(["step", "loop"]);
  });

  test("a side with nothing to run is still drawn through", () => {
    for (const cards of CARDS) legible(layout(odd.items, 1400, SHAPES[cards]));
  });
});

describe("the drawing of a large flow", () => {
  for (const cards of CARDS) for (const width of [800, 1400, 3000]) {
    test(`has nothing on top of anything at ${width} wide, ${cards}`, () => {
      const drawing = layout(fixture.flows[0]!.items, width, SHAPES[cards]);
      expect(drawing.nodes.length).toBe(steps(fixture.flows[0]!.items).length);
      legible(drawing);
    });
  }

  test("numbers the optional steps that follow one another", () => {
    const drawing = layout(fixture.flows[0]!.items);
    expect(drawing.nodes.flatMap((n) => (n.order ? [n.order] : []))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(drawing.frames.find((f) => f.kind === "sequence")?.count).toBe(9);
  });

  test("leaves a numbered frame from its last step, and enters it at the first", () => {
    const drawing = layout(fixture.flows[0]!.items);
    expect(drawing.wires.some((w) => w.from === "Tester#1" && w.to === "Verifier#1")).toBe(true);
    expect(drawing.wires.some((w) => w.from === "Architect#1" && w.to === "Dependencies#1")).toBe(true);
  });

  test("can take any side the person picks, still over nothing", () => {
    for (const cards of CARDS) {
    const drawing = layout(fixture.flows[0]!.items, 1400, SHAPES[cards]);
    const node = (key: string) => drawing.nodes.find((n) => n.step.key === key)!;
    for (const [from, to] of [["Tester#1", "Verifier#1"], ["Architect#1", "Dependencies#1"], ["Security#1", "Design#1"]] as const) {
      for (const out of SIDES) for (const into of SIDES) {
        const points = route(drawing.shape, drawing.nodes, node(from), out, node(to), into);
        expect(points, `${from} ${out} to ${to} ${into}`).not.toBeNull();
        legible({ ...drawing, wires: [{ points: points! }] });
      }
    }
    }
  });

  test("is the same every time", () => {
    expect(layout(fixture.flows[0]!.items)).toEqual(layout(fixture.flows[0]!.items));
  });

  test("draws every example of the repository", () => {
    for (const file of readdirSync(EXAMPLES).filter((f) => f.endsWith(".sb"))) {
      for (const flow of view(readFileSync(join(EXAMPLES, file), "utf8")).flows) for (const cards of CARDS) legible(layout(flow.items, 1400, SHAPES[cards]));
    }
  });
});
