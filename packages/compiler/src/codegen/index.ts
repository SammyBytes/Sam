import type { ProgramNode } from "../parser/ast";
import { generateFlow } from "./generators/flow/generateFlow";
import { generateAgent } from "./generators/generateAgent";
import { generateApi } from "./generators/generateApi";
import { generateCapability } from "./generators/generateCapability";
import { generateCheck } from "./generators/generateCheck";
import { generateProvider } from "./generators/generateProvider";
import { generateSchema } from "./generators/generateSchema";

export interface CodegenOptions {
  zodImportPath?: string;
  runtimeImportPath?: string;
  useGlobalRuntime?: boolean;
  /**
   * Absolute directory of the `.sb` source file. Required when an agent uses
   * `system_prompt_file` so the path can be resolved safely relative to it.
   */
  sourceDir?: string;
  /**
   * Tag every agent call, check and control-flow node with its stable id and
   * emit `sam.mark` markers, for `sam run --events`. Off by default so normal
   * output and compiled binaries stay unchanged.
   */
  instrument?: boolean;
  /**
   * Project policy written into the program, so compiled output keeps it
   * without reading `sam.toml`.
   */
  apiAllowedHosts?: readonly string[];
  requireApproval?: boolean;
}

/** The options object of `createRuntime`, or `undefined` when there is nothing to set. */
function runtimeSettings(options?: CodegenOptions): string | undefined {
  const entries = Object.entries({
    workspace: options?.sourceDir || undefined,
    apiAllowedHosts: options?.apiAllowedHosts,
    requireApproval: options?.requireApproval || undefined,
  }).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return undefined;
  return `{ ${entries.map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(", ")} }`;
}

export const generateCode = (
  programNode: ProgramNode,
  options?: CodegenOptions,
): string => {
  const schemas: string[] = [];
  const agents: string[] = [];
  const providers: string[] = [];
  const capabilities: string[] = [];
  const checks: string[] = [];
  const apis: string[] = [];
  const flows: string[] = [];
  const flowNames: Set<string> = new Set();
  const providerNames: Set<string> = new Set();
  const capabilityNames: Set<string> = new Set();

  for (const node of programNode.body) {
    if (node.type === "FlowDeclaration") {
      if (flowNames.has(node.name)) {
        throw new Error(`Duplicate flow name: ${node.name}`);
      }
      flowNames.add(node.name);
    }

    if (node.type === "ProviderDeclaration") {
      if (providerNames.has(node.name)) {
        throw new Error(`Duplicate provider name: ${node.name}`);
      }
      providerNames.add(node.name);
    }

    if (node.type === "CapabilityDeclaration") {
      if (capabilityNames.has(node.name)) {
        throw new Error(`Duplicate capability name: ${node.name}`);
      }
      capabilityNames.add(node.name);
    }
  }

  const usesSensitive = programNode.body.some(
    (node) => node.type === "SchemaDeclaration" && node.fields.some((field) => field.sensitive),
  );

  for (const node of programNode.body) {
    switch (node.type) {
      case "SchemaDeclaration": {
        const schemaCode = generateSchema(node);
        schemas.push(schemaCode);
        break;
      }

      case "AgentDeclaration": {
        const agentCode = generateAgent(node, options);
        agents.push(agentCode);
        break;
      }

      case "FlowDeclaration": {
        const flowCode = generateFlow(node, flowNames, {
          instrument: options?.instrument,
        });
        flows.push(flowCode);
        break;
      }

      case "ProviderDeclaration": {
        const providerCode = generateProvider(node);
        providers.push(providerCode);
        break;
      }

      case "CapabilityDeclaration": {
        capabilities.push(generateCapability(node));
        break;
      }

      case "CheckDeclaration": {
        checks.push(generateCheck(node));
        break;
      }

      case "ApiDeclaration": {
        apis.push(generateApi(node));
        break;
      }

      default:
        break;
    }
  }

  if (
    schemas.length === 0 &&
    agents.length === 0 &&
    flows.length === 0 &&
    providers.length === 0 &&
    capabilities.length === 0 &&
    checks.length === 0 &&
    apis.length === 0 &&
    !usesSensitive
  ) {
    return "";
  }

  const imports: string[] = [];

  // Determine if we need to import zod or runtime based on the presence of schemas, agents, flows, or providers
  const needsRuntime =
    agents.length > 0 ||
    flows.length > 0 ||
    providers.length > 0 ||
    capabilities.length > 0 ||
    checks.length > 0 ||
    apis.length > 0 ||
    usesSensitive;
  const runtimeSymbols = ["createRuntime", "chunk"];
  if (checks.length > 0) runtimeSymbols.push("runCheck");
  if (apis.length > 0) runtimeSymbols.push("defineApi");
  if (usesSensitive) runtimeSymbols.push("sensitive");

  if (options?.useGlobalRuntime) {
    if (schemas.length > 0) {
      imports.push(
        `const { z } = globalThis as unknown as { z: typeof import("zod").z };`,
      );
    }
    if (needsRuntime) {
      const destructured = runtimeSymbols.join(", ");
      const typed = runtimeSymbols
        .map(
          (name) =>
            `${name}: typeof import("@sam-lang/runtime").${name}`,
        )
        .join(", ");
      imports.push(
        `const { ${destructured} } = globalThis as unknown as { ${typed} };`,
      );
    }
  } else {
    const zodSpecifier = options?.zodImportPath ?? "zod";
    const runtimeSpecifier = options?.runtimeImportPath ?? "@sam-lang/runtime";

    if (schemas.length > 0) {
      imports.push(`import { z } from ${JSON.stringify(zodSpecifier)};`);
    }
    if (needsRuntime) {
      imports.push(
        `import { ${runtimeSymbols.join(", ")} } from ${JSON.stringify(runtimeSpecifier)};`,
      );
    }
  }

  const sections: string[] = [];

  if (imports.length > 0) {
    sections.push(imports.join("\n"));
  }

  if (schemas.length > 0) {
    sections.push(schemas.join("\n\n"));
  }

  if (checks.length > 0) {
    sections.push(checks.join("\n"));
  }

  if (apis.length > 0) {
    sections.push(apis.join("\n"));
  }

  if (providers.length > 0) {
    const providersBody = `\n  ${providers.join(",\n  ")}\n`;
    sections.push(`const providers = [${providersBody}];`);
  }

  if (capabilities.length > 0) {
    const capabilitiesBody = `\n  ${capabilities.join(",\n  ")}\n`;
    sections.push(`const capabilities = [${capabilitiesBody}];`);
  }

  if (needsRuntime) {
    const agentsBody = agents.length > 0 ? `\n  ${agents.join(",\n  ")}\n` : "";
    const providerArg = providers.length > 0 ? "providers" : "[]";
    const settings = runtimeSettings(options);

    if (capabilities.length > 0) {
      sections.push(
        `const sam = createRuntime([${agentsBody}], ${providerArg}, ${settings ?? "undefined"}, capabilities);`,
      );
    } else if (settings) {
      sections.push(`const sam = createRuntime([${agentsBody}], ${providerArg}, ${settings});`);
    } else {
      const runtimeArgs =
        providers.length > 0 ? `[${agentsBody}], providers` : `[${agentsBody}]`;
      sections.push(`const sam = createRuntime(${runtimeArgs});`);
    }
  }

  if (flows.length > 0) {
    sections.push(flows.join("\n\n"));
  }

  return sections.join("\n\n");
};
