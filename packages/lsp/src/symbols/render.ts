/** Types and values written back in Sam syntax. */

import type { AgentPropertyType, CapabilityPropertyValue, ProviderTypes, TypeAnnotation, TypeRef } from "@sam-lang/compiler";

type PropertyValue = AgentPropertyType | ProviderTypes | CapabilityPropertyValue;

/** Renders a type annotation in canonical Sam syntax for details and hovers. */
export function formatTypeAnnotation(type: TypeAnnotation): string {
  switch (type.kind) {
    case "BaseType":
      return type.name;
    case "ArrayType":
      return `${formatTypeAnnotation(type.elementType)}[]`;
    case "EnumType":
      return type.values.map((value) => JSON.stringify(value)).join(" | ");
  }
}

/** Renders a declaration property value for details and hovers. */
export function renderPropertyValue(value: PropertyValue): string {
  switch (value.type) {
    case "Identifier":
      return String(value.value);
    case "StringLiteral":
      return JSON.stringify(value.value);
    case "NumberLiteral":
      return String(value.value);
    case "DurationLiteral":
      return `${value.value}ms`;
    case "BooleanLiteral":
      return String(value.value);
    case "EnvLiteral":
      return `env(${JSON.stringify(value.value)})`;
    case "CapabilityList":
      return `[${value.value.join(", ")}]`;
    case "StringList":
      return `[${value.value.map((item) => JSON.stringify(item)).join(", ")}]`;
    case "PermissionsBlock": {
      const entries: string[] = [];
      const block = value.value;
      if (block.allowedModels !== undefined) {
        entries.push(`allowed_models: ${JSON.stringify(block.allowedModels)}`);
      }
      if (block.allowWrites !== undefined) {
        entries.push(`allow_writes: ${String(block.allowWrites)}`);
      }
      if (block.allowPaths !== undefined) {
        entries.push(`allow_paths: ${JSON.stringify(block.allowPaths)}`);
      }
      if (block.allowCommands !== undefined) {
        entries.push(`allow_commands: ${String(block.allowCommands)}`);
      }
      if (block.allowWeb !== undefined) {
        entries.push(`allow_web: ${String(block.allowWeb)}`);
      }
      if (block.auth !== undefined) {
        entries.push(`auth: ${block.auth}`);
      }
      return entries.length > 0 ? `{ ${entries.join(", ")} }` : "{}";
    }
  }
}

/** Renders a semantic type for hovers. */
export function formatTypeRef(type: TypeRef): string {
  switch (type.kind) {
    case "array":
      return `${type.elementType ? formatTypeRef(type.elementType) : "unknown"}[]`;
    case "enum":
      return (type.values ?? []).map((value) => JSON.stringify(value)).join(" | ");
    case "check-result":
      return "{ ok: boolean, exit_code: number, output_tail: string }";
    case "primitive":
    case "schema":
    case "unknown":
      return type.name ?? "unknown";
  }
}
