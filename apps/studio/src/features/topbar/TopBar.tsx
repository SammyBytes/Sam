import { For, Show, createSignal } from "solid-js";
import { addAfter, select } from "../../actions/navigate";
import { W, tidy } from "../../core/geometry";
import { bodyOf, next, outputs } from "../../core/graph";
import { providerOf } from "../../core/providers";
import { KIND, emptyFlow } from "../../core/presets";
import { problems, usedProviders } from "../../core/rules";
import { showConnections } from "../providers/Connections";
import { requestMove } from "../providers/move";
import { disk } from "../../state/disk";
import { fit, focusOn, view, zoomBy } from "../../state/camera";
import { missingFor } from "../../state/env";
import { lastSpend, setConfirming, showHistory } from "../../state/execution";
import { runner } from "../../state/runner";
import { place } from "../../state/motion";
import { run, startRun, stopRun } from "../../state/rehearsal";
import { change, flow, issues, list, now, redo, setOpen, setSelected, undo, project, selected } from "../../state/store";
import { menu, say, setMenu, setSheet } from "../../state/ui";
import { Icon } from "../../ui/Icon";
import { Mark } from "../../ui/Mark";
import { startTour } from "../guide/tour";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

export const testing = () => run().on && !run().asking;

/** Rehearses at once with the last text and answers; tr("change-data") changes them. */
export function play(): void {
  const first = problems(now())[0];
  if (first) { select(first.id, true); return say(first.text); }
  setOpen(false);
  setSelected(null);
  void startRun(now(), run().input, run().choices);
}

/** After the selected step or, with none, after the one furthest along that still has a way out free. */
function addStep(): void {
  const steps = Object.values(now().steps);
  const inLoop = new Set(steps.flatMap((s) => bodyOf(now(), s.id)));
  const open = steps.filter((s) => !inLoop.has(s.id) && outputs(s.kind).some((o) => o.id !== "body" && !next(now(), s.id, o.id)));
  addAfter(selected() ?? open.sort((a, b) => b.x - a.x)[0]?.id ?? "start");
}

