import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { rankCommands, showShortcut, suggestCommands, type Command } from "../../domain/commands";
import "./palette.css";

const mac = /Mac|iPhone|iPad/.test(navigator.platform);

/** Type to find anything the app can do. Arrows choose, Enter runs, Esc closes and gives the focus back. */
export function CommandPalette(props: { commands: Command[]; uses: Record<string, number>; onUse: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const typing = () => query().trim() !== "";
  // Before typing: the five most used. Typing: everything that matches, best first.
  const results = createMemo(() => (typing() ? rankCommands(props.commands, query()) : suggestCommands(props.commands, props.uses)));
  let input!: HTMLInputElement;

  // Give the focus back to what had it when the palette opened.
  const before = document.activeElement as HTMLElement | null;
  onSettled(() => {
    input.focus();
  });
  // After the palette is gone: focusing now would run other components' focus handlers inside this cleanup, where they may not write state.
  onCleanup(() => {
    setTimeout(() => before?.focus?.());
  });

  createEffect(active, (index) => {
    document.getElementById(`palette-option-${index}`)?.scrollIntoView({ block: "nearest" });
  });

  const choose = (command: Command | undefined) => {
    if (!command) return;
    props.onClose();
    props.onUse(command.id);
    command.run();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const count = results().length;
    if (event.key === "Escape") return props.onClose();
    if (event.key === "ArrowDown" && count) setActive((active() + 1) % count);
    else if (event.key === "ArrowUp" && count) setActive((active() - 1 + count) % count);
    else if (event.key === "Enter") choose(results()[active()]);
    else return;
    event.preventDefault();
  };

  return (
    <div class="palette" role="presentation" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div class="palette__box" role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={onKeyDown}>
        <input
          ref={input}
          class="palette__input"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={results().length ? `palette-option-${active()}` : undefined}
          placeholder="Type a command or the name of a card"
          value={query()}
          onInput={(e) => { setQuery(e.currentTarget.value); setActive(0); }}
        />
        <h2 class="palette__heading">{typing() ? "Matches" : "Most used"}</h2>
        <ul class="palette__list" id="palette-list" role="listbox">
          <For each={results()} keyed={false}>
            {(command, index) => (
              <li
                id={`palette-option-${index}`}
                class={["palette__option", { "palette__option--active": index === active() }]}
                role="option"
                aria-selected={index === active() ? "true" : "false"}
                onPointerMove={() => setActive(index)}
                onClick={() => choose(command())}
              >
                <span class="palette__title">{command().title}</span>
                <span class="palette__group">{command().group}</span>
                <Show when={command().keys}><kbd class="palette__keys">{showShortcut(command().keys!, mac)}</kbd></Show>
              </li>
            )}
          </For>
          <Show when={!results().length}><li class="palette__empty" role="presentation">Nothing matches "{query().trim()}".</li></Show>
        </ul>
      </div>
    </div>
  );
}
