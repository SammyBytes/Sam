// The little of markdown that agents answer with. It only reads: what is drawn comes from these pieces, so
// nothing an agent writes can reach the page as HTML.
export type Span = { kind: "text" | "code" | "bold" | "italic"; text: string };

export type Block =
  | { kind: "heading"; level: number; spans: Span[] }
  | { kind: "paragraph" | "quote"; spans: Span[] }
  | { kind: "list"; ordered: boolean; items: { depth: number; spans: Span[] }[] }
  | { kind: "code"; text: string }
  | { kind: "table"; head: Span[][]; rows: Span[][][] }
  | { kind: "rule" };

// `_` is left alone: names like `max_rounds` are far more common here than italics written with it
const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g;

export function spans(text: string): Span[] {
  const found: Span[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) found.push({ kind: "text", text: text.slice(at, m.index) });
    found.push(m[1] !== undefined ? { kind: "code", text: m[1] } : m[2] !== undefined ? { kind: "bold", text: m[2] } : { kind: "italic", text: m[3]! });
    at = m.index + m[0].length;
  }
  if (at < text.length) found.push({ kind: "text", text: text.slice(at) });
  return found;
}

const ITEM = /^(\s*)(?:([-*+•])|(\d+)[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const FENCE = /^\s*```/;
const ROW = /^\s*\|.*\|\s*$/;
const DIVIDER = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/;
const cells = (line: string) => line.trim().slice(1, -1).split("|").map((c) => spans(c.trim()));

export function blocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const found: Block[] = [];
  const starts = (i: number) => [ITEM, HEADING, RULE, FENCE].some((p) => p.test(lines[i]!)) || /^\s*>/.test(lines[i]!) || (ROW.test(lines[i]!) && DIVIDER.test(lines[i + 1] ?? ""));
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const heading = HEADING.exec(line);
    if (!line.trim()) i++;
    else if (FENCE.test(line)) {
      const code: string[] = [];
      for (i++; i < lines.length && !FENCE.test(lines[i]!); i++) code.push(lines[i]!);
      i++;
      found.push({ kind: "code", text: code.join("\n") });
    } else if (heading) {
      found.push({ kind: "heading", level: heading[1]!.length, spans: spans(heading[2]!) });
      i++;
    } else if (RULE.test(line)) {
      found.push({ kind: "rule" });
      i++;
    } else if (ROW.test(line) && DIVIDER.test(lines[i + 1] ?? "")) {
      const rows: Span[][][] = [];
      for (i += 2; i < lines.length && ROW.test(lines[i]!); i++) rows.push(cells(lines[i]!));
      found.push({ kind: "table", head: cells(line), rows });
    } else if (ITEM.test(line)) {
      const ordered = ITEM.exec(line)![3] !== undefined;
      const items: { depth: number; spans: Span[] }[] = [];
      for (let m; i < lines.length && (m = ITEM.exec(lines[i]!)); i++) items.push({ depth: Math.min(3, Math.floor(m[1]!.length / 2)), spans: spans(m[4]!) });
      found.push({ kind: "list", ordered, items });
    } else {
      const quote = /^\s*>/.test(line);
      const text: string[] = [line.replace(/^\s*>\s?/, "")];
      for (i++; i < lines.length && lines[i]!.trim() && (quote ? /^\s*>/.test(lines[i]!) : !starts(i)); i++) text.push(lines[i]!.replace(/^\s*>\s?/, ""));
      // agents break lines on purpose: they stay broken
      found.push({ kind: quote ? "quote" : "paragraph", spans: spans(text.join("\n")) });
    }
  }
  return found;
}
