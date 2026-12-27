// What goes in one field of the answer, who reads it afterwards, and how it might come out.
import { preview } from "../../../core/samples";
import { uses } from "../../../core/uses";
import { run } from "../../../state/rehearsal";
import { flow } from "../../../state/store";
import { useStep } from "../shared";
import { tr } from "../../../i18n";

export function FieldGuide(props: { step: string; field: string }) {
  const { step, set } = useStep(() => props.step);
  const field = () => step().fields.find((f) => f.id === props.field);
  const by = () => uses(flow(), props.step).find((u) => u.field === field()?.name)?.by ?? [];
  const sample = () => preview(flow(), props.step, run().input).find((r) => r.depth === 0 && r.label === field()?.name)?.value;
  const about = (text: string) => set({ fields: step().fields.map((f) => (f.id === props.field ? { ...f, about: text } : f)) }, `${props.step}-about`);
  return (
    <div class="guide">
      <label>
        <span>{tr("about-label")}</span>
        <textarea rows="2" value={field()?.about ?? ""} placeholder={tr(`about-ph-${field()?.type ?? "string"}`)} onInput={(e) => about(e.currentTarget.value)} />
      </label>
      <p data-unused={by().length ? undefined : ""}>{by().length ? tr("used-by", { who: by().join(", ") }) : tr("answer-unused")}</p>
      <p class="guide__sample" title={sample()}>{sample() ? tr("sample-is", { value: sample()! }) : ""}</p>
    </div>
  );
}
