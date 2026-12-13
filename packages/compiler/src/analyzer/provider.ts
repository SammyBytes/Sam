import type { Diagnostic } from "@sam-lang/diagnostics";
import type { ProviderNode } from "../parser/ast";

/**
 * Runs every provider-level lint rule.
 *
 * @param provider - Parsed provider declaration.
 * @returns Diagnostics for the provider's properties.
 */
export function analyzeProvider(provider: ProviderNode): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const property of provider.properties) {
    if (
      property.name === "api_key" &&
      property.value.type === "StringLiteral"
    ) {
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
