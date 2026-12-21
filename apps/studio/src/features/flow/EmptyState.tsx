import { For, Show } from "solid-js";
import type { ExampleInfo } from "../../domain/examples";
import { Button, Icon } from "../../ui";
import "./flow.css";

const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** What the window shows before any flow is open: open one, pick up where you left off, or try an example. */
export function EmptyState(props: {
  onOpen: () => void;
  /** The flow open last time, if there is one. */
  last?: string | null;
  onOpenLast?: () => void;
  examples?: (ExampleInfo & { path: string })[];
  onOpenExample?: (path: string) => void;
  /** Offered to people who have not taken the tour. */
  onTour?: () => void;
}) {
  return (
    <div class="flow-empty">
      <Icon name="folder" size="xl" />
      <h1 class="flow-empty__title">Open a flow</h1>
      <p class="flow-empty__hint">Choose a <code>.sb</code> file, or drop one here, to see its agents, checks and branches as a graph.</p>
      <div class="flow-empty__actions">
        <Button variant="primary" icon="folder" onClick={props.onOpen}>Open flow</Button>
        <Show when={props.last}>
          <Button variant="secondary" icon="file" onClick={() => props.onOpenLast?.()}>Reopen {basename(props.last!)}</Button>
        </Show>
      </div>
      <Show when={props.onTour}>
        <Button variant="ghost" size="sm" icon="help" onClick={() => props.onTour?.()}>New here? Take the one-minute tour</Button>
      </Show>
      <Show when={props.examples?.length}>
        <h2 class="flow-empty__heading">Or try an example</h2>
        <ul class="flow-examples">
          <For each={props.examples} keyed={false}>
            {(example) => (
              <li>
                <button class="flow-examples__item" type="button" onClick={() => props.onOpenExample?.(example().path)}>
                  <span class="flow-examples__title">{example().title}</span>
                  <span class="flow-examples__note">{example().note}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}
