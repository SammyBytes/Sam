import { Show } from "solid-js";
import { select } from "../../actions/navigate";
import { W, tidy } from "../../core/geometry";
import { emptyFlow } from "../../core/presets";
import { problems, usedProviders } from "../../core/rules";
import { showConnections } from "../providers/Connections";
import { requestMove } from "../providers/move";
import { fit, focusOn, view } from "../../state/camera";
import { missingFor } from "../../state/env";
import { setConfirming, showHistory } from "../../state/execution";
import { runner } from "../../state/runner";
import { place } from "../../state/motion";
import { run, startRun, stopRun } from "../../state/rehearsal";
import { change, flow, issues, list, now, redo, setOpen, setSelected, undo, project, fileMode, fileNotice, keepPositions, positionsKept } from "../../state/store";
import { menu, say, setMenu, setSheet } from "../../state/ui";
import { Icon } from "../../ui/Icon";
import { startTour } from "../guide/tour";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

export const testing = () => run().on && !run().asking;

/** Rehearses at once with the last text and answers; tr("change-data") changes them. */
export function play(): void {
  const first = (fileMode ? undefined : problems(now())[0]);
  if (first) { select(first.id, true); return say(first.text); }
  setOpen(false);
  setSelected(null);
  void startRun(now(), run().input, run().choices);
}

export function TopBar() {
  const empty = () => list().length < 2;
  let more: HTMLDivElement | undefined;
  const lacking = () => usedProviders(flow()).flatMap(missingFor).length;
  /** The beginning of the flow is out of sight to the left. */
  const offLeft = () => (place("start").x + W) * view().z + view().x < 40;
  return (
    <header class="top">
      <Show when={!fileMode}><span class="top__brand">Sam Studio</span></Show>
      <input class="top__name" aria-label={tr("flow-name")} value={flow().name} readonly={fileMode} onInput={(e) => { const name = e.currentTarget.value; change((f) => ({ ...f, name }), "name"); }} />
      <Show when={fileMode}>
        <span class="top__file" title={project!}>{project!.split(/[\\/]/).pop()}</span>
        <button type="button" class="top__button" disabled={positionsKept()} title={tr("positions-title")} onClick={keepPositions}>{tr(positionsKept() ? "positions-kept" : "positions-keep")}</button>
        <Show when={fileNotice()}><span class="top__notice" role="status">{fileNotice()}</span></Show>
      </Show>
      <span class="top__space" />
      <Show when={!run().on && !empty() && issues().length > 0}>
        <button type="button" class="top__todo" onClick={() => { const p = issues()[0]!; select(p.id, true); say(p.text); }}>{tr("things-missing", { n: issues().length })}</button>
      </Show>
      <Show when={!run().on && !empty()}>
        <button type="button" class="top__button" title={tr("undo-key")} aria-label={tr("undo")} onClick={() => { if (!undo()) say(tr("nothing-to-undo")); }}><Icon d="M9 7L4 12l5 5M4 12h10a6 6 0 016 6" /></button>
        <button type="button" class="top__button" title={tr("redo-key")} aria-label={tr("redo")} onClick={() => { redo(); }}><Icon d="M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6" /></button>
        
      </Show>
      <Show when={!empty() && offLeft()}><button type="button" class="offstage" onClick={() => focusOn("start")}>{tr("back-input")}</button></Show>
      <Show when={!empty()}><button type="button" class="top__button" title={tr("see-all-key")} onClick={fit}>{tr("see-all")}</button></Show>
      <Show when={runner() && project && !run().on}><button type="button" class="top__button" onClick={() => { setOpen(false); setSelected(null); void showHistory(project!); }}>{tr("history")}</button></Show>
      <Show when={!fileMode && !empty() && !run().on}><button type="button" class="top__button" title={tr("export-title")} onClick={() => setSheet("code")}>{tr("export")}</button></Show>
      <button type="button" class="top__button" data-connections="" data-missing={lacking() > 0 ? "" : undefined} onClick={() => showConnections()}>{lacking() > 0 ? tr("connections-lacking", { n: lacking() }) : tr("connections")}</button>
      <div class="top__more" ref={(el) => (more = el)}>
        <button type="button" class="top__button" aria-label={tr("more")} aria-expanded={menu() ? "true" : "false"} onClick={() => setMenu(!menu())}>⋯</button>
        <Show when={menu()}>
          <Layer close={() => setMenu(false)} inside={() => more} />
          <ul onClick={() => setMenu(false)}>
            <li><button type="button" onClick={() => setSheet("help")}>{tr("shortcuts")}</button></li>
            <li><button type="button" onClick={() => requestMove(list().filter((id) => flow().steps[id]?.kind === "agent"), null)}>{tr("move-all")}</button></li>
            <li><button type="button" onClick={() => { change(tidy); setTimeout(fit, 30); }}>{tr("tidy")}</button></li>
            <li><button type="button" role="menuitem" onClick={() => { setMenu(false); void startTour(); }}>{tr("show-guide")}</button></li>
            <li hidden={fileMode}><button type="button" onClick={() => { stopRun(); change(() => emptyFlow()); setSelected(null); setOpen(false); setTimeout(fit, 30); say(tr("new-flow"), true); }}>{tr("start-over")}</button></li>
          </ul>
        </Show>
      </div>
      <Show when={!testing()} fallback={<button type="button" class="top__run" onClick={stopRun}>{tr("keep-editing")}</button>}><button type="button" class="top__run" data-quiet={issues().length > 0 || lacking() > 0 ? "" : undefined} disabled={empty()} onClick={play}><Icon d="M8 5.5v13l10.5-6.5z" />{tr("rehearse")}</button></Show>
      <Show when={runner() && project && (!testing() || run().real)}><button type="button" class="top__button top__execute" title={issues().length ? tr("something-missing") : tr("run-real-title")} disabled={empty() || issues().length > 0} onClick={() => setConfirming(true)}>{tr("run")}</button></Show>
    </header>
  );
}
