// A light reading of a `.sb` file: where its `provider`, `agent` and `schema` blocks are. Not a parser: sam owns that.

export type Block = { kind: "provider" | "agent" | "schema"; name: string; startLine: number; endLine: number; body: string };

/** The source without `//` comments (a `//` inside a string, like a URL, stays). Lines keep their numbers. */
export function withoutComments(source: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quote) {
      out += c;
      if (c === "\\") out += source[++i] ?? "";
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "`") {
      quote = c;
      out += c;
    } else if (c === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      out += "\n";
    } else {
      out += c;
    }
  }
  return out;
}

/** The top-level blocks, in file order. `body` is what is between the braces, without comments. */
export function blocks(source: string): Block[] {
  const text = withoutComments(source);
  const lineAt = (index: number) => text.slice(0, index).split("\n").length;
  const found: Block[] = [];
  for (const head of text.matchAll(/\b(provider|agent|schema)\s+([A-Za-z_]\w*)\s*\{/g)) {
    let depth = 1;
    let i = head.index + head[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") depth--;
      i++;
    }
    found.push({ kind: head[1] as Block["kind"], name: head[2]!, startLine: lineAt(head.index), endLine: lineAt(i - 1), body: text.slice(start, i - 1) });
  }
  return found;
}
