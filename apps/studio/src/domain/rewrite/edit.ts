// The text-edit core of the rewriter: ranges in, text out. Nothing here knows about `.sb`.

/** Replace `source.slice(from, to)` with `text`. Offsets are UTF-16 units, as in a JavaScript string. */
export type Edit = { from: number; to: number; text: string };

/** Why an edit was refused. The message is for the person, in plain words. */
export class RewriteError extends Error {}

/** Applies edits that do not overlap, back to front so earlier offsets stay valid. */
export function applyEdits(source: string, edits: Edit[]): string {
  // Edits at the same place are applied last-listed first, so they end up in the order they were listed.
  const sorted = edits.map((edit, index) => ({ edit, index })).sort((a, b) => b.edit.from - a.edit.from || b.edit.to - a.edit.to || b.index - a.index).map((x) => x.edit);
  let text = source;
  let limit = source.length;
  for (const edit of sorted) {
    if (edit.from < 0 || edit.to < edit.from || edit.to > limit) throw new RewriteError("Two changes touch the same text.");
    text = text.slice(0, edit.from) + edit.text + text.slice(edit.to);
    limit = edit.from;
  }
  return text;
}

/** The edits that undo `edits` once they have been applied to `source`. */
export function invert(source: string, edits: Edit[]): Edit[] {
  const sorted = [...edits].sort((a, b) => a.from - b.from || a.to - b.to);
  let shift = 0;
  return sorted.map((edit) => {
    const from = edit.from + shift;
    shift += edit.text.length - (edit.to - edit.from);
    return { from, to: from + edit.text.length, text: source.slice(edit.from, edit.to) };
  });
}

/** A position as sam reports it: 1-based line and column, in UTF-16 units. */
export type Pos = { line: number; column: number };
export type Span = { start: Pos; end: Pos };

/** Turns sam's line/column positions into offsets of one source text. */
export function offsets(source: string): (pos: Pos) => number {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  return ({ line, column }) => {
    const start = starts[line - 1];
    if (start === undefined) throw new RewriteError("A position is outside the file.");
    return start + column - 1;
  };
}

/** The leading whitespace of the line that holds `offset`. */
export function indentAt(source: string, offset: number): string {
  const start = source.lastIndexOf("\n", offset - 1) + 1;
  return /^[ \t]*/.exec(source.slice(start))![0];
}

/** One level of indentation as the file does it: a tab, or the smallest run of spaces it indents with (2 if it never does). */
export function indentUnit(source: string): string {
  let smallest = 0;
  for (const line of source.split("\n")) {
    const lead = /^( +|\t+)\S/.exec(line);
    if (!lead) continue;
    if (lead[1]!.startsWith("\t")) return "\t";
    if (smallest === 0 || lead[1]!.length < smallest) smallest = lead[1]!.length;
  }
  return " ".repeat(smallest || 2);
}

/** The line ending the file uses. */
export const lineEnding = (source: string): string => (source.includes("\r\n") ? "\r\n" : "\n");

/** A `.sb` string literal for `value`. */
export const stringLiteral = (value: string): string => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
