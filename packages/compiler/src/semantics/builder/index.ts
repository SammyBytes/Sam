import type { ProgramNode } from "../../parser/ast";
import type { DeclarationSymbol, Reference, Scope, SemanticModel } from "../model";
import { type SymbolTable, declarationFrom, membersOf } from "./declarations";
import { buildFlow } from "./walk";
import { addTypeReference } from "./references";

/**
 * Builds the shared semantic model for a parsed program.
 *
 * @remarks
 * The model is best-effort and never throws. It tracks top-level declarations,
 * flow-local bindings, lexical scopes, schema and primitive types, and the
 * references it can resolve without full type inference. Member access and
 * expression types beyond `use`, `check`, literals, arrays and identifiers are
 * reported as `unknown`.
 *
 * @param program - Parsed program, normally from `Parser.parse()` or
 * `Parser.parseOnly()`.
 * @returns Declarations, scopes and resolved references.
 */
export function buildSemanticModel(program: ProgramNode): SemanticModel {
  const declarations: DeclarationSymbol[] = [];
  const references: Reference[] = [];
  const schemas = new Map<string, DeclarationSymbol>();
  const agents = new Map<string, DeclarationSymbol>();
  const checks = new Map<string, DeclarationSymbol>();
  const providers = new Map<string, DeclarationSymbol>();
  const apis = new Map<string, DeclarationSymbol>();
  const capabilities = new Map<string, DeclarationSymbol>();

  for (const node of program.body) {
    const declaration = declarationFrom(node);
    declarations.push(declaration);
    if (node.type === "SchemaDeclaration") schemas.set(node.name, declaration);
    if (node.type === "AgentDeclaration") agents.set(node.name, declaration);
    if (node.type === "CheckDeclaration") checks.set(node.name, declaration);
    if (node.type === "ProviderDeclaration") providers.set(node.name, declaration);
    if (node.type === "ApiDeclaration") apis.set(node.name, declaration);
    if (node.type === "CapabilityDeclaration") {
      capabilities.set(node.name, declaration);
    }
  }

  for (const [index, node] of program.body.entries()) {
    declarations[index]!.members = membersOf(node, schemas);
  }

  const symbols: SymbolTable = { agents, apis, checks, providers, capabilities };
  const moduleScope: Scope = {
    id: "scope:module",
    kind: "module",
    bindings: [],
  };
  const scopes: Scope[] = [moduleScope];

  for (const node of program.body) {
    if (node.type === "FlowDeclaration") {
      buildFlow(node, node.name, scopes, references, schemas, symbols);
    }
    if (node.type === "SchemaDeclaration") {
      for (const field of node.fields) {
        addTypeReference(field.fieldType, schemas, references);
      }
    }
  }

  return { declarations, scopes, references };
}
