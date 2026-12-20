import type { FlowNode } from "../../../parser/ast";
import { emitTsType, type GenerateContext } from "./context";
import { generateStatement } from "./generateStatement";
import { collectDeclaredNames, createNameAllocator } from "./names";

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
  const functionName = flowNode.name;
  const functionIsPrivate = flowNode.isPrivate;

  const functionParams = flowNode.params
    .map((param) => {
      const paramType = param.type ? `: ${emitTsType(param.type)}` : "";
      return `${param.name}${paramType}`;
    })
    .join(", ");

  const context: GenerateContext = {
    flowNames,
    flowName: flowNode.name,
    instrument: options.instrument ?? false,
    temps: createNameAllocator(collectDeclaredNames(flowNode)),
    returnMode: "flow",
  };

  const functionBody =
    flowNode.body.length === 0
      ? ""
      : flowNode.body
          .map((statement) => generateStatement(statement, 1, context))
          .join("\n");

  return `${!functionIsPrivate ? "export " : ""}async function ${functionName}(${functionParams}) {\n${functionBody}\n}`;
}
