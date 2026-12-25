// Does the website know about this version? Run by the release workflow; calls no model.
//   bun scripts/roadmap/check.ts [vX.Y.Z]      (the version in package.json by default)
import { problems, read, root } from "./lib";

const version = (process.argv[2] ?? (await Bun.file(`${root}/package.json`).json()).version).replace(/^v/, "");
const found = problems(await read(), version);
if (!found.length) console.log(`The website is up to date for v${version}.`);
else {
  console.error(`The website is not ready for v${version} (docs/roadmap-standard.md):\n${found.map((p) => `- ${p}`).join("\n")}`);
  process.exit(1);
}
