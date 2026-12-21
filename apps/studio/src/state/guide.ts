import { createSignal } from "solid-js";

const KEY = "sam-studio-tour-seen";
const [seen, setSeen] = createSignal(localStorage.getItem(KEY) === "yes");

/** Whether the person has been through the tour (or closed it): the start screen only invites those who have not. */
export { seen as tourSeen };

export function markTourSeen(): void {
  localStorage.setItem(KEY, "yes");
  setSeen(true);
}
