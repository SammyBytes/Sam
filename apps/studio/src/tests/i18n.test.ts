// The editor says everything in both languages, and nothing is written straight into the code.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const ids = (file: string) => [...read(file).matchAll(/^([\w.-]+) =/gm)].map((m) => m[1]!).sort();
const code = [...new Bun.Glob("{core,state,actions,features,ui}/**/*.{ts,tsx}").scanSync(ROOT), "app.tsx", "main.tsx"];
/** A file without its comments. */
const bare = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("both languages hold the same messages, each once", () => {
  expect(ids("i18n/en.ftl")).toEqual(ids("i18n/es.ftl"));
  expect(new Set(ids("i18n/en.ftl")).size).toBe(ids("i18n/en.ftl").length);
});

test("every message asked for exists", () => {
  const known = new Set(ids("i18n/en.ftl"));
  const asked = code.flatMap((f) => [...bare(f).matchAll(/\btr\("([\w.-]+)"/g)].map((m) => `${f}: ${m[1]}`));
  expect(asked.filter((a) => !known.has(a.split(": ")[1]!))).toEqual([]);
});

test("no Spanish is written straight into the code", () => {
  // what these match or match against is what people type, in either language
  const allowed = /ROLES|corrig|arregl|haz esto|"Propio"|Tu servidor|\[íi\]|\[aá\]|l\[ií\]nea|d\[ií\]a/;
  const loose = code.flatMap((f) => bare(f).split("\n").filter((l) => /["'`>][^"'`<>\n]*[áéíóúñ¿¡][^"'`<>\n]*["'`<]/i.test(l) && !allowed.test(l)).map((l) => `${f}: ${l.trim().slice(0, 140)}`));
  expect(loose).toEqual([]);
});
