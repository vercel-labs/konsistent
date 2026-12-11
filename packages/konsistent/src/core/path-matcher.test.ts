import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "./filesystem.js";
import {
  hasPlaceholders,
  matchesPathPattern,
  matchPaths,
  patternToGlob,
} from "./path-matcher.js";

function createMockFileSystem(opts: {
  globResults?: Map<string, string[]>;
  files?: Set<string>;
  directories?: Set<string>;
}): FileSystem {
  const globResults = opts.globResults ?? new Map<string, string[]>();
  const files = opts.files ?? new Set<string>();
  const directories = opts.directories ?? new Set<string>();
  return {
    directoryExists: (p: string) => directories.has(p),
    fileExists: (p: string) => files.has(p) || directories.has(p),
    glob(patterns: string[]): Promise<string[]> {
      const key = patterns.sort().join(",");
      return Promise.resolve(globResults.get(key) ?? []);
    },
    isDirectory: (p: string) => directories.has(p),
    isFile: (p: string) => files.has(p),
    readDir: () => [],
    readFile: () => "",
  };
}

describe("hasPlaceholders", () => {
  it("returns true for patterns with placeholders", () => {
    expect(hasPlaceholders("packages/{name}/src")).toBe(true);
  });

  it("returns false for patterns without placeholders", () => {
    expect(hasPlaceholders("packages/*/src")).toBe(false);
  });

  it("returns true for patterns with constrained placeholders", () => {
    expect(hasPlaceholders("packages/{name:segments(2)}/src")).toBe(true);
  });

  it("returns true for patterns with regex constraint args", () => {
    expect(hasPlaceholders("packages/{name:matches(^[a-z]+ai$)}/src")).toBe(
      true
    );
  });
});

describe("patternToGlob", () => {
  it("replaces placeholders with *", () => {
    expect(patternToGlob("packages/{name}/src")).toBe("packages/*/src");
  });

  it("replaces multiple placeholders", () => {
    expect(patternToGlob("{scope}/{name}/index.ts")).toBe("*/*/index.ts");
  });

  it("leaves non-placeholder patterns unchanged", () => {
    expect(patternToGlob("src/**/*.ts")).toBe("src/**/*.ts");
  });

  it("replaces constrained placeholders with *", () => {
    expect(patternToGlob("{name:segments(2)}/src")).toBe("*/src");
  });

  it("replaces placeholders with regex constraint args with *", () => {
    expect(patternToGlob("{name:matches(^[a-z]+ai$)}/src")).toBe("*/src");
  });
});

