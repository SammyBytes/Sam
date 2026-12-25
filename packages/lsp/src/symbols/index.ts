import type { ASTNode, ProgramNode } from "@sam-lang/compiler";
import type { SourceSpan } from "@sam-lang/diagnostics";
import { spanToRange } from "../convert";
import { SymbolKind, type DocumentSymbol, type Range } from "../protocol";
import { formatTypeAnnotation, renderPropertyValue } from "./render";
import { DECLARATIONS, declarationLabel } from "./declarations";

export { semanticHoverAt } from "./hover";

/** Builds `textDocument/documentSymbol` results for a parsed program. */
export function documentSymbols(program: ProgramNode): DocumentSymbol[] {
  return program.body.map(declarationSymbol);
}

function declarationSymbol(node: ASTNode): DocumentSymbol {
  const range = rangeOrZero(node.span ?? node.nameSpan);
  const selectionRange = node.nameSpan
    ? spanToRange(node.nameSpan)
    : range;
  const symbol: DocumentSymbol = {
    name: node.name,
    detail: declarationLabel(node),
    kind: DECLARATIONS[node.type].symbol,
    range,
    selectionRange,
  };

  const children = declarationChildren(node, range);
  if (children.length > 0) symbol.children = children;
  return symbol;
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

function rangeOrZero(span: SourceSpan | undefined): Range {
  if (!span) {
    return {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 0 },
    };
  }
  return spanToRange(span);
}
