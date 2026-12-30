/** Top-level declarations and their members. */

import type { ASTNode } from "../../parser/ast";
import type { DeclarationKind, DeclarationSymbol, MemberSymbol } from "../model";
import { typeFromAnnotation, primitive } from "./types";

export interface SymbolTable {
  agents: Map<string, DeclarationSymbol>;
  apis: Map<string, DeclarationSymbol>;
  checks: Map<string, DeclarationSymbol>;
  providers: Map<string, DeclarationSymbol>;
  capabilities: Map<string, DeclarationSymbol>;
}

export function declarationFrom(node: ASTNode): DeclarationSymbol {
  const kind = declarationKind(node);
  return {
    id: `${kind}:${node.name}`,
    kind,
    name: node.name,
    ...(node.span ? { span: node.span } : {}),
    ...(node.nameSpan ? { nameSpan: node.nameSpan } : {}),
    members: [],
  };
}

function declarationKind(node: ASTNode): DeclarationKind {
  switch (node.type) {
    case "SchemaDeclaration":
      return "schema";
    case "ProviderDeclaration":
      return "provider";
    case "AgentDeclaration":
      return "agent";
    case "FlowDeclaration":
      return "flow";
    case "CheckDeclaration":
      return "check";
    case "CapabilityDeclaration":
      return "capability";
    case "ApiDeclaration":
      return "api";
    case "McpDeclaration":
      return "mcp";
    case "StoreDeclaration":
      return "store";
  }
}

export function membersOf(
  node: ASTNode,
  schemas: Map<string, DeclarationSymbol>,
): MemberSymbol[] {
  switch (node.type) {
    case "SchemaDeclaration":
      return node.fields.map((field) => ({
        name: field.name,
        kind: "field" as const,
        type: typeFromAnnotation(field.fieldType, schemas),
        ...(field.span ? { span: field.span } : {}),
      }));
    case "AgentDeclaration":
    case "ProviderDeclaration":
    case "CapabilityDeclaration":
      return node.properties.map((property) => ({
        name: property.name,
        kind: "property" as const,
        ...(property.span ? { span: property.span } : {}),
      }));
    case "McpDeclaration":
      return node.tools.map((tool) => ({ name: tool.name, kind: "property" as const }));
    case "StoreDeclaration":
      return [];
    case "CheckDeclaration":
      return [
        { name: "run", kind: "property", type: primitive("string") },
        { name: "cwd", kind: "property", type: primitive("string") },
        { name: "timeout", kind: "property", type: primitive("number") },
      ];
    case "ApiDeclaration":
    case "FlowDeclaration":
      return node.params.map((param) => ({
        name: param.name,
        kind: "parameter" as const,
        type: typeFromAnnotation(param.type, schemas),
        ...(param.nameSpan ?? param.type.span
          ? { span: param.nameSpan ?? param.type.span }
          : {}),
      }));
  }
}
