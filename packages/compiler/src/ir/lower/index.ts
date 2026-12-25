import type { FlowNode } from "../../parser/ast";
import type { FlowIR } from "../model";
import { collectDeclaredNames, createNameAllocator } from "./names";
import { lowerBody } from "./statement";

/**
 * Lowers one flow.
 *
 * @param flowNames - Flows of the program, so calls to them are recognized.
 */
export function lowerFlow(flow: FlowNode, flowNames: ReadonlySet<string> = new Set(), options: { instrument?: boolean } = {}): FlowIR {
  const body = lowerBody(flow.body, {
    flowNames,
    flowName: flow.name,
    instrument: options.instrument ?? false,
    temps: createNameAllocator(collectDeclaredNames(flow)),
    route: "flow",
  });
  return { name: flow.name, isPrivate: flow.isPrivate === true, params: flow.params.map(({ name, type }) => ({ name, type })), body };
}
