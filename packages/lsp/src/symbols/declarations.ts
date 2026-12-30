import type { ASTNode } from "@sam-lang/compiler";
import { SymbolKind } from "../protocol";

/** One row per declaration: its name in the semantic model and its icon. */
export const DECLARATIONS: Record<ASTNode["type"], { kind: string; symbol: number }> = {
  SchemaDeclaration: { kind: "schema", symbol: SymbolKind.Struct },
  AgentDeclaration: { kind: "agent", symbol: SymbolKind.Class },
  FlowDeclaration: { kind: "flow", symbol: SymbolKind.Function },
  ProviderDeclaration: { kind: "provider", symbol: SymbolKind.Object },
  ApiDeclaration: { kind: "api", symbol: SymbolKind.Function },
  StoreDeclaration: { kind: "store", symbol: SymbolKind.Object },
  McpDeclaration: { kind: "mcp", symbol: SymbolKind.Object },
  CheckDeclaration: { kind: "check", symbol: SymbolKind.Function },
  CapabilityDeclaration: { kind: "capability", symbol: SymbolKind.Object },
};

/** What the person wrote before the name. */
export function declarationLabel(node: ASTNode): string {
  if (node.type === "FlowDeclaration") return node.isPrivate ? "private flow" : "flow";
  return node.type === "CapabilityDeclaration" ? node.kind : DECLARATIONS[node.type].kind;
}
