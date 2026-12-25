import type { ProgramNode, SemanticModel } from "@sam-lang/compiler";
import {
  AGENT_PROPERTIES,
  AGENT_PROPERTY_VALUES,
  API_PROPERTIES,
  buildSemanticModel,
  CAPABILITY_PROPERTY_NAMES,
  CAPABILITY_PROPERTY_VALUES,
  CAPABILITY_PROVIDER_VALUES,
  CHECK_PROPERTIES,
  PERMISSION_PROPERTIES,
  PERMISSION_PROPERTY_VALUES,
  PROVIDER_PROPERTIES,
  PROVIDER_PROPERTY_VALUES,
  schemaNames,
  TOP_LEVEL_KEYWORDS,
  visibleBindingsAt,
} from "@sam-lang/compiler";
import { API_METHODS } from "@sam-lang/spec";
import {
  CompletionItemKind,
  type CompletionItem,
  type CompletionList,
  type Position,
  type Range,
} from "./protocol";

/** A declaration body that contains `{ ... }`. */
interface Frame {
  kind: string;
  name?: string;
}

/** Names declared in the document, used by `use`, `check` and capabilities. */
interface DeclaredSymbols {
  agents: string[];
  checks: string[];
  capabilities: string[];
  schemas: string[];
  providers: string[];
  apis: string[];
}

/** A word prefix and the range an editor should replace. */
interface Word {
  prefix: string;
  start: number;
  range: Range;
}

const DECLARATION_KINDS = new Set([
  "agent",
  "provider",
  "vcs",
  "forge",
  "sandbox",
  "check",
  "permissions",
  "schema",
  "api",
]);

const EXPRESSION_KEYWORDS = [
  "let",
  "if",
  "for",
  "in",
  "loop",
  "use",
  "check",
  "call",
  "approve",
  "return",
  "yield",
  "stop",
  "break",
  "continue",
];

const EXPRESSION_BUILTINS = ["chunk", "file", "true", "false"];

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

/** Returns completion items for a property name in a declaration body. */
function propertyItems(frame: Frame, word: Word): CompletionItem[] {
  if (frame.kind === "permissions") {
    return PERMISSION_PROPERTIES.map((name) =>
      item(name, CompletionItemKind.Property, "permission", word, "1"),
    );
  }
  if (frame.kind === "agent") {
    return AGENT_PROPERTIES.map((name) =>
      item(name, CompletionItemKind.Property, "agent property", word, "1"),
    );
  }
  if (frame.kind === "provider") {
    return PROVIDER_PROPERTIES.map((name) =>
      item(name, CompletionItemKind.Property, "provider property", word, "1"),
    );
  }
  if (frame.kind === "api") {
    return API_PROPERTIES.map((name) =>
      item(name, CompletionItemKind.Property, "api property", word, "1"),
    );
  }
  if (frame.kind === "check") {
    return [...CHECK_PROPERTIES].map((name) =>
      item(name, CompletionItemKind.Property, "check property", word, "1"),
    );
  }
  const capabilityProperties = CAPABILITY_PROPERTY_NAMES[frame.kind] ?? [];
  return capabilityProperties.map((name) =>
    item(name, CompletionItemKind.Property, `${frame.kind} property`, word, "1"),
  );
}

