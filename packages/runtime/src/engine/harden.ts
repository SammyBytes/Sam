/**
 * Stops other processes of the same user from reading Sam's memory and environment, where the keys are.
 *
 * @remarks
 * Linux only, through `prctl(PR_SET_DUMPABLE, 0)`: `/proc/<pid>/environ` and `mem` become unreadable and a
 * debugger cannot attach. A child gets the flag back when it starts another program. It does not cover the
 * shell that exported a key, which still holds it, nor root.
 */

import { createRequire } from "node:module";

const PR_SET_DUMPABLE = 4;
const load = createRequire(import.meta.url);

let hardened = false;

/** Safe to call more than once. Returns whether the process is now protected. */
export function hardenProcess(): boolean {
  if (hardened || process.platform !== "linux") return hardened;
  for (const libc of ["libc.so.6", "libc.so", `libc.musl-${process.arch === "arm64" ? "aarch64" : "x86_64"}.so.1`]) {
    try {
      // loaded here: the published package must still import in Node, which has no `bun:`
      const { dlopen, FFIType } = load("bun:ffi") as typeof import("bun:ffi");
      const { symbols } = dlopen(libc, { prctl: { args: [FFIType.i32, FFIType.u64, FFIType.u64, FFIType.u64, FFIType.u64], returns: FFIType.i32 } });
      return (hardened = symbols.prctl(PR_SET_DUMPABLE, 0n, 0n, 0n, 0n) === 0);
    } catch {
      // not this C library; a system without any keeps the process as it was
    }
  }
  return false;
}
