import type { Diagnostic } from "@sam-lang/diagnostics";
import type {
  AgentNode,
  ProgramNode,
  ProviderNode,
} from "../parser/ast";
import { collectAgentUses } from "./visit";

/**
 * Warns when a schema-backed `use` relies on a provider that does not enforce
 * the schema.
 *
 * @remarks
 * `strict_schema` defaults to `false`, so the endpoint may return prose or
 * JSON that ignores the declared schema. The runtime still parses the answer,
 * but a failure is only discovered at run time.
 *
 * @param program - Parsed `.sb` program.
 * @returns At most one diagnostic per provider and schema pair.
 */
export function analyzeSchemaEnforcement(program: ProgramNode): Diagnostic[] {
  const providers = new Map<string, ProviderNode>();
  const agents = new Map<string, AgentNode>();

  for (const node of program.body) {
    if (node.type === "ProviderDeclaration") {
      providers.set(node.name, node);
    } else if (node.type === "AgentDeclaration") {
      agents.set(node.name, node);
    }
  }

  const reported = new Set<string>();
  const diagnostics: Diagnostic[] = [];

  for (const use of collectAgentUses(program)) {
    if (!use.schema) continue;

    const agent = agents.get(use.agentName);
    if (!agent) continue;

    const providerName = readProviderName(agent);
    if (!providerName) continue;

    const provider = providers.get(providerName);
    if (!provider || enforcesSchema(provider)) continue;

    const key = `${provider.name}\u0000${use.schema}`;
    if (reported.has(key)) continue;
    reported.add(key);

    diagnostics.push({
      code: "lint/unenforced-schema",
      severity: "warning",
      message: `Provider '${provider.name}' is used with schema '${use.schema}' but does not enable strict_schema.`,
      span: provider.span,
      help: `Add strict_schema: true to provider '${provider.name}' so the endpoint enforces the schema.`,
    });
  }

  return diagnostics;
}

/** Reads the provider an agent points at, if any. */
function readProviderName(agent: AgentNode): string | undefined {
  for (const property of agent.properties) {
    if (property.name === "provider" && property.value.type === "Identifier") {
      return String(property.value.value);
    }
  }

  return undefined;
}

/** Returns whether a provider sets `strict_schema: true`. */
function enforcesSchema(provider: ProviderNode): boolean {
  return provider.properties.some(
    (property) =>
      property.name === "strict_schema" &&
      property.value.type === "BooleanLiteral" &&
      property.value.value === true,
  );
}
