import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CONFIG_FILE,
  CheckConfigError,
  applyConfig,
  findConfigPath,
  loadAllowedHosts,
  loadApprovalRequired,
  loadAuditConfig,
  loadConfig,
  loadDataProtector,
} from "./config";

const cleanups: string[] = [];

async function sandbox(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "sam-config-"));
  cleanups.push(directory);
  return directory;
}

async function writeConfig(
  directory: string,
  contents: string,
): Promise<string> {
  const path = join(directory, CONFIG_FILE);
  await writeFile(path, contents, "utf8");
  return path;
}

afterEach(async () => {
  await Promise.all(
    cleanups.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("loadConfig", () => {
  test("returns empty rules when no file is given", async () => {
    expect(await loadConfig(undefined, false)).toEqual({ rules: {} });
  });

  test("reads the [check.rules] table", async () => {
    const directory = await sandbox();
    const path = await writeConfig(
      directory,
      [
        "# Project rules",
        "[check.rules]",
        '"lint/literal-secret" = "error"',
        '"lint/*" = "warning"',
        "",
      ].join("\n"),
    );

    expect(await loadConfig(path, true)).toEqual({
      rules: {
        "lint/literal-secret": "error",
        "lint/*": "warning",
      },
      path,
    });
  });

  test("accepts a file without a [check] table", async () => {
    const directory = await sandbox();
    const path = await writeConfig(directory, "[fmt]\nline-width = 80\n");

    expect(await loadConfig(path, true)).toEqual({ rules: {}, path });
  });

  test("throws for a missing required file", async () => {
    const directory = await sandbox();
    const path = join(directory, CONFIG_FILE);

    await expect(loadConfig(path, true)).rejects.toThrow(CheckConfigError);
  });

  test("throws for malformed TOML", async () => {
    const directory = await sandbox();
    const path = await writeConfig(directory, "[check.rules\n");

    await expect(loadConfig(path, true)).rejects.toThrow(/Invalid TOML/);
  });

  test("throws when check is not a table", async () => {
    const directory = await sandbox();
    const path = await writeConfig(directory, 'check = "nope"\n');

    await expect(loadConfig(path, true)).rejects.toThrow(/'check' must be a table/);
  });

  test("throws when check.rules is not a table", async () => {
    const directory = await sandbox();
    const path = await writeConfig(directory, "[check]\nrules = 1\n");

    await expect(loadConfig(path, true)).rejects.toThrow(
      /'check.rules' must be a table/,
    );
  });

  test("throws when a severity is not a string", async () => {
    const directory = await sandbox();
    const path = await writeConfig(
      directory,
      '[check.rules]\n"lint/literal-secret" = true\n',
    );

    await expect(loadConfig(path, true)).rejects.toThrow(/must be one of/);
  });
});

describe("findConfigPath", () => {
  test("returns the nearest sam.toml", async () => {
    const root = await sandbox();
    const nested = join(root, "packages", "app");
    await mkdir(nested, { recursive: true });
    const rootConfig = await writeConfig(root, "");
    await writeConfig(join(root, "packages"), "");

    expect(await findConfigPath(nested)).toBe(join(root, "packages", CONFIG_FILE));
    expect(await findConfigPath(root)).toBe(rootConfig);
  });

  test("returns undefined when no sam.toml exists", async () => {
    const directory = await sandbox();

    expect(await findConfigPath(directory)).toBeUndefined();
  });
});

describe("applyConfig", () => {
  const diagnostic = {
    code: "lint/hardcoded-model",
    severity: "warning" as const,
    message: "hardcoded",
  };

  test("changes a severity and drops off rules", () => {
    expect(
      applyConfig([diagnostic], { "lint/hardcoded-model": "error" }),
    ).toEqual([{ ...diagnostic, severity: "error" }]);
    expect(applyConfig([diagnostic], { "lint/*": "off" })).toEqual([]);
  });

  test("prefers an exact code over a prefix", () => {
    expect(
      applyConfig([diagnostic], {
        "lint/*": "error",
        "lint/hardcoded-model": "hint",
      }),
    ).toEqual([{ ...diagnostic, severity: "hint" }]);
  });

  test("prefers the longer prefix", () => {
    expect(
      applyConfig([{ ...diagnostic, code: "lint/agent/hardcoded-model" }], {
        "lint/*": "error",
        "lint/agent/*": "info",
      }),
    ).toEqual([
      { ...diagnostic, code: "lint/agent/hardcoded-model", severity: "info" },
    ]);
  });
});

describe("[api] allowed_hosts", () => {
  const project = async (toml: string) => {
    const dir = await mkdtemp(join(tmpdir(), "sam-hosts-"));
    await Bun.write(join(dir, "sam.toml"), toml);
    return dir;
  };

  test("is read from the project", async () => {
    expect(await loadAllowedHosts(await project('[api]\nallowed_hosts = ["crm.example.com"]'))).toEqual(["crm.example.com"]);
    expect(await loadAllowedHosts(await project("[check.rules]"))).toBeUndefined();
  });

  test("a typo is an error instead of allowing every host", async () => {
    for (const toml of ['[api]\nallowed_host = ["x"]', '[api]\nallowed_hosts = "x"']) {
      await expect(loadAllowedHosts(await project(toml))).rejects.toThrow("Invalid config");
    }
  });
});

describe("[data] protector", () => {
  const project = async (toml: string) => {
    const dir = await mkdtemp(join(tmpdir(), "sam-data-"));
    await Bun.write(join(dir, "sam.toml"), toml);
    return dir;
  };

  test("is a URL or a command", async () => {
    expect(await loadDataProtector(await project('[data]\nprotector = "https://dlp.internal/protect"\non_error = "deny"'))).toMatchObject({ target: "https://dlp.internal/protect" });
    expect(await loadDataProtector(await project('[data]\nprotector = ["dlp", "--json"]'))).toMatchObject({ target: ["dlp", "--json"] });
    expect(await loadDataProtector(await project("[check.rules]"))).toBeUndefined();
  });

  test("a typo is an error instead of sending data unprotected", async () => {
    for (const toml of ['[data]\nprotecter = "x"', '[data]\non_error = "allow"\nprotector = "x"', "[data]"]) {
      await expect(loadDataProtector(await project(toml))).rejects.toThrow("Invalid config");
    }
  });
});

describe("[approval] required", () => {
  const project = async (toml: string) => {
    const dir = await mkdtemp(join(tmpdir(), "sam-approval-"));
    await Bun.write(join(dir, "sam.toml"), toml);
    return dir;
  };

  test("is off unless the project asks, and a typo is an error", async () => {
    expect(await loadApprovalRequired(await project("[approval]\nrequired = true"))).toBe(true);
    expect(await loadApprovalRequired(await project("[check.rules]"))).toBe(false);
    for (const toml of ["[approval]\nrequire = true", '[approval]\nrequired = "yes"']) {
      await expect(loadApprovalRequired(await project(toml))).rejects.toThrow("Invalid config");
    }
  });
});

describe("[audit]", () => {
  const project = async (toml: string) => {
    const dir = await mkdtemp(join(tmpdir(), "sam-audit-config-"));
    await Bun.write(join(dir, "sam.toml"), toml);
    return dir;
  };

  test("records under .sam/audit without content unless asked", async () => {
    const dir = await project("[audit]");

    expect(await loadAuditConfig(dir)).toEqual({ directory: join(dir, ".sam", "audit"), content: false });
    expect(await loadAuditConfig(await project("[check.rules]"))).toBeUndefined();
  });

  test("a typo, or a folder that holds the project, is an error", async () => {
    for (const toml of ["[audit]\ncontents = true", '[audit]\ncontent = "yes"', '[audit]\ndir = "."', '[audit]\ndir = ".."']) {
      await expect(loadAuditConfig(await project(toml))).rejects.toThrow("Invalid config");
    }
  });
});
