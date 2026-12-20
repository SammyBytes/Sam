import type { JSX } from "@solidjs/web";
import "./panel.css";

/** A raised surface with an optional header. */
export function Panel(props: { title?: string; actions?: JSX.Element; children?: JSX.Element }) {
  return (
    <section class="s-panel">
      {(props.title || props.actions) && (
        <header class="s-panel__header">
          <h2 class="s-panel__title">{props.title}</h2>
          {props.actions}
        </header>
      )}
      <div class="s-panel__body">{props.children}</div>
    </section>
  );
}
