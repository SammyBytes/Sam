// What the computer's agents can run. Asking them takes seconds (each is a program to start), and opening a
// project used to wait for it: the last answer now serves at once, and a new one replaces it behind.
import { type Installed } from "../core/providers";

export type Looked = { id: string; models?: string[] };

const KEPT = "sam-studio:models";
/** Within this, the last answer is good enough not to ask again. */
const FRESH_MS = 60_000;

export function detected<T extends Looked>(ask: () => Promise<T[]>, store: Pick<Storage, "getItem" | "setItem">, clock: () => number = Date.now) {
  let going: Promise<T[]> | undefined;
  let asked = -FRESH_MS;
  const modelsOf = (found: Looked[]): Installed => Object.fromEntries(found.map((a) => [a.id, a.models ?? []]));
  /** Looks now; whoever asks while it is looking shares the answer. */
  const look = (): Promise<T[]> => (going ??= ask().then((found) => {
    asked = clock();
    store.setItem(KEPT, JSON.stringify(modelsOf(found)));
    return found;
  }).finally(() => { going = undefined; }));
  const models = (): Promise<Installed> => {
    const kept = store.getItem(KEPT);
    if (!kept) return look().then(modelsOf, () => ({}));
    // a model may have been downloaded since: looked at again, for the next project
    if (clock() - asked >= FRESH_MS) void look().catch(() => {});
    return Promise.resolve(JSON.parse(kept) as Installed);
  };
  return { look, models };
}
