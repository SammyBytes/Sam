import { lowerFlow } from "../../../ir";
import type { FlowNode, TypeAnnotation } from "../../../parser/ast";
import { emitBody } from "./emitStatement";

/**
 * Emits the TypeScript function for one `.sb` flow.
 *
 * @param flowNode - Flow declaration from the AST.
 * @param flowNames - Public flows, so calls to them are awaited.
 */
export function generateFlow(
  flowNode: FlowNode,
  flowNames: Set<string> = new Set(),
  options: { instrument?: boolean } = {},
): string {
  const flow = lowerFlow(flowNode, flowNames, options);
  const params = flow.params.map(({ name, type }) => (type ? `${name}: ${emitTsType(type)}` : name)).join(", ");
  const exported = flow.isPrivate ? "" : "export ";

  return `${exported}async function ${flow.name}(${params}) {\n${emitBody(flow.body, 1).join("\n")}\n}`;
}

function emitTsType(type: TypeAnnotation): string {
  if (type.kind === "ArrayType") return `${emitTsType(type.elementType)}[]`;
  if (type.kind === "EnumType") return type.values.map((value) => JSON.stringify(value)).join(" | ");
  return type.name;
}
