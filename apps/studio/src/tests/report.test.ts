// What a person keeps of a run: a page that stands alone, and no promise of files that will not be there.
import { describe, expect, test } from "bun:test";
import { advice, asksForFile, textAsksForFile } from "../core/advice";
import { fileName, type Report, textOf, toHtml, toMarkdown } from "../core/report";
import { toSb } from "../core/sb";
import { tr } from "../i18n";
import { emptyFlow } from "../core/presets";
import { patch } from "../core/graph";

const report: Report = {
  title: "Resumen <b>",
  input: { label: "Lo que pediste", text: "<script>alert(1)</script>" },
  parts: [{ name: "Redactor", answer: [{ label: "respuesta", value: "## Puntos\n- **uno** <img src=x>\n\n```html\n<svg></svg>\n```" }] }],
  result: { label: "El flujo entrega", text: "listo" },
};

describe("a saved page", () => {
  const page = toHtml(report, "es");

  test("stands alone and draws no icons", () => {
    expect(page.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(page).toContain('<meta charset="utf-8">');
    expect(page).toContain("<style>");
    expect(page).not.toMatch(/<svg|<img|<link|<script/);
  });

  test("keeps the shape of the answer, and what was written stays text", () => {
    expect(page).toContain("<h3>Puntos</h3>");
    expect(page).toContain("<li><strong>uno</strong> &lt;img src=x&gt;</li>");
    expect(page).toContain("<pre>&lt;svg&gt;&lt;/svg&gt;</pre>");
    expect(page).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(page).toContain("<title>Resumen &lt;b&gt;</title>");
  });

  test("the same in Markdown, as the agents wrote it", () => {
    const text = toMarkdown(report);
    expect(text).toContain("## Redactor\n\n## Puntos");
    expect(text).toContain("## El flujo entrega\n\nlisto");
  });

  test("fields are named when there is more than one", () => {
    expect(textOf([{ label: "a", value: "1" }])).toBe("1");
    expect(textOf([{ label: "a", value: "1" }, { label: "b", value: "2" }])).toBe("a: 1\nb: 2");
  });

  test("its name is one every system takes", () => {
    expect(fileName('a/b: "c"?.', "html")).toBe("a b c.html");
    expect(fileName("...", "md")).toBe("sam.md");
  });
});

describe("an agent asked for a file it cannot make", () => {
  const asked = (prompt: string, writes = "") => {
    const flow = emptyFlow();
    const step = { ...flow.steps.start!, id: "a", kind: "agent" as const, name: "Redactor", provider: "claude" as const, model: "sonnet", prompt, writes, fields: [] };
    return { flow: { ...flow, steps: { ...flow.steps, a: step } }, step };
  };

  test.each(["Guarda cada respuesta en HTML, en un archivo", "crea informe.md con el resumen", "Save it to report.html", "genera un fichero con los datos"])("%s", (prompt) => {
    expect(asksForFile(asked(prompt).step)).toBe(true);
  });

  test.each(["Resume el archivo que te paso", "Escribe un correo amable", "Explica qué hace main.ts"])("not for: %s", (prompt) => {
    expect(asksForFile(asked(prompt).step)).toBe(false);
  });

  test("is told before running, with a way out", () => {
    const { flow } = asked("Guarda el resultado en informe.html");
    const [first] = advice(flow);
    expect(first!.text).toBe(tr("advice-no-file", { name: "Redactor" }));
    expect(advice(first!.fixes[0]!.apply(flow))).toEqual([]);
    expect(asksForFile(patch(flow, "a", { writes: "**" }).steps.a!)).toBe(false);
  });

  test("also when the order is in the text of the run", () => {
    expect(textAsksForFile(asked("Resume").flow, "Guarda todo en un archivo HTML")).toBe(true);
    expect(textAsksForFile(asked("Resume", "**").flow, "Guarda todo en un archivo HTML")).toBe(false);
  });

  test("and the agent itself is told not to say it saved one", () => {
    expect(toSb(asked("Resume esto").flow)).toContain(tr("no-files"));
    expect(toSb(asked("Resume esto", "**").flow)).not.toContain(tr("no-files"));
  });
});
