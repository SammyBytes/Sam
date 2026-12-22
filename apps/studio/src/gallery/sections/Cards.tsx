import { BRAND_MARKS } from "../../graph/brands";
import { Card, Icon } from "../../ui";
import { Section } from "../Section";

const brand = (path: string) => (
  <svg viewBox="0 0 24 24" fill="currentColor"><path d={path} /></svg>
);

export function Cards() {
  return (
    <Section title="Cards" note="A graph node: picture on top, name below, one quiet detail line. Provider logos mark the agent's provider.">
      <div class="gallery__row">
        <Card title="Reviewer" detail="sonnet" mark={brand(BRAND_MARKS.claude!)} />
        <Card title="Fixer" detail="gpt-5" mark={brand(BRAND_MARKS.openai!)} />
        <Card title="Summarizer" detail="deepseek-v4" mark={<Icon name="spark" size="xl" />} />
        <Card title="tests" detail="bun test" mark={<Icon name="check" size="xl" />} />
        <Card title="If" detail="!review.ok" mark={<Icon name="branch" size="xl" />} selected />
        <Card title="A very long agent name here" detail="a-very-long-model-identifier" mark={<Icon name="list" size="xl" />} />
      </div>
    </Section>
  );
}
