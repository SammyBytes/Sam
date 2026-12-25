import type { FlowNode, TypeAnnotation } from "@sam-lang/compiler";

type Converted = { ok: true; args: string[] } | { ok: false; error: string };

/** Whether an event body can fill this parameter. */
export function isSupported(type: TypeAnnotation): boolean {
  if (type.kind === "EnumType") return true;
  if (type.kind === "ArrayType") return type.elementType.kind === "BaseType" && isSupported(type.elementType);
  return ["string", "number", "boolean"].includes(type.name);
}

function fits(value: unknown, type: TypeAnnotation): boolean {
  if (type.kind === "EnumType") return typeof value === "string" && type.values.includes(value);
  if (type.kind === "ArrayType") return Array.isArray(value) && value.every((item) => fits(item, type.elementType));
  return typeof value === type.name && (type.name !== "number" || Number.isFinite(value));
}

/** Turns a JSON object into the arguments of `flow main`, or says why nothing may run. */
export function toArgs(flow: FlowNode, body: unknown): Converted {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "The body must be a JSON object." };

  const values = body as Record<string, unknown>;
  const unknown = Object.keys(values).find((key) => !flow.params.some((param) => param.name === key));
  if (unknown !== undefined) return { ok: false, error: `Unknown key '${unknown}'.` };

  const args: string[] = [];
  for (const param of flow.params) {
    const value = values[param.name];
    if (!Object.hasOwn(values, param.name)) return { ok: false, error: `Missing key '${param.name}'.` };
    if (!fits(value, param.type)) return { ok: false, error: `Key '${param.name}' has the wrong type.` };
    args.push(typeof value === "string" ? value : JSON.stringify(value));
  }
  return { ok: true, args };
}
