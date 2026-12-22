// Which variables are defined, and saving new ones. The page only ever learns names: values stay on this machine.

import { createSignal } from "solid-js";
import { PROVIDERS, providerOf, type ProviderId } from "./providers";

export type Where = "env" | "file";
const [found, setFound] = createSignal<{ file: string; set: Record<string, Where> }>({ file: "", set: {} });
export const envState = found;

const names = () => PROVIDERS.flatMap((p) => p.env.map((v) => v.name));
export async function loadEnv(): Promise<void> {
  const res = await fetch(`/api/env?names=${names().join(",")}`);
  if (res.ok) setFound(await res.json());
}
/** Saves one variable to the `.env` file; returns what went wrong, if anything did. */
export async function saveEnv(name: string, value: string): Promise<string> {
  const res = await fetch("/api/env", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, value }) });
  if (!res.ok) return await res.text();
  await loadEnv();
  return "";
}
/** The variables a provider cannot work without and that are not defined. */
export const missingFor = (id: ProviderId): string[] => providerOf(id).env.filter((v) => !v.optional && !found().set[v.name]).map((v) => v.name);
