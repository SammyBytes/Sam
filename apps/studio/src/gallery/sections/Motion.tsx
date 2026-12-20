import { createSignal } from "solid-js";
import tokens from "../../tokens/tokens.json";
import { Button } from "../../ui";
import { Section } from "../Section";

const DURATIONS = ["instant", "fast", "base", "slow"];
const EASES = ["standard", "enter", "exit", "spring"];

export function Motion() {
  const [moved, setMoved] = createSignal(false);
  return (
    <Section title="Motion" note="Rows are durations, columns are easings. Only transform and opacity animate. Reduced motion turns every duration into zero.">
      <Button icon="play" onClick={() => setMoved(!moved())}>Play</Button>
      <div class="gallery__motion">
        {DURATIONS.map((d) =>
          EASES.map((e) => (
            <div class="gallery__track">
              <span
                class={["gallery__dot", { "is-moved": moved() }]}
                style={{ "--d": `var(--duration-${d})`, "--e": `var(--ease-${e})` }}
              />
              <code>{d} · {e}</code>
            </div>
          )),
        )}
      </div>
      <p class="gallery__note">{Object.keys(tokens.primitive.duration).length} durations, {Object.keys(tokens.primitive.ease).length} easings.</p>
    </Section>
  );
}
