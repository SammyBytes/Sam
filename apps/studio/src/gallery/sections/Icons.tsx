import { Icon, type IconName } from "../../ui";
import { Section } from "../Section";

const NAMES: IconName[] = ["play", "stop", "file", "check", "x", "chevron", "search", "sun", "moon", "branch", "repeat", "list", "spark", "folder", "rows", "columns"];

export function Icons() {
  return (
    <Section title="Icons">
      <div class="gallery__row">
        {NAMES.map((name) => (
          <div class="gallery__swatch">
            <Icon name={name} size="lg" />
            <code>{name}</code>
          </div>
        ))}
      </div>
    </Section>
  );
}
