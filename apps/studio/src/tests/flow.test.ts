import { describe, expect, test } from "bun:test";
import { insert, starter, STARTERS } from "../core/compose";
import { remove } from "../core/edit";
import { dataFor } from "../core/data";
import { after, canConnect, next, rename } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { memoryOf, problems } from "../core/rules";
import type { Flow } from "../core/types";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

const add = (flow: Flow, key: string, after = "start") => insert(flow, key, { x: 0, y: 0 }, { id: after, out: "next" });
const named = (flow: Flow, name: string) => Object.values(flow.steps).find((s) => s.name === name)!;

describe("building a flow", () => {
  test("a new step hangs from the one before, and reads its data", () => {
    const review = add(emptyFlow(), "review");
    expect(next(review.flow, "start", "next")).toBe(review.id);
    expect(dataFor(review.flow, review.id).map((d) => d.ref)).toEqual(["Entrada.texto"]);
  });

  test("two agents of one provider get names of their own", () => {
    const one = add(emptyFlow(), "ai-openai");
    const two = add(one.flow, "ai-openai", one.id);
    expect(two.flow.steps[two.id]!.name).toBe("Agente OpenAI 2");
  });

  test("lines never make a circle", () => {
    const one = add(emptyFlow(), "review");
    expect(canConnect(one.flow, one.id, "start")).toBe(false);
  });

  test("removing a step joins what was around it", () => {
    const one = add(emptyFlow(), "review");
    const two = add(one.flow, "summary", one.id);
    expect(next(remove(two.flow, one.id), "start", "next")).toBe(two.id);
  });

  test("renaming a step keeps what reads it pointing at it", () => {
    const flow = starter("fix");
    const renamed = rename(flow, named(flow, "Revisor").id, "Juez");
    expect(named(renamed, "Corrector").prompt).toContain("{Juez.problemas}");
    expect(named(renamed, "Decidir").cond.ref).toBe("Juez.aprobado");
  });

  test("the ready-made flows are complete", () => {
    for (const { key } of STARTERS) expect(problems(starter(key))).toEqual([]);
  });

  test("a step without instructions is pointed out", () => {
    const one = add(emptyFlow(), "ai-claude");
    expect(problems(one.flow).map((p) => p.short)).toEqual(["Di qué tiene que hacer"]);
  });

  test("notes between turns need files, which only some providers reach", () => {
    const flow = starter("loop");
    expect(memoryOf(flow, named(flow, "Autor").id)).toBe("reads");
    const reviewer = named(flow, "Revisor").id;
    const online = { ...flow, steps: { ...flow.steps, [reviewer]: { ...flow.steps[reviewer]!, provider: "openai" as const } } };
    expect(memoryOf(online, reviewer)).toBeNull();
    expect(memoryOf(online, named(flow, "Autor").id)).toBeNull();
  });
});

describe("what a step reaches", () => {
  test("follows the lines, and changes when they do", () => {
    const one = add(emptyFlow(), "review");
    const two = add(one.flow, "summary", one.id);
    expect([...after(two.flow, "start")].sort()).toEqual([one.id, two.id].sort());
    expect([...after(remove(two.flow, one.id), "start")]).toEqual([two.id]);
    expect([...after(two.flow, two.id)]).toEqual([]);
  });
});
