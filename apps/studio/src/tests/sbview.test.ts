import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Parser, tokenize } from "../../../../packages/compiler/src";
import { answered, begin, end, read, worst } from "../core/sbview/live";
import { SHAPES, layout, type Cards, type Drawing, type Point, type Way } from "../core/sbview/layout";
import { fits, shift } from "../core/sbview/move";
import { besides, next, path } from "../core/sbview/path";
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
const WAYS: Way[] = ["down", "right"];
const crosses = ([ax, ay]: Point, [bx, by]: Point, [l, t, r, b]: Rect) => Math.max(ax, bx) > l + 1 && Math.min(ax, bx) < r - 1 && Math.max(ay, by) > t + 1 && Math.min(ay, by) < b - 1;

function legible(d: Drawing): void {
  for (const [i, a] of d.nodes.entries()) for (const b of d.nodes.slice(i + 1)) expect(Math.abs(a.x - b.x) >= d.shape.w || Math.abs(a.y - b.y) >= d.shape.h, `${a.step.name} over ${b.step.name}`).toBe(true);
  for (const f of d.frames) if (f.ask) for (const n of d.nodes) expect(f.ask.x >= n.x + d.shape.w || n.x >= f.ask.x + f.ask.w || f.ask.y >= n.y + d.shape.h || n.y >= f.ask.y + f.ask.h, `question ${f.over} over ${n.step.name}`).toBe(true);
  for (const { points: wire, curve } of d.wires) for (let i = 1; i < wire.length; i++) {
    // every piece is level or upright, but for those of a circle
    if (!curve) expect(wire[i - 1]![0] === wire[i]![0] || wire[i - 1]![1] === wire[i]![1], JSON.stringify(wire)).toBe(true);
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
    for (const way of WAYS) for (const cards of CARDS) legible(layout(odd.items, way, SHAPES[cards]));
  });
});

