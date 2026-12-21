import { createContext } from "solid-js";

/** What the canvas needs from the editor to offer a "+" on its arrows: whether to show them, and what a click does. */
export type AddAt = { enabled: () => boolean; open: (beforeId: string, x: number, y: number) => void; removeDraft: (id: string) => void };
export const AddContext = createContext<AddAt | undefined>(undefined);
