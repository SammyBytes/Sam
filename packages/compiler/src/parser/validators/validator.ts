import { semanticError } from "@sam-lang/diagnostics";
import type { ProgramNode } from "../ast";
import { validateApi } from "./api";
import { validateOptionalReads } from "./optional";
import { validateNames } from "./names";
import { validateStore, validateStoreFiles } from "./store";
import { validateFallbacks } from "./fallbacks";
import { collectDeclarations, type Declarations } from "./declarations";
import { publishableCopies, validateCapabilities } from "./capabilities";
import { validateMcpRunners } from "./mcp/runner";
import { validateTypeAnnotation } from "./types";
import { validateStatements } from "./flow/statements";

export function validateProgram(program: ProgramNode): void {
  const declarations = collectDeclarations(program);
  validateCapabilities(declarations);
  validateFallbacks(declarations.agents);
  validateMcpRunners(declarations.agents);
  const usedProviders = validateProviderReferences(declarations);
  validateDeclaredTypes(declarations);
  validateFlows(declarations, publishableCopies(program));
  requireProvidersUsed(declarations.providers, usedProviders);
  validateNames(program);
  validateOptionalReads(program);
}

/** Every `provider:` must name a declared one. Returns those in use. */
function validateProviderReferences({ agents, providers }: Declarations): Set<string> {
  const usedProviders = new Set<string>();
  for (const agent of agents) {
    const providerProp = agent.properties.find(
      (prop) => prop.name === "provider",
    );
    if (!providerProp) continue;

    const providerName = String(providerProp.value.value);
    if (!providers.has(providerName)) {
      semanticError(
        `SemanticError: Agent '${agent.name}' references an undeclared provider '${providerName}'.`,
      );
    }
    usedProviders.add(providerName);
  }
  return usedProviders;
}

/** Schema fields and api parameters must name types that exist. */
function validateDeclaredTypes({ schemas, schemasNames, apis, stores }: Declarations): void {
  for (const schema of schemas) {
    for (const field of schema.fields) {
      validateTypeAnnotation(
        field.fieldType,
        schemasNames,
        `Schema '${schema.name}' field '${field.name}'`,
      );
    }
  }
  for (const api of apis) {
    for (const param of api.params) {
      validateTypeAnnotation(param.type, schemasNames, `Api '${api.name}' parameter '${param.name}'`);
    }
    validateApi(api, schemasNames);
  }
  const byName = new Map(schemas.map((schema) => [schema.name, schema]));
  for (const store of stores) validateStore(store, byName);
  validateStoreFiles(stores);
}

function validateFlows({ flows, apis, servers, stores, schemas, declaredSymbols, schemasNames }: Declarations, publishable: ReadonlyMap<string, string>): void {
  const apiArity = new Map(apis.map((api) => [api.name, api.params.length]));
  const mcpTools = new Map([...servers].map(([name, server]) => [name, new Set(server.tools.map((tool) => tool.name))]));

  const storeFields = new Map(
    stores.map((store) => {
      const fields = schemas.find((schema) => schema.name === store.schema)!.fields;
      return [store.name, new Map(fields.map((field) => [field.name, field.fieldType]))];
    }),
  );

  const storePrivate = new Map(
    stores.map((store) => [store.name, new Set(schemas.find((schema) => schema.name === store.schema)!.fields.filter((field) => field.sensitive).map((field) => field.name))]),
  );

  const storeOptional = new Map(
    stores.map((store) => [store.name, new Set(schemas.find((schema) => schema.name === store.schema)!.fields.filter((field) => field.optional).map((field) => field.name))]),
  );

  for (const flow of flows) {
    const flowSymbols = new Map(declaredSymbols);
    for (const param of flow.params) {
      validateTypeAnnotation(
        param.type,
        schemasNames,
        `Flow '${flow.name}' parameter '${param.name}'`,
      );
      flowSymbols.set(param.name, "Parameter");
    }
    validateStatements(flow.body, {
      flowName: flow.name,
      declaredSymbols: flowSymbols,
      apiArity,
      mcpTools,
      storeFields,
      storePrivate,
      storeOptional,
      publishable,
      loopStack: [],
    });
  }
}

function requireProvidersUsed(providers: Set<string>, usedProviders: Set<string>): void {
  for (const provider of providers) {
    if (!usedProviders.has(provider)) {
      semanticError(
        `SemanticError: Provider '${provider}' declared but not used by any agent.`,
      );
    }
  }
}
