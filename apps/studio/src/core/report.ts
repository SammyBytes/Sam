// What a run received and answered, as a file a person can keep. The page stands alone: its own style, no icons,
// and nothing an agent wrote can become markup.

import { blocks, type Block, type Span } from "./markdown";

export type Answer = { label: string; value: string };
export type Part = { name: string; answer: Answer[] };
export type Report = {
  title: string;
  when?: string;
  input?: { label: string; text: string };
  parts: Part[];
  result?: { label: string; text: string };
  error?: string;
};
export type Format = "html" | "md";

/** One answer as plain text: the fields are named only when there is more than one. */
export const textOf = (answer: Answer[]): string =>
  answer.map((a) => (answer.length === 1 ? a.value : `${a.label}: ${a.value}`)).join("\n");

const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const line = (spans: Span[]): string =>
  spans.map((s) => (s.style === "strong" ? `<strong>${escape(s.text)}</strong>` : s.style === "code" ? `<code>${escape(s.text)}</code>` : escape(s.text))).join("");

function block(b: Block): string {
  if (b.kind === "code") return `<pre>${escape(b.text)}</pre>`;
  if ("spans" in b) return b.kind === "heading" ? `<h3>${line(b.spans)}</h3>` : `<p>${line(b.spans)}</p>`;
  const tag = b.ordered ? "ol" : "ul";
  return `<${tag}>${b.items.map((item) => `<li>${line(item)}</li>`).join("")}</${tag}>`;
}

const body = (text: string): string => blocks(text).map(block).join("\n");

const fields = (answer: Answer[]): string =>
  answer.length === 1 ? body(answer[0]!.value) : answer.map((a) => `<h3>${escape(a.label)}</h3>\n${body(a.value)}`).join("\n");

const STYLE = `
:root { color-scheme: light dark; }
body { max-width: 46rem; margin: 0 auto; padding: 2.5rem 1.25rem; font: 16px/1.6 system-ui, sans-serif; overflow-wrap: anywhere; }
h1 { font-size: 1.6rem; margin: 0 0 .25rem; }
h2 { font-size: 1.15rem; margin: 2rem 0 .5rem; padding-top: 1rem; border-top: 1px solid #8885; }
h3 { font-size: 1rem; margin: 1rem 0 .25rem; }
p { white-space: pre-wrap; margin: .5rem 0; }
small { opacity: .7; }
code, pre { font-family: ui-monospace, monospace; font-size: .9em; }
pre { padding: .75rem 1rem; border: 1px solid #8885; border-radius: 8px; white-space: pre-wrap; }
`;

export function toHtml(report: Report, lang: string): string {
  const section = (title: string, inside: string) => `<section>\n<h2>${escape(title)}</h2>\n${inside}\n</section>`;
  return [
    "<!DOCTYPE html>",
    `<html lang="${escape(lang)}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    // a saved page asks nothing of anybody
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`,
    `<title>${escape(report.title)}</title>`,
    `<style>${STYLE}</style>`,
    "</head>",
    "<body>",
    `<h1>${escape(report.title)}</h1>`,
    ...(report.when ? [`<small>${escape(report.when)}</small>`] : []),
    ...(report.input?.text ? [section(report.input.label, `<p>${escape(report.input.text)}</p>`)] : []),
    ...report.parts.map((p) => section(p.name, fields(p.answer))),
    ...(report.result?.text ? [section(report.result.label, body(report.result.text))] : []),
    ...(report.error ? [`<p><strong>${escape(report.error)}</strong></p>`] : []),
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

export function toMarkdown(report: Report): string {
  const section = (title: string, inside: string) => `## ${title}\n\n${inside}`;
  return [
    `# ${report.title}`,
    ...(report.when ? [report.when] : []),
    ...(report.input?.text ? [section(report.input.label, report.input.text)] : []),
    ...report.parts.map((p) => section(p.name, p.answer.length === 1 ? p.answer[0]!.value : p.answer.map((a) => `### ${a.label}\n\n${a.value}`).join("\n\n"))),
    ...(report.result?.text ? [section(report.result.label, report.result.text)] : []),
    ...(report.error ? [`**${report.error}**`] : []),
  ].join("\n\n") + "\n";
}

/** A name every system takes, from what the report is about. */
export function fileName(title: string, format: Format): string {
  const clean = title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/[. ]+$/, "");
  return `${clean || "sam"}.${format}`;
}
