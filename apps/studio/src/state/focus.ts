// The panel asks for the whole window. It may sit in a frame of the menu's, which only the menu can stretch.

export const FOCUS = "sam-focus";

export function askFocus(on: boolean): void {
  if (window.parent !== window) window.parent.postMessage({ type: FOCUS, on }, window.location.origin);
}
