import { execFile as execFileCb } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const execFile = promisify(execFileCb);

const cliBinary = resolve(
  import.meta.dirname,
  "../packages/konsistent/dist/cli.js"
);

const fixturesDir = resolve(import.meta.dirname, "fixtures");

const pkgVersion = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, "../packages/konsistent/package.json"),
    "utf-8"
  )
).version as string;

const githubAnnotationPattern = /^::(?<level>error|warning) file=.+::.+/u;
// biome-ignore lint/suspicious/noControlCharactersInRegex: checking for ANSI escape codes
const ansiEscapePattern = /\x1b\[/u;
const summaryPattern = /Checked \d+ files? in \d+(?<duration>ms|\.\d+s)\./u;
const githubWarningPattern = /^::warning file=/u;

function runCli(opts: {
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
}) {
  return execFile("node", [cliBinary, ...(opts.args ?? [])], {
    cwd: opts.cwd,
    env: { ...process.env, GITHUB_ACTIONS: "", ...opts.env },
  });
}

describe("CLI binary", () => {
  it("konsistent version prints the version", async () => {
    const { stdout } = await runCli({ args: ["version"] });
    expect(stdout.trim()).toBe(pkgVersion);
  });

  it("konsistent --version prints the version", async () => {
    const { stdout } = await runCli({ args: ["--version"] });
    expect(stdout.trim()).toBe(pkgVersion);
  });
});

describe("empty-config fixture", () => {
  const cwd = resolve(fixturesDir, "empty-config");

  it("konsistent validate exits 0", async () => {
    const { stdout } = await runCli({ args: ["validate"], cwd });
    expect(stdout).toContain("Configuration is valid");
  });

  it("konsistent check exits 0", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });

  it("default command (no args) exits 0", async () => {
    await expect(runCli({ cwd })).resolves.not.toThrow();
  });
});

describe("invalid-config fixture", () => {
  const cwd = resolve(fixturesDir, "invalid-config");

  it("konsistent validate exits 1", async () => {
    await expect(runCli({ args: ["validate"], cwd })).rejects.toThrow();
  });

  it("konsistent check exits 1", async () => {
    await expect(runCli({ args: ["check"], cwd })).rejects.toThrow();
  });
});

