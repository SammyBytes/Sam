import { describe, expect, test } from "bun:test";
import { insert } from "../core/compose";
import { dataFor } from "../core/data";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { choose, receives, toggle, toggleAll, unchoose } from "../core/receives";
import { SAMPLE, sample } from "../core/samples";
import { field } from "../core/schema";
import type { Flow, Step } from "../core/types";
import { tr } from "../i18n";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

type Item = { ref: string; label: string; chosen: boolean; example: string };

const START = { id: "start", out: "next" };

const after = (id: string, out = "next") => ({ id, out });

function add(flow: Flow, key: string, from = START, more: Partial<Step> = {}) {
  const made = insert(flow, key, { x: Object.keys(flow.steps).length * 200, y: 0 }, from);
  return { flow: patch(made.flow, made.id, { prompt: "", ...more }), id: made.id };
}

/** Start → first → second → reader. */
function chain(firstFields = [field("titulo", "string"), field("aprobado", "boolean")]) {
  const first = add(emptyFlow(), "ai-claude", START, { fields: firstFields });
  const second = add(first.flow, "ai-claude", after(first.id));
  const reader = add(second.flow, "ai-claude", after(second.id));
  return { flow: reader.flow, first: first.id, second: second.id, reader: reader.id };
}

const held = (group: object) => Object.values(group).find(Array.isArray) as Item[];

const items = (flow: Flow, id: string) => receives(flow, id).groups.flatMap(held);

const item = (flow: Flow, id: string, ref: string) => items(flow, id).find((i) => i.ref === ref)!;

const refOf = (flow: Flow, id: string, name: string) => `${flow.steps[id]!.name}.${name}`;

describe("what a step receives", () => {
  test("lists every step leading to it, with its properties and no others", () => {
    const { flow, second, reader } = chain();
    const later = add(flow, "ai-claude", after(reader));
    const aside = add(later.flow, "ai-claude", START);
    const expected = dataFor(aside.flow, reader);
    expect(items(aside.flow, reader).map((i) => i.ref).sort()).toEqual(expected.map((d) => d.ref).sort());
    expect(receives(aside.flow, reader).groups.length).toBe(new Set(expected.map((d) => d.step.id)).size);
    expect(receives(aside.flow, second).groups.length).toBe(2);
  });

  test("each group holds the properties of one step only", () => {
    const { flow, reader } = chain();
    for (const group of receives(flow, reader).groups) {
      expect(new Set(held(group).map((i) => i.ref.split(".")[0])).size).toBe(1);
    }
  });

  test("a reference written by hand counts as chosen, and only that one", () => {
    const { flow, first, reader } = chain();
    const ref = refOf(flow, first, "titulo");
    const written = patch(flow, reader, { prompt: `Lee {${ref}} con calma` });
    expect(items(written, reader).filter((i) => i.chosen).map((i) => i.ref)).toEqual([ref]);
  });

  test("labels a property as a person reads it", () => {
    const { flow, first, reader } = chain();
    const label = tr("field-of", { field: "titulo", step: flow.steps[first]!.name });
    expect(item(flow, reader, refOf(flow, first, "titulo")).label).toBe(label);
  });

  test("labels a check's ok as what it says", () => {
    const check = add(emptyFlow(), "check");
    const next = add(check.flow, "ai-claude", after(check.id));
    const ok = refOf(next.flow, check.id, "ok");
    expect(item(next.flow, next.id, ok).label).toBe(tr("passes", { step: next.flow.steps[check.id]!.name }));
  });
});

describe("choosing a property", () => {
  test("an empty prompt gives exactly the reference", () => {
    expect(choose("", "A.x")).toBe("{A.x}");
  });

  test("a written prompt keeps its text and gets the reference on a new line", () => {
    expect(choose("Haz esto", "A.x")).toBe("Haz esto\n{A.x}");
  });

  test("a reference already there is not added again", () => {
    expect(choose("Lee {A.x} ya", "A.x")).toBe("Lee {A.x} ya");
  });

  test("toggle adds what is missing and removes what is there", () => {
    expect(toggle("", "A.x")).toBe("{A.x}");
    expect(toggle("{A.x}", "A.x")).toBe("");
  });
});

