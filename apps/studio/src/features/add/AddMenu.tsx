import { createMemo, createSignal, For, Show } from "solid-js";
import { type Addable, addableGroups, filterGroups } from "../../domain/addable";
import type { Library } from "../../domain/library";
import { agentNameProblem } from "../../domain/rewrite/declarations";
import type { NewStep } from "../../domain/rewrite/insert";
import "./add.css";

/** What was chosen: a step to add, or a new agent to declare (with that name) and call. */
export type Choice = { step: NewStep } | { newAgent: string };

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * A small search over everything that can be added at one place of the flow. Typing narrows the list;
 * a name that matches no agent can be created on the spot. Arrow keys and Enter pick, Escape closes.
 */
export function AddMenu(props: { at: { x: number; y: number }; library: Library | null; onPick: (choice: Choice) => void; onClose: () => void }) {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const groups = createMemo(() => filterGroups(addableGroups(props.library), query()));
  const typed = () => query().trim();
  /** Offered when the text could be a new agent's name and no agent already has it. */
  const creatable = () => typed() !== "" && NAME.test(typed()) && !(props.library?.agents ?? []).some((a) => a.name === typed()) && agentNameProblem({ body: [] }, typed()) === null;
  const entries = createMemo((): { key: string; label: string; hint: string; choice: Choice }[] => [
    ...(creatable() ? [{ key: "new", label: `Create agent "${typed()}"`, hint: "A new AI that does one job", choice: { newAgent: typed() } as Choice }] : []),
    ...groups().flatMap((g) => g.items.map((item: Addable) => ({ key: item.id, label: item.label, hint: item.hint, choice: { step: item.step } as Choice }))),
  ]);
  const key = (event: KeyboardEvent) => {
    const count = entries().length;
    if (event.key === "Escape") props.onClose();
    else if (event.key === "ArrowDown" && count) { event.preventDefault(); setActive((active() + 1) % count); }
    else if (event.key === "ArrowUp" && count) { event.preventDefault(); setActive((active() - 1 + count) % count); }
    else if (event.key === "Enter" && count) { event.preventDefault(); props.onPick(entries()[Math.min(active(), count - 1)]!.choice); }
  };
  // Kept inside the window: it opens where the "+" was, moved back if it would run off an edge.
  const place = () => ({ left: `${Math.min(props.at.x, window.innerWidth - 300)}px`, top: `${Math.min(props.at.y, window.innerHeight - 360)}px` });
  return (
    <>
      <div class="add-menu__scrim" onPointerDown={props.onClose} />
      <div class="add-menu" style={place()} role="dialog" aria-label="Add a step here">
        <input ref={(el) => queueMicrotask(() => el.focus())} class="add-menu__search" placeholder="Search, or type a name for a new agent" aria-label="Search steps" value={query()} onInput={(e) => { setQuery(e.currentTarget.value); setActive(0); }} onKeyDown={key} />
        <ul class="add-menu__list">
          <For each={entries()}>
            {(entry, index) => (
              <li>
                <button type="button" class="add-menu__item" data-active={index() === active()} onPointerEnter={() => setActive(index())} onClick={() => props.onPick(entry.choice)}>
                  <span class="add__label">{entry.label}</span>
                  <span class="add__note">{entry.hint}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
        <Show when={entries().length === 0}><p class="add__hint">Nothing matches. A new agent's name uses letters, numbers and underscores, starts with a letter and has no spaces.</p></Show>
      </div>
    </>
  );
}
