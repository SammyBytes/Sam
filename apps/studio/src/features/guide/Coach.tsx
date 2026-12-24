import { Show, createEffect, onCleanup } from "solid-js";
import { select } from "../../actions/navigate";
import { LESSONS, agentStep, lesson, setLesson, stopCoach, writeExample } from "./lessons";
import { tr } from "../../i18n";
import "../../styles/coach.css";

export function Coach(props: { at: number }) {
  const now = () => LESSONS[props.at]!;
  createEffect(() => now().id, (id) => { document.body.dataset.coach = id; });
  onCleanup(() => { delete document.body.dataset.coach; });
  // a moment to see what was just done, then the next one
  createEffect(() => [props.at, now().done()] as const, ([at, done]) => {
    if (done) setTimeout(() => { if (lesson() === at) setLesson(at + 1); }, 700);
  });
  return (
    <aside class="coach" role="status" aria-live="polite">
      <small>{tr("coach-progress", { at: props.at + 1, of: LESSONS.length })}</small>
      <b>{tr(`coach-${now().id}-title`)}</b>
      <p>{tr(now().text())}</p>
      <div>
        <Show when={now().id === "prompt"}><button type="button" class="coach__do" onClick={() => { select(agentStep()!, true); writeExample(); }}>{tr("coach-write")}</button></Show>
        <Show when={now().id !== "end"} fallback={<button type="button" class="coach__do" onClick={stopCoach}>{tr("done")}</button>}>
          <button type="button" onClick={() => setLesson(props.at + 1)}>{tr("coach-skip")}</button>
          <button type="button" onClick={stopCoach}>{tr("close")}</button>
        </Show>
      </div>
    </aside>
  );
}