/** Returns values for a property that accepts a closed set. */
function valueItems(
  property: string,
  frame: Frame | undefined,
  symbols: DeclaredSymbols,
  word: Word,
): CompletionItem[] {
  if (frame?.kind === "api") {
    if (property === "returns") return typeArgumentItems(null, symbols, word);
    return property === "method" ? enumItems(API_METHODS, "api", word) : [];
  }
  if (property === "capabilities") {
    return symbols.capabilities.map((name) =>
      item(name, CompletionItemKind.Reference, "capability", word, "3"),
    );
  }
  if (frame?.kind === "agent" && property === "provider") {
    return symbols.providers.map((name) =>
      item(name, CompletionItemKind.Reference, "provider", word, "3"),
    );
  }
  if (frame?.kind === "agent") {
    return enumItems(AGENT_PROPERTY_VALUES[property] ?? [], "agent", word);
  }
  if (frame?.kind === "permissions") {
    return enumItems(
      PERMISSION_PROPERTY_VALUES[property] ?? [],
      "permission",
      word,
    );
  }
  if (frame?.kind === "provider") {
    return enumItems(
      PROVIDER_PROPERTY_VALUES[property] ?? [],
      "provider",
      word,
    );
  }
  if (frame && CAPABILITY_PROVIDER_VALUES[frame.kind]) {
    if (property === "provider") {
      return enumItems(
        CAPABILITY_PROVIDER_VALUES[frame.kind] ?? [],
        frame.kind,
        word,
        CompletionItemKind.EnumMember,
      );
    }
    return enumItems(
      CAPABILITY_PROPERTY_VALUES[property] ?? [],
      frame.kind,
      word,
    );
  }

  return [];
}

/** Returns `true` when the cursor is inside a `use Agent<...>` type argument. */
function isTypeArgument(linePrefix: string): boolean {
  return /\buse\s+(?:unsafe\s+)?[A-Za-z_]\w*\s*<\s*[A-Za-z_]*$/.test(
    linePrefix,
  );
}

/** Returns schema names inside a `use Agent<...>` type argument. */
function typeArgumentItems(
  model: SemanticModel | null,
  symbols: DeclaredSymbols,
  word: Word,
): CompletionItem[] {
  const schemas = model ? schemaNames(model) : symbols.schemas;
  return schemas.map((name) =>
    item(name, CompletionItemKind.Struct, "schema", word, "2"),
  );
}

/** Returns type names inside a schema field. */
function typeItems(
  model: SemanticModel | null,
  symbols: DeclaredSymbols,
  word: Word,
): CompletionItem[] {
  const primitives = ["string", "number", "boolean"];
  const schemas = model ? schemaNames(model) : symbols.schemas;
  return [...primitives, ...schemas].map((name) =>
    item(name, CompletionItemKind.Struct, "type", word, "2"),
  );
}

/** Returns declaration keywords at the top level. */
function topLevelItems(
  text: string,
  word: Word,
): CompletionItem[] {
  const before = text.slice(0, word.start);
  const lastWord = lastIdentifier(before);
  if (
    lastWord === "agent" ||
    lastWord === "provider" ||
    lastWord === "schema" ||
    lastWord === "flow" ||
    lastWord === "check" ||
    lastWord === "api" ||
    lastWord === "vcs" ||
    lastWord === "forge" ||
    lastWord === "sandbox"
  ) {
    return [];
  }

  return TOP_LEVEL_KEYWORDS.map((name) =>
    item(name, CompletionItemKind.Keyword, "declaration", word, "0"),
  );
}

/** Returns names and keywords inside a flow or another `{ ... }` block. */
function expressionItems(
  text: string,
  word: Word,
  symbols: DeclaredSymbols,
  model: SemanticModel | null,
  position: { line: number; column: number },
): CompletionItem[] {
  const lastWord = lastIdentifier(text.slice(0, word.start));

  if (lastWord === "use") {
    return symbols.agents.map((name) =>
      item(name, CompletionItemKind.Class, "agent", word, "3"),
    );
  }
  if (lastWord === "call") {
    return symbols.apis.map((name) =>
      item(name, CompletionItemKind.Function, "api", word, "3"),
    );
  }
  if (lastWord === "check") {
    return symbols.checks.map((name) =>
      item(name, CompletionItemKind.Function, "check", word, "3"),
    );
  }

  const bindings = model
    ? visibleBindingsAt(model, position).map((binding) =>
        item(
          binding.name,
          CompletionItemKind.Variable,
          binding.kind,
          word,
          "3",
        ),
      )
    : [];

  const keywords = [...EXPRESSION_KEYWORDS, ...EXPRESSION_BUILTINS].map(
    (name) => item(name, CompletionItemKind.Keyword, "flow", word, "0"),
  );

  return [...bindings, ...keywords];
}

