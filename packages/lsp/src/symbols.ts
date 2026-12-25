import type {
  ASTNode,
  AgentPropertyType,
  CapabilityPropertyValue,
  ProgramNode,
  ProviderTypes,
  SemanticModel,
  TypeAnnotation,
  TypeRef,
} from "@sam-lang/compiler";
import { bindingById, declarationById, referenceAt } from "@sam-lang/compiler";
import type { SourceSpan } from "@sam-lang/diagnostics";
import {
  containsPosition,
  spanToRange,
} from "./convert";
import {
  SymbolKind,
  type DocumentSymbol,
  type Hover,
  type Position,
  type Range,
} from "./protocol";

type PropertyValue = AgentPropertyType | ProviderTypes | CapabilityPropertyValue;

/** Renders a type annotation in canonical Sam syntax for details and hovers. */
export function formatTypeAnnotation(type: TypeAnnotation): string {
  switch (type.kind) {
    case "BaseType":
      return type.name;
    case "ArrayType":
      return `${formatTypeAnnotation(type.elementType)}[]`;
    case "EnumType":
      return type.values.map((value) => JSON.stringify(value)).join(" | ");
  }
}

/** Renders a declaration property value for details and hovers. */
export function renderPropertyValue(value: PropertyValue): string {
  switch (value.type) {
    case "Identifier":
      return String(value.value);
    case "StringLiteral":
      return JSON.stringify(value.value);
    case "NumberLiteral":
      return String(value.value);
    case "DurationLiteral":
      return `${value.value}ms`;
    case "BooleanLiteral":
      return String(value.value);
    case "EnvLiteral":
      return `env(${JSON.stringify(value.value)})`;
    case "CapabilityList":
      return `[${value.value.join(", ")}]`;
    case "StringList":
      return `[${value.value.map((item) => JSON.stringify(item)).join(", ")}]`;
    case "PermissionsBlock": {
      const entries: string[] = [];
      const block = value.value;
      if (block.allowedModels !== undefined) {
        entries.push(`allowed_models: ${JSON.stringify(block.allowedModels)}`);
      }
      if (block.allowWrites !== undefined) {
        entries.push(`allow_writes: ${String(block.allowWrites)}`);
      }
      if (block.allowPaths !== undefined) {
        entries.push(`allow_paths: ${JSON.stringify(block.allowPaths)}`);
      }
      if (block.auth !== undefined) {
        entries.push(`auth: ${block.auth}`);
      }
      return entries.length > 0 ? `{ ${entries.join(", ")} }` : "{}";
    }
  }
}

/** Builds `textDocument/documentSymbol` results for a parsed program. */
export function documentSymbols(program: ProgramNode): DocumentSymbol[] {
  return program.body.map(declarationSymbol);
}

/** Finds the declaration whose name contains `position` and describes it. */
export function hoverAt(
  program: ProgramNode,
  position: Position,
): Hover | null {
  for (const node of program.body) {
    const nameSpan = node.nameSpan ?? node.span;
    if (!nameSpan) continue;
    const range = spanToRange(nameSpan);
    if (!containsPosition(range, position)) continue;
    return {
      contents: { kind: "markdown", value: declarationHoverMarkdown(node) },
      range,
    };
  }
  return null;
}

/**
 * Describes the symbol under `position`, resolving references through the
 * semantic model.
 *
 * @remarks
 * A reference to a declaration shows the declaration summary; a reference to a
 * local binding shows its inferred type. Any other position falls back to
 * {@link hoverAt}.
 */
export function semanticHoverAt(
  program: ProgramNode,
  model: SemanticModel,
  position: Position,
): Hover | null {
  const reference = referenceAt(model, {
    line: position.line + 1,
    column: position.character + 1,
  });
  if (reference?.targetId) {
    const declaration = declarationById(model, reference.targetId);
    if (declaration) {
      const node = program.body.find(
        (candidate) =>
          candidate.name === declaration.name &&
          declarationKindOf(candidate) === declaration.kind,
      );
      if (node) {
        return {
          contents: {
            kind: "markdown",
            value: declarationHoverMarkdown(node),
          },
          range: spanToRange(reference.span),
        };
      }
    }

    const found = bindingById(model, reference.targetId);
    if (found) {
      const type = found.binding.type
        ? `: ${formatTypeRef(found.binding.type)}`
        : "";
      return {
        contents: {
          kind: "markdown",
          value: `**${found.binding.kind}** \`${found.binding.name}${type}\``,
        },
        range: spanToRange(reference.span),
      };
    }
  }

  return hoverAt(program, position);
}

/** Renders a semantic type for hovers. */
export function formatTypeRef(type: TypeRef): string {
  switch (type.kind) {
    case "array":
      return `${type.elementType ? formatTypeRef(type.elementType) : "unknown"}[]`;
    case "enum":
      return (type.values ?? []).map((value) => JSON.stringify(value)).join(" | ");
    case "check-result":
      return "{ ok: boolean, exit_code: number, output_tail: string }";
    case "primitive":
    case "schema":
    case "unknown":
      return type.name ?? "unknown";
  }
}

