// What the download page offers. Update this when a release is published.
const file = (tag: string, name: string) => `https://github.com/SammyBytes/Sam/releases/download/${tag}/${name}`;

export type System = "windows" | "linux" | "mac";
export type Note = "windows" | "appimage" | "deb" | "unix" | "mac" | "win-cli";
export type Download = { system: System; label: string; name: string; url: string; megabytes: number; note: Note };

const studioTag = "studio-v0.1.0-alpha.2";
const studioVersion = "0.1.0-alpha.2";
const cliTag = "v0.14.0";

const make = (tag: string, system: System, label: string, name: string, megabytes: number, note: Note): Download => ({ system, label, name, url: file(tag, name), megabytes, note });

export const studio = {
  version: studioVersion,
  sums: file(studioTag, "SHA256SUMS"),
  files: [
    make(studioTag, "windows", "Windows x64", `Sam-Studio_${studioVersion}_windows_x64-setup_EXPERIMENTAL.exe`, 34, "windows"),
    make(studioTag, "linux", "Linux x64 · AppImage", `Sam-Studio_${studioVersion}_linux_x86_64.AppImage`, 119, "appimage"),
    make(studioTag, "linux", "Linux x64 · .deb", `Sam-Studio_${studioVersion}_linux_amd64.deb`, 44, "deb"),
  ],
};

export const cli = {
  version: cliTag.slice(1),
  sums: file(cliTag, "SHA256SUMS"),
  files: [
    make(cliTag, "windows", "Windows x64", "sam-windows-x64.exe", 87, "win-cli"),
    make(cliTag, "linux", "Linux x64", "sam-linux-x64", 82, "unix"),
    make(cliTag, "linux", "Linux ARM64", "sam-linux-arm64", 82, "unix"),
    make(cliTag, "mac", "macOS Apple silicon", "sam-darwin-arm64", 63, "mac"),
    make(cliTag, "mac", "macOS Intel", "sam-darwin-x64", 70, "mac"),
  ],
};
