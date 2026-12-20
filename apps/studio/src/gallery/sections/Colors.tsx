import tokens from "../../tokens/tokens.json";
import { Section } from "../Section";

const GROUPS = ["surface", "border", "text", "status"] as const;

export function Colors() {
  return (
    <Section title="Color" note="Semantic tokens only. Color is reserved for execution: at rest the interface is graphite.">
      {GROUPS.map((group) => (
        <div class="gallery__swatches">
          {Object.keys(tokens.theme.dark[group]).map((name) => (
            <div class="gallery__swatch">
              <span class="gallery__chip" style={{ background: `var(--${group}-${name})` }} />
              <code>--{group}-{name}</code>
            </div>
          ))}
        </div>
      ))}
      <div class="gallery__swatches">
        <div class="gallery__swatch">
          <span class="gallery__chip" style={{ background: "var(--accent-signal)" }} />
          <code>--accent-signal</code>
        </div>
      </div>
    </Section>
  );
}