describe("matchPaths", () => {
  it("matches bounded candidates without filesystem globbing", async () => {
    const fs = createMockFileSystem({});
    const globSpy = vi.spyOn(fs, "glob");
    const results = await matchPaths({
      candidatePaths: ["src/index.ts", "src/nested/util.ts", "test/index.ts"],
      fileSystem: fs,
      patterns: ["src/**/*.ts"],
    });

    expect(results.map((result) => result.path)).toEqual([
      "src/index.ts",
      "src/nested/util.ts",
    ]);
    expect(globSpy).not.toHaveBeenCalled();
  });

  it("matches POSIX character classes consistently for bounded candidates", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "components/[!B]*/**",
          ["components/Input/Input.tsx", "components/Input/Input.test.tsx"],
        ],
      ]),
    });
    const candidatePaths = [
      "components/Button/Button.tsx",
      "components/Button/Button.test.tsx",
      "components/Input/Input.tsx",
      "components/Input/Input.test.tsx",
    ];

    const fullResults = await matchPaths({
      fileSystem: fs,
      patterns: ["components/[!B]*/**"],
    });
    const boundedResults = await matchPaths({
      candidatePaths,
      fileSystem: fs,
      patterns: ["components/[!B]*/**"],
    });

    expect(boundedResults).toEqual(fullResults);
  });

  it("extracts placeholders from bounded candidates", async () => {
    const fs = createMockFileSystem({});
    const globSpy = vi.spyOn(fs, "glob");
    const results = await matchPaths({
      candidatePaths: [
        ".",
        "components",
        "components/Button",
        "components/Button/Button.tsx",
      ],
      fileSystem: fs,
      patterns: ["components/{componentName}"],
    });

    expect(results).toHaveLength(1);
    expect(results[0].path).toBe("components/Button");
    expect(results[0].placeholders.componentName.toString()).toBe("Button");
    expect(globSpy).not.toHaveBeenCalled();
  });

  it("applies negated convention paths to bounded candidates", async () => {
    const fs = createMockFileSystem({});
    const globSpy = vi.spyOn(fs, "glob");
    const results = await matchPaths({
      candidatePaths: ["packages/core/index.ts", "packages/generated/index.ts"],
      fileSystem: fs,
      patterns: ["packages/**/*.ts", "!packages/generated"],
    });

    expect(results.map((result) => result.path)).toEqual([
      "packages/core/index.ts",
    ]);
    expect(globSpy).not.toHaveBeenCalled();
  });

  it("applies POSIX character classes in bounded negative patterns", async () => {
    const fs = createMockFileSystem({});
    const results = await matchPaths({
      candidatePaths: [
        "components/Button/Button.tsx",
        "components/Input/Input.tsx",
      ],
      fileSystem: fs,
      patterns: ["components/**", "!components/[!B]*"],
    });

    expect(results.map((result) => result.path)).toEqual([
      "components/Button/Button.tsx",
    ]);
  });

  it("does not fall back to globbing for an empty candidate set", async () => {
    const fs = createMockFileSystem({});
    const globSpy = vi.spyOn(fs, "glob");
    const results = await matchPaths({
      candidatePaths: [],
      fileSystem: fs,
      patterns: ["src/**/*.ts"],
    });

    expect(results).toEqual([]);
    expect(globSpy).not.toHaveBeenCalled();
  });

  it("handles patterns without placeholders", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["src/**/*.ts", ["src/index.ts", "src/utils.ts"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["src/**/*.ts"],
    });
    expect(results).toHaveLength(2);
    expect(results[0].placeholders).toEqual({});
  });

  it("extracts single placeholder", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "plugins/*/index.ts",
          ["plugins/auth/index.ts", "plugins/storage/index.ts"],
        ],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["plugins/{pluginName}/index.ts"],
    });
    expect(results).toHaveLength(2);
    expect(results[0].placeholders.pluginName.toString()).toBe("auth");
    expect(results[1].placeholders.pluginName.toString()).toBe("storage");
  });

  it("extracts multiple placeholders", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["*/*/src", ["packages/openai/src"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["{scope}/{name}/src"],
    });
    expect(results).toHaveLength(1);
    expect(results[0].placeholders.scope.toString()).toBe("packages");
    expect(results[0].placeholders.name.toString()).toBe("openai");
  });

  it("rejects values with dots or special chars", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["plugins/*", ["plugins/auth.v2"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["plugins/{name}"],
    });
    expect(results).toHaveLength(0);
  });

  it("enforces multi-placeholder consistency", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["*/*", ["foo/bar"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["{name}/{name}"],
    });
    expect(results).toHaveLength(0);
  });

  it("allows consistent multi-placeholder values", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["*/*", ["auth/auth"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["{name}/{name}"],
    });
    expect(results).toHaveLength(1);
    expect(results[0].placeholders.name.toString()).toBe("auth");
  });

  it("negation filters out specific paths", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "packages/*/src/index.ts",
          [
            "packages/cli/src/index.ts",
            "packages/core/src/index.ts",
            "packages/test-utils/src/index.ts",
          ],
        ],
        [
          "packages/test-utils/src/index.ts",
          ["packages/test-utils/src/index.ts"],
        ],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: [
        "packages/{packageName}/src/index.ts",
        "!packages/test-utils/src/index.ts",
      ],
    });
    expect(results).toHaveLength(2);
    expect(results[0].path).toBe("packages/cli/src/index.ts");
    expect(results[1].path).toBe("packages/core/src/index.ts");
  });

  it("negation with placeholders resolves and excludes", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "plugins/*/index.ts",
          [
            "plugins/auth/index.ts",
            "plugins/storage/index.ts",
            "plugins/debug/index.ts",
          ],
        ],
        ["plugins/debug/index.ts", ["plugins/debug/index.ts"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: [
        "plugins/{pluginName}/index.ts",
        "!plugins/{pluginName}/index.ts",
      ],
    });
    expect(results).toHaveLength(0);
  });

  it("negation of directory excludes files within it", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "packages/*/src/index.ts",
          [
            "packages/ai/src/index.ts",
            "packages/openai/src/index.ts",
            "packages/anthropic/src/index.ts",
          ],
        ],
        ["packages/ai", ["packages/ai"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["packages/{providerId}/src/index.ts", "!packages/ai"],
    });
    expect(results).toHaveLength(2);
    expect(results[0].path).toBe("packages/openai/src/index.ts");
    expect(results[1].path).toBe("packages/anthropic/src/index.ts");
  });

  it("negation with no positive matches returns empty", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["src/nothing.ts", ["src/nothing.ts"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["!src/nothing.ts"],
    });
    expect(results).toHaveLength(0);
  });

  it("segments(1) constraint filters out multi-segment values", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "src/openai-*-model.ts",
          [
            "src/openai-chat-model.ts",
            "src/openai-chat-language-model.ts",
            "src/openai-image-model.ts",
          ],
        ],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["src/openai-{modelKind:segments(1)}-model.ts"],
    });
    expect(results).toHaveLength(2);
    expect(results[0].placeholders.modelKind.toString()).toBe("chat");
    expect(results[1].placeholders.modelKind.toString()).toBe("image");
  });

  it("segments(2) constraint filters out single-segment values", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "src/openai-*-model.ts",
          [
            "src/openai-chat-model.ts",
            "src/openai-chat-language-model.ts",
            "src/openai-image-model.ts",
          ],
        ],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["src/openai-{modelKind:segments(2)}-model.ts"],
    });
    expect(results).toHaveLength(1);
    expect(results[0].placeholders.modelKind.toString()).toBe("chat-language");
  });

  it("constraint on one placeholder does not affect others", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        ["plugins/*/models/*", ["plugins/auth/models/user-role"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["plugins/{pluginName}/models/{modelName:segments(2)}"],
    });
    expect(results).toHaveLength(1);
    expect(results[0].placeholders.pluginName.toString()).toBe("auth");
    expect(results[0].placeholders.modelName.toString()).toBe("user-role");
  });

  it("matches(regex) constraint filters values matching the regex", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "packages/*",
          ["packages/openai", "packages/mistralai", "packages/google"],
        ],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["packages/{providerId:matches(^[a-z]+ai$)}"],
    });
    expect(results).toHaveLength(2);
    expect(results[0].placeholders.providerId.toString()).toBe("openai");
    expect(results[1].placeholders.providerId.toString()).toBe("mistralai");
  });

  it("matches(regex) rejects values that do not match", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["packages/*", ["packages/google"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["packages/{providerId:matches(^[a-z]+ai$)}"],
    });
    expect(results).toHaveLength(0);
  });

  it("glob wildcard segment alongside constrained placeholder", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "src/*/openai-*-model.ts",
          [
            "src/chat/openai-chat-model.ts",
            "src/responses/openai-responses-language-model.ts",
            "src/image/openai-image-model.ts",
          ],
        ],
      ]),
    });
    const seg1 = await matchPaths({
      fileSystem: fs,
      patterns: ["src/*/openai-{modelKind:segments(1)}-model.ts"],
    });
    expect(seg1).toHaveLength(2);
    expect(seg1[0].placeholders.modelKind.toString()).toBe("chat");
    expect(seg1[1].placeholders.modelKind.toString()).toBe("image");

    const seg2 = await matchPaths({
      fileSystem: fs,
      patterns: ["src/*/openai-{modelKind:segments(2)}-model.ts"],
    });
    expect(seg2).toHaveLength(1);
    expect(seg2[0].placeholders.modelKind.toString()).toBe(
      "responses-language"
    );
  });

  it("glob wildcard segment without placeholders still matches", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        ["src/*/index.ts", ["src/utils/index.ts", "src/core/index.ts"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["src/*/index.ts"],
    });
    expect(results).toHaveLength(2);
  });

  it("unconstrained placeholders still work normally", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "src/openai-*-model.ts",
          ["src/openai-chat-model.ts", "src/openai-chat-language-model.ts"],
        ],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["src/openai-{modelKind}-model.ts"],
    });
    expect(results).toHaveLength(2);
  });

  it("plain ** without a placeholder matches every depth (baseline, no regression)", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        ["deep/**/*.ts", ["deep/top.ts", "deep/a/mid.ts", "deep/a/b/leaf.ts"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["deep/**/*.ts"],
    });
    expect(results).toHaveLength(3);
    expect(results.every((r) => Object.keys(r.placeholders).length === 0)).toBe(
      true
    );
  });

  it("`**` adjacent to a `{placeholder}` matches every depth (#56 regression)", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        ["deep/**/*.ts", ["deep/top.ts", "deep/a/mid.ts", "deep/a/b/leaf.ts"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["deep/**/{name}.ts"],
    });
    expect(results).toHaveLength(3);

    const byPath = new Map(
      results.map((r) => [r.path, r.placeholders.name.toString()])
    );
    expect(byPath.get("deep/top.ts")).toBe("top");
    expect(byPath.get("deep/a/mid.ts")).toBe("mid");
    expect(byPath.get("deep/a/b/leaf.ts")).toBe("leaf");
  });

  it("`**` before a placeholder still enforces multi-placeholder consistency", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        ["deep/**/*/*.ts", ["deep/a/b/auth/auth.ts", "deep/a/b/auth/other.ts"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["deep/**/{name}/{name}.ts"],
    });
    expect(results).toHaveLength(1);
    expect(results[0].path).toBe("deep/a/b/auth/auth.ts");
    expect(results[0].placeholders.name.toString()).toBe("auth");
  });

  it("constrained negation keeps the constraint and only excludes matching values (#80)", async () => {
    const fs = createMockFileSystem({});
    const results = await matchPaths({
      candidatePaths: [
        "packages/cli",
        "packages/openai",
        "packages/excluded-pkg",
      ],
      fileSystem: fs,
      patterns: [
        "packages/{packageName}",
        "!packages/{packageName:matches(^(excluded-pkg)$)}",
      ],
    });

    expect(results.map((result) => result.path)).toEqual([
      "packages/cli",
      "packages/openai",
    ]);
  });

  it("constrained negation keeps the constraint on the filesystem glob path (#80)", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "packages/*",
          ["packages/cli", "packages/openai", "packages/excluded-pkg"],
        ],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: [
        "packages/{packageName}",
        "!packages/{packageName:matches(^(excluded-pkg)$)}",
      ],
    });

    expect(results.map((result) => result.path)).toEqual([
      "packages/cli",
      "packages/openai",
    ]);
  });

  it("plain negation control stays unchanged next to a constrained negation (#80)", async () => {
    const fs = createMockFileSystem({});
    const results = await matchPaths({
      candidatePaths: ["packages/cli", "packages/openai", "packages/legacy"],
      fileSystem: fs,
      patterns: [
        "packages/{packageName}",
        "!packages/legacy",
        "!packages/{packageName:matches(^(excluded-pkg)$)}",
      ],
    });

    expect(results.map((result) => result.path)).toEqual([
      "packages/cli",
      "packages/openai",
    ]);
  });

  it("constrained negation excludes a subtree through its ancestor on the candidate path (#80)", async () => {
    const fs = createMockFileSystem({});
    const results = await matchPaths({
      candidatePaths: [
        "packages/good/src/index.ts",
        "packages/excluded-pkg/src/index.ts",
      ],
      fileSystem: fs,
      patterns: [
        "packages/{packageName}/src/index.ts",
        "!packages/{packageName:matches(^(excluded-pkg)$)}",
      ],
    });

    expect(results.map((result) => result.path)).toEqual([
      "packages/good/src/index.ts",
    ]);
    expect(results[0].placeholders.packageName.toString()).toBe("good");
  });

  it("constrained negation excludes a subtree through its ancestor on the filesystem glob path (#80)", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([
        [
          "packages/*/src/index.ts",
          ["packages/good/src/index.ts", "packages/excluded-pkg/src/index.ts"],
        ],
        ["packages/*", ["packages/good", "packages/excluded-pkg"]],
      ]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: [
        "packages/{packageName}/src/index.ts",
        "!packages/{packageName:matches(^(excluded-pkg)$)}",
      ],
    });

    expect(results.map((result) => result.path)).toEqual([
      "packages/good/src/index.ts",
    ]);
    expect(results[0].placeholders.packageName.toString()).toBe("good");
  });

  it("a `**` backtracks past a placeholder conflict to reach a later valid split", async () => {
    const fs = createMockFileSystem({
      globResults: new Map([["*/**/*/**/*.ts", ["foo/bar/foo/nested/baz.ts"]]]),
    });
    const results = await matchPaths({
      fileSystem: fs,
      patterns: ["{name}/**/{name}/**/*.ts"],
    });
    expect(results).toHaveLength(1);
    expect(results[0].path).toBe("foo/bar/foo/nested/baz.ts");
    expect(results[0].placeholders.name.toString()).toBe("foo");
  });
});

