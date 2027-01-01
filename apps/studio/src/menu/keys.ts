// Gives the editor's frame the keychain.
import { brandOf } from "./AgentMark";
import { backend } from "./backend";
import { checkKeys, providers } from "./state";

window.studioKeys = {
  // a provider with any profile has its key, whatever that profile's variable is
  saved: async (names) => {
    const found = await checkKeys(names);
    return [...new Set([...found, ...providers().flatMap((p) => (p.env && p.profiles.length ? [p.env] : []))])];
  },
  profiles: (provider) => {
    const found = providers().find((p) => p.env && brandOf(p.name) === provider);
    const list = found?.profiles.map((x) => x.name) ?? [];
    return { names: list, usual: list.includes(found?.main ?? "") ? found!.main : list[0] };
  },
  models: (url, urlFrom, key) => backend.listModels(url, urlFrom, key),
  save: async (name, value) => {
    await backend.saveKey(name, value);
    await checkKeys();
  },
};
