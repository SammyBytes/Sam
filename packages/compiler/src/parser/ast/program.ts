/** The root of the tree. */

import type { SamEdition } from "./common";
import type { SchemaNode, FlowNode, CheckNode, ApiNode, McpNode, StoreNode } from "./declarations";
import type { AgentNode, ProviderNode, CapabilityNode } from "./agents";

export type ASTNode =
  | SchemaNode
  | AgentNode
  | FlowNode
  | ProviderNode
  | CheckNode
  | CapabilityNode
  | ApiNode
  | StoreNode
  | McpNode;

export interface ProgramNode {
  type: "Program";
  edition: SamEdition; // The edition of the Sam language, e.g., "2026"
  body: ASTNode[]; // Array of AST nodes, which can include schema declarations and other constructs
}
