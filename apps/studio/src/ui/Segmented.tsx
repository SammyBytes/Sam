import { For } from "solid-js";
import "./segmented.css";

export type SegmentedProps<T extends string> = {
  /** What the choices are called for assistive technology. */
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
};

/** A short row of mutually exclusive views, like tabs inside a panel. */
export function Segmented<T extends string>(props: SegmentedProps<T>) {
  return (
    <div class="s-segmented" role="tablist" aria-label={props.label}>
      <For each={props.options}>
        {(option) => (
          <button type="button" role="tab" class="s-segmented__tab" aria-selected={props.value === option.id ? "true" : "false"} onClick={() => props.onChange(option.id)}>{option.label}</button>
        )}
      </For>
    </div>
  );
}
