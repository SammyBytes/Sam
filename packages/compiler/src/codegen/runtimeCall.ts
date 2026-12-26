import type { Parts } from "./declarations";
import type { CodegenOptions } from "./options";

/** The `const sam = createRuntime(...)` line, with only the arguments it needs. */
export function generateRuntimeCall({ agents, providers, capabilities }: Parts, options?: CodegenOptions): string {
  const list = agents.length > 0 ? `[\n  ${agents.join(",\n  ")}\n]` : "[]";
  const providerArgument = providers.length > 0 ? "providers" : "[]";
  const settings = runtimeSettings(options);

  if (capabilities.length > 0) return `const sam = createRuntime(${list}, ${providerArgument}, ${settings ?? "undefined"}, capabilities);`;
  if (settings) return `const sam = createRuntime(${list}, ${providerArgument}, ${settings});`;
  return `const sam = createRuntime(${providers.length > 0 ? `${list}, providers` : list});`;
}

/** The options object of `createRuntime`, or `undefined` when there is nothing to set. */
function runtimeSettings(options?: CodegenOptions): string | undefined {
  const entries = Object.entries({
    workspace: options?.sourceDir || undefined,
    apiAllowedHosts: options?.apiAllowedHosts,
    requireApproval: options?.requireApproval || undefined,
    mcpAllowedHosts: options?.mcpAllowedHosts,
  }).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return undefined;
  return `{ ${entries.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(", ")} }`;
}
