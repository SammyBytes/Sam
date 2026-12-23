// Gives the editor's frame the keychain.
import { backend } from "./backend";
import { checkKeys } from "./state";

window.studioKeys = {
  saved: (names) => checkKeys(names),
  save: async (name, value) => {
    await backend.saveKey(name, value);
    await checkKeys();
  },
};
