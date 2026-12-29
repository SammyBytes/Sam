// Turns the installers a CI run kept into what a release needs:
//   bun scripts/release-files.ts <version> <downloaded artifacts> [output folder]
// The output folder gets the installers under their public names with SHA256SUMS, ready for `gh release create`,
// and the website gets `latest.json`, which is what offers the version to apps already installed.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const WANTED = [
  { ends: ".AppImage", name: (v: string) => `Sam-Studio_${v}_linux_x86_64.AppImage`, platforms: ["linux-x86_64-appimage"] },
  { ends: ".deb", name: (v: string) => `Sam-Studio_${v}_linux_amd64.deb`, platforms: ["linux-x86_64-deb"] },
  { ends: ".rpm", name: (v: string) => `Sam-Studio_${v}_linux_x86_64.rpm`, platforms: ["linux-x86_64-rpm"] },
  { ends: "-setup.exe", name: (v: string) => `Sam-Studio_${v}_windows_x64-setup_EXPERIMENTAL.exe`, platforms: ["windows-x86_64-nsis"] },
];

/** The script that installs on Linux names the AppImage it downloads and what it must hash to. */
export function installScript(script: string, version: string, sums: string): string {
  const hash = sums.split("\n").find((line) => line.endsWith(".AppImage"))?.split(" ")[0];
  if (!hash) throw new Error("no AppImage among the checksums");
  return script.replace(/^VERSION=.*$/m, `VERSION=${version}`).replace(/^SHA256=.*$/m, `SHA256=${hash}`);
}

export function releaseFiles(version: string, from: string, out: string, manifest: string): string[] {
  const found = [...new Bun.Glob("**/*").scanSync({ cwd: from, absolute: true })];
  const only = (ends: string) => {
    const matches = found.filter((path) => path.endsWith(ends));
    if (matches.length !== 1) throw new Error(`expected one file ending in ${ends} under ${from}, found ${matches.length}`);
    return matches[0]!;
  };
  mkdirSync(out, { recursive: true });
  const platforms: Record<string, { url: string; signature: string }> = {};
  const sums = WANTED.map((wanted) => {
    const file = only(wanted.ends);
    // a build for another version must not be offered as this one
    if (![`_${version}_`, `-${version}-`].some((part) => basename(file).includes(part))) throw new Error(`${basename(file)} is not version ${version}`);
    const signature = readFileSync(only(`${wanted.ends}.sig`), "utf8").trim();
    const name = wanted.name(version);
    copyFileSync(file, join(out, name));
    for (const platform of wanted.platforms) platforms[platform] = { url: `https://github.com/SammyBytes/Sam/releases/download/studio-v${version}/${name}`, signature };
    return `${createHash("sha256").update(new Uint8Array(readFileSync(file))).digest("hex")}  ${name}`;
  });
  writeFileSync(join(out, "SHA256SUMS"), `${sums.join("\n")}\n`);
  mkdirSync(join(manifest, ".."), { recursive: true });
  writeFileSync(manifest, `${JSON.stringify({ version, platforms }, null, 2)}\n`);
  return [...WANTED.map((w) => w.name(version)), "SHA256SUMS"];
}

if (import.meta.main) {
  const [version, from, out = "dist-release"] = process.argv.slice(2);
  if (!version || !from) throw new Error("usage: bun scripts/release-files.ts <version> <artifacts folder> [output folder]");
  const manifest = join(import.meta.dir, "../../website/public/studio/latest.json");
  releaseFiles(version, from, out, manifest);
  const script = join(import.meta.dir, "../../website/public/install.sh");
  writeFileSync(script, installScript(readFileSync(script, "utf8"), version, readFileSync(join(out, "SHA256SUMS"), "utf8")));
  console.log(`Release files in ${out}. Publish them as studio-v${version} first, then merge ${manifest}.`);
}
