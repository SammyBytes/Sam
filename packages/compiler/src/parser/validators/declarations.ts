import { semanticError } from "@sam-lang/diagnostics";
import type { AgentNode, ApiNode, CapabilityNode, FlowNode, McpNode, ProgramNode, SchemaNode, StoreNode } from "../ast";

/** The names a program declares, grouped by what they are. */
export interface Declarations {
  declaredSymbols: Map<string, string>;
  providers: Set<string>;
  agents: AgentNode[];
  flows: FlowNode[];
  schemasNames: Set<string>;
  schemas: SchemaNode[];
  capabilities: Map<string, CapabilityNode>;
  apis: ApiNode[];
  servers: Map<string, McpNode>;
  stores: StoreNode[];
}

/** Groups declarations, refusing a name used twice. */
export function collectDeclarations(program: ProgramNode): Declarations {
  const declaredSymbols = new Map<string, string>([
    ["chunk", "Builtin"],
    ["file", "Builtin"],
  ]);

  const providers = new Set<string>();
  const agents: AgentNode[] = [];
  const flows: FlowNode[] = [];
  const schemasNames = new Set<string>();
  const schemas: SchemaNode[] = [];
  const capabilities = new Map<string, CapabilityNode>();
  const apis: ApiNode[] = [];
  const servers = new Map<string, McpNode>();
  const stores: StoreNode[] = [];

  for (const node of program.body) {
    const kind = node.type.replace("Declaration", "");
    if (declaredSymbols.has(node.name)) {
      const existingKind = declaredSymbols.get(node.name);
      semanticError(
        `SemanticError: Duplicate identifier '${node.name}'. Already declared as ${existingKind}.`,
      );
    }
    declaredSymbols.set(node.name, kind);

    if (node.type === "ProviderDeclaration") providers.add(node.name);
    if (node.type === "AgentDeclaration") agents.push(node);
    if (node.type === "FlowDeclaration") flows.push(node);
    if (node.type === "ApiDeclaration") apis.push(node);
    if (node.type === "McpDeclaration") servers.set(node.name, node);
    if (node.type === "StoreDeclaration") stores.push(node);
    if (node.type === "CapabilityDeclaration") {
      capabilities.set(node.name, node);
    }
    if (node.type === "SchemaDeclaration") {
      schemasNames.add(node.name);
      schemas.push(node);
    }
  }

  return { declaredSymbols, providers, agents, flows, schemasNames, schemas, capabilities, apis, servers, stores };
}
