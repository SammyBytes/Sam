// Drafts the website's update for a release with ci/sam/roadmap.sb, then writes and checks it.
// Needs GROQ_API_KEY, GROQ_BASE_URL and GROQ_MODEL. A person reads the result before it is published.
//   bun scripts/roadmap/draft.ts [--version=X.Y.Z] [--section=Unreleased]
import { problems, read, rejected, root, write, type Update } from "./lib";

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const version = option("version") ?? (await Bun.file(`${root}/package.json`).json()).version;
const section = option("section") ?? version;

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const changelog = await Bun.file(`${root}/CHANGELOG.md`).text();
const notes = changelog.split(/^## /m).find((part) => part.startsWith(`[${section}]`)) ?? fail(`CHANGELOG.md has no section [${section}]`);

const site = await read();
const title = (id: string) => new RegExp(`^road-${id}-title = (.+)$`, "m").exec(site.words.en)?.[1] ?? id;
const open = site.plan.features.filter((f) => f.state !== "shipped").map((f) => `${f.id} | ${title(f.id)} | ${f.at.at(-1)} | ${f.state}`);
const input = `VERSION ${version}\n\nOPEN FEATURES (id | title | planned for | state)\n${open.join("\n")}\n\nCHANGELOG\n## ${notes.slice(0, 9000)}`;

const run = Bun.spawn(["bun", `${root}/packages/cli/src/cli.ts`, "run", `${root}/ci/sam/roadmap.sb`, "--no-stdin", "--", input], { stdout: "pipe", stderr: "inherit" });
const out = await new Response(run.stdout).text();
if (await run.exited) fail("the flow failed");

const result = JSON.parse(out);
if (!result?.value?.history_en) fail(`the flow gave no draft: ${out.slice(0, 400)}`);
const update: Update = result.value;
if (result.stop_reason !== "faithful") console.warn(`warning: the fact checker did not pass the first draft (${result.stop_reason}); compare every claim with the CHANGELOG`);
const bad = rejected(update, site.plan);
if (bad.length) fail(`draft rejected:\n${bad.map((p) => `- ${p}`).join("\n")}`);

await write(site, version, new Date().toISOString().slice(0, 10), update);
const left = problems(await read(), version);
if (left.length) fail(`written, but still not ready:\n${left.map((p) => `- ${p}`).join("\n")}`);
console.log(`Website drafted for v${version}. Read the diff of apps/website before publishing it.`);
