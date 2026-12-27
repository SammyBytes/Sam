// Private answer fields: written as `sensitive`. There is no DOM here, so the components are read as text.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { insert } from "../core/compose";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import { anyPrivate, copyField, type Field, field, type FieldType, schemaBlocks } from "../core/schema";

const ROOT = join(import.meta.dir, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

const locked = (name: string, type: FieldType, more: Partial<Field> = {}) => field(name, type, { private: true, ...more });
const written = (...fields: Field[]) => schemaBlocks("Answer", fields).join("\n");

const flowWith = (fields: Field[]) => {
  const made = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
  return patch(made.flow, made.id, { prompt: "Haz: {Entrada.texto}", fields });
};

/** Every shape a field can take that cannot be private. */
const INELIGIBLE: [string, FieldType, Partial<Field>][] = [
  ["number", "number", {}],
  ["yes/no", "boolean", {}],
  ["choice with options", "choice", { options: ["a", "b"] }],
  ["choice without options", "choice", {}],
  ["object", "object", { fields: [field("inside", "string")] }],
  ["empty object", "object", {}],
  ["list of numbers", "number", { list: true }],
];

describe("a private field in the .sb", () => {
  test("a text and a list of texts are written as sensitive", () => {
    const out = written(locked("secret", "string"), locked("phones", "string", { list: true }));
    expect(out).toContain("  secret: string sensitive,\n");
    expect(out).toContain("  phones: string[] sensitive\n");
    expect(toSb(flowWith([locked("secret", "string")]))).toContain("secret: string sensitive");
  });

  test("a text inside an object field is sensitive in the nested schema", () => {
    const out = written(field("person", "object", { fields: [locked("secret", "string")] }));
    expect(out).toBe(["schema AnswerPerson {", "  secret: string sensitive", "}", "", "schema Answer {", "  person: AnswerPerson", "}", ""].join("\n"));
  });

  test("unmarked fields, with or without the flag, are written as before", () => {
    const fields = [field("title", "string"), field("tags", "string", { list: true, private: false }), field("total", "number")];
    expect(written(...fields)).toBe(["schema Answer {", "  title: string,", "  tags: string[],", "  total: number", "}", ""].join("\n"));
    expect(toSb(flowWith(fields))).not.toContain("sensitive");
  });

  test.each(INELIGIBLE)("%s is never sensitive, even with the flag", (_, type, more) => {
    const flagged = written(locked("value", type, more));
    expect(flagged).not.toContain("sensitive");
    expect(flagged).toBe(written(field("value", type, more)));
  });

  test.each(INELIGIBLE)("a locked text changed to %s leaves no sensitive", (_, type, more) => {
    const text = locked("value", "string");
    expect(toSb(flowWith([text]))).toContain("sensitive");
    expect(toSb(flowWith([{ ...text, ...more, type }]))).not.toContain("sensitive");
  });

  test("the code preview's schema marks the locked field", () => {
    const out = schemaBlocks("ReviewAnswer", [locked("secret", "string")]).join("\n");
    expect(out).toContain("schema ReviewAnswer {\n  secret: string sensitive\n}");
  });
});

describe("copying a field", () => {
  test("keeps the private flag, nested fields too", () => {
    const copy = copyField(field("person", "object", { fields: [locked("secret", "string")] }));
    expect(copy.fields[0]!.private).toBe(true);
    expect(copyField(locked("secret", "string")).private).toBe(true);
  });

  test("adds no key to an unmarked field", () => {
    expect("private" in copyField(field("title", "string"))).toBe(false);
  });
});

describe("whether anything is private", () => {
  test("finds locked fields, nested ones too", () => {
    expect(anyPrivate([locked("secret", "string")])).toBe(true);
    expect(anyPrivate([field("person", "object", { fields: [locked("secret", "string", { list: true })] })])).toBe(true);
  });

  test("ignores unmarked fields and flags on types that cannot be private", () => {
    expect(anyPrivate([field("title", "string")])).toBe(false);
    expect(anyPrivate(INELIGIBLE.map(([, type, more]) => locked("value", type, more)))).toBe(false);
  });
});

/** The source of the lock button, from its opening tag to its closing one. */
const lock = () => read("features/schema/Shape.tsx").split("<button").find((part) => part.includes("fieldrow__lock"))?.split("</button>")[0] ?? "";

describe("the lock in the answer tab", () => {
  test("is a real button that says whether it is pressed and toggles the flag", () => {
    expect(lock()).toContain('type="button"');
    expect(lock()).toMatch(/aria-pressed=\{f\(\)\.private \? "true" : "false"\}/);
    expect(lock()).toMatch(/set\(\{\s*private:\s*!f\(\)\.private\s*\}\)/);
    expect(lock()).toContain('tr("private-title", { name: f().name })');
    expect(lock()).toContain('tr("private")');
  });

  test("is offered only on texts and lists of texts, and other rows say why", () => {
    expect(read("features/schema/Shape.tsx")).toContain("canLock(f())");
    expect(read("features/schema/Shape.tsx")).toContain('tr("private-only-text")');
  });

  test("lives only in the answer tab, next to its code preview", () => {
    const users = [...new Bun.Glob("features/**/*.tsx").scanSync(ROOT)].map((file) => file.replaceAll("\\", "/")).filter((file) => /import \{[^}]*\bShape\b[^}]*\} from/.test(read(file)));
    expect(users).toEqual(["features/inspector/agent/AnswerSection.tsx"]);
    expect(read(users[0]!)).toContain("<ShapeCode");
  });

  test("explains placeholders, and the limits once something is locked", () => {
    const section = read("features/inspector/agent/AnswerSection.tsx");
    expect(section).toContain('tr("private-why")');
    expect(section).toContain('tr("private-limits")');
    expect(section).toContain("anyPrivate(step().fields)");
  });

  test("is styled as a chip", () => {
    expect(read("styles/inspector.css")).toContain(".bench .fieldrow__lock");
  });
});

const message = (file: string, key: string) => read(file).match(new RegExp(`^${key} = (.+)$`, "m"))?.[1] ?? "";

describe("what the screen says about private fields", () => {
  test.each(["private", "private-title", "private-why", "private-only-text", "private-limits"])("%s is in both languages", (key) => {
    expect(message("i18n/en.ftl", key)).not.toBe("");
    expect(message("i18n/es.ftl", key)).not.toBe("");
  });

  test("placeholders for later models, and the limits of tools, files and written files", () => {
    expect(message("i18n/en.ftl", "private-why")).toMatch(/placeholder/i);
    expect(message("i18n/es.ftl", "private-why")).toMatch(/marcador/i);
    for (const word of [/tools/i, /file access/i, /writes/i]) expect(message("i18n/en.ftl", "private-limits")).toMatch(word);
    for (const word of [/herramientas/i, /acceso a archivos/i, /escriba/i]) expect(message("i18n/es.ftl", "private-limits")).toMatch(word);
  });
});
