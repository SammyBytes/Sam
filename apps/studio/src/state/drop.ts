import { createSignal, onCleanup } from "solid-js";
import type { SamHost } from "../host";

const isFlow = (path: string): boolean => path.toLowerCase().endsWith(".sb");
const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/**
 * Opening a flow by dropping it on the window.
 * `over()` tells what the file being dragged would do: `open`, or `refuse` when it is not a `.sb`.
 * `rejected()` is why the last drop did nothing, until dismissed.
 */
export function createFileDrop(host: SamHost, options: { open: (path: string) => void; canOpen: () => boolean }) {
  const [over, setOver] = createSignal<"open" | "refuse" | null>(null);
  const [rejected, setRejected] = createSignal<string | null>(null);

  const stop = host.onFileDrag(({ type, paths }) => {
    if (type === "leave") return setOver(null);
    const flow = paths.find(isFlow);
    if (type === "enter") return setOver(flow && options.canOpen() ? "open" : "refuse");
    setOver(null);
    if (!flow) return setRejected(paths.length ? `${basename(paths[0]!)} is not a .sb file.` : "Drop a .sb file to open it.");
    if (!options.canOpen()) return setRejected("Stop the run before opening another flow.");
    setRejected(null);
    options.open(flow);
  });
  onCleanup(stop);

  return { over, rejected, dismiss: () => setRejected(null) };
}
