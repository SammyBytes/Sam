import { transitionName } from "./motion";
import { t } from "./i18n";
import { For, Show } from "solid-js";
import { ago, initials, matching, minutesSince, type Project } from "./projects";
import { current, openProject, projects, setRowMenu } from "./state";

/** How long ago, in words. */
export const when = (at: number): string => { const a = ago(minutesSince(at)); return t(`ago-${a.unit}`, { count: a.count }); };

export const PATHS = {
  copy: "M9 9h11v11H9zM5 15H4V4h11v1", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  plus: "M12 5v14M5 12h14", pencil: "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 7l3 3", folder: "M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z",
  home: "M3 11l9-7 9 7M5 10v10h14V10", grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  key: "M14 10a4 4 0 11-1.2-2.8L21 7v4h-3v3h-3l-1.6-1.6M9 10h.01", gear: "M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2-1-2-4-2 1-2-1V5h-4l-1 2-2 1-2-1-3 4 2 1v2l-2 1 3 4 2-1 2 1 1 2h4v-2l2-1 2 1 2-4-2-1z",
  spark: "M12 3l1.8 5.7L19.500 10.500l-5.7 1.800L12 18l-1.8-5.700L4.500 10.500l5.700-1.800zM19 16v4M17 18h4",
  learn: "M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5v13c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5zM12 6v13",
  help: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 113.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01", panel: "M4 5h16v14H4zM9 5v14",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5", more: "M5 12h.01M12 12h.01M19 12h.01", down: "M6 9l6 6 6-6",
};

export function Icon(props: { name: keyof typeof PATHS }) {
  return <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[props.name]} /></svg>;
}

export function Tile(props: { project: Project }) {
  return (
    <span class="tile" style={{ "--tile": `var(--hue-${props.project.hue})` }} aria-hidden="true">
      {initials(props.project.name)}
      <Show when={props.project.running}><i class="tile__run" /></Show>
    </span>
  );
}

/** One project in a list: open it, or its menu (button or right click). */
export function Row(props: { project: Project; compact?: boolean }) {
  // anchored to the row, not the pointer: a keyboard press has no pointer
  const menu = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    const at = e.currentTarget as HTMLElement;
    const box = at.getBoundingClientRect();
    setRowMenu({ id: props.project.id, x: Math.min(box.left, innerWidth - 220), y: Math.min(box.bottom + 4, innerHeight - 140), back: at.querySelector("button") ?? at });
  };
  return (
    <div class="row" data-missing={props.project.missing ? "" : undefined} style={{ "view-transition-name": transitionName(props.project.id) }} data-current={current() === props.project.id ? "" : undefined} onContextMenu={menu}>
      <button type="button" class="row__open" title={props.project.running ? t("running-title", { path: `${props.project.folder}/${props.project.name}` }) : `${props.project.folder}/${props.project.name}`} aria-label={t(props.project.running ? "open-running" : "open-project", { name: props.project.name })} onClick={() => openProject(props.project.id)}>
        <Tile project={props.project} />
        <Show when={!props.compact}>
          <span class="row__text"><b>{props.project.name}</b><small>{props.project.missing ? t("missing-short") : props.project.running ? t("running") : `${props.project.folder} · ${when(props.project.openedAt)}`}</small></span>
        </Show>
      </button>
      <Show when={!props.compact}><button type="button" class="row__more" aria-label={t("options", { name: props.project.name })} onClick={menu}><Icon name="more" /></button></Show>
    </div>
  );
}

export function Group(props: { title: string; items: Project[]; compact?: boolean }) {
  return (
    <Show when={props.items.length}>
      <section class="group">
        <h2>{props.title}</h2>
        <For each={props.items}>{(p) => <Row project={p} compact={props.compact} />}</For>
      </section>
    </Show>
  );
}

export function Results(props: { text: string; most?: number }) {
  const found = () => matching(projects(), props.text).slice(0, props.most ?? 50);
  return (
    <Show when={found().length} fallback={<p class="none">{t("no-match", { text: props.text })}</p>}>
      <For each={found()}>{(p) => <Row project={p} />}</For>
    </Show>
  );
}
