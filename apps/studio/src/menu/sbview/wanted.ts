// What a run of a `.sb` is handed from the keychain: for each variable the file reads, the project's own value or,
// for a provider's key, the one saved for every project. Only names go through here.
import { keychainName, usable } from "../../core/projectVars";
import { PROVIDERS } from "../../core/providers";
import { backend } from "../backend";

const SHARED = new Set(PROVIDERS.flatMap((p) => p.env.map((v) => v.name)));

/** Variable to the name it is saved under; what is saved nowhere is left to the computer's own. */
export async function wantedFor(folder: string, env: string[]): Promise<Record<string, string>> {
  // a name the keychain does not take would make it refuse the whole question
  const asked = env.flatMap((name) => [...(usable(name) ? [keychainName(folder, name)] : []), ...(SHARED.has(name) ? [name] : [])]);
  if (!asked.length) return {};
  const saved = new Set(await backend.savedKeys(asked).catch(() => []));
  return Object.fromEntries(env.flatMap((name) => {
    const found = [keychainName(folder, name), name].find((at) => saved.has(at));
    return found ? [[name, found]] : [];
  }));
}
