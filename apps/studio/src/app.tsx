import { For, Show, createEffect, createMemo } from "solid-js";
import { addAfter, world } from "./actions/navigate";
import { centre, panStart } from "./actions/pointer";
import { drop } from "./actions/steps";
import { isLoop } from "./core/geometry";
import { providerOf } from "./core/providers";
import { usedProviders } from "./core/rules";
import { wheel } from "./features/canvas/Canvas";
import { Card } from "./features/canvas/Card";
import { ContextMenu } from "./features/canvas/ContextMenu";
import { Coach } from "./features/guide/Coach";
import { beat, coaching, keepOwnWork } from "./features/guide/lessons";
import { Loop } from "./features/canvas/Loop";
import { Wires } from "./features/canvas/Wires";
import { Hints } from "./features/chrome/Hints";
import { Sheet } from "./features/dialogs/Sheet";
import { Inspector } from "./features/inspector/Inspector";
import { PaletteBox } from "./features/palette/PaletteBox";
import { Connections, connections } from "./features/providers/Connections";
import { MoveSheet } from "./features/providers/MoveSheet";
import { AskRun } from "./features/run/AskRun";
import { RunPanel } from "./features/run/RunPanel";
import { Starters } from "./features/starters/Starters";
import { TopBar, testing } from "./features/topbar/TopBar";
import { follow, restore, view } from "./state/camera";
import { animate } from "./state/motion";
import { askRun, run, stopRun } from "./state/rehearsal";
import { confirming, history } from "./state/execution";
import { HistoryPanel } from "./features/run/HistoryPanel";
import { ApprovalAsk } from "./features/run/ApprovalAsk";
import { ExecuteAsk } from "./features/run/ExecuteAsk";
import { RealPanel } from "./features/run/RealPanel";
import { ReviewPanel } from "./features/run/ReviewPanel";
import { GitNodes } from "./features/canvas/GitNodes";
import { SharedFrame } from "./features/canvas/SharedFrame";
import { reviewing } from "./state/branches";
import { flow, list, open, selected, setOpen, setSelected, undo, project } from "./state/store";
import { carried, context, setContext, dragged, palette, panning, setPalette, setToast, toast, wire } from "./state/ui";
import { Mark } from "./ui/Mark";
import { tr } from "./i18n";
import { Layer } from "./ui/layers";
import { Tools } from "./features/tools/Tools";
import { toolsOpen } from "./features/tools/state";

export function App() {
  // the whole path in view when a rehearsal starts and when it ends
  // work of their own in the tutorial's folder: it is theirs from now on
  createEffect(() => [flow(), coaching()] as const, ([made, lesson], before) => { if (project && !lesson && before && before[0] !== made) keepOwnWork(project); });
  createEffect(() => (testing() ? (run().entries.at(-1)?.id ?? "start") : null), (id) => { if (id) setTimeout(() => follow(id), 0); });
  createEffect(() => open() || testing(), (side, was) => { if (!side && was) setTimeout(restore, 0); });
  const empty = () => list().length < 2;
  const cards = createMemo(() => list().filter((id) => !isLoop(flow().steps[id]!.kind)));
  const loops = createMemo(() => list().filter((id) => isLoop(flow().steps[id]!.kind)));
  animate();
  return (
    <main class="app">
      <div
        class="canvas"
        data-panning={panning() ? "" : undefined}
        data-wiring={wire() ? "" : undefined}
        ref={(el) => el.addEventListener("wheel", wheel, { passive: false })}
        onPointerDown={panStart}
        onDblClick={(e) => { if ((e.target as HTMLElement).closest("[data-card], button")) return; setPalette({ at: centre(world(e.clientX, e.clientY)), screen: { x: e.clientX, y: e.clientY } }); }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (run().on) return;
          const card = (e.target as HTMLElement).closest<HTMLElement>("[data-card]")?.dataset.card;
          setPalette(null);
          setContext({ x: e.clientX, y: e.clientY, card });
        }}
        style={{ "background-position": `${view().x}px ${view().y}px`, "background-size": `${24 * view().z}px ${24 * view().z}px` }}
      >
        <div class="world" data-hidden={empty() && !palette() && !coaching() ? "" : undefined} style={{ transform: `translate(${view().x}px, ${view().y}px) scale(${view().z})` }}>
          <SharedFrame />
          <For each={loops()}>{(id) => <Loop id={id} />}</For>
          <Wires />
          <For each={cards()}>{(id) => <Card id={id} />}</For>
          <GitNodes />
        </div>
      </div>
      <TopBar />
      <Show when={empty() && !palette() && !coaching()}><Starters /></Show>
      <Show when={palette()} keyed>{(spot) => <><Show when={dragged()}>{(id) => <div class="carried" style={{ left: `${carried().x}px`, top: `${carried().y}px`, "--mark": providerOf(id()).color }}><Mark id={id()} />{providerOf(id()).title}<small>{tr("drop-on-agent")}</small></div>}</Show>
      <div data-dragging={dragged() ? "" : undefined} class="catch" onPointerDown={() => setPalette(null)} /><PaletteBox spot={spot} /></>}</Show>
      <Show when={!run().on && !reviewing() && open() && selected()} keyed>{(id) => <><Layer close={() => setOpen(false)} /><Inspector id={id} onClose={() => setOpen(false)} onRemove={() => drop(id)} /></>}</Show>
      <Show when={run().asking}><AskRun /></Show>
      <Show when={confirming()}><ExecuteAsk /></Show>
      <ApprovalAsk />
      <Show when={history() && !run().on}><HistoryPanel /></Show>
      <Show when={testing() && run().real}><RealPanel /></Show>
      <Show when={reviewing() && !run().on}><ReviewPanel /></Show>
      <Show when={testing() && !run().real}><RunPanel onAdd={(id, out) => { stopRun(); setSelected(id); setTimeout(() => addAfter(id, out), 60); }} onChange={askRun} /></Show>
      <Show when={toast()} keyed>{(t) => <div class="toast" data-side={open() || testing() ? "" : undefined} role="status">{t.text}<Show when={t.undo}><button type="button" onClick={() => { undo(); setToast(null); }}>{tr("undo")}</button></Show></div>}</Show>
      <Show when={connections()}><Connections used={usedProviders(flow())} /></Show>
      <Show when={toolsOpen()}><Tools /></Show>
      <Sheet />
      <MoveSheet />
      <Show when={context()} keyed>{(at) => <ContextMenu at={at} />}</Show>
      <Show when={beat()}><Coach at={beat()!} /></Show>
      <Hints />
    </main>
  );
}
