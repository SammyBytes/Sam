import { Button, Field } from "../../ui";
import { Section } from "../Section";

const VARIANTS = ["primary", "secondary", "ghost", "signal"] as const;
const SIZES = ["sm", "md", "lg"] as const;

export function Controls() {
  return (
    <Section title="Buttons" note="Signal starts a run. It is the only accent at rest.">
      {VARIANTS.map((variant) => (
        <div class="gallery__row">
          {SIZES.map((size) => (
            <Button variant={variant} size={size} icon="play">{variant}</Button>
          ))}
          <Button variant={variant} icon="check" label={`${variant} icon only`} />
          <Button variant={variant} disabled>disabled</Button>
        </div>
      ))}
      <h3 class="gallery__sub">Fields</h3>
      <div class="gallery__fields">
        <Field id="f-default" label="Flow file" placeholder="review.sb" />
        <Field id="f-suggest" label="Model" placeholder="Default" hint="Ctrl Space for suggestions" suggestions={["sonnet", "opus", "haiku", "claude-sonnet-5-5"]} />
        <Field id="f-hint" label="Argument" value="main.rs" hint="Passed to the flow as its first argument." />
        <Field id="f-error" label="Provider URL" value="htp://x" error="Use a URL that starts with http:// or https://." />
        <Field id="f-off" label="Model" value="sonnet" disabled />
      </div>
    </Section>
  );
}
