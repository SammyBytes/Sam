import { semanticError } from "@sam-lang/diagnostics";
import { posix } from "node:path";
import type { SchemaNode, StoreNode, TypeAnnotation } from "../ast";

/** Checks one `store` against the schemas the program declares. */
export function validateStore(store: StoreNode, schemas: ReadonlyMap<string, SchemaNode>): void {
  const fail = (reason: string): never => semanticError(`SemanticError: store '${store.name}' ${reason}`);
  if (!schemas.has(store.schema)) fail(`uses an undeclared schema '${store.schema}'.`);
}

/** Two stores in one file would share, and trim, each other's records. */
export function validateStoreFiles(stores: readonly StoreNode[]): void {
  const taken = new Map<string, string>();
  for (const store of stores) {
    if (store.provider !== "sqlite") continue;
    // lowercase and normalised: some file systems take these for the same file
    const file = posix.normalize((store.path ?? `.sam/store/${store.name}.db`).replaceAll("\\", "/")).toLowerCase();
    const other = taken.get(file);
    if (other) semanticError(`SemanticError: stores '${other}' and '${store.name}' use the same file.`);
    taken.set(file, store.name);
  }
}

/** Types a filter or `unique` can test for equality. */
export function isComparable(type: TypeAnnotation): boolean {
  return type.kind === "EnumType" || (type.kind === "BaseType" && ["string", "number", "boolean"].includes(type.name));
}
