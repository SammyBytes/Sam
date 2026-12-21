import { createSignal, For, Show } from "solid-js";
import "./field.css";

export type FieldProps = {
  id: string;
  label: string;
  /** Keep the label for screen readers but do not show it (a field that explains itself, like in a toolbar). */
  hideLabel?: boolean;
  value?: string;
  placeholder?: string;
  hint?: string;
  /** When set, the field is invalid and this text says how to fix it. */
  error?: string;
  disabled?: boolean;
  onInput?: (value: string) => void;
  /** Called when the person is done with the field (Enter in a one-line field, or moving out of it), not on every key. */
  onChange?: (value: string) => void;
  /** Names offered while typing: Ctrl+Space (or the down arrow) opens them, any other text can still be typed. One-line fields only. */
  suggestions?: string[];
  /** A taller box for longer text. */
  multiline?: boolean;
};

export function Field(props: FieldProps) {
  const [open, setOpen] = createSignal(false);
  const [active, setActive] = createSignal(0);
  const [typed, setTyped] = createSignal<string | null>(null);
  // The list is drawn over everything (fixed), so a panel that scrolls or clips its content cannot cut it off.
  const [place, setPlace] = createSignal({ top: 0, left: 0, width: 0 });
  const show = (on: boolean) => {
    if (on && input) {
      const box = input.getBoundingClientRect();
      setPlace({ top: box.bottom + 4, left: box.left, width: box.width });
    }
    setOpen(on);
  };
  let input: HTMLInputElement | undefined;
  const note = () => props.error ?? props.hint;
  const listId = () => `${props.id}-list`;
  const text = () => typed() ?? props.value ?? "";
  // Names that contain what is typed, but all of them when the box holds exactly one of them (it was just picked).
  const options = () => {
    const all = props.suggestions ?? [];
    const query = text().trim().toLowerCase();
    return !query || all.some((name) => name.toLowerCase() === query) ? all : all.filter((name) => name.toLowerCase().includes(query));
  };
  const pick = (name: string) => {
    if (input) input.value = name;
    setTyped(null);
    setOpen(false);
    props.onInput?.(name);
    props.onChange?.(name);
    input?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!props.suggestions?.length) return;
    if (event.code === "Space" && event.ctrlKey) {
      event.preventDefault();
      setActive(0);
      show(!open());
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open()) return show(true);
      const n = options().length;
      if (n) setActive((active() + (event.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (open() && event.key === "Enter" && options()[active()]) {
      event.preventDefault();
      pick(options()[active()]!);
    } else if (open() && event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
    }
  };
  return (
    <div class={["s-field", { "s-field--error": !!props.error }]}>
      <label class={["s-field__label", { "s-field__label--hidden": props.hideLabel }]} for={props.id}>{props.label}</label>
      {props.multiline ? (
        <textarea
          id={props.id}
          class="s-field__input s-field__input--long"
          value={props.value ?? ""}
          placeholder={props.placeholder}
          disabled={props.disabled}
          rows={4}
          aria-invalid={props.error ? "true" : undefined}
          aria-describedby={note() ? `${props.id}-note` : undefined}
          onInput={(e) => props.onInput?.(e.currentTarget.value)}
          onChange={(e) => props.onChange?.(e.currentTarget.value)}
        />
      ) : (
        <input
          id={props.id}
          ref={input}
          class="s-field__input"
          value={props.value ?? ""}
          placeholder={props.placeholder}
          disabled={props.disabled}
          role={props.suggestions?.length ? "combobox" : undefined}
          aria-expanded={props.suggestions?.length ? (open() ? "true" : "false") : undefined}
          aria-controls={props.suggestions?.length ? listId() : undefined}
          aria-activedescendant={open() && options()[active()] ? `${props.id}-opt-${active()}` : undefined}
          aria-invalid={props.error ? "true" : undefined}
          aria-describedby={note() ? `${props.id}-note` : undefined}
          onKeyDown={onKeyDown}
          onInput={(e) => {
            setTyped(e.currentTarget.value);
            setActive(0);
            props.onInput?.(e.currentTarget.value);
          }}
          onChange={(e) => props.onChange?.(e.currentTarget.value)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
        />
      )}
      <Show when={open() && options().length > 0}>
        <ul class="s-field__list" id={listId()} role="listbox" style={{ top: `${place().top}px`, left: `${place().left}px`, width: `${place().width}px` }} aria-label={`${props.label} suggestions`}>
          <For each={options()}>
            {(name, index) => (
              <li id={`${props.id}-opt-${index()}`} role="option" class={["s-field__option", { "s-field__option--active": index() === active() }]} aria-selected={index() === active() ? "true" : "false"} onMouseDown={(e) => { e.preventDefault(); pick(name); }}>{name}</li>
            )}
          </For>
        </ul>
      </Show>
      {note() && <p class="s-field__note" id={`${props.id}-note`}>{note()}</p>}
    </div>
  );
}
