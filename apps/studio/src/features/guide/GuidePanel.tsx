import { For } from "solid-js";
import { showShortcut } from "../../domain/commands";
import { LESSONS, SHORTCUTS } from "../../domain/guide";
import { Button, Icon, Panel } from "../../ui";
import "./guide.css";

const MAC = /Mac|iPhone|iPad/.test(navigator.platform);

/** The Guide: the four things to know, the shortcuts, and a button that plays the tour. */
export function GuidePanel(props: { onTour: () => void; onClose: () => void }) {
  return (
    <aside class="guide" aria-label="Guide">
      <Panel title="Guide" actions={<Button size="sm" variant="ghost" icon="x" label="Close guide" onClick={props.onClose} />}>
        <p class="guide__lead">New to Sam Studio? A flow is a team of AI helpers that work one after another. The tour takes about a minute.</p>
        <Button variant="primary" icon="play" onClick={props.onTour}>Take the tour</Button>
        <ol class="guide__lessons">
          <For each={LESSONS}>
            {(lesson) => (
              <li class="guide__lesson">
                <span class="guide__lesson-icon"><Icon name={lesson.icon} /></span>
                <div>
                  <div class="guide__lesson-title">{lesson.title}</div>
                  <p class="guide__lesson-text">{lesson.text}</p>
                </div>
              </li>
            )}
          </For>
        </ol>
        <h3 class="guide__heading">Shortcuts</h3>
        <dl class="guide__keys">
          <For each={SHORTCUTS}>{(item) => (<><dt>{showShortcut(item.keys, MAC)}</dt><dd>{item.what}</dd></>)}</For>
        </dl>
      </Panel>
    </aside>
  );
}
