// Shows the tree as it was at another revision: each leaf climbs to the branch it had then.
type Planned = { id: string; at: (string | null)[]; marks: string[] };

const tree = document.getElementById("tree")!;
const plan: Planned[] = JSON.parse(document.getElementById("plan")!.textContent!);
const limbs = [...tree.querySelectorAll<HTMLElement>(".limb")];
const leaves = new Map([...tree.querySelectorAll<HTMLElement>(".leaf")].map((el) => [el.dataset.id!, el]));
const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-rev]")];

const show = (rev: number) => {
  for (const { id, at, marks } of plan) {
    const leaf = leaves.get(id)!;
    const limb = limbs.find((l) => l.dataset.branch === at[rev]);
    leaf.hidden = !limb;
    // appending in the plan's order keeps each branch in the order it was built with
    limb?.querySelector("ul")!.append(leaf);
    const mark = leaf.querySelector<HTMLElement>(".mark")!;
    mark.textContent = marks[rev]!;
    mark.hidden = !marks[rev];
  }
  // how far each one had got is only known for today
  tree.classList.toggle("past", rev < buttons.length - 1);
  for (const limb of limbs) limb.hidden = !limb.querySelector(".leaf:not([hidden])");
  for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.rev === String(rev)));
};

for (const button of buttons)
  button.addEventListener("click", () => {
    const rev = Number(button.dataset.rev);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || !document.startViewTransition) show(rev);
    else document.startViewTransition(() => show(rev));
  });
