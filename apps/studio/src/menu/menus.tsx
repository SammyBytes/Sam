// The three layouts being compared.

import { Layer } from "../ui/layers";
import { t } from "./i18n";
import { For, Show, createSignal } from "solid-js";
import { bindSearch, focusSearch } from "./search";
import { Group, Icon, Results, Tile, type PATHS } from "./parts";
import { AgentMark } from "./AgentMark";
import { AGENT_NAMES, agentState, matching, missing, pinned, recent } from "./projects";
import { agents, toggleMenu, collapsed, current, go, openFolder, openSb, openProject, page, projects, providers, searching, setCollapsed, setCreating, setSearching, type Page } from "./state";

const missingKeys = () => missing(providers());

function Item(props: { icon: keyof typeof PATHS; label: string; to?: Page; badge?: number; compact?: boolean; primary?: boolean; onClick?: () => void }) {
  return (
    <button type="button" class={["item", { "item--primary": props.primary }]} title={props.compact ? props.label : undefined} aria-label={props.badge ? t("with-missing", { label: props.label, count: props.badge }) : props.label} aria-current={props.to && page() === props.to ? "page" : undefined} onClick={() => (props.to ? go(props.to) : props.onClick?.())}>
      <Icon name={props.icon} />
      <Show when={!props.compact}><span>{props.label}</span></Show>
      <Show when={props.badge}><em class="badge" title={t("missing-title", { count: props.badge! })}>{props.compact ? "" : t("missing-badge", { count: props.badge! })}</em></Show>
    </button>
  );
}

function Foot(props: { compact?: boolean }) {
  return (
    <div class="foot">
      <Item compact={props.compact} icon="key" label={t("keys")} to="keys" badge={missingKeys()} />
      <Item compact={props.compact} icon="gear" label={t("settings")} to="settings" />
      <Item compact={props.compact} icon="learn" label={t("learn")} to="learn" />
      <Item compact={props.compact} icon="spark" label={t("news")} to="news" />
      <Item compact={props.compact} icon="help" label={t("help")} to="help" />
    </div>
  );
}

/** What this computer already has, at a glance. */
function Found() {
  return (
    <Show when={agents()?.length}>
      <button type="button" class="found" title={t("agents-here-title")} onClick={() => go("keys")}>
        <span>{t("agents-here")}</span>
        <For each={agents()}>{(a) => <span class="found__one" data-state={agentState(a)}><AgentMark id={a.id} />{AGENT_NAMES[a.id]}<em>{t(agentState(a))}</em></span>}</For>
      </button>
    </Show>
  );
}

/** Starting something is one quiet button: the big one lives on Home, where there is room for it. */
function AddMenu() {
  const [shown, setShown] = createSignal(false);
  let add: HTMLDivElement | undefined;
  const run = (what: () => void) => { setShown(false); what(); };
  return (
    <div class="add-menu" ref={(el) => (add = el)} onFocusOut={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setShown(false); }} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setShown(false); (e.currentTarget as HTMLElement).querySelector("button")!.focus(); } }}>
      <button type="button" class="tool" aria-label={t("new-or-open")} title={t("new-or-open")} aria-haspopup="menu" aria-expanded={shown() ? "true" : "false"} onClick={(e) => { (e.currentTarget as HTMLElement).focus(); setShown(!shown()); }}><Icon name="plus" /></button>
      <Show when={shown()}>
        <ul class="popup popup--add" role="menu">
          <Layer close={() => setShown(false)} inside={() => add} />
          <li role="none"><button type="button" role="menuitem" onClick={() => run(() => setCreating(true))}>{t("new-project")}<kbd>Ctrl N</kbd></button></li>
          <li role="none"><button type="button" role="menuitem" onClick={() => run(openFolder)}>{t("open-folder")}</button></li>
          <li role="none"><button type="button" role="menuitem" onClick={() => run(openSb)}>{t("open-sb")}</button></li>
        </ul>
      </Show>
    </div>
  );
}

