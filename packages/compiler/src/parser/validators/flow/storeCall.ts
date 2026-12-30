import { semanticError } from "@sam-lang/diagnostics";
import type { StoreCallExpressionNode } from "../../ast";
import type { ValidationContext } from "../context";
import { isComparable } from "../store";

/** The fields a store call names must be those of its schema. */
export function validateStoreCall(call: StoreCallExpressionNode, ctx: ValidationContext): void {
  const fields = ctx.storeFields.get(call.store)!;
  const fail = (reason: string): never => semanticError(`SemanticError: Flow '${ctx.flowName}': '${call.store}.${call.operation}' ${reason}`);

  for (const { name } of call.fields) {
    const type = fields.get(name) ?? fail(`names '${name}', which its records do not have.`);
    if (call.operation !== "append" && !isComparable(type)) fail(`cannot filter by '${name}': only string, number and boolean fields can be compared.`);
  }

  if (call.operation !== "append" || call.record) return;
  const missing = [...fields.keys()].filter((name) => !ctx.storeOptional.get(call.store)!.has(name) && !call.fields.some((field) => field.name === name));
  if (missing.length > 0) fail(`must give every field; missing ${missing.map((name) => `'${name}'`).join(", ")}.`);
}
