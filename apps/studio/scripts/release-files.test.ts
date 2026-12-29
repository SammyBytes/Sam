import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installScript, releaseFiles } from "./release-files";

function artifacts(version: string, signed = true): string {
  const root = mkdtempSync(join(tmpdir(), "sam-release-"));
  for (const file of [`appimage/Sam Studio_${version}_amd64.AppImage`, `deb/Sam Studio_${version}_amd64.deb`, `rpm/Sam Studio-${version}-1.x86_64.rpm`, `nsis/Sam Studio_${version}_x64-setup.exe`]) {
    mkdirSync(join(root, "in", file, ".."), { recursive: true });
    writeFileSync(join(root, "in", file), file);
    if (signed) writeFileSync(join(root, "in", `${file}.sig`), `signature of ${file}\n`);
  }
  return root;
}

test("names the files, sums them and writes what the app reads", () => {
  const root = artifacts("1.2.3");
  const manifest = join(root, "site/studio/latest.json");
  releaseFiles("1.2.3", join(root, "in"), join(root, "out"), manifest);
  const { version, platforms } = JSON.parse(readFileSync(manifest, "utf8"));
  expect(version).toBe("1.2.3");
  expect(Object.keys(platforms)).toEqual(["linux-x86_64-appimage", "linux-x86_64-deb", "linux-x86_64-rpm", "windows-x86_64-nsis"]);
  expect(platforms["linux-x86_64-deb"]).toEqual({
    url: "https://github.com/SammyBytes/Sam/releases/download/studio-v1.2.3/Sam-Studio_1.2.3_linux_amd64.deb",
    signature: "signature of deb/Sam Studio_1.2.3_amd64.deb",
  });
  expect(readFileSync(join(root, "out/SHA256SUMS"), "utf8").trim().split("\n")).toHaveLength(4);
});

test("refuses unsigned installers and builds of another version", () => {
  const unsigned = artifacts("1.2.3", false);
  expect(() => releaseFiles("1.2.3", join(unsigned, "in"), join(unsigned, "out"), join(unsigned, "m.json"))).toThrow(".sig");
  const other = artifacts("1.2.2");
  expect(() => releaseFiles("1.2.3", join(other, "in"), join(other, "out"), join(other, "m.json"))).toThrow("is not version");
});

test("points the install script at the new AppImage", () => {
  const made = installScript("VERSION=1.0.0\nSHA256=aaa\necho $VERSION\n", "1.2.3", "bbb  a.deb\nccc  a.AppImage\n");
  expect(made).toBe("VERSION=1.2.3\nSHA256=ccc\necho $VERSION\n");
});
