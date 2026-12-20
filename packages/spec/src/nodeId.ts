/** A 1-based source position, structurally compatible with diagnostics spans. */
export interface NodePosition {
  line: number;
  column: number;
}

/**
 * Stable identifier of a call site or control-flow node inside a flow.
 *
 * @remarks
 * The id is `Flow:line:column` of the first character of the node. Every host
 * that needs to talk about the same node (`sam plan --json`, generated code
 * instrumented for `sam run --events`, a visual editor) derives it here, so
 * the three always agree. It depends on the source position, so editing the
 * file may change it; consumers recompute it from a fresh plan.
 *
 * @param flow - Name of the flow that contains the node.
 * @param start - Start of the node's source span.
 * @returns For example `main:12:7`.
 */
export function nodeId(flow: string, start: NodePosition): string {
  return `${flow}:${start.line}:${start.column}`;
}
