import { Show } from "solid-js";
import { Icon } from "../../ui";
import "./drop.css";

/** Covers the window while a file is dragged over it, saying whether dropping will open it. */
export function DropOverlay(props: { over: "open" | "refuse" | null }) {
  return (
    <Show when={props.over}>
      <div class={["drop-overlay", `drop-overlay--${props.over}`]} aria-live="polite">
        <Icon name="folder" size="xl" />
        <p>{props.over === "open" ? "Drop to open this flow" : "Only .sb files can be opened"}</p>
      </div>
    </Show>
  );
}