describe("unchoosing a property", () => {
  test("drops the line it leaves blank", () => {
    expect(unchoose("Haz esto\n{A.x}", "A.x")).toBe("Haz esto");
  });

  test("removes every occurrence and leaves other text and references", () => {
    expect(unchoose("{A.x}\nUsa {B.y}\n{A.x}", "A.x")).toBe("Usa {B.y}");
  });

  test("does not leave a doubled or dangling space", () => {
    expect(unchoose("Mira {A.x} ahora", "A.x")).toBe("Mira ahora");
    expect(unchoose("Usa {A.x}", "A.x")).toBe("Usa");
    expect(unchoose("{A.x} primero", "A.x")).toBe("primero");
  });

  test("leaves other lines exactly as they are", () => {
    expect(unchoose("uno  dos\n\n  tres\n{A.x}", "A.x")).toBe("uno  dos\n\n  tres");
  });

  test("after choosing returns the original prompt", () => {
    for (const prompt of ["", "Haz esto", "Haz esto\n", "uno\n\ndos", "con {B.y}"]) {
      expect(unchoose(choose(prompt, "A.x"), "A.x")).toBe(prompt);
    }
  });
});

describe("everything", () => {
  const refs = ["A.x", "A.y"];

  test("adds only the missing references", () => {
    expect(toggleAll("Lee {A.x}", refs)).toBe("Lee {A.x}\n{A.y}");
  });

  test("removes all of them when all are present", () => {
    expect(toggleAll("Lee\n{A.x}\n{A.y}\n{B.z}", refs)).toBe("Lee\n{B.z}");
  });
});

describe("the warning", () => {
  test("shows with sources and nothing chosen", () => {
    const { flow, reader } = chain();
    expect(receives(flow, reader).unused).toBe(true);
  });

  test("adding the first property of the nearest step clears it", () => {
    const { flow, second, reader } = chain();
    const first = receives(flow, reader).first!;
    expect(first.ref).toBe(dataFor(flow, reader).find((d) => d.step.id === second)!.ref);
    const fixed = patch(flow, reader, { prompt: choose("", first.ref) });
    expect(receives(fixed, reader).unused).toBe(false);
  });

  test("with no step leading here there are no groups and no warning", () => {
    const alone = add(emptyFlow(), "ai-claude", after("nothing"));
    const seen = receives(alone.flow, alone.id);
    expect(seen.groups).toEqual([]);
    expect(seen.unused).toBe(false);
  });
});

describe("what it will get", () => {
  const context = { input: SAMPLE, read: "", round: 0, loop: false, writes: false, changes: false };

  const readable = (flow: Flow, id: string) => {
    for (const { example } of items(flow, id)) {
      expect(example.trim()).not.toBe("");
      expect(example).not.toContain("[object");
      expect(example).not.toContain("undefined");
    }
  };

  test("the Start text is the sample request", () => {
    const only = add(emptyFlow(), "ai-claude");
    expect(item(only.flow, only.id, refOf(only.flow, "start", tr("field-text"))).example).toBe(SAMPLE);
  });

  test("an agent with and without fields, a list, a yes/no, a choice, a number and an object", () => {
    const fields = [
      field("tareas", "string", { list: true }),
      field("aprobado", "boolean"),
      field("tipo", "choice", { options: ["uno", "dos"] }),
      field("linea", "number"),
      field("dato", "object", { fields: [field("nombre", "string")] }),
    ];
    const { flow, first, second, reader } = chain(fields);
    readable(flow, reader);
    expect(item(flow, reader, refOf(flow, first, "tareas")).example).toContain("• ");
    expect([tr("yes"), tr("no")]).toContain(item(flow, reader, refOf(flow, first, "aprobado")).example);
    expect(item(flow, reader, refOf(flow, second, "respuesta")).example.trim()).not.toBe("");
  });

  test("a check's ok is a yes or a no", () => {
    const check = add(emptyFlow(), "check");
    const next = add(check.flow, "ai-claude", after(check.id));
    expect([tr("yes"), tr("no")]).toContain(item(next.flow, next.id, refOf(next.flow, check.id, "ok")).example);
  });

  test("an each item is the first of its list, and its results are readable", () => {
    const list = field("tareas", "string", { list: true });
    const source = add(emptyFlow(), "ai-claude", START, { fields: [list] });
    const loop = add(source.flow, "each", after(source.id));
    const inside = add(loop.flow, "ai-claude", after(loop.id, "body"));
    const each = inside.flow.steps[loop.id]!;
    const first = (sample(list, false, context) as string[])[0]!;
    expect(item(inside.flow, inside.id, `${each.name}.${each.item}`).example).toBe(first);
    const end = add(inside.flow, "ai-claude", after(loop.id));
    expect(items(end.flow, end.id).map((i) => i.ref)).toContain(`${each.name}.${tr("field-results")}`);
    readable(end.flow, end.id);
  });

  test("a repeat's result is readable", () => {
    const loop = add(emptyFlow(), "repeat");
    const end = add(loop.flow, "ai-claude", after(loop.id));
    expect(item(end.flow, end.id, refOf(end.flow, loop.id, "resultado")).example.trim()).not.toBe("");
    readable(end.flow, end.id);
  });
});
