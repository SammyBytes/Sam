import { createSignal } from "solid-js";
import { keychain } from "./keys";
import { PROVIDERS, type ProviderId, providerOf } from "../core/providers";
import { tr } from "../i18n";

export type Where = "env" | "file" | "keychain";

const [found, setFound] = createSignal<{ file: string; set: Record<string, Where> }>({ file: "", set: {} });

export const envState = found;

const names = () => PROVIDERS.flatMap((p) => p.env.map((v) => v.name));

// Without the key server (a packaged build) the address answers with a page, not with JSON.
const served = (res: Response) => res.ok && (res.headers.get("content-type") ?? "").includes("application/json");

export async function loadEnv(): Promise<void> {
  const keys = keychain();
  if (keys) {
    const saved = await keys.saved(names()).catch(() => []);
    setFound({ file: "", set: Object.fromEntries(saved.map((name) => [name, "keychain" as const])) });
    return;
  }
  const res = await fetch(`/api/env?names=${names().join(",")}`).catch(() => null);
  if (res && served(res)) setFound(await res.json());
}

/** Saves one variable (to the keychain in the app, to `.env` on its own); returns what went wrong, if anything did. */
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
  const res = await fetch("/api/env", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, value }) }).catch(() => null);
  if (res && !res.ok) return await res.text();
  if (!res || !served(res)) return tr("test-run-keys");
  await loadEnv();
  return "";
}

/** The variables a provider cannot work without and that are not defined. */
export const missingFor = (id: ProviderId): string[] => providerOf(id).env.filter((v) => !v.optional && !found().set[v.name]).map((v) => v.name);
