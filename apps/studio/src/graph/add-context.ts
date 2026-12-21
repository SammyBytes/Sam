import { createContext } from "solid-js";

/** What can be done to a step of the flow from its card. */
export type CardAction = "open" | "rename" | "duplicate" | "copy" | "paste" | "wrap" | "tidy" | "delete";
/** The keys of the actions that have them, as shown to the person. */
export const SHORTCUTS = { open: "Enter", rename: "Space", duplicate: "Ctrl+D", copy: "Ctrl+C", paste: "Ctrl+V", delete: "Del" } as const;
/** A card that is a step of the flow (not Run, an empty place, a frame or a step not connected yet). */
export const isStepCard = (id: string): boolean => /^[^:#]+:\d+:\d+$/.test(id);

/** What the canvas needs from the editor: whether it is editing, and what its buttons do. */
export type AddAt = { enabled: () => boolean; open: (beforeId: string, x: number, y: number) => void; removeDraft: (id: string) => void; act: (id: string, action: CardAction) => void; menu: (id: string, x: number, y: number) => void };
export const AddContext = createContext<AddAt | undefined>(undefined);