describe("plugin-system fixture", () => {
  const cwd = resolve(fixturesDir, "plugin-system");

  it("konsistent check exits 0 when all conventions pass", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("plugin-system-broken-files fixture", () => {
  const cwd = resolve(fixturesDir, "plugin-system-broken-files");

  it("konsistent check exits 1 with missing file violations", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("Missing required file");
      expect(error.stdout).toContain("README.md");
      expect(error.stdout).toContain("manifest.json");
      expect(error.stdout).toContain("plugin-directories");
      expect(error.stdout).toContain("must-export-activate-and-more");
      expect(error.stdout).toContain('Missing export "deactivate"');
      expect(error.stdout).toContain('Missing export constant "pluginId"');
      expect(error.stdout).toContain("Found 4 errors.");
    }
  });
});

describe("ai-toolkit fixture", () => {
  const cwd = resolve(fixturesDir, "ai-toolkit");

  it("konsistent check exits 0 when all conventions pass", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("ai-toolkit-with-omissions fixture", () => {
  const cwd = resolve(fixturesDir, "ai-toolkit-with-omissions");

  it("konsistent check exits 0 when interfaces extend Pick/Omit of target with allowOmissions", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("ai-toolkit-with-omissions-broken fixture", () => {
  const cwd = resolve(fixturesDir, "ai-toolkit-with-omissions-broken");

  it("konsistent check exits 1 when interfaces use Pick/Omit without allowOmissions", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err) {
      const error = err as { stdout: string; code: number };
      expect(error.code).toBe(1);
      expect(error.stdout).toContain(
        'Interface "OpenaiProvider" must extend "ProviderV1"'
      );
      expect(error.stdout).toContain(
        'Interface "AnthropicProvider" must extend "ProviderV1"'
      );
      expect(error.stdout).toContain("Found 2 errors.");
    }
  });
});

describe("ai-toolkit-broken-interfaces fixture", () => {
  const cwd = resolve(fixturesDir, "ai-toolkit-broken-interfaces");

  it("konsistent check exits 1 with interface and import violations", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        'Interface "OpenaiProvider" must extend "ProviderV1"'
      );
      expect(error.stdout).toContain(
        'Missing export interface "AnthropicProvider"'
      );
      expect(error.stdout).toContain('Missing import type "ProviderV1"');
      expect(error.stdout).toContain("Found 4 errors.");
    }
  });
});

describe("function-signatures fixture", () => {
  const cwd = resolve(fixturesDir, "function-signatures");

  it("konsistent check exits 0 when all conventions pass", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("function-signatures-broken fixture", () => {
  const cwd = resolve(fixturesDir, "function-signatures-broken");

  it("konsistent check exits 1 with function signature violations", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        'Function "createAuthService" parameter 2 must be of type "AuthLogger"'
      );
      expect(error.stdout).toContain(
        'Function "createPaymentsService" must return value of type "PaymentsService"'
      );
      expect(error.stdout).toContain("must-export-create-service-function");
      expect(error.stdout).toContain("Found 2 errors.");
    }
  });
});

describe("deprecated-function-param fixture", () => {
  const cwd = resolve(fixturesDir, "deprecated-function-param");

  it("konsistent validate exits 0 and warns for receiveParamOfType", async () => {
    const { stdout, stderr } = await runCli({ args: ["validate"], cwd });
    expect(stdout).toContain("Configuration is valid");
    expect(stderr).toContain('"receiveParamOfType" is deprecated');
    expect(stderr).toContain(
      "conventions[0].must.exportFunctions[0].receiveParamOfType"
    );
  });
});

describe("deprecated-predicates fixture", () => {
  const cwd = resolve(fixturesDir, "deprecated-predicates");

  it("konsistent validate exits 0 and names every replacement", async () => {
    const { stdout, stderr } = await runCli({ args: ["validate"], cwd });
    expect(stdout).toContain("Configuration is valid");
    expect(stderr).toContain('Use "beBarrelFiles" instead.');
    expect(stderr).toContain('Use "callFunctions" instead.');
    expect(stderr).toContain('Use "exportValues" instead.');
    expect(stderr).toContain('Use "importValues" instead.');
    expect(stderr).toContain(
      'Use "importValuesFrom" or "importTypesFrom" instead.'
    );
    expect(stderr).toContain('Use "importValuesFromCurrentDir" instead.');
    expect(stderr).toContain('Use "importValuesFromParents" instead.');
    expect(stderr).toContain('Use "importValuesFromExternals" instead.');
  });

  it("konsistent check keeps deprecations out of JSON and the exit code", async () => {
    const { stdout, stderr } = await runCli({
      args: ["check", "--format", "json", "--error-on-warnings"],
      cwd,
    });
    expect(() => JSON.parse(stdout)).not.toThrow();
    expect(stderr).toContain(
      'Use "importValuesFrom" or "importTypesFrom" instead.'
    );
  });

  it("konsistent validate rejects a malformed deprecated predicate", async () => {
    await expect(
      runCli({
        args: [
          "validate",
          "--config-path",
          resolve(cwd, "konsistent-invalid.json"),
        ],
        cwd,
      })
    ).rejects.toMatchObject({ code: 1 });
  });
});

describe("ai-toolkit-broken-exports fixture", () => {
  const cwd = resolve(fixturesDir, "ai-toolkit-broken-exports");

  it("konsistent check exits 1 with export violations", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain('Missing export "openai"');
      expect(error.stdout).toContain(
        'Missing export type "OpenaiProviderSettings"'
      );
      expect(error.stdout).toContain('Missing export type "AnthropicProvider"');
      expect(error.stdout).toContain("must-export-and-more");
      expect(error.stdout).toContain("Found 3 errors.");
    }
  });
});