describe("matchesPathPattern", () => {
  it("matches a **/ prefixed pattern against a nested file", () => {
    expect(
      matchesPathPattern({
        filePath: "foo/__test-env-tdd-state.ts",
        pattern: "**/__test-env-tdd-state.ts",
      })
    ).toBe(true);
  });

  it("matches a **/ prefixed pattern regardless of nesting depth", () => {
    expect(
      matchesPathPattern({
        filePath: "foo/bar/baz/__test-env-tdd-state.ts",
        pattern: "**/__test-env-tdd-state.ts",
      })
    ).toBe(true);
  });

  it("matches a **/ prefixed pattern at the root (zero intermediate segments)", () => {
    expect(
      matchesPathPattern({
        filePath: "foo.test.ts",
        pattern: "**/*.test.ts",
      })
    ).toBe(true);
  });

  it("matches a trailing ** pattern against any nested file", () => {
    expect(
      matchesPathPattern({
        filePath: "src/internal/deep/file.ts",
        pattern: "src/internal/**",
      })
    ).toBe(true);
  });

  it("does not match unrelated paths", () => {
    expect(
      matchesPathPattern({
        filePath: "foo/other.ts",
        pattern: "**/__test-env-tdd-state.ts",
      })
    ).toBe(false);
  });

  it("still matches exact literal paths without wildcards", () => {
    expect(
      matchesPathPattern({
        filePath: "src/internal.ts",
        pattern: "src/internal.ts",
      })
    ).toBe(true);
  });

  it("matches brace alternation against each listed branch", () => {
    expect(
      matchesPathPattern({
        filePath: "src/test.ts",
        pattern: "src/{test,spec}.ts",
      })
    ).toBe(true);
    expect(
      matchesPathPattern({
        filePath: "src/spec.ts",
        pattern: "src/{test,spec}.ts",
      })
    ).toBe(true);
  });

  it("does not match brace alternation against a branch not listed", () => {
    expect(
      matchesPathPattern({
        filePath: "src/other.ts",
        pattern: "src/{test,spec}.ts",
      })
    ).toBe(false);
  });

  it("matches a character class against members of the class", () => {
    expect(
      matchesPathPattern({
        filePath: "src/afile.ts",
        pattern: "src/[ab]*.ts",
      })
    ).toBe(true);
    expect(
      matchesPathPattern({
        filePath: "src/bfile.ts",
        pattern: "src/[ab]*.ts",
      })
    ).toBe(true);
  });

  it("rejects a character class match outside the class", () => {
    expect(
      matchesPathPattern({
        filePath: "src/cfile.ts",
        pattern: "src/[ab]*.ts",
      })
    ).toBe(false);
  });

  it("does not treat a bare {name} segment as a capturing placeholder", () => {
    // A brace group with no comma is not an alternation and must not act as
    // a wildcard, so this must not match a differing literal value.
    expect(
      matchesPathPattern({
        filePath: "src/runner.ts",
        pattern: "src/{file}.ts",
      })
    ).toBe(false);
  });

  it("negates a bang-prefixed character class in the POSIX/shell sense", () => {
    // [!ab] means "not a, not b", matching `paths`/tinyglobby's posix:true
    // behavior, not picomatch's non-posix default of treating `!` as a
    // literal member of the class.
    expect(
      matchesPathPattern({
        filePath: "src/cfile.ts",
        pattern: "src/[!ab]*.ts",
      })
    ).toBe(true);
    expect(
      matchesPathPattern({
        filePath: "src/afile.ts",
        pattern: "src/[!ab]*.ts",
      })
    ).toBe(false);
  });
});
