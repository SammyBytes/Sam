import { createSignal, For } from "solid-js";
import "./add.css";

/** After connecting a new step to a decision, loop or for-each: which side of it the step goes on. */
export function ConnectMenu(props: { at: { x: number; y: number }; ways: { label: string; slot: string | null }[]; onChoose: (slot: string | null) => void; onClose: () => void }) {
  const [active, setActive] = createSignal(0);
  const key = (event: KeyboardEvent) => {
    const count = props.ways.length;
    if (event.key === "Escape") props.onClose();
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive((active() + 1) % count); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((active() - 1 + count) % count); }
    else if (event.key === "Enter") { event.preventDefault(); props.onChoose(props.ways[active()]!.slot); }
  };
  return (
    <>
      <div class="add-menu__scrim" onPointerDown={props.onClose} />
      <div class="add-menu" style={{ left: `${Math.min(props.at.x, window.innerWidth - 300)}px`, top: `${Math.min(props.at.y, window.innerHeight - 200)}px` }} role="menu" aria-label="Where does it go?" tabindex="-1" ref={(el) => queueMicrotask(() => el.focus())} onKeyDown={key}>
        <p class="add__title">Where does it go?</p>
        <ul class="add-menu__list">
          <For each={props.ways}>
            {(way) => (
              <li><button type="button" role="menuitem" class="add-menu__item" data-active={props.ways.indexOf(way) === active()} onClick={() => props.onChoose(way.slot)}><span class="add__label">{way.label}</span></button></li>
            )}
          </For>
        </ul>
      </div>
    </>
  );
}
