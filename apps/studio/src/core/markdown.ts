// The little Markdown agents answer with, as data. Nothing is run or linked: what is not understood stays as written.

export type Span = { style: "plain" | "strong" | "code"; text: string };
export type Block =
  | { kind: "text" | "heading"; spans: Span[] }
  | { kind: "list"; ordered: boolean; items: Span[][] }
  | { kind: "code"; text: string };

const MARKED = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/;
const FENCE = /^\s*```/;
const HEADING = /^#{1,6}\s+(.*)$/;
const ITEM = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/;

export const spans = (line: string): Span[] =>
  line.split(MARKED).filter(Boolean).map((part): Span =>
    part.length > 4 && part.startsWith("**") && part.endsWith("**") ? { style: "strong", text: part.slice(2, -2) }
    : part.length > 2 && part.startsWith("`") && part.endsWith("`") ? { style: "code", text: part.slice(1, -1) }
    : { style: "plain", text: part });

export function blocks(source: string): Block[] {
  const out: Block[] = [];
  let paragraph: string[] = [];
  const close = () => {
    if (paragraph.length) out.push({ kind: "text", spans: spans(paragraph.join("\n")) });
    paragraph = [];
  };
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const item = ITEM.exec(line);
    const heading = HEADING.exec(line);
    if (FENCE.test(line)) {
      close();
      const end = lines.findIndex((l, at) => at > i && FENCE.test(l));
      const last = end < 0 ? lines.length : end;
      out.push({ kind: "code", text: lines.slice(i + 1, last).join("\n") });
      i = last;
    } else if (heading) {
      close();
      out.push({ kind: "heading", spans: spans(heading[1]!) });
    } else if (item) {
      close();
      const ordered = item[1] !== undefined;
      const list = out.at(-1);
      if (list?.kind === "list" && list.ordered === ordered) list.items.push(spans(item[2]!));
      else out.push({ kind: "list", ordered, items: [spans(item[2]!)] });
    } else if (line.trim()) paragraph.push(line);
    else close();
  }
  close();
  return out;
}
