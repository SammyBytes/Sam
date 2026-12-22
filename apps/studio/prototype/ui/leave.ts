// Gives panels, menus, dialogs and cards a way out: when one is taken off the page, a copy that nothing can touch fades
// where it was. It watches the page, so no component has to delay its own removal.

const LEAVING = ".bench, .palette, .scrim, .toast, .card, .loop";
const MS = 180;

export function animateLeaving(root: HTMLElement): void {
  new MutationObserver((records) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const { target, removedNodes } of records) {
      for (const node of removedNodes) {
        // still connected: it was only moved
        if (!(node instanceof HTMLElement) || node.isConnected || !target.isConnected) continue;
        if (!node.matches(LEAVING) || node.classList.contains("leaving")) continue;
        const copy = node.cloneNode(true) as HTMLElement;
        copy.classList.add("leaving");
        copy.setAttribute("inert", "");
        copy.setAttribute("aria-hidden", "true");
        // nothing that looks a card up by its id may find the copy
        copy.removeAttribute("data-card");
        target.appendChild(copy);
        setTimeout(() => copy.remove(), MS);
      }
    }
  }).observe(root, { childList: true, subtree: true });
}
