import tokens from "../../tokens/tokens.json";
import { Section } from "../Section";

export function Type() {
  return (
    <Section title="Type" note="Geist for the interface, Geist Mono for code. Both ship inside the app.">
      {Object.keys(tokens.primitive.font.size).map((size) => (
        <p class="gallery__row" style={{ "font-size": `var(--font-size-${size})` }}>
          <code>{size}</code> Run the flow and watch it think
        </p>
      ))}
      <p class="gallery__row gallery__mono">let review = use Reviewer&lt;CodeReview&gt;(diff)</p>
    </Section>
  );
}
