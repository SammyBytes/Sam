import { createSignal } from "solid-js";
import { keychain } from "./keys";
import { PROVIDERS, type ProviderId, providerOf } from "../core/providers";
import { tr } from "../i18n";

export type Where = "env" | "file" | "keychain";

const [found, setFound] = createSignal<{ file: string; set: Record<string, Where> }>({ file: "", set: {} });

export const envState = found;

const names = () => PROVIDERS.flatMap((p) => p.env.map((v) => v.name));

export async function loadEnv(): Promise<void> {
  const keys = keychain();
  if (!keys) return;
  const saved = await keys.saved(names()).catch(() => []);
  setFound({ file: "", set: Object.fromEntries(saved.map((name) => [name, "keychain" as const])) });
}

/** Saves one variable to the system keychain; returns what went wrong, if anything did. */
export async function saveEnv(name: string, value: string): Promise<string> {
  const keys = keychain();
  if (keys) {
    try {
      await keys.save(name, value);
    } catch (error) {
      return String(error);
    }
    await loadEnv();
    return "";
  }
  return tr("test-run-keys");
}

/** The variables a provider cannot work without and that are not defined. */
export const missingFor = (id: ProviderId): string[] => providerOf(id).env.filter((v) => !v.optional && !found().set[v.name]).map((v) => v.name);