/** Builds enum-value completion items. */
function enumItems(
  values: readonly string[],
  owner: string,
  word: Word,
  kind: number = CompletionItemKind.EnumMember,
): CompletionItem[] {
  return values.map((name) =>
    item(name, kind, `${owner} value`, word, "2"),
  );
}

/** Builds one completion item that replaces `word` with `label`. */
function item(
  label: string,
  kind: number,
  detail: string,
  word: Word,
  sortGroup: string,
): CompletionItem {
  return {
    label,
    kind,
    detail,
    filterText: label,
    sortText: `${sortGroup}_${label}`,
    textEdit: { range: word.range, newText: label },
  };
}

/** Reads `name: value` on the cursor line, ignoring lines with a comma after. */
function valueContext(
  linePrefix: string,
): { property: string; value: string } | undefined {
  const match = /^\s*([A-Za-z_]\w*)\s*:\s*(.*)$/.exec(linePrefix);
  if (!match) return undefined;

  const value = match[2] ?? "";
  if (value.includes(",") && !value.includes("[")) return undefined;

  return { property: match[1] ?? "", value };
}

/** Collects declarations from the AST, with a lexical fallback for bad source. */
function collectSymbols(
  text: string,
  program: ProgramNode | null,
): DeclaredSymbols {
  const symbols: DeclaredSymbols = {
    agents: [],
    checks: [],
    capabilities: [],
    schemas: [],
    providers: [],
    apis: [],
  };

  if (program) {
    for (const node of program.body) {
      switch (node.type) {
        case "AgentDeclaration":
          symbols.agents.push(node.name);
          break;
        case "CheckDeclaration":
          symbols.checks.push(node.name);
          break;
        case "CapabilityDeclaration":
          symbols.capabilities.push(node.name);
          break;
        case "SchemaDeclaration":
          symbols.schemas.push(node.name);
          break;
        case "ApiDeclaration":
          symbols.apis.push(node.name);
          break;
        case "ProviderDeclaration":
          symbols.providers.push(node.name);
          break;
      }
    }
    return symbols;
  }

  for (const match of text.matchAll(/\bagent\s+([A-Za-z_]\w*)/g)) {
    if (match[1]) symbols.agents.push(match[1]);
  }
  for (const match of text.matchAll(/\bcheck\s+([A-Za-z_]\w*)\s*\{/g)) {
    if (match[1]) symbols.checks.push(match[1]);
  }
  for (const match of text.matchAll(
    /\b(?:vcs|forge|sandbox)\s+([A-Za-z_]\w*)\s*\{/g,
  )) {
    if (match[1]) symbols.capabilities.push(match[1]);
  }
  for (const match of text.matchAll(/\bapi\s+([A-Za-z_]\w*)\s*\(/g)) {
    if (match[1]) symbols.apis.push(match[1]);
  }
  for (const match of text.matchAll(/\bschema\s+([A-Za-z_]\w*)/g)) {
    if (match[1]) symbols.schemas.push(match[1]);
  }
  for (const match of text.matchAll(/\bprovider\s+([A-Za-z_]\w*)\s*\{/g)) {
    if (match[1]) symbols.providers.push(match[1]);
  }

  return symbols;
}

/** Returns the last identifier before the cursor, or an empty string. */
function lastIdentifier(text: string): string {
  const match = /([A-Za-z_]\w*)\s*$/.exec(text);
  return match?.[1] ?? "";
}

/** Returns the text from the start of the cursor line through the cursor. */
function linePrefixAt(text: string, offset: number): string {
  const lineStart = text.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  return text.slice(lineStart, offset);
}

/** Computes the word prefix and replacement range at `offset`. */
function wordAt(text: string, offset: number): Word {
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
function offsetAt(text: string, position: Position): number {
  let offset = 0;
  for (let line = 0; line < position.line; line += 1) {
    const next = text.indexOf("\n", offset);
    if (next === -1) return text.length;
    offset = next + 1;
  }
  return Math.min(offset + position.character, text.length);
}

/** Finds the innermost `{ ... }` block that contains `offset`. */
function frameAt(text: string, offset: number): Frame | undefined {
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
