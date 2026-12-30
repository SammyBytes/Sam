import { hardenProcess } from "../engine/harden";
import { protectSecrets } from "../engine/secrets";
import type { StoreDefinition } from "./types";

export * from "./types";
export { hasSensitive, mapSensitive } from "./seal";
export { storeLocation } from "./sqlite";
export { createStores, type StoreHost, type Stores } from "./store";

/** Called by generated code for each `store` declaration. */
export function defineStore(definition: StoreDefinition): StoreDefinition {
  // at once: an agent may start before the store is first used
  if (definition.keyEnv) {
    protectSecrets([process.env[definition.keyEnv]]);
    hardenProcess();
  }
  return definition;
}
export { distinct as sam$distinct, unique as sam$unique } from "./unique";
