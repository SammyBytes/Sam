import type { Token } from "@sam-lang/compiler";

/** A comment or `@ignore(...)` directive recovered from the source. */
export interface Trivia {
  kind: "comment" | "directive";
  text: string;
  line: number;
  column: number;
  /** `true` when nothing but whitespace precedes it on its line. */
  standalone: boolean;
}

/** Offsets of every line start, used to map 1-based positions to slices. */
export function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index++) {
    if (source[index] === "\n") starts.push(index + 1);
  }
  return starts;
}

/** Returns the raw source text of a token, preserving escapes. */
export function rawToken(
  source: string,
  starts: readonly number[],
  token: Token,
): string {
  const start = (starts[token.line - 1] ?? 0) + token.column - 1;

  switch (token.type) {
    case "STRING":
      return rawString(source, start);
    case "TEMPLATE_HEAD":
      return sliceUntil(source, start + 1, "${", true);
    case "TEMPLATE_MIDDLE":
      return sliceUntil(source, start, "${", true);
    case "TEMPLATE_TAIL":
      return sliceUntil(source, start, "`", true);
    default:
      return source.slice(start, start + token.value.length);
  }
}

/** Finds line comments and `@ignore(...)` directives outside strings. */
export function scanTrivia(source: string): Trivia[] {
  const trivia: Trivia[] = [];
  let line = 1;
  let lineStart = 0;

  type Mode =
    | { kind: "code"; braces: number }
    | { kind: "string"; quote: '"' | "'" }
    | { kind: "template" };
  const modes: Mode[] = [{ kind: "code", braces: 0 }];
  let escaped = false;

  const push = (kind: Trivia["kind"], start: number, stop: number): void => {
    trivia.push({
      kind,
      text: source.slice(start, stop).trimEnd(),
      line,
      column: start - lineStart + 1,
      standalone: source.slice(lineStart, start).trim().length === 0,
    });
  };

  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    const mode = modes[modes.length - 1]!;

    if (mode.kind === "string") {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === mode.quote) {
        modes.pop();
      } else if (char === "\n") {
        modes.pop();
        line += 1;
        lineStart = index + 1;
      }
      continue;
    }

    if (mode.kind === "template") {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "`") {
        modes.pop();
      } else if (char === "$" && source[index + 1] === "{") {
        modes.push({ kind: "code", braces: 0 });
        index += 1;
      } else if (char === "\n") {
        line += 1;
        lineStart = index + 1;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      modes.push({ kind: "string", quote: char });
      continue;
    }

    if (char === "`") {
      modes.push({ kind: "template" });
      continue;
    }

    if (char === "/" && source[index + 1] === "/") {
      const end = source.indexOf("\n", index);
      const stop = end === -1 ? source.length : end;
      push("comment", index, stop);
      index = stop - 1;
      continue;
    }

    if (source.startsWith("@ignore(", index)) {
      const close = source.indexOf(")", index);
      const newline = source.indexOf("\n", index);
      if (close !== -1 && (newline === -1 || close < newline)) {
        push("directive", index, close + 1);
        index = close;
        continue;
      }
    }

    if (char === "{") {
      mode.braces += 1;
    } else if (char === "}") {
      if (mode.braces > 0) mode.braces -= 1;
      else if (modes.length > 1) modes.pop();
    } else if (char === "\n") {
      line += 1;
      lineStart = index + 1;
    }
  }

  return trivia;
}

function rawString(source: string, start: number): string {
  const quote = source[start];
  let escaped = false;

  for (let index = start + 1; index < source.length; index++) {
    const char = source[index]!;
    if (escaped) {
      escaped = false;
    } else if (char === "\\") {
      escaped = true;
    } else if (char === quote) {
      return source.slice(start, index + 1);
    }
  }

  return source.slice(start);
}

/** Slices from `start` up to the first unescaped `terminator`. */
function sliceUntil(
  source: string,
  start: number,
  terminator: string,
  escaped: boolean,
): string {
  let index = start;

  while (index < source.length) {
    if (escaped && source[index] === "\\") {
      index += 2;
      continue;
    }
    if (source.startsWith(terminator, index)) break;
    index += 1;
  }

  return source.slice(start, index);
}
