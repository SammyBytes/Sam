// The three layouts being compared.

import { Show, createSignal } from "solid-js";
import { bindSearch } from "./search";
import { Group, Icon, Results, Tile, type PATHS } from "./parts";
import { matching, missing, pinned, recent } from "./projects";
import { collapsed, current, go, openFolder, openProject, page, projects, providers, searching, setCollapsed, setCreating, setSearching, type Page } from "./state";

const missingKeys = () => missing(providers());

function Item(props: { icon: keyof typeof PATHS; label: string; to?: Page; badge?: number; compact?: boolean; primary?: boolean; onClick?: () => void }) {
  return (
    <button type="button" class={["item", { "item--primary": props.primary }]} title={props.compact ? props.label : undefined} aria-label={props.badge ? `${props.label}, ${props.badge} missing` : props.label} aria-current={props.to && page() === props.to ? "page" : undefined} onClick={() => (props.to ? go(props.to) : props.onClick?.())}>
      <Icon name={props.icon} />
      <Show when={!props.compact}><span>{props.label}</span></Show>
      <Show when={props.badge}><em class="badge" title={`${props.badge} key missing`}>{props.compact ? "" : `${props.badge} missing`}</em></Show>
    </button>
  );
}

function Foot(props: { compact?: boolean }) {
  return (
    <div class="foot">
      <Item compact={props.compact} icon="key" label="API keys" to="keys" badge={missingKeys()} />
      <Item compact={props.compact} icon="gear" label="Settings" to="settings" />
      <Item compact={props.compact} icon="help" label="Help" to="help" />
    </div>
  );
}

/** Starting something is one quiet button: the big one lives on Home, where there is room for it. */
function AddMenu() {
  const [shown, setShown] = createSignal(false);
  const run = (what: () => void) => { setShown(false); what(); };
  return (
    <div class="add-menu" onFocusOut={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setShown(false); }} onKeyDown={(e) => { if (e.key === "Escape") { setShown(false); (e.currentTarget as HTMLElement).querySelector("button")!.focus(); } }}>
      <button type="button" class="tool" aria-label="New or open project" title="New or open project" aria-haspopup="menu" aria-expanded={shown() ? "true" : "false"} onClick={(e) => { (e.currentTarget as HTMLElement).focus(); setShown(!shown()); }}><Icon name="plus" /></button>
      <Show when={shown()}>
        <ul class="popup popup--add" role="menu">
          <li role="none"><button type="button" role="menuitem" onClick={() => run(() => setCreating(true))}>New project<kbd>Ctrl N</kbd></button></li>
          <li role="none"><button type="button" role="menuitem" onClick={() => run(openFolder)}>Open folder…</button></li>
        </ul>
      </Show>
    </div>
  );
}

export function Sidebar() {
  const [text, setText] = createSignal("");
  return (
    <nav class="side" data-collapsed={collapsed() ? "" : undefined} aria-label="Menu">
      <header class="side__head">
        <Show when={!collapsed()}><b>Sam Studio</b></Show>
        <AddMenu />
        <button type="button" class="tool" aria-label={collapsed() ? "Expand menu" : "Collapse menu"} title={collapsed() ? "Expand menu (Ctrl B)" : "Collapse menu (Ctrl B)"} onClick={() => setCollapsed(!collapsed())}><Icon name="panel" /></button>
      </header>
      <div class="side__top">
        <Item compact={collapsed()} icon="home" label="Home" to="home" />
      </div>
      <Show when={!collapsed() && projects().length}>
        <label class="search"><Icon name="search" /><input ref={bindSearch} placeholder="Search  (Ctrl K)" aria-label="Search projects" value={text()} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => { const first = matching(projects(), e.currentTarget.value)[0]; if (e.key === "Escape") { setText(""); e.currentTarget.blur(); } else if (e.key === "Enter" && e.currentTarget.value && first) { setText(""); openProject(first.id); } }} /></label>
      </Show>
      <div class="side__list">
        <Show when={!text() || collapsed()} fallback={<Results text={text()} />}>
          <Group title="Pinned" items={pinned(projects())} compact={collapsed()} />
          <Group title="Recent" items={recent(projects(), 8)} compact={collapsed()} />
        </Show>
      </div>
      <Show when={!collapsed() && !text() && projects().length > 1}><button type="button" class="link" onClick={() => go("home")}>View all {projects().length} projects</button></Show>
      <Foot compact={collapsed()} />
    </nav>
  );
}

export function Rail() {
  const [text, setText] = createSignal("");
  return (
    <>
      <nav class="rail" aria-label="Menu">
        <Item compact icon="plus" label="New project" primary onClick={() => setCreating(true)} />
        <Item compact icon="home" label="Home" to="home" />
        <Item compact icon="folder" label="Open…" onClick={openFolder} />
        <Item compact icon="grid" label="Projects" onClick={() => setCollapsed(!collapsed())} />
        <Foot compact />
      </nav>
      <Show when={!collapsed()}>
        <aside class="panel" aria-label="Projects">
          <h1>Projects</h1>
          <label class="search"><Icon name="search" /><input placeholder="Search" aria-label="Search projects" value={text()} onInput={(e) => setText(e.currentTarget.value)} /></label>
          <div class="side__list">
            <Show when={!text()} fallback={<Results text={text()} />}>
              <Group title="Pinned" items={pinned(projects())} />
              <Group title="Recent" items={recent(projects(), 50)} />
            </Show>
          </div>
        </aside>
      </Show>
    </>
  );
}

export function Switcher() {
  const [text, setText] = createSignal("");
  const open = () => projects().find((p) => p.id === current());
  return (
    <header class="bar">
      <button type="button" class="bar__home" aria-label="Home" onClick={() => go("home")}><Icon name="home" /></button>
      <button type="button" class="switch" aria-expanded={searching() ? "true" : "false"} title="Ctrl K" onClick={() => { setText(""); setSearching(!searching()); }}>
        <Show when={open()} keyed fallback={<span>All projects</span>}>{(p) => <><Tile project={p} /><b>{p.name}</b></>}</Show>
        <Icon name="down" />
      </button>
      <span class="space" />
      <Item icon="key" label="API keys" to="keys" badge={missingKeys()} />
      <Item compact icon="gear" label="Settings" to="settings" />
      <Item compact icon="help" label="Help" to="help" />
      <Show when={searching()}>
        <div class="drop">
          <label class="search"><Icon name="search" /><input ref={(el) => setTimeout(() => el.focus())} placeholder="Find a project" aria-label="Find a project" value={text()} onInput={(e) => setText(e.currentTarget.value)} /></label>
          <div class="drop__list"><Results text={text()} most={8} /></div>
          <Item icon="plus" label="New project" primary onClick={() => { setSearching(false); setCreating(true); }} />
          <Item icon="folder" label="Open a folder…" onClick={openFolder} />
        </div>
      </Show>
    </header>
  );
}
