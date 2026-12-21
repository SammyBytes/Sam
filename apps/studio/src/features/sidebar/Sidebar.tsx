import { For, Show } from "solid-js";
import type { ExampleInfo } from "../../domain/examples";
import { sidebarOpen, toggleSidebar } from "../../state/settings";
import { Icon, type IconName } from "../../ui";
import "./sidebar.css";

const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

type ItemProps = { icon: IconName; label: string; onClick: () => void; disabled?: boolean; current?: boolean };

/** One row of the menu: an icon, and the label when the menu is expanded. */
function Item(props: ItemProps) {
  return (
    <button
      class={["sidebar__item", { "sidebar__item--current": props.current }]}
      type="button"
      disabled={props.disabled}
      title={sidebarOpen() ? undefined : props.label}
      aria-label={props.label}
      aria-current={props.current ? "page" : undefined}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      <Show when={sidebarOpen()}><span class="sidebar__label">{props.label}</span></Show>
    </button>
  );
}

/** The left menu: go home, make or open a project, jump to an example. Collapses to icons. */
export function Sidebar(props: {
  /** Whether a flow is on screen (so "Home" has somewhere to leave). */
  hasFlow: boolean;
  /** A run is in progress: leaving would orphan it. */
  busy: boolean;
  last: string | null;
  examples: (ExampleInfo & { path: string })[];
  onHome: () => void;
  onNewProject: () => void;
  onOpen: () => void;
  onOpenPath: (path: string) => void;
  onGuide: () => void;
  onLibrary: () => void;
}) {
  return (
    <nav class={["sidebar", { "sidebar--collapsed": !sidebarOpen() }]} aria-label="Menu">
      <div class="sidebar__group">
        <Item icon="home" label="Home" current={!props.hasFlow} disabled={!props.hasFlow || props.busy} onClick={props.onHome} />
        <Item icon="plus" label="New project" disabled={props.busy} onClick={props.onNewProject} />
        <Item icon="folder" label="Open flow" disabled={props.busy} onClick={props.onOpen} />
        <Show when={props.last}>
          <Item icon="file" label={`Reopen ${basename(props.last!)}`} disabled={props.busy} onClick={() => props.onOpenPath(props.last!)} />
        </Show>
      </div>
      <Show when={sidebarOpen() && props.examples.length}>
        <h2 class="sidebar__heading">Examples</h2>
        <div class="sidebar__group">
          <For each={props.examples} keyed={false}>
            {(example) => <Item icon="spark" label={example().title} disabled={props.busy} onClick={() => props.onOpenPath(example().path)} />}
          </For>
        </div>
      </Show>
      <div class="sidebar__spacer" />
      <Item icon="book" label="What it uses" disabled={!props.hasFlow} onClick={props.onLibrary} />
      <Item icon="help" label="Guide" onClick={props.onGuide} />
      <Item icon="panel" label={sidebarOpen() ? "Collapse menu" : "Expand menu"} onClick={toggleSidebar} />
    </nav>
  );
}
