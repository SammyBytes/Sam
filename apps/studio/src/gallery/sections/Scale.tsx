import tokens from "../../tokens/tokens.json";
import { Section } from "../Section";

export function Scale() {
  return (
    <Section title="Space and radius">
      <div class="gallery__row">
        {Object.keys(tokens.primitive.space).map((step) => (
          <div class="gallery__swatch">
            <span class="gallery__bar-demo" style={{ width: `var(--space-${step})` }} />
            <code>space-{step}</code>
          </div>
        ))}
      </div>
      <div class="gallery__row">
        {Object.keys(tokens.primitive.radius).map((step) => (
          <div class="gallery__swatch">
            <span class="gallery__radius-demo" style={{ "border-radius": `var(--radius-${step})` }} />
            <code>radius-{step}</code>
          </div>
        ))}
      </div>
    </Section>
  );
}
