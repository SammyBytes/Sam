// Which lines belong to the same statement, without a parser. A block body splits from its header;
// a call, list or object literal spread over lines does not.

/** Quoted text and comments carry no brackets. */
const bare = (line: string) =>
  line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, "_").replace(/\/\*.*?\*\//g, "").replace(/\/\/.*$/, "").trim();

/** A brace that opens a body: after `)`, `=>`, a keyword or a declaration head. */
const BLOCK = /(\)\s*(:\s*[^={}]+)?|=>|\b(else|try|finally|do)\b|^(export\s+)?(default\s+)?(async\s+)?(class|interface|namespace)\b[^=]*)\s*$/;

const CONTINUES = /(&&|\|\||\?\?|[=+\-*/,?:(<[]|=>)$/;
const CONTINUED = /^(\.|\?|:|&&|\|\||\?\?|\+|\)|\])/;

/** Line number to the line its statement starts on. */
export function statements(source: string): Map<number, number> {
  const starts = new Map<number, number>();
  // open brackets since the last block brace
  let open: string[] = [];
  const outer: string[][] = [];
  let start: number | undefined;
  let previous = "";
  source.split("\n").forEach((raw, index) => {
    const line = bare(raw);
    const number = index + 1;
    if (!line) return;
    const joins = start !== undefined && (open.length > 0 || CONTINUES.test(previous) || CONTINUED.test(line));
    if (!joins) start = number;
    starts.set(number, start!);
    for (let i = 0; i < line.length; i++) {
      const char = line[i]!;
      if (char === "{" && BLOCK.test(line.slice(0, i))) {
        outer.push(open);
        open = [];
        start = undefined;
      } else if (char === "(" || char === "[" || char === "{") open.push(char);
      else if (char === ")" || char === "]") open.pop();
      else if (char === "}") {
        if (open.at(-1) === "{") open.pop();
        else {
          open = outer.pop() ?? [];
          start = open.length ? starts.get(number) : undefined;
        }
      }
    }
    if (/[;}]$/.test(line) && !open.length) start = undefined;
    previous = line;
  });
  return starts;
}

const DECLARATION = /^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let)\s+(\w+)/;

/** Exported declarations that hold any of these lines: what a change touched, by name. */
export function declarationsAt(source: string, lines: number[]): string[] {
  const all = source.split("\n");
  const names = lines.flatMap((line) => {
    for (let i = line - 1; i >= 0; i--) {
      // any other top-level declaration ends the search: the line is not inside an exported one
      if (/^(export\s|async\s|function\s|class\s|const\s|let\s)/.test(all[i]!)) return all[i]!.match(DECLARATION)?.[1] ?? [];
    }
    return [];
  });
  return [...new Set(names)];
}
