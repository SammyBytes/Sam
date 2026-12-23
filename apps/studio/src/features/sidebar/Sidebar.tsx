import { For, Show, createSignal } from "solid-js";
import type { ExampleInfo } from "../../domain/examples";
import { ago, folderOf, hueOf, initials, projectName, sections, type Recent } from "../../domain/recents";
import { t } from "../../i18n";
import { sidebarOpen, toggleSidebar } from "../../state/settings";
import { Icon, type IconName } from "../../ui";
import "./sidebar.css";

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

type MenuAt = { x: number; y: number; back: HTMLElement; items: { label: string; run: () => void }[] };

/** A small menu under the button that opened it: arrows move; Escape, Tab or choosing go back there. */
function Popup(props: { at: MenuAt; onClose: () => void }) {
  const close = () => { const back = props.at.back; props.onClose(); setTimeout(() => back.isConnected && back.focus(), 0); };
  const keys = (event: KeyboardEvent) => {
    const items = [...(event.currentTarget as HTMLElement).querySelectorAll("button")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      items[(at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]!.focus();
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  return (
    <ul
      class="sidebar__popup"
      role="menu"
      style={{ left: `${props.at.x}px`, top: `${props.at.y}px` }}
      onKeyDown={keys}
      onFocusOut={(event) => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) props.onClose(); }}
    >
      <For each={props.at.items}>
        {(item, i) => (
          <li role="none">
            <button type="button" role="menuitem" ref={(el) => { if (i() === 0) setTimeout(() => el.focus(), 0); }} onClick={() => { close(); item.run(); }}>{item.label}</button>
          </li>
        )}
      </For>
    </ul>
  );
}

const HUES = 6;

type RowProps = { project: Recent; current: boolean; running: boolean; disabled: boolean; onOpen: () => void; onMenu: (button: HTMLElement) => void };

function Row(props: RowProps) {
  const name = () => projectName(props.project.file);
  const when = () => { const a = ago(props.project.at, Date.now()); return t(`ago-${a.unit}`, { count: a.count }); };
  return (
    <div class={["sidebar__project", { "sidebar__project--current": props.current }]} onContextMenu={(event) => { event.preventDefault(); props.onMenu(event.currentTarget.querySelector("button")!); }}>
      <button type="button" class="sidebar__open" disabled={props.disabled} title={folderOf(props.project.file)} aria-label={t(props.running ? "project-open-running" : "project-open", { name: name() })} aria-current={props.current ? "page" : undefined} onClick={props.onOpen}>
        <span class="sidebar__tile" data-hue={hueOf(name(), HUES)} aria-hidden="true">
          {initials(name())}
          <Show when={props.running}><i class="sidebar__running" /></Show>
        </span>
        <Show when={sidebarOpen()}>
          <span class="sidebar__text"><b>{name()}</b><small>{props.running ? t("project-running") : when()}</small></span>
        </Show>
      </button>
      <Show when={sidebarOpen()}>
        <button type="button" class="sidebar__more" aria-label={t("project-options", { name: name() })} aria-haspopup="menu" onClick={(event) => props.onMenu(event.currentTarget)}><Icon name="more" size="sm" /></button>
      </Show>
    </div>
  );
}

/** The left menu: go home, start something, get back to a project, jump to an example. Collapses to icons. */
export function Sidebar(props: {
  /** Whether a flow is on screen (so "Home" has somewhere to leave). */
  hasFlow: boolean;
  /** A run is in progress: leaving would orphan it. */
  busy: boolean;
  projects: Recent[];
  /** The file on screen, if any. */
  current: string | null;
  /** Files whose run is in progress. */
  running: string[];
  examples: (ExampleInfo & { path: string })[];
  onHome: () => void;
  onNewProject: () => void;
  onOpen: () => void;
  onOpenPath: (path: string) => void;
  onPin: (file: string) => void;
  onForget: (file: string) => void;
  onGuide: () => void;
  onLibrary: () => void;
}) {
  const [menu, setMenu] = createSignal<MenuAt | null>(null);
  const openMenu = (button: HTMLElement, items: MenuAt["items"]) => {
    const box = button.getBoundingClientRect();
    setMenu({ x: box.left, y: box.bottom, back: button, items });
  };
  const groups = () => sections(props.projects);
  const inFolder = (files: string[], project: Recent) => files.some((file) => folderOf(file) === folderOf(project.file));
  const rows = (list: Recent[]) => (
    <For each={list}>
      {(project) => (
        <Row
          project={project}
          current={props.current !== null && inFolder([props.current], project)}
          running={inFolder(props.running, project)}
          disabled={props.busy}
          onOpen={() => props.onOpenPath(project.file)}
          onMenu={(button) => openMenu(button, [
            { label: t(project.pinned ? "project-unpin" : "project-pin"), run: () => props.onPin(project.file) },
            { label: t("project-remove"), run: () => props.onForget(project.file) },
          ])}
        />
      )}
    </For>
  );
  return (
    <nav class={["sidebar", { "sidebar--collapsed": !sidebarOpen() }]} aria-label={t("menu-label")}>
      <div class="sidebar__head">
        <button type="button" class="sidebar__tool" aria-label={t("menu-add")} title={t("menu-add")} aria-haspopup="menu" disabled={props.busy} onClick={(event) => openMenu(event.currentTarget, [
          { label: t("menu-new-project"), run: props.onNewProject },
          { label: t("menu-open-flow"), run: props.onOpen },
        ])}><Icon name="plus" /></button>
        <button type="button" class="sidebar__tool" aria-label={t(sidebarOpen() ? "menu-collapse" : "menu-expand")} title={t(sidebarOpen() ? "menu-collapse" : "menu-expand")} onClick={toggleSidebar}><Icon name="panel" /></button>
      </div>
      <div class="sidebar__group">
        <Item icon="home" label={t("menu-home")} current={!props.hasFlow} disabled={!props.hasFlow || props.busy} onClick={props.onHome} />
      </div>
      <Show when={groups().pinned.length}>
        <div class="sidebar__group">
          <Show when={sidebarOpen()}><h2 class="sidebar__heading">{t("menu-pinned")}</h2></Show>
          {rows(groups().pinned)}
        </div>
      </Show>
      <Show when={groups().recent.length}>
        <div class="sidebar__group">
          <Show when={sidebarOpen()}><h2 class="sidebar__heading">{t("menu-recent")}</h2></Show>
          {rows(groups().recent)}
        </div>
      </Show>
      <Show when={sidebarOpen() && props.examples.length}>
        <div class="sidebar__group">
          <h2 class="sidebar__heading">{t("menu-examples")}</h2>
          <For each={props.examples} keyed={false}>
            {(example) => <Item icon="spark" label={example().title} disabled={props.busy} onClick={() => props.onOpenPath(example().path)} />}
          </For>
        </div>
      </Show>
      <div class="sidebar__spacer" />
      <Item icon="book" label={t("menu-library")} disabled={!props.hasFlow} onClick={props.onLibrary} />
      <Item icon="help" label={t("menu-guide")} onClick={props.onGuide} />
      <Show when={menu()} keyed>{(at) => <Popup at={at} onClose={() => setMenu(null)} />}</Show>
    </nav>
  );
}
