import { sortDiagnostics, type Diagnostic } from "@sam-lang/diagnostics";
import type {
  AgentNode,
  ProgramNode,
  ProviderNode,
  ProviderPropertyNode,
} from "../parser/ast";

export * from "./codes";
export * from "./suppressions";

/** One hour, the threshold above which a declared timeout is suspicious. */
export const ABSURD_TIMEOUT_MS = 60 * 60 * 1000;

/**
 * Runs the offline lint rules over a parsed program.
 *
 * @remarks
 * The analyzer never calls a model or the network. It returns diagnostics
 * ordered by position, so the CLI can print them deterministically. Warnings
 * become errors only in the host (`sam check --strict`), not here.
 *
 * @param program - Parsed `.sb` program.
 * @returns Every diagnostic produced by the lint rules.
 */
export function analyze(program: ProgramNode): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const node of program.body) {
    if (node.type === "ProviderDeclaration") {
      diagnostics.push(...analyzeProvider(node));
    } else if (node.type === "AgentDeclaration") {
      diagnostics.push(...analyzeAgent(node));
    }
  }

  return sortDiagnostics(diagnostics);
}

function analyzeProvider(provider: ProviderNode): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const property of provider.properties) {
    if (property.name === "api_key" && isLiteralSecret(property)) {
      diagnostics.push({
        code: "lint/literal-secret",
        severity: "error",
        message: `Provider '${provider.name}' stores its API key as a literal string.`,
        span: property.span,
        help: 'Reference an environment variable, for example api_key: env("ANTHROPIC_API_KEY").',
      });
    }
  }

  return diagnostics;
}

function analyzeAgent(agent: AgentNode): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const property of agent.properties) {
    if (property.name === "model" && property.value.type === "StringLiteral") {
      diagnostics.push({
        code: "lint/hardcoded-model",
        severity: "warning",
        message: `Agent '${agent.name}' hardcodes the model '${property.value.value}'.`,
        span: property.span,
        help: "Use an environment variable or a provider so the model can change per environment.",
      });
    }

    if (
      property.name === "timeout" &&
      property.value.type === "DurationLiteral" &&
      property.value.value > ABSURD_TIMEOUT_MS
    ) {
      diagnostics.push({
        code: "lint/absurd-timeout",
        severity: "warning",
        message: `Agent '${agent.name}' declares a timeout above one hour.`,
        span: property.span,
        help: "Use a value under 60m unless the task genuinely needs more time.",
      });
    }
  }

  return diagnostics;
}

function isLiteralSecret(property: ProviderPropertyNode): boolean {
  return property.value.type === "StringLiteral";
}