describe("the drawing of a large flow", () => {
  for (const cards of CARDS) for (const way of WAYS) for (const width of way === "down" ? [1400] : [800, 1400, 3000]) {
    test(`has nothing on top of anything, ${way} at ${width}, ${cards}`, () => {
      const drawing = layout(fixture.flows[0]!.items, way, SHAPES[cards], new Set(), width);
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
    for (const cards of CARDS) for (const way of WAYS) {
    const drawing = layout(fixture.flows[0]!.items, way, SHAPES[cards]);
    const node = (key: string) => drawing.nodes.find((n) => n.step.key === key)!;
    for (const [from, to] of [["Tester#1", "Verifier#1"], ["Architect#1", "Dependencies#1"], ["Security#1", "Design#1"]] as const) {
      for (const out of SIDES) for (const into of SIDES) {
        const points = route(drawing.shape, drawing.nodes, { node: node(from), side: out }, { node: node(to), side: into });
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
      for (const flow of view(readFileSync(join(EXAMPLES, file), "utf8")).flows) for (const way of WAYS) for (const cards of CARDS) legible(layout(flow.items, way, SHAPES[cards]));
    }
  });
});

const cycle = view(`agent A {\n runner: mock,\n workspace: "."\n}\nflow main(text: string) {\n  let spec = use unsafe A(text)\n  let done = loop with { max_rounds: 5 } {\n    let plan = use unsafe A(text)\n    let write = use unsafe A(text)\n    let test = use unsafe A(text)\n    let review = use unsafe A(text)\n    let ok = use unsafe A(text)\n  }\n  let last = use unsafe A(text)\n  return text\n}\n`).flows[0]!;

const nested = view(`agent A {\n runner: mock,\n workspace: "."\n}\nflow main(text: string, a: boolean, b: boolean, c: boolean) {\n  if (a) {\n    let one = use unsafe A(text)\n    if (b) {\n      let two = use unsafe A(text)\n      if (c) {\n        let three = use unsafe A(text)\n      } else {\n        let four = use unsafe A(text)\n      }\n    } else {\n      let five = use unsafe A(text)\n    }\n  } else {\n    let six = use unsafe A(text)\n  }\n  return text\n}\n`).flows[0]!;

const chained = view(`agent A {\n runner: mock,\n workspace: "."\n}\nflow main(text: string, kind: string) {\n  if (kind == "a") {\n    let one = use unsafe A(text)\n  } else {\n    if (kind == "b") {\n      let two = use unsafe A(text)\n      let more = use unsafe A(text)\n    } else {\n      let three = use unsafe A(text)\n    }\n  }\n  return text\n}\n`).flows[0]!;
const guarded = view(`agent A {\n runner: mock,\n workspace: "."\n}\nflow main(text: string, go: boolean) {\n  if (go) {\n    let one = use unsafe A(text)\n    let two = use unsafe A(text)\n  }\n  return text\n}\n`).flows[0]!;

describe("many ways through", () => {
  for (const cards of CARDS) for (const way of WAYS) {
    test(`branches inside branches cross nothing, ${way}, ${cards}`, () => {
      const drawing = layout(nested.items, way, SHAPES[cards]);
      expect(drawing.frames.filter((f) => f.kind === "branch").length).toBe(3);
      legible(drawing);
    });

    test(`a repetition of steps is a circle that closes, ${way}, ${cards}`, () => {
      for (const width of [800, 3000]) {
        const drawing = layout(cycle.items, way, SHAPES[cards], new Set(), width);
        legible(drawing);
        const round = drawing.frames.find((f) => f.round)!;
        expect(round.keys.length).toBe(5);
        const arcs = drawing.wires.filter((w) => w.curve);
        expect(arcs.length).toBe(5);
        expect(arcs.at(-1)).toMatchObject({ from: round.keys[4], to: round.keys[0] });
      }
    });

    test(`a question folds and stays a question, ${way}, ${cards}`, () => {
      for (const flow of [chained, guarded, nested]) {
        const open = layout(flow.items, way, SHAPES[cards]);
        for (const frame of open.frames.filter((f) => f.ask)) {
          const drawing = layout(flow.items, way, SHAPES[cards], new Set([frame.id]));
          legible(drawing);
          const shut = drawing.nodes.find((n) => n.step.key === frame.id)!.folded!;
          expect([shut.over, shut.count]).toEqual([frame.over, frame.keys.length]);
          expect(shut.answers!.length).toBeGreaterThan(1);
          expect(drawing.wires.some((w) => w.to === frame.id)).toBe(true);
          expect(drawing.wires.some((w) => w.from === frame.id)).toBe(true);
        }
      }
    });

    test(`questions cross nothing in rows that come back, ${way}, ${cards}`, () => {
      for (const items of [chained.items, guarded.items, nested.items]) for (const width of [300, 900]) legible(layout(items, way, SHAPES[cards], new Set(), width));
    });

    test(`a chain of else-if on one value is one question, ${way}, ${cards}`, () => {
      const drawing = layout(chained.items, way, SHAPES[cards]);
      legible(drawing);
      expect(drawing.frames.filter((f) => f.ask).map((f) => f.over)).toEqual(["kind"]);
      expect(drawing.labels.map((l) => (l.say === "value" ? l.text : l.say))).toEqual(["a", "b", "else"]);
    });

    test(`steps under one condition hang from one question, ${way}, ${cards}`, () => {
      const drawing = layout(guarded.items, way, SHAPES[cards]);
      legible(drawing);
      expect(drawing.frames.filter((f) => f.ask).map((f) => f.over)).toEqual(["go"]);
      expect(drawing.nodes.filter((n) => n.asked).length).toBe(2);
    });
  }

  test("a group folds into one step, and the wires still reach it", () => {
    const open = layout(fixture.flows[0]!.items);
    for (const frame of open.frames) {
      const drawing = layout(fixture.flows[0]!.items, "down", SHAPES.compact, new Set([frame.id]));
      const closed = drawing.nodes.find((n) => n.step.key === frame.id)!;
      expect(closed.folded?.count, frame.id).toBe(frame.keys.length);
      expect(drawing.nodes.length).toBe(open.nodes.length - frame.keys.length + 1);
      expect(drawing.wires.some((w) => w.to === frame.id), frame.id).toBe(true);
      legible(drawing);
    }
  });
});

describe("steps taken somewhere else", () => {
  test("leaves no wire under a card and grows the frame that held them", () => {
    for (const flow of [fixture.flows[0]!, cycle, nested]) for (const way of WAYS) for (const cards of CARDS) {
      const before = layout(flow.items, way, SHAPES[cards]);
      for (const node of before.nodes) {
        const by: [number, number] = [40, -(before.shape.h + 24)];
        if (!fits(before, node.step.key, by)) continue;
        const after = shift(before, { [node.step.key]: by });
        const landed = after.nodes.find((n) => n.step.key === node.step.key)!;
        for (const f of after.frames) if (f.keys.includes(node.step.key)) expect(f.x <= landed.x && f.y <= landed.y && f.x + f.w >= landed.x + before.shape.w).toBe(true);
        legible(after);
      }
    }
  });

  test("never covers another step", () => {
    const drawing = layout(fixture.flows[0]!.items);
    const [a, b] = drawing.nodes;
    expect(fits(drawing, a!.step.key, [b!.x - a!.x, b!.y - a!.y])).toBe(false);
  });

  test("with nothing moved, is the drawing itself", () => {
    const drawing = layout(cycle.items);
    expect(shift(drawing, {})).toBe(drawing);
  });
});

describe("following a flow", () => {
  const drawing = layout(nested.items);
  // the steps of `nested`, in the order the file says them: start, one, two, three, four, five, six, end
  const keys = steps(nested.items).map((s) => s.key);
  const [start, one, two, three, four, five, six, end] = keys as [string, string, string, string, string, string, string, string];

  test("lights the way to a step and on from it, and not the other sides of its branches", () => {
    const lit = path(drawing.wires, three).steps;
    expect([...lit].sort()).toEqual([start, one, two, three, end].sort());
    expect(path(drawing.wires, six).steps.has(one)).toBe(false);
  });

  test("goes on and back over forks and meetings", () => {
    expect(next(drawing.wires, start)).toEqual([one, six]);
    expect(next(drawing.wires, two)).toEqual([three, four]);
    expect(next(drawing.wires, end, true).sort()).toEqual([three, four, five, six].sort());
    expect(besides(drawing.wires, five)).toContain(two);
  });

  test("gets out of a circle by following the first way", () => {
    const round = layout(cycle.items).wires;
    let at = steps(cycle.items)[0]!.key;
    const walked = [at];
    for (let i = 0; i < 20 && next(round, at)[0]; i++) walked.push((at = next(round, at)[0]!));
    expect(walked).toEqual(steps(cycle.items).map((s) => s.key));
  });

});

describe("a run, read onto the drawing", () => {
  const source = `agent A {\n runner: mock,\n workspace: "."\n}\nagent B {\n runner: mock,\n workspace: "."\n}\ncheck Tests {\n run: "true",\n timeout: 30s,\n cwd: "."\n}\nflow main(text: string, n: number, go: boolean, many: string[]) {\n  let a = use unsafe A(text)\n  if (go) {\n    let b = use unsafe B(text)\n  }\n  let fix = loop with { max_rounds: 3 } {\n    let again = use unsafe A(text)\n    let ok = check Tests\n  }\n  let yes = approve "Ship?" (text)\n  return text\n}\n`;
  const flow = view(source).flows[0]!;
  const order = steps(flow.items);
  const say = (events: object[], from = begin(order)) => events.reduce((live: ReturnType<typeof begin>, e) => read(live, order, JSON.stringify(e)), from);
  const ran = (name: string, ok = true) => [{ type: "step:start", name }, { type: "step:end", name, ok, duration_ms: 10, usage: { costUsd: 0.5 } }];

  test("knows what the flow asks for", () => {
    expect(flow.inputs).toEqual([{ name: "text", kind: "string" }, { name: "n", kind: "number" }, { name: "go", kind: "boolean" }, { name: "many", kind: "list" }]);
  });

  test("tells two steps of one name apart, and counts the turns of a loop", () => {
    const live = say([...ran("A"), ...ran("A"), ...ran("Tests", false), ...ran("A"), ...ran("Tests")]);
    expect([live.steps["A#1"]?.times, live.steps["A#2"]?.times, live.steps["Tests#1"]?.times]).toEqual([1, 2, 2]);
    expect(live.steps["Tests#1"]?.state).toBe("done");
    expect(live.cost).toBe(2.5);
  });

  test("marks what waits, what was skipped and what did not finish", () => {
    const asking = say([...ran("A"), { type: "approval:request", id: 7, message: "Ship?", data: "x" }]);
    expect(asking.asked).toMatchObject({ id: 7, step: "Ship?#1" });
    const good = say([{ type: "run:end", ok: true, result: "done" }], answered(asking, true));
    expect([good.steps["B#1"]?.state, good.steps["Ship?#1"]?.state, good.over?.ok]).toEqual(["skipped", "done", true]);
    const stopped = end(say([{ type: "step:start", name: "A" }]), order, { ok: false, error: "stopped", cost: null, tokens: 0 });
    expect([stopped.steps["A#1"]?.state, stopped.steps["B#1"]]).toEqual(["failed", undefined]);
    expect(worst(["done", undefined, "running"])).toBe("running");
  });

  test("goes by where a step is written, when sam says it", () => {
    const second = order.filter((s) => s.name === "A")[1]!;
    const live = say([{ type: "step:start", name: "A", node: `main:${second.spot}` }]);
    expect(Object.keys(live.steps)).toContain(second.key);
    expect(live.steps["A#1"]).toBeUndefined();
  });

  test("claims nothing about an approval in a rehearsal", () => {
    const rehearsed = say([{ type: "run:end", ok: true }], begin(order, true));
    expect([rehearsed.steps["Ship?#1"], rehearsed.steps["A#1"]?.state]).toEqual([undefined, "skipped"]);
  });

  test("stays running while any of several at once is", () => {
    const live = say([{ type: "step:start", name: "A" }, { type: "step:start", name: "A" }, { type: "step:end", name: "A", ok: true }]);
    expect([live.steps["A#1"]?.state, live.steps["A#1"]?.open]).toEqual(["running", 1]);
  });
});

test("a side that returns does not flow on to what comes after it", () => {
  const step = (name: string, kind = "agent") => ({ type: "step" as const, id: name, key: name, kind: kind as "agent", name, details: [] });
  const items = [step("a"), { type: "branch" as const, id: "b", on: "x", yes: [step("out"), step("return", "end")], no: [] }, step("z")];
  const drawn = layout(items);
  expect(drawn.wires.filter((w) => w.from === "return")).toEqual([]);
  expect(path(drawn.wires, "z").steps.has("return")).toBe(false);
  expect(path(drawn.wires, "z").steps.has("a")).toBe(true);
});
