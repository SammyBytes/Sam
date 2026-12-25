// What Studio warns about before running, and that its fixes leave a flow `sam` accepts.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { advice } from "../core/advice";
import { insert } from "../core/compose";
import { dataFor } from "../core/data";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { problems } from "../core/rules";
import { toSb } from "../core/sb";
import { type Flow } from "../core/types";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

const CLI = join(import.meta.dir, "../../../../packages/cli/src/cli.ts");
const dir = mkdtempSync(join(tmpdir(), "sam-studio-advice-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const accepted = async (flow: Flow) => {
  const file = join(dir, "main.sb");
  writeFileSync(file, toSb(flow));
  const child = Bun.spawn(["bun", CLI, "check", file], { cwd: dir, stdout: "pipe", stderr: "pipe" });
  return (await child.exited) === 0;
};

/** plan → fix → for each task: ask → end with what the loop gives. */
function review() {
  const plan = insert(emptyFlow(), "plan", { x: 200, y: 0 }, { id: "start", out: "next" });
  const fix = insert(plan.flow, "summary", { x: 400, y: 0 }, { id: plan.id, out: "next" });
  const empty = insert(fix.flow, "each", { x: 600, y: 0 }, { id: fix.id, out: "next" });
  // a new "for each" comes with an agent inside: the person took it out
  const doer = empty.flow.links.find((l) => l.from === empty.id && l.out === "body")!.to;
  const bare: Flow = { ...empty.flow, steps: Object.fromEntries(Object.entries(empty.flow.steps).filter(([key]) => key !== doer)), links: empty.flow.links.filter((l) => l.to !== doer) };
  const ask = insert(bare, "approve", { x: 800, y: 0 }, { id: empty.id, out: "body" }, { prompt: "¿Apruebo?" });
  const end = insert(ask.flow, "end", { x: 1000, y: 0 }, { id: empty.id, out: "next" });
  const results = dataFor(end.flow, end.id).find((d) => d.step.id === empty.id)!.ref;
  const answer = dataFor(end.flow, end.id).find((d) => d.step.id === fix.id)!.ref;
  return { flow: patch(patch(end.flow, end.id, { result: results }), ask.id, { result: answer }), ask: ask.id, loop: empty.id, end: end.id, answer, item: ask.flow.steps[ask.id]!.result };
}

describe("a question that would repeat itself", () => {
  test("a new one inside a loop shows each item", () => {
    const { item, flow, loop } = review();

    expect(item).toBe(`${flow.steps[loop]!.name}.${flow.steps[loop]!.item}`);
  });

  test("is told, with both ways out", () => {
    const { flow, ask, loop } = review();

    const [said, ...rest] = advice(flow);
    expect(rest).toEqual([]);
    expect(said).toMatchObject({ id: ask });
    expect(said!.fixes.map((f) => f.label)).toEqual(["Preguntar una sola vez", `Enseñar cada ${flow.steps[loop]!.item}`]);
  });

  test("asking once removes the loop and hands over what was asked about", async () => {
    const { flow, loop, end, answer } = review();

    const mended = advice(flow)[0]!.fixes[0]!.apply(flow);

    expect(mended.steps[loop]).toBeUndefined();
    expect(mended.steps[end]!.result).toBe(answer);
    expect(advice(mended)).toEqual([]);
    expect(problems(mended)).toEqual([]);
    expect(await accepted(mended)).toBe(true);
  }, 30_000);

  test("showing each item keeps the loop, and only says it gives back the same", async () => {
    const { flow, loop } = review();

    const mended = advice(flow)[0]!.fixes[1]!.apply(flow);

    expect(advice(mended).map((a) => a.id)).toEqual([loop]);
    expect(await accepted(mended)).toBe(true);
  }, 30_000);
});
