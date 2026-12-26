/** What to offer in each place. */

import { type SemanticModel, AGENT_PROPERTIES, AGENT_PROPERTY_VALUES, API_METHODS, API_PROPERTIES, CAPABILITY_PROPERTY_NAMES, CAPABILITY_PROPERTY_VALUES, CAPABILITY_PROVIDER_VALUES, CHECK_PROPERTIES, PERMISSION_PROPERTIES, PERMISSION_PROPERTY_VALUES, PROVIDER_PROPERTIES, PROVIDER_PROPERTY_VALUES, schemaNames, TOP_LEVEL_KEYWORDS, visibleBindingsAt } from "@sam-lang/compiler";
import { CompletionItemKind, type CompletionItem } from "../protocol";
import type { DeclaredSymbols } from "./symbols";
import { type Frame, type Word, lastIdentifier } from "./text";

/** Returns completion items for a property name in a declaration body. */
export function propertyItems(frame: Frame, word: Word): CompletionItem[] {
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
export function valueItems(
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

/** Returns schema names inside a `use Agent<...>` type argument. */
export function typeArgumentItems(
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
export function typeItems(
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
export function topLevelItems(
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
    lastWord === "sandbox" ||
    lastWord === "document"
  ) {
    return [];
  }

  return TOP_LEVEL_KEYWORDS.map((name) =>
    item(name, CompletionItemKind.Keyword, "declaration", word, "0"),
  );
}

/** Returns names and keywords inside a flow or another `{ ... }` block. */
export function expressionItems(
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
export function item(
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
  "publish",
  "return",
  "yield",
  "stop",
  "break",
  "continue",
];

const EXPRESSION_BUILTINS = ["chunk", "file", "true", "false"];
