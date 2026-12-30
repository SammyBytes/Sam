import type { StoreDefinition } from "./types";

export * from "./types";
export { createStores, type StoreHost, type Stores } from "./store";

/** Called by generated code for each `store` declaration. */
export function defineStore(definition: StoreDefinition): StoreDefinition {
  return definition;
}
