import { For } from "solid-js";
import { Button } from "../../ui";
import "./flow.css";

/** Shown when a file has several public flows and sam cannot guess which one to draw. */
export function FlowPicker(props: { flows: string[]; onPick: (flow: string) => void }) {
  return (
    <div class="flow-empty">
      <h1 class="flow-empty__title">Which flow?</h1>
      <p class="flow-empty__hint">This file has more than one public flow.</p>
      <div class="flow-picker">
        <For each={props.flows}>
          {(flow) => <Button variant="secondary" icon="chevron" onClick={() => props.onPick(flow)}>{flow}</Button>}
        </For>
      </div>
    </div>
  );
}
