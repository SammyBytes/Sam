import { Show } from "solid-js";
import type { RunSession } from "../../state/run";
import { Button } from "../../ui";
import "./timeline.css";

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

/** Replays the last run: drag to any moment and the cards show the flow as it was, or play it from there. */
export function Timeline(props: { run: RunSession }) {
  const { run } = props;
  return (
    <Show when={run.total() > 0 && !run.running()}>
      <div class="timeline" role="group" aria-label="Replay the run">
        <Button variant="ghost" size="sm" icon={run.playing() ? "pause" : "play"} label={run.playing() ? "Pause" : "Play the run again"} onClick={() => run.togglePlay()} />
        <input
          class="timeline__bar"
          type="range"
          aria-label="Moment of the run"
          aria-valuetext={`Step ${run.count()} of ${run.total()}, ${seconds(run.time())} in`}
          min={0}
          max={run.total()}
          value={run.count()}
          onInput={(event) => run.scrubTo(Number(event.currentTarget.value))}
        />
        <span class="timeline__time">{seconds(run.time())}</span>
        <Button variant="ghost" size="sm" label="Playback speed" onClick={() => run.cycleSpeed()}>{run.speed()}×</Button>
        <Show when={run.failureAt() !== null}>
          <Button variant="ghost" size="sm" icon="alert" label="Jump to the failure" onClick={() => run.jumpToFailure()} />
        </Show>
        <Show when={!run.isLive()}>
          <Button variant="ghost" size="sm" onClick={() => run.goLive()}>End</Button>
        </Show>
      </div>
    </Show>
  );
}
