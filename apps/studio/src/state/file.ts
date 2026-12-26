// The `.sb` of the person's own that is open, if the project is one: its text and where each card comes from in it.
import { type Source } from "../core/source";

export type Opened = Source & { text: string };

let opened: Opened | undefined;
export const openedFile = () => opened;
export const setOpenedFile = (file: Opened) => (opened = file);
