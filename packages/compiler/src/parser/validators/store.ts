import { semanticError } from "@sam-lang/diagnostics";
import type { SchemaNode, StoreNode, TypeAnnotation } from "../ast";

/** Checks one `store` against the schemas the program declares. */
export function validateStore(store: StoreNode, schemas: ReadonlyMap<string, SchemaNode>): void {
  const fail = (reason: string): never => semanticError(`SemanticError: store '${store.name}' ${reason}`);
  if (!schemas.has(store.schema)) fail(`uses an undeclared schema '${store.schema}'.`);
}

/** Types a filter or `unique` can test for equality. */
export function isComparable(type: TypeAnnotation): boolean {
  return type.kind === "EnumType" || (type.kind === "BaseType" && ["string", "number", "boolean"].includes(type.name));
}