describe("ai-toolkit-broken-interfaces fixture --format github", () => {
  const cwd = resolve(fixturesDir, "ai-toolkit-broken-interfaces");

  it("konsistent check --format github outputs ::error annotations", async () => {
    try {
      await runCli({ args: ["check", "--format", "github"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      const lines = error.stdout.trim().split("\n");
      for (const line of lines) {
        expect(line).toMatch(githubAnnotationPattern);
      }
      expect(error.stdout).toContain("::error file=");
      expect(error.stdout).toContain(
        'Interface "OpenaiProvider" must extend "ProviderV1"'
      );
      expect(error.stdout).toContain(",title=provider-interface");
      expect(error.stdout).toContain(",line=");
      expect(error.stdout).not.toContain("Found");
      expect(error.stdout).not.toContain("column=");
    }
  });
});

describe("class-and-function-contracts fixture", () => {
  const cwd = resolve(fixturesDir, "class-and-function-contracts");

  it("konsistent check exits 0 when all conventions pass", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("class-and-function-contracts-broken fixture", () => {
  const cwd = resolve(fixturesDir, "class-and-function-contracts-broken");

  it("konsistent check exits 1 with class and function contract violations", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        'Class "CacheAdapter" must extend "BaseAdapter"'
      );
      expect(error.stdout).toContain('Missing import type "BaseAdapter"');
      expect(error.stdout).toContain(
        'Class "DatabaseAdapter" must extend "BaseAdapter"'
      );
      expect(error.stdout).toContain(
        'Function "createDatabaseAdapter" parameter 1 must be of type "DatabaseAdapterConfig"'
      );
      expect(error.stdout).toContain(
        'Function "createDatabaseAdapter" must return value of type "DatabaseAdapter"'
      );
      expect(error.stdout).toContain(
        'Class "CacheAdapter" must implement "Connectable"'
      );
      expect(error.stdout).toContain(
        'Class "DatabaseAdapter" must implement "Connectable"'
      );
      expect(error.stdout).toContain("must-export-adapter-class-and-more");
      expect(error.stdout).toContain("Found 7 errors.");
    }
  });
});

describe("component-library fixture", () => {
  const cwd = resolve(fixturesDir, "component-library");

  it("konsistent check exits 0 when all conventions pass", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("component-library-broken-conditionals fixture", () => {
  const cwd = resolve(fixturesDir, "component-library-broken-conditionals");

  it("konsistent check exits 1 with export and export constant violations", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain('Missing export "describe"');
      expect(error.stdout).toContain('Missing export constant "meta"');
      expect(error.stdout).toContain("must-have-tsx");
      expect(error.stdout).toContain("Found 2 errors.");
    }
  });
});

describe("for-files-array fixture", () => {
  const cwd = resolve(fixturesDir, "for-files-array");

  it("konsistent check exits 0 when for.files array matches multiple patterns", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("for-files-array-broken fixture", () => {
  const cwd = resolve(fixturesDir, "for-files-array-broken");

  it("konsistent check exits 1 with missing exports across for.files array patterns", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain('Missing export "describe"');
      expect(error.stdout).toContain("Found 2 errors.");
    }
  });
});

describe("must-block-names fixture", () => {
  const cwd = resolve(fixturesDir, "must-block-names");

  it("konsistent check exits 1 and shows block-level names instead of convention name", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("[test-exports]");
      expect(error.stdout).toContain("[story-meta]");
      expect(error.stdout).toContain('Missing export "describe"');
      expect(error.stdout).toContain('Missing export constant "meta"');
      expect(error.stdout).toContain("Found 2 errors.");
    }
  });
});

describe("monorepo-with-negation fixture", () => {
  const cwd = resolve(fixturesDir, "monorepo-with-negation");

  it("konsistent check exits 0 when negation excludes test-utils", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("ai-toolkit-broken-exports fixture --format markdown", () => {
  const cwd = resolve(fixturesDir, "ai-toolkit-broken-exports");

  it("konsistent check --format markdown outputs Markdown table structure", async () => {
    try {
      await runCli({ args: ["check", "--format", "markdown"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      const output = error.stdout.trim();
      expect(output).toContain("**`packages/");
      expect(output).toContain("| Line | Severity | Message | Convention |");
      expect(output).toContain("|------|----------|---------|------------|");
      expect(output).toContain('| - | error | Missing export "openai" |');
      expect(output).toContain("Found 3 errors.**");
      expect(output).not.toMatch(ansiEscapePattern);
    }
  });
});

describe("negation-constrained-placeholder fixture", () => {
  const cwd = resolve(fixturesDir, "negation-constrained-placeholder");

  it("konsistent check exits 0 when the constrained negation excludes only its matches", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("negation-constrained-placeholder-broken fixture", () => {
  const cwd = resolve(fixturesDir, "negation-constrained-placeholder-broken");

  it("konsistent check stays active and reports only the non-excluded package (#80)", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("packages/temporal");
      expect(error.stdout).toContain("Missing required file: src/index.ts");
      expect(error.stdout).not.toContain("packages/excluded-pkg");
      expect(error.stdout).toContain("Found 1 error.");
    }
  });
});

describe("monorepo-with-negation-broken fixture", () => {
  const cwd = resolve(fixturesDir, "monorepo-with-negation-broken");

  it("konsistent check exits 1 with missing export violation", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain('Missing export "cli"');
      expect(error.stdout).toContain("Found 1 error.");
    }
  });

  it("konsistent check --format json outputs valid JSON with expected diagnostics", async () => {
    try {
      await runCli({ args: ["check", "--format", "json"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      const parsed = JSON.parse(error.stdout.trim());
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed).toHaveLength(1);
      expect(parsed[0]).toMatchObject({
        conventionName: "package-barrel-exports",
        message: 'Missing export "cli"',
        predicateName: "exportValues",
        severity: "error",
      });
      expect(parsed[0].filePath).toContain("packages/cli/src/index.ts");
      expect(parsed[0]).not.toHaveProperty("column");
    }
  });
});

describe("summary output", () => {
  it("shows summary with timing on clean runs", async () => {
    const cwd = resolve(fixturesDir, "empty-config");
    const { stdout } = await runCli({ args: ["check"], cwd });
    expect(stdout).toMatch(summaryPattern);
    expect(stdout).toContain("No violations found.");
  });

  it("shows summary with timing on violation runs", async () => {
    const cwd = resolve(fixturesDir, "monorepo-with-negation-broken");
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toMatch(summaryPattern);
      expect(error.stdout).toContain("Found 1 error.");
    }
  });
});

describe("--config-path flag", () => {
  it("loads config from a custom path", async () => {
    const configPath = resolve(fixturesDir, "empty-config/konsistent.json");
    const cwd = resolve(fixturesDir, "empty-config");
    await expect(
      runCli({ args: ["check", "--config-path", configPath], cwd })
    ).resolves.not.toThrow();
  });

  it("loads config from a custom path for validate", async () => {
    const configPath = resolve(fixturesDir, "empty-config/konsistent.json");
    const { stdout } = await runCli({
      args: ["validate", "--config-path", configPath],
      cwd: fixturesDir,
    });
    expect(stdout).toContain("Configuration is valid");
  });

  it("exits 1 with error when config-path does not exist", async () => {
    try {
      await runCli({
        args: ["check", "--config-path", "/nonexistent/konsistent.json"],
        cwd: fixturesDir,
      });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stderr).toContain("Could not read config file");
    }
  });
});

describe("--config-package flag", () => {
  const cwd = resolve(fixturesDir, "config-package-consumer");

  it("loads config from a package via check", async () => {
    await expect(
      runCli({
        args: [
          "check",
          "--config-package",
          "@konsistent-test/config-package-source",
        ],
        cwd,
      })
    ).resolves.not.toThrow();
  });

  it("loads config from a package via validate", async () => {
    const { stdout } = await runCli({
      args: [
        "validate",
        "--config-package",
        "@konsistent-test/config-package-source",
      ],
      cwd,
    });
    expect(stdout).toContain("Configuration is valid");
  });

  it("exits 1 when the package is not installed", async () => {
    try {
      await runCli({
        args: [
          "check",
          "--config-package",
          "@konsistent-test/definitely-not-installed",
        ],
        cwd,
      });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stderr).toContain("not installed");
      expect(error.stderr).toContain(
        "@konsistent-test/definitely-not-installed"
      );
    }
  });

  it("exits 1 when the package contains no konsistent.json", async () => {
    try {
      await runCli({
        args: ["check", "--config-package", "@konsistent/common-conventions"],
        cwd,
      });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stderr).toContain("no konsistent.json found");
    }
  });

  it("exits 1 when both --config-path and --config-package are passed", async () => {
    try {
      await runCli({
        args: [
          "check",
          "--config-path",
          "/some/path/konsistent.json",
          "--config-package",
          "@konsistent-test/config-package-source",
        ],
        cwd,
      });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stderr).toContain("--config-path");
      expect(error.stderr).toContain("--config-package");
    }
  });

  it("exits 1 when --config-package is path-form", async () => {
    try {
      await runCli({
        args: ["check", "--config-package", "./local-pkg"],
        cwd,
      });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stderr).toContain("looks like a filesystem path");
    }
  });
});

describe("--colors flag", () => {
  const cwd = resolve(fixturesDir, "plugin-system-broken-files");

  it("--no-colors strips ANSI escape codes from default output", async () => {
    try {
      await runCli({ args: ["check", "--no-colors"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout.includes("\x1b[")).toBe(false);
      expect(error.stdout).toContain("Missing required file");
    }
  });
});

describe("warnings-only fixture", () => {
  const cwd = resolve(fixturesDir, "warnings-only");

  it("konsistent check exits 0 when only warnings exist", async () => {
    const { stdout } = await runCli({
      args: ["check", "--no-colors"],
      cwd,
    });
    expect(stdout).toContain("warning");
    expect(stdout).toContain("Missing required file: README.md");
    expect(stdout).toContain("Found 1 warning.");
  });

  it("output contains yellow ANSI for warning severity", async () => {
    const { stdout } = await runCli({ args: ["check"], cwd });
    expect(stdout).toContain("warning");
    expect(stdout).toContain("Missing required file: README.md");
  });
});

describe("mixed-severity fixture", () => {
  const cwd = resolve(fixturesDir, "mixed-severity");

  it("konsistent check exits 1 when errors exist alongside warnings", async () => {
    try {
      await runCli({ args: ["check", "--no-colors"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("error");
      expect(error.stdout).toContain("warning");
      expect(error.stdout).toContain("Missing required file: index.ts");
      expect(error.stdout).toContain("Missing required file: README.md");
      expect(error.stdout).toContain("Found 1 error and 2 warnings.");
    }
  });

  it("default format shows red for errors and yellow for warnings", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("error");
      expect(error.stdout).toContain("warning");
    }
  });
});

describe("--error-on-warnings flag", () => {
  it("exits 1 when warnings exist and flag is set", async () => {
    const cwd = resolve(fixturesDir, "warnings-only");
    try {
      await runCli({ args: ["check", "--error-on-warnings"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("warning");
      expect(error.stdout).toContain("Missing required file: README.md");
    }
  });

  it("exits 0 when no diagnostics and flag is set", async () => {
    const cwd = resolve(fixturesDir, "empty-config");
    await expect(
      runCli({ args: ["check", "--error-on-warnings"], cwd })
    ).resolves.not.toThrow();
  });

  it("exits 1 when errors exist regardless of flag", async () => {
    const cwd = resolve(fixturesDir, "mixed-severity");
    try {
      await runCli({ args: ["check", "--error-on-warnings"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("error");
      expect(error.stdout).toContain("warning");
    }
  });
});

describe("warnings-only fixture --format github", () => {
  const cwd = resolve(fixturesDir, "warnings-only");

  it("konsistent check --format github outputs ::warning annotations", async () => {
    const { stdout } = await runCli({
      args: ["check", "--format", "github"],
      cwd,
    });
    expect(stdout.trim()).toMatch(githubWarningPattern);
    expect(stdout).toContain("::warning file=");
    expect(stdout).toContain("Missing required file: README.md");
    expect(stdout).not.toContain("::error");
  });
});

describe("warnings-only fixture --format json", () => {
  const cwd = resolve(fixturesDir, "warnings-only");

  it('konsistent check --format json outputs severity "warning"', async () => {
    const { stdout } = await runCli({
      args: ["check", "--format", "json"],
      cwd,
    });
    const parsed = JSON.parse(stdout.trim());
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      conventionName: "module-should-have-readme",
      message: "Missing required file: README.md",
      severity: "warning",
    });
  });
});

describe("warnings-only fixture --format markdown", () => {
  const cwd = resolve(fixturesDir, "warnings-only");

  it("konsistent check --format markdown shows warning severity in table", async () => {
    const { stdout } = await runCli({
      args: ["check", "--format", "markdown"],
      cwd,
    });
    expect(stdout).toContain("| Line | Severity | Message | Convention |");
    expect(stdout).toContain(
      "| - | warning | Missing required file: README.md |"
    );
    expect(stdout).toContain("Found 1 warning.**");
    expect(stdout).not.toMatch(ansiEscapePattern);
  });
});

describe("mixed-severity fixture --format github", () => {
  const cwd = resolve(fixturesDir, "mixed-severity");

  it("konsistent check --format github outputs both ::error and ::warning", async () => {
    try {
      await runCli({ args: ["check", "--format", "github"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      const lines = error.stdout.trim().split("\n");
      for (const line of lines) {
        expect(line).toMatch(githubAnnotationPattern);
      }
      expect(error.stdout).toContain("::error file=");
      expect(error.stdout).toContain("::warning file=");
    }
  });
});

describe("mixed-severity fixture --format json", () => {
  const cwd = resolve(fixturesDir, "mixed-severity");

  it("konsistent check --format json outputs both error and warning severities", async () => {
    try {
      await runCli({ args: ["check", "--format", "json"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      const parsed = JSON.parse(error.stdout.trim());
      expect(Array.isArray(parsed)).toBe(true);
      const severities = parsed.map((d: { severity: string }) => d.severity);
      expect(severities).toContain("error");
      expect(severities).toContain("warning");
    }
  });
});

describe("mixed-severity fixture --format markdown", () => {
  const cwd = resolve(fixturesDir, "mixed-severity");

  it("konsistent check --format markdown shows both error and warning in table", async () => {
    try {
      await runCli({ args: ["check", "--format", "markdown"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      const output = error.stdout.trim();
      expect(output).toContain("| Line | Severity | Message | Convention |");
      expect(output).toContain("| - | error |");
      expect(output).toContain("| - | warning |");
      expect(output).toContain("Found 1 error and 2 warnings.**");
      expect(output).not.toMatch(ansiEscapePattern);
    }
  });
});

describe("--diagnostic-level flag", () => {
  it("skips warning conventions when set to error on warnings-only fixture", async () => {
    const cwd = resolve(fixturesDir, "warnings-only");
    const { stdout } = await runCli({
      args: ["check", "--diagnostic-level", "error", "--no-colors"],
      cwd,
    });
    expect(stdout).not.toContain("warning");
    expect(stdout).toContain("No violations found.");
  });

  it("exits 0 when only warning conventions exist and set to error", async () => {
    const cwd = resolve(fixturesDir, "warnings-only");
    await expect(
      runCli({ args: ["check", "--diagnostic-level", "error"], cwd })
    ).resolves.not.toThrow();
  });

  it("still reports errors from mixed-severity fixture when set to error", async () => {
    const cwd = resolve(fixturesDir, "mixed-severity");
    try {
      await runCli({
        args: ["check", "--diagnostic-level", "error", "--no-colors"],
        cwd,
      });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("error");
      expect(error.stdout).not.toContain("warning");
      expect(error.stdout).toContain("Missing required file: index.ts");
      expect(error.stdout).not.toContain("Missing required file: README.md");
    }
  });

  it("reports both errors and warnings when set to warning", async () => {
    const cwd = resolve(fixturesDir, "mixed-severity");
    try {
      await runCli({
        args: ["check", "--diagnostic-level", "warning", "--no-colors"],
        cwd,
      });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("error");
      expect(error.stdout).toContain("warning");
    }
  });

  it("defaults to warning when flag is not provided", async () => {
    const cwd = resolve(fixturesDir, "warnings-only");
    const { stdout } = await runCli({
      args: ["check", "--no-colors"],
      cwd,
    });
    expect(stdout).toContain("warning");
    expect(stdout).toContain("Missing required file: README.md");
  });
});

describe("--max-diagnostics flag", () => {
  const cwd = resolve(fixturesDir, "class-and-function-contracts-broken");

  it("truncates output when --max-diagnostics is less than total violations", async () => {
    try {
      await runCli({ args: ["check", "--max-diagnostics", "1"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        "... and 6 more diagnostics (use --max-diagnostics to see more)"
      );
    }
  });

  it("shows summary line together with truncation message", async () => {
    try {
      await runCli({ args: ["check", "--max-diagnostics", "1"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain("... and 6 more diagnostics");
      expect(error.stdout).toMatch(summaryPattern);
    }
  });
});

describe("case-maps fixture", () => {
  const cwd = resolve(fixturesDir, "case-maps");

  it("konsistent check exits 0 when kebabToPascalMap resolves acronyms", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("nth-segment fixture", () => {
  const cwd = resolve(fixturesDir, "nth-segment");

  it("konsistent check exits 0 when toNthSegment and toNthSegmentPascalCase resolve correctly", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("case-maps-broken fixture", () => {
  const cwd = resolve(fixturesDir, "case-maps-broken");

  it("konsistent check exits 1 when exports use wrong casing from map", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        'Missing export function "createOpenAIProvider"'
      );
      expect(error.stdout).toContain(
        'Missing export type "OpenAIProviderConfig"'
      );
      expect(error.stdout).toContain(
        'Missing export constant "OPENAI_PROVIDER_ID"'
      );
    }
  });
});

describe("re-export-from fixture", () => {
  const cwd = resolve(fixturesDir, "re-export-from");

  it("konsistent check exits 0 when re-exports match the from constraint", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("re-export-from-broken fixture", () => {
  const cwd = resolve(fixturesDir, "re-export-from-broken");

  it("konsistent check exits 1 when re-exports have wrong from source", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        'Missing export "openai" from "./openai-core"'
      );
      expect(error.stdout).toContain(
        'Missing export type "OpenaiProvider" from "./openai-core"'
      );
      expect(error.stdout).toContain("Found 2 errors.");
    }
  });
});

describe("exclude-files fixture", () => {
  const cwd = resolve(fixturesDir, "exclude-files");

  it("konsistent check exits 0 when excludeFiles skips non-conforming files", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("exclude-files-glob-syntax fixture", () => {
  const cwd = resolve(fixturesDir, "exclude-files-glob-syntax");

  it("konsistent check exits 0 when excludeFiles uses brace alternation and a character class", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });

  it("does not let a bare {name} excludeFiles entry suppress an unrelated violation", async () => {
    const configPath = resolve(cwd, "konsistent-token-guard.json");
    try {
      await runCli({ args: ["check", "--config-path", configPath], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain('Missing export "render"');
    }
  });
});

describe("exclude-files-broken fixture", () => {
  const cwd = resolve(fixturesDir, "exclude-files-broken");

  it("konsistent check exits 1 without excludeFiles to suppress violations", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain('Missing export "activate"');
      expect(error.stdout).toContain('Missing export constant "pluginId"');
      expect(error.stdout).toContain('Missing export "describe"');
    }
  });
});

describe("globstar-placeholder-backtracking fixture", () => {
  const cwd = resolve(fixturesDir, "globstar-placeholder-backtracking");

  it("konsistent check enforces a later valid globstar split", async () => {
    await expect(runCli({ args: ["check"], cwd })).rejects.toMatchObject({
      code: 1,
      stdout: expect.stringContaining('Missing export "foo"'),
    });
  });
});

describe("placeholder-constraints fixture", () => {
  const cwd = resolve(fixturesDir, "placeholder-constraints");

  it("konsistent check exits 0 when constraints partition matches correctly", async () => {
    await expect(runCli({ args: ["check"], cwd })).resolves.not.toThrow();
  });
});

describe("placeholder-constraints-broken fixture", () => {
  const cwd = resolve(fixturesDir, "placeholder-constraints-broken");

  it("konsistent check exits 1 with missing exports for constrained matches", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        'Missing export function "createOpenaiLanguageModelChat"'
      );
      expect(error.stdout).toContain(
        'Missing export "AnthropicChatModelConfig"'
      );
      expect(error.stdout).toContain("Found 2 errors.");
    }
  });
});

describe("regex-constraints fixture", () => {
  const cwd = resolve(fixturesDir, "regex-constraints");

  it("konsistent check exits 0 when matches() filters and extract() resolves correctly", async () => {
    const result = await runCli({ args: ["check"], cwd });
    expect(result.stdout).toContain("Checked 2 files");
    expect(result.stdout).toContain("No violations found.");
  });
});

describe("regex-constraints-broken fixture", () => {
  const cwd = resolve(fixturesDir, "regex-constraints-broken");

  it("konsistent check exits 1 with the constant name produced by extract()", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain('Missing export constant "open"');
      expect(error.stdout).toContain("Found 1 error");
    }
  });
});

describe("placeholder-satisfies fixture", () => {
  const cwd = resolve(fixturesDir, "placeholder-satisfies");

  it("konsistent check exits 0 when placeholderSatisfies gates the conditional block correctly", async () => {
    const result = await runCli({ args: ["check"], cwd });
    expect(result.stdout).toContain("Checked 3 files");
    expect(result.stdout).toContain("No violations found.");
  });
});

describe("placeholder-satisfies-broken fixture", () => {
  const cwd = resolve(fixturesDir, "placeholder-satisfies-broken");

  it("konsistent check exits 1 when an *ai provider is missing its stem file", async () => {
    try {
      await runCli({ args: ["check"], cwd });
      expect.fail("Expected check to exit with code 1");
    } catch (err: unknown) {
      const error = err as {
        stdout: string;
        stderr: string;
        code?: number;
        status: number;
      };
      expect(error.code ?? error.status).toBe(1);
      expect(error.stdout).toContain(
        "Missing required file: src/openai-stem.ts"
      );
      expect(error.stdout).toContain("Found 1 error");
    }
  });
});
