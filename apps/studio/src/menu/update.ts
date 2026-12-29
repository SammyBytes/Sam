// Whether there is a newer Sam Studio, and installing it.
import { createSignal } from "solid-js";
import { backend } from "./backend";

export const [newer, setNewer] = createSignal<string | null>(null);
export const [updating, setUpdating] = createSignal(false);
export const [failed, setFailed] = createSignal(false);

/** Asked once, when the app opens. With no connection, or nothing published, nothing is said. */
export async function look(): Promise<void> {
  setNewer(await backend.checkUpdate().catch(() => null));
}

/** The app opens again by itself, so this only comes back when it could not. */
export async function update(): Promise<void> {
  setUpdating(true);
  setFailed(false);
  try {
    await backend.installUpdate();
  } catch (error) {
    console.error(error);
    setFailed(true);
  }
  setUpdating(false);
}
