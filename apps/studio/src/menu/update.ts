// Whether there is a newer Sam Studio, and installing it.
import { createSignal } from "solid-js";
import { backend } from "./backend";
import { busy } from "./running";

export const [newer, setNewer] = createSignal<string | null>(null);
export const [updating, setUpdating] = createSignal(false);
export const [downloaded, setDownloaded] = createSignal(false);
export const [failed, setFailed] = createSignal(false);

const KEY = "sam-check-updates";
export const [checks, setChecksSignal] = createSignal(typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "off");

export function setChecks(on: boolean): void {
  localStorage.setItem(KEY, on ? "on" : "off");
  setChecksSignal(on);
  if (on) void look();
  else setNewer(null);
}

/** Asked once, when the app opens, unless the person turned it off. With no connection, or nothing published, nothing
 *  is said. */
export async function look(): Promise<void> {
  if (typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "off") return;
  setNewer(await backend.checkUpdate().catch(() => null));
}

/** Downloads, then installs unless a run started meanwhile: opening the app again would cut its agents off.
 *  The app opens again by itself, so installing only comes back when it could not. */
export async function update(): Promise<void> {
  setUpdating(true);
  setFailed(false);
  try {
    if (!downloaded()) {
      await backend.downloadUpdate();
      setDownloaded(true);
    }
    // a signal written is read back after the next flush, so the runs are asked for only after an await
    await Promise.resolve();
    if (busy().length === 0) await backend.installUpdate();
  } catch (error) {
    console.error(error);
    setFailed(true);
  }
  setUpdating(false);
}
