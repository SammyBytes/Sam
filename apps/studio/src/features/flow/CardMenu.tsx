import { createSignal, For, onCleanup } from "solid-js";
import { type CardAction, SHORTCUTS } from "../../graph/add-context";
import "../add/add.css";

type Item = { action: CardAction; label: string; keys?: string };

/** Everything that can be done to one step, with the keys that do it. Arrows move, Enter chooses, Escape closes. */
export function CardMenu(props: { at: { x: number; y: number }; agent: boolean; canPaste: boolean; onChoose: (action: CardAction) => void; onClose: () => void }) {
  const items = (): Item[] => [
    { action: "open", label: "Open", keys: SHORTCUTS.open },
    ...(props.agent ? [{ action: "rename" as const, label: "Rename agent", keys: SHORTCUTS.rename }] : []),
    { action: "duplicate", label: "Duplicate", keys: SHORTCUTS.duplicate },
    { action: "copy", label: "Copy", keys: SHORTCUTS.copy },
    ...(props.canPaste ? [{ action: "paste" as const, label: "Paste after", keys: SHORTCUTS.paste }] : []),
    { action: "wrap", label: "Put inside a decision or loop…" },
    { action: "tidy", label: "Tidy up the flow" },
    { action: "delete", label: "Delete", keys: SHORTCUTS.delete },
  ];
  const before = document.activeElement as HTMLElement | null;
  // After the menu is gone: focusing while it is being taken down writes state from inside that (an error).
  onCleanup(() => queueMicrotask(() => before?.focus?.()));
  let menu!: HTMLDivElement;
  const entries = () => [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  // The menu is placed where it was asked for, then pulled back inside the window by its real size.
  const [spot, setSpot] = createSignal(props.at);
  const place = (el: HTMLDivElement) => {
    menu = el;
    queueMicrotask(() => {
      const { width, height } = el.getBoundingClientRect();
      setSpot({ x: Math.max(0, Math.min(props.at.x, window.innerWidth - width)), y: Math.max(0, Math.min(props.at.y, window.innerHeight - height)) });
      entries()[0]?.focus();
    });
  };
  // The focused item is the one Enter runs (the button does that itself); arrows move the focus.
  const key = (event: KeyboardEvent) => {
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") all[(at + 1) % all.length]?.focus();
    else if (event.key === "ArrowUp") all[(at - 1 + all.length) % all.length]?.focus();
    else if (event.key === "Escape" || event.key === "Tab") props.onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <>
      <div class="add-menu__scrim" onPointerDown={props.onClose} />
      <div class="add-menu card-menu" style={{ left: `${spot().x}px`, top: `${spot().y}px` }} role="menu" aria-label="Step actions" ref={place} onKeyDown={key}>
        <ul class="add-menu__list">
          <For each={items()}>
            {(item) => (
              <li>
                <button type="button" role="menuitem" tabindex="-1" class="add-menu__item card-menu__item" onPointerEnter={(event) => event.currentTarget.focus()} onClick={() => props.onChoose(item.action)}>
                  <span class="add__label">{item.label}</span>
                  {item.keys && <kbd class="card-menu__keys">{item.keys}</kbd>}
                </button>
              </li>
            )}
          </For>
        </ul>
      </div>
    </>
  );
}
