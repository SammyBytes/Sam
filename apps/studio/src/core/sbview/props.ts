// Replacing or removing one `key: value` of a declaration without touching the rest of the file.

export type At = (p: { line: number; column: number }) => number;
export type Cut = { from: number; to: number; text: string };

/** The cut that gives a property its new text; an empty text removes it, with its comma and its line if alone. */
export function put(source: string, span: { start: { line: number; column: number }; end: { line: number; column: number } }, text: string, at: At): Cut {
  let from = at(span.start), to = at(span.end);
  if (!text) {
    to += /^[ \t]*,?/.exec(source.slice(to))![0].length;
    const line = source.lastIndexOf("\n", from);
    // what shares its line with something else takes only itself
    if (line >= 0 && !source.slice(line + 1, from).trim() && /^[ \t\r]*(\/\/[^\n]*)?(\n|$)/.test(source.slice(to))) from = line;
    else to += /^[ \t]*/.exec(source.slice(to))![0].length;
  }
  return { from, to, text };
}
