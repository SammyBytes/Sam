import { createDemoHost } from "./demo";
import { tauriHost } from "./tauri";
import type { SamHost } from "./types";

export type { FileDrag, Inspected, LoadResult, RunHandle, RunRequest, SamHost } from "./types";

/** Inside the desktop app: the real `sam`. In a plain browser (development): a fixed sample. */
export const defaultHost: SamHost = "__TAURI_INTERNALS__" in globalThis ? tauriHost : createDemoHost();
