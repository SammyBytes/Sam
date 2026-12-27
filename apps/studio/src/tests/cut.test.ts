// A card says which of the values it receives its clamped summary does not show.
import { afterEach, describe, expect, test } from "bun:test";
import { flush } from "solid-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { insert } from "../core/compose";
import { cutMarker, cutOff, refsIn } from "../core/cut";
import { pretty, says } from "../core/data";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import type { Flow } from "../core/types";
import { tr } from "../i18n";
import { language, setLanguage } from "../menu/i18n";

const ROOT = join(import.meta.dir, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

const before = language();
afterEach(() => setLanguage(before));

/** Start → Pruebas, a check. */
function checked(): Flow {
  const made = insert(emptyFlow(), "check", { x: 200, y: 0 }, { id: "start", out: "next" });
  return patch(made.flow, made.id, { name: "Pruebas" });
}

describe("the values a summary cuts off", () => {
  const refs = ["Uno.a", "Dos.b", "Tres.c"];

  test("are read from the text in order", () => {
    expect(refsIn("Lee {Uno.a} y {Dos.b}, no {esto}")).toEqual(["Uno.a", "Dos.b"]);
  });

  test("are none when every value fits", () => {
    expect(cutOff(refs, [5, 10, 15], 20)).toEqual([]);
  });

  test("are only those below the visible height", () => {
    expect(cutOff(refs, [10, 25, 40], 20)).toEqual(["Dos.b", "Tres.c"]);
  });

  test("are all of them when the missing message replaces the summary", () => {
    expect(cutOff(refs, null, 20)).toEqual(refs);
  });

  test("are named once", () => {
    expect(cutOff(["Uno.a", "Uno.a"], null, 20)).toEqual(["Uno.a"]);
  });
});

describe("the marker on a card", () => {
  const words = { en: "hidden", es: "ocultos" } as const;

  for (const lang of ["en", "es"] as const) {
    test(`gives the count and the hidden names (${lang})`, () => {
      setLanguage(lang);
      flush();
      const marker = cutMarker(checked(), ["Uno.titulo", "Pruebas.ok"])!;
      expect(marker.mark).toBe(tr("cut-mark", { n: 2 }));
      expect(marker.mark).toContain("2");
      expect(marker.mark).toContain(words[lang]);
      expect(marker.title).toContain(pretty("Uno.titulo"));
      expect(marker.title).toContain(says("Pruebas.ok"));
      expect(marker.title).not.toContain("Pruebas.ok");
    });
  }

  test("is absent when nothing is cut", () => {
    expect(cutMarker(checked(), [])).toBeUndefined();
  });

  test("is shown on the card with its title", () => {
    const card = read("features/canvas/Card.tsx");
    expect(card).toContain("useCut(");
    expect(card).toContain("pill--cut");
    expect(card).toMatch(/title=\{[^}]*title/);
  });

  test("is not squeezed out of its row", () => {
    expect(read("styles/canvas.css")).toMatch(/\.pill--cut\s*\{[^}]*flex:\s*none/);
  });

  test("is mentioned in the spec", () => {
    expect(read("../SPEC.md")).toMatch(/summary cuts off/i);
  });
});
