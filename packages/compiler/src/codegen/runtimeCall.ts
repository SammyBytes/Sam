import type { Parts } from "./declarations";
import type { CodegenOptions } from "./options";

/** The `const sam = createRuntime(...)` line, with only the arguments it needs. */
export function generateRuntimeCall({ agents, providers, capabilities }: Parts, options?: CodegenOptions, servers: readonly string[] = []): string {
  const list = agents.length > 0 ? `[\n  ${agents.join(",\n  ")}\n]` : "[]";
  const providerArgument = providers.length > 0 ? "providers" : "[]";
  const settings = runtimeSettings(options, servers);

  if (capabilities.length > 0) return `const sam = createRuntime(${list}, ${providerArgument}, ${settings ?? "undefined"}, capabilities);`;
  if (settings) return `const sam = createRuntime(${list}, ${providerArgument}, ${settings});`;
  return `const sam = createRuntime(${providers.length > 0 ? `${list}, providers` : list});`;
}

/** The options object of `createRuntime`, or `undefined` when there is nothing to set. */
function runtimeSettings(options: CodegenOptions | undefined, servers: readonly string[]): string | undefined {
  const entries = Object.entries({
    workspace: options?.sourceDir || undefined,
    apiAllowedHosts: options?.apiAllowedHosts,
    requireApproval: options?.requireApproval || undefined,
    mcpAllowedHosts: options?.mcpAllowedHosts,
    storePolicy: options?.storePolicy,
  }).filter(([, value]) => value !== undefined);
  const written = entries.map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  // variables declared above, not values
  if (servers.length > 0) written.push(`mcpServers: [${servers.join(", ")}]`);
  return written.length === 0 ? undefined : `{ ${written.join(", ")} }`;
}