export function TopBar() {
  const empty = () => list().length < 2;
  let more: HTMLDivElement | undefined;
  /** The providers in use that still have no key. */
  const lacking = () => usedProviders(flow()).filter((id) => missingFor(id).length > 0);
  const [listing, setListing] = createSignal(false);
  let missingBox: HTMLDivElement | undefined;
  /** The beginning of the flow is out of sight to the left. */
  const offLeft = () => (place("start").x + W) * view().z + view().x < 40;
  return (
    <header class="top">
      {/* the menu names the flow on its tab; alone, as on the website, the editor has to */}
      <Show when={!disk()}><input class="flowname" aria-label={tr("flow-name")} value={flow().name} onInput={(e) => { const name = e.currentTarget.value; change((f) => ({ ...f, name }), "name"); }} /></Show>
      <Show when={!empty() && offLeft()}><button type="button" class="offstage" onClick={() => focusOn("start")}>{tr("back-input")}</button></Show>
      <div class="dock">
      <Show when={!run().on && !empty()}>
        <span class="dock__group">
          <button type="button" class="top__button top__add" title={tr("add-step-key")} aria-label={tr("add-a-step")} onClick={addStep}><Icon d="M12 5v14M5 12h14" /><span class="dock__label">{tr("add-a-step")}</span></button>
        </span>
        <span class="dock__group">
          <button type="button" class="top__button" title={tr("undo-key")} aria-label={tr("undo")} onClick={() => { if (!undo()) say(tr("nothing-to-undo")); }}><Icon d="M9 7L4 12l5 5M4 12h10a6 6 0 016 6" /></button>
          <button type="button" class="top__button" title={tr("redo-key")} aria-label={tr("redo")} onClick={() => { redo(); }}><Icon d="M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6" /></button>
        </span>
      </Show>
      <Show when={!empty()}>
        <span class="dock__group dock__view">
          <button type="button" class="top__button" title={tr("zoom-out")} aria-label={tr("zoom-out")} onClick={() => zoomBy(1 / 1.2)}><Icon d="M5 12h14" /></button>
          <span class="dock__zoom">{Math.round(view().z * 100)}%</span>
          <button type="button" class="top__button" title={tr("zoom-in")} aria-label={tr("zoom-in")} onClick={() => zoomBy(1.2)}><Icon d="M12 5v14M5 12h14" /></button>
          <button type="button" class="top__button" title={tr("see-all-key")} aria-label={tr("see-all")} onClick={fit}><Icon d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></button>
        </span>
      </Show>
      <Show when={runner() && project && !run().on}>
        <button type="button" class="top__button" title={lastSpend() ? tr("history-last", { cost: lastSpend() }) : tr("history")} aria-label={lastSpend() ? tr("history-last", { cost: lastSpend() }) : tr("history")} onClick={() => { setOpen(false); setSelected(null); void showHistory(project!); }}><Icon d="M4 12a8 8 0 108-8 8 8 0 00-6.5 3.3M5 4v4h4M12 8v4l3 2" /><Show when={lastSpend()}><span class="dock__cost">{lastSpend()}</span></Show></button>
      </Show>
      <button type="button" class="top__button" data-connections="" data-missing={lacking().length > 0 ? "" : undefined} title={lacking().length > 0 ? tr("connections-lacking", { n: lacking().length }) : tr("connections")} aria-label={lacking().length > 0 ? tr("connections-lacking", { n: lacking().length }) : tr("connections")} onClick={() => showConnections()}><Icon d="M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4" /></button>
      <div class="top__more" ref={(el) => (more = el)}>
        <button type="button" class="top__button" aria-label={tr("more")} aria-expanded={menu() ? "true" : "false"} onClick={() => setMenu(!menu())}>⋯</button>
        <Show when={menu()}>
          <Layer close={() => setMenu(false)} inside={() => more} />
          <ul role="menu" onClick={() => setMenu(false)}>
            <li><button type="button" role="menuitem" onClick={() => setSheet("help")}><Icon d="M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8" />{tr("shortcuts")}</button></li>
            <li><button type="button" role="menuitem" onClick={() => requestMove(list().filter((id) => flow().steps[id]?.kind === "agent"), null)}><Icon d="M4 8h14l-3-3M20 16H6l3 3" />{tr("move-all")}</button></li>
            <li><button type="button" role="menuitem" onClick={() => { change(tidy); setTimeout(fit, 30); }}><Icon d="M4 5h6v5H4zM14 14h6v5h-6zM7 10v6.5h7" />{tr("tidy")}</button></li>
            <li><button type="button" role="menuitem" onClick={() => { setMenu(false); void startTour(); }}><Icon d="M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 113.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01" />{tr("show-guide")}</button></li>
            <li><button type="button" role="menuitem" onClick={() => setSheet("code")}><Icon d="M9 7l-5 5 5 5M15 7l5 5-5 5" />{tr("see-flow-code")}</button></li>
            <li class="top__last"><button type="button" role="menuitem" onClick={() => { stopRun(); change(() => emptyFlow()); setSelected(null); setOpen(false); setTimeout(fit, 30); say(tr("new-flow"), true); }}><Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />{tr("start-over")}</button></li>
          </ul>
        </Show>
      </div>
      <Show when={!run().on && !empty() && issues().length + lacking().length > 0}>
        <div class="top__missing" ref={(el) => (missingBox = el)}>
          <button type="button" class="top__todo" aria-expanded={listing() ? "true" : "false"} onClick={() => setListing(!listing())}>{tr("things-missing", { n: issues().length + lacking().length })}</button>
          <Show when={listing()}>
            <Layer close={() => setListing(false)} inside={() => missingBox} />
            <div class="missing">
              <p class="missing__head">{tr("before-running")}</p>
              <ul>
                <For each={lacking()}>{(id) => <li><button type="button" onClick={() => { setListing(false); showConnections(); }}>
                  <Mark id={id} />
                  <span class="missing__text"><b>{providerOf(id).title}</b><small>{tr("add-key")}</small></span>
                  <Icon d="M9 6l6 6-6 6" />
                </button></li>}</For>
                <For each={issues()}>{(p) => <li data-kind={flow().steps[p.id]!.kind}><button type="button" onClick={() => { setListing(false); select(p.id, true); }}>
                  <Show when={flow().steps[p.id]!.kind === "agent"} fallback={<span class="card__icon"><Icon d={flow().steps[p.id]!.icon || KIND[flow().steps[p.id]!.kind].icon} /></span>}><Mark id={flow().steps[p.id]!.provider} /></Show>
                  <span class="missing__text"><b>{flow().steps[p.id]!.name}</b><small>{p.short}</small></span>
                  <Icon d="M9 6l6 6-6 6" />
                </button></li>}</For>
              </ul>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={!testing()} fallback={<button type="button" class="top__run" onClick={stopRun}>{tr("keep-editing")}</button>}><button type="button" class="top__run" data-quiet={issues().length > 0 || lacking().length > 0 ? "" : undefined} disabled={empty()} onClick={play}><Icon d="M8 5.5v13l10.5-6.5z" />{tr("rehearse")}</button></Show>
      <Show when={runner() && project && (!testing() || run().real)}><button type="button" class="top__button top__execute" title={issues().length ? tr("something-missing") : tr("run-real-title")} disabled={empty() || issues().length > 0} onClick={() => setConfirming(true)}>{tr("run")}</button></Show>
      </div>
    </header>
  );
}
