import { For, Show } from "solid-js";
import type { Tab } from "../../state/workspace";
import { Icon } from "../../ui";
import "./tabs.css";

const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** The open flows, one tab each. A dot marks a file with changes not saved yet. Shown from the first open flow. */
export function TabBar(props: { tabs: Tab[]; active: Tab | null; onSelect: (tab: Tab) => void; onClose: (tab: Tab) => void }) {
  return (
    <Show when={props.tabs.length > 0}>
      <div class="tabs" data-tour="tabs" role="tablist" aria-label="Open flows">
        <For each={props.tabs} keyed={false}>
          {(tab) => {
            const path = () => tab().flow.result()?.path ?? "";
            const name = () => (path() ? basename(path()) : "Flow");
            const selected = () => props.active === tab();
            return (
              <div class={["tabs__tab", { "tabs__tab--active": selected() }]}>
                <button
                  type="button"
                  role="tab"
                  class="tabs__label"
                  aria-selected={selected() ? "true" : "false"}
                  title={path()}
                  onClick={() => props.onSelect(tab())}
                >
                  <span class="tabs__name">{name()}</span>
                  <Show when={tab().flow.unsaved()}><span class="tabs__dot" role="img" aria-label="Unsaved changes" /></Show>
                </button>
                <button type="button" class="tabs__close" aria-label={`Close ${name()}`} title="Close" onClick={() => props.onClose(tab())}>
                  <Icon name="x" size="sm" />
                </button>
              </div>
            );
          }}
        </For>
      </div>
    </Show>
  );
}
