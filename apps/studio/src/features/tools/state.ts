import { createSignal } from "solid-js";

const [open, setOpen] = createSignal(false);

export const toolsOpen = open;
export const showTools = () => setOpen(true);
export const hideTools = () => setOpen(false);
