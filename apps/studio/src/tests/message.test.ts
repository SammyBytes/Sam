import { describe, expect, test } from "bun:test";
import { apply } from "../core/sbview/edit";
import { callAt, messageAt, read, write, type Block } from "../core/sbview/message";
import tree from "./fixtures/message.ast.json";

const source = await Bun.file(new URL("./fixtures/message.sb", import.meta.url)).text();
const program = tree as unknown as { type: string; [key: string]: any };
const WHOLE = "21:10", TEMPLATE = "17:11", TEXT = "16:13";

describe("the message of a step", () => {
  test("a value passed alone is one block, and is written back as it was", () => {
    const found = messageAt(program, WHOLE)!;
    expect(found.blocks).toEqual([{ from: "evento", fields: null }]);
    expect(write(found.blocks)).toBe("evento");
  });
  test("offers what is set before the call, with private fields marked and results inside `value`", () => {
    const found = messageAt(program, WHOLE)!;
    expect(found.sources.map((s) => s.from)).toEqual(["aviso", "evento", "raw.value", "r"]);
    expect(found.sources[1]!.fields.map((f) => [f.name, f.private])).toEqual([["linea", false], ["hora", false], ["contacto", true]]);
  });
  test("reads labelled lines as chosen fields, and writes the same file back", () => {
    const found = messageAt(program, TEMPLATE)!;
    expect(found.blocks[1]).toEqual({ from: "evento", fields: ["linea", "hora"] });
    expect(apply(source, program, { [`use:${TEMPLATE}|input`]: JSON.stringify(found.blocks) })).toBe(source);
  });
  test("changes only the argument of that call", () => {
    const blocks: Block[] = [{ text: "Mira:\n" }, { from: "evento", fields: ["hora"] }];
    const after = apply(source, program, { [`use:${WHOLE}|input`]: JSON.stringify(blocks) });
    expect(after).toBe(source.replace("return use unsafe A(evento)", "return use unsafe A(`Mira:\nhora: ${evento.hora}`)"));
    expect(apply(source, program, { [`use:${TEXT}|input`]: JSON.stringify([{ text: 'di "hola"' }]) })).toContain('A<Evento>(`di "hola"`)');
  });
  test("what a person types stays text", () => {
    expect(write([{ text: "a ` b ${c} \\" }])).toBe("`a \\` b \\${c} \\\\`");
  });
  test("an argument it cannot say is left alone", () => {
    expect(read({ type: "CallExpression" }, [])).toBeNull();
    expect(callAt(program, "1:1")).toBeUndefined();
  });
});

describe("what changed, in words", () => {
  test("names the step and shows the message as a person reads it", async () => {
    const { describe: said } = await import("../core/sbview/describe");
    const [one] = said(program, { [`use:${WHOLE}|input`]: JSON.stringify([{ text: "Mira:\n" }, { from: "evento", fields: ["hora"] }]) });
    expect(one).toEqual({ who: "A", what: "input", before: "‹evento›", after: "Mira:\nhora: ‹hora›" });
  });
});

describe("the message as one text", () => {
  test("goes to text and back without changing what the file says", async () => {
    const { fromText, toText } = await import("../core/sbview/message");
    for (const spot of [WHOLE, TEMPLATE, TEXT]) {
      const found = messageAt(program, spot)!;
      expect(write(fromText(toText(found.blocks), found.sources))).toBe(write(found.blocks));
    }
  });
  test("a value put between words is written as that field", async () => {
    const { fromText, mark } = await import("../core/sbview/message");
    const { sources } = messageAt(program, WHOLE)!;
    expect(write(fromText(`Falló a las ${mark("evento.hora")}.`, sources))).toBe("`Falló a las ${evento.hora}.`");
  });
});

describe("the answer of an agent, in its schema", async () => {
  const { readers, rewrite, said, shapeOf } = await import("../core/sbview/shape");
  const { field } = await import("../core/schema");
  const fields = () => shapeOf(program, "Evento")!;
  test("reads the fields, and what the file uses of them", () => {
    expect(fields().map((f) => [f.name, f.type, Boolean(f.private)])).toEqual([["linea", "string", false], ["hora", "string", false], ["contacto", "string", true]]);
    expect(Object.keys(readers(program, "Evento")).sort()).toEqual(["hora", "linea"]);
  });
  test("leaves the file alone when nothing changed", () => {
    expect(apply(source, program, { "schema:Evento|answers": said(fields()) })).toBe(source);
  });
  test("writes a new field and keeps the others as they were", () => {
    const after = apply(source, program, { "schema:Evento|answers": JSON.stringify([...fields(), field("Nivel de daño", "choice", { options: ["leve", "grave"] })]) });
    expect(after).toContain('  contacto: string sensitive,\n  Nivel_de_dano: "leve" | "grave"\n}');
    expect(after.split("\n").length).toBe(source.split("\n").length + 1);
    expect(rewrite(source, program, "NoSuch", [], () => 0)).toBeNull();
  });
});

describe("what an agent may do, in its declaration", async () => {
  const { rightsOf } = await import("../core/sbview/rights");
  const name = (program.body as any[]).find((d) => d.type === "AgentDeclaration").name as string;
  test("reads the switches and leaves the file alone when nothing changed", () => {
    const was = rightsOf(program, name)!;
    expect(was).toEqual({ writes: "", commands: false, web: false });
    expect(apply(source, program, { [`agent:${name}|rights`]: JSON.stringify(was) })).toBe(source);
  });
  test("writing adds a copy to work in, the mode and the permissions", () => {
    const after = apply(source, program, { [`agent:${name}|rights`]: JSON.stringify({ writes: "**", commands: true, web: false }) });
    expect(after).toContain("vcs Worktree {\n  provider: git,\n  mode: worktree\n}");
    expect(after).toContain("capabilities: [Worktree]");
    expect(after).toContain('permissions { allow_writes: true, allow_paths: "**", allow_commands: true }');
  });
  test("commands never go without writing", () => {
    const after = apply(source, program, { [`agent:${name}|rights`]: JSON.stringify({ writes: "", commands: true, web: true }) });
    expect(after).toContain("permissions { allow_web: true }");
    expect(after).not.toContain("allow_commands");
  });
});