function declarationSymbol(node: ASTNode): DocumentSymbol {
  const range = rangeOrZero(node.span ?? node.nameSpan);
  const selectionRange = node.nameSpan
    ? spanToRange(node.nameSpan)
    : range;
  const symbol: DocumentSymbol = {
    name: node.name,
    detail: declarationLabel(node),
    kind: symbolKind(node),
    range,
    selectionRange,
  };

  const children = declarationChildren(node, range);
  if (children.length > 0) symbol.children = children;
  return symbol;
}

function symbolKind(node: ASTNode): number {
  switch (node.type) {
    case "SchemaDeclaration":
      return SymbolKind.Struct;
    case "AgentDeclaration":
      return SymbolKind.Class;
    case "FlowDeclaration":
      return SymbolKind.Function;
    case "ProviderDeclaration":
      return SymbolKind.Object;
    case "ApiDeclaration":
    case "CheckDeclaration":
      return SymbolKind.Function;
    case "CapabilityDeclaration":
      return SymbolKind.Object;
  }
}

function declarationKindOf(node: ASTNode): string {
  switch (node.type) {
    case "SchemaDeclaration":
      return "schema";
    case "AgentDeclaration":
      return "agent";
    case "FlowDeclaration":
      return "flow";
    case "ProviderDeclaration":
      return "provider";
    case "ApiDeclaration":
      return "api";
    case "CheckDeclaration":
      return "check";
    case "CapabilityDeclaration":
      return "capability";
  }
}

function declarationLabel(node: ASTNode): string {
  switch (node.type) {
    case "SchemaDeclaration":
      return "schema";
    case "AgentDeclaration":
      return "agent";
    case "FlowDeclaration":
      return node.isPrivate ? "private flow" : "flow";
    case "ProviderDeclaration":
      return "provider";
    case "ApiDeclaration":
      return "api";
    case "CheckDeclaration":
      return "check";
    case "CapabilityDeclaration":
      return node.kind;
  }
}

function declarationChildren(
  node: ASTNode,
  fallback: Range,
): DocumentSymbol[] {
  if (node.type === "SchemaDeclaration") {
    return node.fields.map((field) =>
      childSymbol(
        field.name,
        formatTypeAnnotation(field.fieldType),
        SymbolKind.Field,
        field.span,
        fallback,
      ),
    );
  }

  if (
    node.type === "AgentDeclaration" ||
    node.type === "ProviderDeclaration" ||
    node.type === "CapabilityDeclaration"
  ) {
    return node.properties.map((property) =>
      childSymbol(
        property.name,
        renderPropertyValue(property.value),
        SymbolKind.Property,
        property.span,
        fallback,
      ),
    );
  }

  return [];
}

function childSymbol(
  name: string,
  detail: string,
  kind: number,
  span: SourceSpan | undefined,
  fallback: Range,
): DocumentSymbol {
  const range = span ? spanToRange(span) : fallback;
  return {
    name,
    detail,
    kind,
    range,
    selectionRange: range,
  };
}

/** Renders the Markdown hover for one declaration. */
export function declarationHoverMarkdown(node: ASTNode): string {
  const header = `**${declarationLabel(node)}** \`${node.name}\``;

  if (node.type === "SchemaDeclaration") {
    return joinHover(
      header,
      "Fields",
      "No fields.",
      node.fields.map(
        (field) => `\`${field.name}: ${formatTypeAnnotation(field.fieldType)}${field.sensitive ? " sensitive" : ""}\``,
      ),
    );
  }

  if (node.type === "AgentDeclaration") {
    return joinHover(
      header,
      "Properties",
      "No properties.",
      node.properties.map(
        (property) =>
          `\`${property.name}: ${renderPropertyValue(property.value)}\``,
      ),
    );
  }

  if (node.type === "ProviderDeclaration") {
    return joinHover(
      header,
      "Properties",
      "No properties.",
      node.properties.map(
        (property) =>
          `\`${property.name}: ${renderPropertyValue(property.value)}\``,
      ),
    );
  }

  if (node.type === "CapabilityDeclaration") {
    return joinHover(
      header,
      "Properties",
      "No properties.",
      node.properties.map(
        (property) =>
          `\`${property.name}: ${renderPropertyValue(property.value)}\``,
      ),
    );
  }

  if (node.type === "ApiDeclaration") {
    return joinHover(header, "Call", "", [
      `\`${node.method} ${node.path}\``,
      ...node.params.map((param) => `\`${param.name}: ${formatTypeAnnotation(param.type)}\``),
    ]);
  }

  if (node.type === "CheckDeclaration") {
    return joinHover(header, "Properties", "No properties.", [
      `\`run: ${JSON.stringify(node.command)}\``,
      `\`cwd: ${JSON.stringify(node.cwd)}\``,
      `\`timeout: ${node.timeoutMs}ms\``,
    ]);
  }

  return joinHover(
    header,
    "Parameters",
    "No parameters.",
    node.params.map(
      (param) => `\`${param.name}: ${formatTypeAnnotation(param.type)}\``,
    ),
  );
}

function joinHover(
  header: string,
  heading: string,
  empty: string,
  items: string[],
): string {
  const body =
    items.length === 0
      ? empty
      : [heading + ":", ...items.map((item) => `- ${item}`)].join("\n");
  return `${header}\n\n${body}`;
}

function rangeOrZero(span: SourceSpan | undefined): Range {
  if (!span) {
    return {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 0 },
    };
  }
  return spanToRange(span);
}
