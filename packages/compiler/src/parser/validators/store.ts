import { semanticError } from "@sam-lang/diagnostics";
import type { SchemaNode, StoreNode, TypeAnnotation } from "../ast";

/** Checks one `store` against the schemas the program declares. */
export function validateStore(store: StoreNode, schemas: ReadonlyMap<string, SchemaNode>): void {
  const fail = (reason: string): never => semanticError(`SemanticError: store '${store.name}' ${reason}`);
  const schema = schemas.get(store.schema) ?? fail(`uses an undeclared schema '${store.schema}'.`);

  if (store.unique === undefined) return;
  const field = schema.fields.find((item) => item.name === store.unique) ?? fail(`names '${store.unique}' as unique, which '${schema.name}' does not have.`);
  if (!isComparable(field.fieldType)) fail(`cannot use '${store.unique}' as unique: only string, number and boolean fields can be compared.`);
}

/** Types a filter or `unique` can test for equality. */
export function isComparable(type: TypeAnnotation): boolean {
  return type.kind === "EnumType" || (type.kind === "BaseType" && ["string", "number", "boolean"].includes(type.name));
}