export function Sidebar() {
  const [text, setText] = createSignal("");
  return (
    <nav class="side" data-collapsed={collapsed() ? "" : undefined} aria-label={t("menu")}>
      <header class="side__head">
        <Show when={!collapsed()}><b>Sam Studio</b></Show>
        <AddMenu />
        <button type="button" class="tool" aria-label={t(collapsed() ? "expand" : "collapse")} title={`${t(collapsed() ? "expand" : "collapse")} (Ctrl B)`} onClick={() => setCollapsed(!collapsed())}><Icon name="panel" /></button>
      </header>
      <div class="side__top">
        <Item compact={collapsed()} icon="home" label={t("home")} to="home" />
      </div>
      <Show when={collapsed() && projects().length}><button type="button" class="side__find" aria-label={t("search-projects")} title={t("search-shortcut")} onClick={() => { setCollapsed(false); focusSearch(); }}><Icon name="search" /></button></Show>
      <Show when={!collapsed() && projects().length}>
        <label class="search"><Icon name="search" /><input ref={bindSearch} placeholder={t("search-shortcut")} aria-label={t("search-projects")} value={text()} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => { const first = matching(projects(), e.currentTarget.value)[0]; if (e.key === "Escape") { setText(""); e.currentTarget.blur(); } else if (e.key === "Enter" && e.currentTarget.value && first) { setText(""); openProject(first.id); } }} /></label>
      </Show>
      <div class="side__list">
        <Show when={!text() || collapsed()} fallback={<Results text={text()} />}>
          <Group title={t("pinned")} items={pinned(projects())} compact={collapsed()} />
          <Group title={t("recent")} items={recent(projects(), 8)} compact={collapsed()} />
        </Show>
      </div>
      <Show when={projects().length > 1}><button type="button" class="link" data-hidden={collapsed() || text() ? "" : undefined} onClick={() => go("home")}>{t("view-all", { count: projects().length })}</button></Show>
      <Show when={!collapsed()}><Found /></Show>
      <Foot compact={collapsed()} />
    </nav>
  );
}

export function Rail() {
  const [text, setText] = createSignal("");
  return (
    <>
      <nav class="rail" aria-label={t("menu")}>
        <Item compact icon="plus" label={t("new-project")} primary onClick={() => setCreating(true)} />
        <Item compact icon="home" label={t("home")} to="home" />
        <Item compact icon="folder" label={t("open-short")} onClick={openFolder} />
        <Item compact icon="grid" label={t("projects")} onClick={toggleMenu} />
        <Foot compact />
      </nav>
      <Show when={!collapsed()}>
        <aside class="panel" aria-label={t("projects")}>
          <h1>{t("projects")}</h1>
          <label class="search"><Icon name="search" /><input placeholder={t("search")} aria-label={t("search-projects")} value={text()} onInput={(e) => setText(e.currentTarget.value)} /></label>
          <div class="side__list">
            <Show when={!text()} fallback={<Results text={text()} />}>
              <Group title={t("pinned")} items={pinned(projects())} />
              <Group title={t("recent")} items={recent(projects(), 50)} />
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
  let bar: HTMLElement | undefined;
  return (
    <header class="bar" ref={(el) => (bar = el)}>
      <button type="button" class="bar__home" aria-label={t("home")} onClick={() => go("home")}><Icon name="home" /></button>
      <button type="button" class="switch" aria-expanded={searching() ? "true" : "false"} title="Ctrl K" onClick={() => { setText(""); setSearching(!searching()); }}>
        <Show when={open()} keyed fallback={<span>{t("all-projects")}</span>}>{(p) => <><Tile project={p} /><b>{p.name}</b></>}</Show>
        <Icon name="down" />
      </button>
      <span class="space" />
      <Item icon="key" label={t("keys")} to="keys" badge={missingKeys()} />
      <Item compact icon="gear" label={t("settings")} to="settings" />
      <Item compact icon="learn" label={t("learn")} to="learn" />
      <Item compact icon="spark" label={t("news")} to="news" />
      <Item compact icon="help" label={t("help")} to="help" />
      <Show when={searching()}>
        <div class="drop">
          {/* the button that opens it is left to close it */}
          <Layer close={() => setSearching(false)} inside={() => bar} />
          <label class="search"><Icon name="search" /><input ref={(el) => setTimeout(() => el.focus())} placeholder={t("find-project")} aria-label={t("find-project")} value={text()} onInput={(e) => setText(e.currentTarget.value)} /></label>
          <div class="drop__list"><Results text={text()} most={8} /></div>
          <Item icon="plus" label={t("new-project")} primary onClick={() => { setSearching(false); setCreating(true); }} />
          <Item icon="folder" label={t("open-a-folder")} onClick={openFolder} />
        </div>
      </Show>
    </header>
  );
}
