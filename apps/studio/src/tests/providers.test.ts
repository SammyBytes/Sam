import { describe, expect, test } from "bun:test";
import { generateCode, Parser, tokenize } from "../../../../packages/compiler/src";
import { starter, STARTERS } from "../core/compose";
import { losses, migrate } from "../core/migrate";
import { PROVIDERS } from "../core/providers";
import { toSb } from "../core/sb";
import type { Flow } from "../core/types";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

const agents = (flow: Flow) => Object.values(flow.steps).filter((s) => s.kind === "agent").map((s) => s.id);
/** What the person designed, apart from who does it. */
const logic = (flow: Flow) => ({
  steps: Object.values(flow.steps).map((s) => ({ kind: s.kind, fields: s.fields, op: s.cond.op, prompt: s.prompt.replace(/Agente [\p{L}]+( \d+)?/gu, "A") })),
  links: flow.links,
});

describe("moving to another provider", () => {
  for (const { key } of STARTERS) {
    for (const { id } of PROVIDERS) {
      test(`${key} on ${id}: same logic, valid .sb, and it all comes back`, () => {
        const flow = starter(key);
        const moved = migrate(flow, agents(flow), id);
        expect(logic(moved)).toEqual(logic(flow));
        expect(() => generateCode(new Parser(tokenize(toSb(moved))).parse(), { sourceDir: import.meta.dir })).not.toThrow();
        const back = migrate(moved, agents(moved), "claude");
        for (const agent of agents(flow)) {
          expect(back.steps[agent]!.model).toBe(flow.steps[agent]!.model);
          expect(back.steps[agent]!.writes).toBe(flow.steps[agent]!.writes);
        }
      });
    }
  }

  test("what cannot go is said before moving", () => {
    const flow = starter("loop");
    expect(losses(flow, agents(flow), "openai").map((l) => l.what)).toEqual(["Cambiar archivos", "Leer tu proyecto", "Tope de gasto por llamada", "Notas entre vueltas"]);
    expect(losses(flow, agents(flow), "claude")).toEqual([]);
  });
});
