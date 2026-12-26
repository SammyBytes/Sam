import { type ProgramNode, buildSemanticModel } from "@sam-lang/compiler";
import type { CompletionItem, CompletionList, Position } from "../protocol";
import { propertyItems, valueItems, typeArgumentItems, typeItems, topLevelItems, expressionItems } from "./items";
import { collectSymbols } from "./symbols";
import { isTypeArgument, valueContext, linePrefixAt, wordAt, offsetAt, frameAt } from "./text";

/**
 * Builds `textDocument/completion` items for the position.
 *
 * @remarks
 * Completion is contextual, not type-aware. It reads the current line, the
 * enclosing brace block and the declarations in the document. The parser owns
 * the property names and `@sam-lang/spec` owns enum values, so suggestions
 * match what the parser accepts. When the source does not parse, declared
 * names still come from a lexical fallback.
 *
 * @param text - Full document text.
 * @param position - Zero-based UTF-16 cursor position.
 * @param program - Parsed program, or `null` while the source is invalid.
 * @returns A completion list; never throws for invalid source.
 */
export function completionAt(
  text: string,
  position: Position,
  program: ProgramNode | null,
): CompletionList {
  const offset = offsetAt(text, position);
  const word = wordAt(text, offset);
  const frame = frameAt(text, offset);
  const symbols = collectSymbols(text, program);
  const model = program ? buildSemanticModel(program) : null;
  const linePrefix = linePrefixAt(text, offset);
  const value = valueContext(linePrefix);
  const sourcePosition = {
    line: position.line + 1,
    column: position.character + 1,
  };

  let items: CompletionItem[];

  if (isTypeArgument(linePrefix)) {
    items = typeArgumentItems(model, symbols, word);
  } else if (frame?.kind === "schema" && value) {
    items = typeItems(model, symbols, word);
  } else if (value) {
    items = valueItems(value.property, frame, symbols, word);
  } else if (frame?.kind === "schema") {
    items = [];
  } else if (frame && DECLARATION_KINDS.has(frame.kind)) {
    items = propertyItems(frame, word);
  } else if (frame) {
    items = expressionItems(text, word, symbols, model, sourcePosition);
  } else {
    items = topLevelItems(text, word);
  }

  return {
    isIncomplete: false,
    items: items.filter((item) =>
      item.label.toLowerCase().startsWith(word.prefix.toLowerCase()),
    ),
  };
}

const DECLARATION_KINDS = new Set([
  "agent",
  "provider",
  "vcs",
  "forge",
  "sandbox",
  "document",
  "check",
  "permissions",
  "schema",
  "api",
]);
