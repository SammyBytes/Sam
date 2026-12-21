// Change the properties of a declaration (`agent`, `provider`) by editing only their text.

import { type Edit, type Span, RewriteError, indentAt, indentUnit, lineEnding, offsets } from "./edit";

type Property = { name: string; span: Span };
/** The part of sam's AST this needs: a declaration with named properties. */
export type Block = { type: string; name: string; properties: Property[]; span: Span; nameSpan: Span };

/** Finds a declaration by kind (`agent`, `provider`) and name. */
export function findBlock(ast: { body: Block[] }, kind: "agent" | "provider", name: string): Block {
  const type = kind === "agent" ? "AgentDeclaration" : "ProviderDeclaration";
  const found = ast.body.find((node) => node.type === type && node.name === name);
  if (!found) throw new RewriteError(`There is no ${kind} called ${name}.`);
  return found;
}

/** A provider's key may only be read from the environment, never written into the file. */
function checkValue(name: string, value: string): void {
  if (name === "api_key" && !/^env\("[A-Za-z_][A-Za-z0-9_]*"\)$/.test(value)) {
    throw new RewriteError('An api_key is read from the environment, as env("NAME"). It is never written in the file.');
  }
  if (/[\r\n]/.test(value) && !value.startsWith("`")) throw new RewriteError("A value is on one line.");
}

const property = (block: Block, name: string): Property => {
  const found = block.properties.find((p) => p.name === name);
  if (!found) throw new RewriteError(`${block.name} has no ${name}.`);
  return found;
};

/** Where the value of a property is in the text (after the colon and its spaces, up to the end of the property). */
export function valueRange(source: string, block: Block, name: string): { from: number; to: number } {
  const at = offsets(source);
  const span = property(block, name).span;
  const [from, to] = [at(span.start), at(span.end)];
  const colon = source.indexOf(":", from + name.length);
  if (colon < 0 || colon >= to) throw new RewriteError(`Cannot find where the value of ${name} starts.`);
  const start = colon + 1 + /^[ \t]*/.exec(source.slice(colon + 1, to))![0].length;
  // sam measures the span of a string with escapes by its unescaped length, so it ends early: find the real closing quote.
  return { from: start, to: source[start] === '"' ? endOfString(source, start) : to };
}

function endOfString(source: string, open: number): number {
  for (let i = open + 1; i < source.length; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === '"') return i + 1;
    else if (source[i] === "\n") break;
  }
  throw new RewriteError("Cannot find where a text value ends.");
}

/** Replaces the value of an existing property; the name, the colon, the comma and any comment stay. */
export function setProperty(source: string, block: Block, name: string, value: string): Edit[] {
  checkValue(name, value);
  const { from, to } = valueRange(source, block, name);
  return source.slice(from, to) === value ? [] : [{ from, to, text: value }];
}

/** Adds a property after the last one, in the block's own indentation and comma style. */
export function addProperty(source: string, block: Block, name: string, value: string): Edit[] {
  checkValue(name, value);
  if (block.properties.some((p) => p.name === name)) throw new RewriteError(`${block.name} already has ${name}.`);
  const at = offsets(source);
  const eol = lineEnding(source);
  const open = source.indexOf("{", at(block.nameSpan.end));
  const close = at(block.span.end) - 1;
  const last = block.properties.at(-1);
  if (!last) {
    const indent = indentAt(source, at(block.span.start));
    const inner = source.slice(open + 1, close);
    if (inner.trim() !== "") throw new RewriteError(`Cannot tell where to add ${name} in ${block.name}.`);
    return [{ from: open + 1, to: close, text: `${eol}${indent}${indentUnit(source)}${name}: ${value}${eol}${indent}` }];
  }
  const lastEnd = valueRange(source, block, last.name).to;
  const lastStart = at(last.span.start);
  if (source.slice(source.lastIndexOf("\n", lastStart - 1) + 1, lastStart).trim() !== "") {
    throw new RewriteError(`${block.name} is written on one line, so ${name} cannot be added without rewriting it.`);
  }
  const lineEnd = source.indexOf("\n", lastEnd) < 0 ? source.length : source.indexOf("\n", lastEnd);
  const rest = source.slice(lastEnd, lineEnd).replace(/\r$/, "");
  const hasComma = /^[ \t]*,/.test(rest);
  if (!hasComma && rest.trim() !== "" && !/^[ \t]*(\/\/|#)/.test(rest)) throw new RewriteError(`Cannot tell where to add ${name} in ${block.name}.`);
  const indent = indentAt(source, lastStart);
  const eolAt = source[lineEnd - 1] === "\r" ? lineEnd - 1 : lineEnd;
  const added = `${eol}${indent}${name}: ${value}${hasComma ? "," : ""}`;
  if (hasComma) return [{ from: eolAt, to: eolAt, text: added }];
  // No comma yet: the last property gets one, and the new line goes after whatever comment follows it.
  return rest.trim() === "" ? [{ from: lastEnd, to: lastEnd, text: `,${added}` }] : [{ from: lastEnd, to: lastEnd, text: "," }, { from: eolAt, to: eolAt, text: added }];
}

/** Removes a property, its comma and, when it leaves the line empty, the line. */
export function removeProperty(source: string, block: Block, name: string): Edit[] {
  const at = offsets(source);
  const span = property(block, name).span;
  const from = at(span.start);
  let to = valueRange(source, block, name).to;
  const comma = /^[ \t]*,/.exec(source.slice(to));
  if (comma) to += comma[0].length;
  const lineStart = source.lastIndexOf("\n", from - 1) + 1;
  const after = /^[ \t]*(?:\/\/[^\n]*)?(\r?\n|$)/.exec(source.slice(to));
  if (source.slice(lineStart, from).trim() === "" && after) return [{ from: lineStart, to: to + after[0].length, text: "" }];
  return [{ from, to: to + (/^[ \t]*/.exec(source.slice(to))![0].length), text: "" }];
}
