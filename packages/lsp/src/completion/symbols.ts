/** Names the document declares, also while it does not parse. */

import type { ProgramNode } from "@sam-lang/compiler";

/** Names declared in the document, used by `use`, `check` and capabilities. */
export interface DeclaredSymbols {
  agents: string[];
  checks: string[];
  capabilities: string[];
  schemas: string[];
  providers: string[];
  apis: string[];
}

/** Collects declarations from the AST, with a lexical fallback for bad source. */
export function collectSymbols(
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
