/** Where the cursor is, read from the text alone. */

import type { Position, Range } from "../protocol";

/** A declaration body that contains `{ ... }`. */
export interface Frame {
  kind: string;
  name?: string;
}

/** A word prefix and the range an editor should replace. */
export interface Word {
  prefix: string;
  start: number;
  range: Range;
}

/** Returns `true` when the cursor is inside a `use Agent<...>` type argument. */
export function isTypeArgument(linePrefix: string): boolean {
  return /\buse\s+(?:unsafe\s+)?[A-Za-z_]\w*\s*<\s*[A-Za-z_]*$/.test(
    linePrefix,
  );
}

/** Reads `name: value` on the cursor line, ignoring lines with a comma after. */
export function valueContext(
  linePrefix: string,
): { property: string; value: string } | undefined {
  const match = /^\s*([A-Za-z_]\w*)\s*:\s*(.*)$/.exec(linePrefix);
  if (!match) return undefined;

  const value = match[2] ?? "";
  if (value.includes(",") && !value.includes("[")) return undefined;

  return { property: match[1] ?? "", value };
}

/** Returns the last identifier before the cursor, or an empty string. */
export function lastIdentifier(text: string): string {
  const match = /([A-Za-z_]\w*)\s*$/.exec(text);
  return match?.[1] ?? "";
}

/** Returns the text from the start of the cursor line through the cursor. */
export function linePrefixAt(text: string, offset: number): string {
  const lineStart = text.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  return text.slice(lineStart, offset);
}

/** Computes the word prefix and replacement range at `offset`. */
export function wordAt(text: string, offset: number): Word {
  let start = offset;
  while (start > 0 && /[A-Za-z0-9_-]/.test(text[start - 1] ?? "")) {
    start -= 1;
  }

  let lineStart = text.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  if (lineStart < 0) lineStart = 0;
  const line = text.slice(0, lineStart).split("\n").length - 1;

  return {
    prefix: text.slice(start, offset),
    start,
    range: {
      start: { line, character: start - lineStart },
      end: { line, character: offset - lineStart },
    },
  };
}

/** Maps a UTF-16 position to a string offset. */
export function offsetAt(text: string, position: Position): number {
  let offset = 0;
  for (let line = 0; line < position.line; line += 1) {
    const next = text.indexOf("\n", offset);
    if (next === -1) return text.length;
    offset = next + 1;
  }
  return Math.min(offset + position.character, text.length);
}

/** Finds the innermost `{ ... }` block that contains `offset`. */
export function frameAt(text: string, offset: number): Frame | undefined {
  const stack: Frame[] = [];
  let index = 0;
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (index < offset) {
    const char = text[index];
    const next = text[index + 1];

    if (inLineComment) {
      if (char === "\n") inLineComment = false;
      index += 1;
      continue;
    }
    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }
    if (inString) {
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === '"') inString = false;
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      inLineComment = true;
      index += 2;
      continue;
    }
    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 2;
      continue;
    }
    if (char === '"') {
      inString = true;
      index += 1;
      continue;
    }
    if (char === "{") {
      stack.push(frameHeader(text, index));
      index += 1;
      continue;
    }
    if (char === "}") {
      stack.pop();
      index += 1;
      continue;
    }
    index += 1;
  }

  return stack[stack.length - 1];
}

/** Reads the declaration keyword that introduced a `{`. */
function frameHeader(text: string, braceIndex: number): Frame {
  const lineStart = text.lastIndexOf("\n", Math.max(0, braceIndex - 1)) + 1;
  const header = text.slice(lineStart, braceIndex).trim();
  const tokens = header.split(/\s+/).filter(Boolean);
  if (tokens[0] === "private") tokens.shift();
  const kind = tokens[0] ?? "";
  return { kind, name: tokens[1] };
}
