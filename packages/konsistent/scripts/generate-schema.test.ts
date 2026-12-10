import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";

const schemaPath = resolve(import.meta.dirname, "../konsistent.schema.json");
const fixturesDir = resolve(import.meta.dirname, "../../../e2e/fixtures");

const schema = JSON.parse(readFileSync(schemaPath, "utf-8"));
const ajv = new Ajv();
const validate = ajv.compile(schema);

function collectDeprecatedPropertySchemas(opts: {
  value: unknown;
  into?: Record<string, unknown>[];
}): Record<string, unknown>[] {
  const into = opts.into ?? [];
  if (Array.isArray(opts.value)) {
    for (const value of opts.value) {
      collectDeprecatedPropertySchemas({ into, value });
    }
    return into;
  }
  if (!(opts.value && typeof opts.value === "object")) {
    return into;
  }

  const record = opts.value as Record<string, unknown>;
  const { properties } = record;
  if (properties && typeof properties === "object") {
    for (const property of Object.values(properties)) {
      if (
        property &&
        typeof property === "object" &&
        (property as Record<string, unknown>).deprecated === true
      ) {
        into.push(property as Record<string, unknown>);
      }
    }
  }
  for (const value of Object.values(record)) {
    collectDeprecatedPropertySchemas({ into, value });
  }
  return into;
}

function readFixtureConfig(fixtureName: string): unknown {
  const configPath = resolve(fixturesDir, fixtureName, "konsistent.json");
  return JSON.parse(readFileSync(configPath, "utf-8"));
}

describe("konsistent.schema.json", () => {
  it.each(["if", "ifNot"])(
    "validates %s condition sets at every supported location",
    (field) => {
      const conditions = [
        { hasFile: "index.ts" },
        { hasFile: "index.test.ts" },
        { hasDirectory: "tests" },
        { placeholderSatisfies: "name:segments(1)" },
        { hasValueImport: { from: "./client", name: "createClient" } },
        { hasValueImportFrom: "./client" },
        { hasTypeImport: "Client" },
        { hasTypeImportFrom: "./client" },
      ];
      const cases = [
        { condition: { conditions }, valid: true },
        { condition: { conditions, operator: "and" }, valid: true },
        { condition: { conditions, operator: "or" }, valid: true },
        { condition: { conditions: [conditions[0]] }, valid: true },
        { condition: { conditions: [] }, valid: false },
        { condition: { conditions: [{ conditions }] }, valid: false },
        { condition: { conditions, operator: "xor" }, valid: false },
        { condition: { conditions, extra: true }, valid: false },
        { condition: { conditions, hasFile: "index.ts" }, valid: false },
        {
          condition: {
            conditions: [{ hasDirectory: "tests", hasFile: "index.ts" }],
          },
          valid: false,
        },
        { condition: { conditions: [{}] }, valid: false },
        { condition: { conditions: [{ unknown: "index.ts" }] }, valid: false },
        {
          condition: {
            conditions: [
              { hasValueImport: { alias: "local", name: "source" } },
            ],
          },
          valid: false,
        },
        { condition: { hasFile: "index.ts", operator: "or" }, valid: false },
        { condition: conditions, valid: false },
      ];
      for (const { condition, valid } of cases) {
        for (const conventions of [
          [{ [field]: condition, paths: "src", use: "common/check" }],
          [
            {
              must: [{ [field]: condition, must: { haveType: "file" } }],
              paths: "src",
            },
          ],
          [
            {
              must: [{ [field]: condition, use: "common/check" }],
              paths: "src",
            },
          ],
        ]) {
          expect(validate({ conventions, version: "v1" })).toBe(valid);
        }
      }
    }
  );

  it("accepts directory predicates in fixture configs", () => {
    expect(validate(readFixtureConfig("directory-predicates"))).toBe(true);
    expect(validate(readFixtureConfig("directory-predicates-broken"))).toBe(
      true
    );
  });
  it("accepts export source predicates in a fixture config", () => {
    expect(validate(readFixtureConfig("export-source-predicates"))).toBe(true);
  });

  it("marks legacy predicate properties as deprecated", () => {
    const matches = collectDeprecatedPropertySchemas({ value: schema });
    expect(matches.length).toBeGreaterThan(0);
    expect(new Set(matches.map((match) => match.description))).toEqual(
      new Set([
        "Use beBarrelFiles instead.",
        "Use callFunctions instead.",
        "Use exportValues instead.",
        "Use importValues instead.",
        "Use importValuesFrom or importTypesFrom instead.",
        "Use importValuesFromCurrentDir instead.",
        "Use importValuesFromParents instead.",
        "Use importValuesFromExternals instead.",
      ])
    );
  });

  it("is valid JSON Schema draft-07", () => {
    expect(schema.$schema).toBe("http://json-schema.org/draft-07/schema#");
  });

  it("has the correct $id URL", () => {
    expect(schema.$id).toBe(
      "https://unpkg.com/konsistent/konsistent.schema.json"
    );
  });

  it("requires version and conventions at the top level", () => {
    expect(schema.required).toContain("version");
    expect(schema.required).toContain("conventions");
  });

  it("rejects additionalProperties in the must object", () => {
    const handWrittenBranch = schema.properties.conventions.items.anyOf.find(
      (branch: { anyOf?: unknown[] }) => Array.isArray(branch.anyOf)
    );
    const objectBranch = handWrittenBranch.anyOf.find(
      (branch: { properties?: Record<string, unknown>; required?: string[] }) =>
        branch.required?.includes("must")
    );
    const mustSchema = objectBranch.properties.must;
    const [predicatesSchema] = mustSchema.anyOf;
    expect(predicatesSchema.additionalProperties).toBe(false);
  });

  it("rejects additionalProperties in the mustNot object", () => {
    const handWrittenBranch = schema.properties.conventions.items.anyOf.find(
      (branch: { anyOf?: unknown[] }) => Array.isArray(branch.anyOf)
    );
    const objectBranch = handWrittenBranch.anyOf.find(
      (branch: { properties?: Record<string, unknown>; required?: string[] }) =>
        branch.required?.includes("mustNot")
    );
    const mustNotSchema = objectBranch.properties.mustNot;
    expect(mustNotSchema.additionalProperties).toBe(false);
    expect(mustNotSchema.type).toBe("object");
  });

  it("accepts value and type import conditions through if and ifNot", () => {
    const conditions = [
      { hasValueImport: { from: "./client", name: "createClient" } },
      { hasValueImportFrom: "./client" },
      { hasTypeImport: { from: "./client", name: "Client" } },
      { hasTypeImportFrom: "./client" },
    ];
    const valid = validate({
      conventions: [
        {
          must: conditions.flatMap((condition) => [
            { if: condition, must: { haveType: "file" } },
            { ifNot: condition, must: { haveType: "file" } },
          ]),
          paths: "src/index.ts",
        },
      ],
      version: "v1",
    });
    expect(valid).toBe(true);
  });

  it("accepts a condition on a top-level use reference", () => {
    const valid = validate({
      conventionSources: { common: "./conventions.json" },
      conventions: [
        {
          if: { hasFile: "test.ts" },
          ifNot: { placeholderSatisfies: "name:segments(2)" },
          paths: "src/*.ts",
          use: "common/conditional-rule",
        },
      ],
      version: "v1",
    });

    expect(valid).toBe(true);
  });

  it("rejects aliases in import conditions", () => {
    const valid = validate({
      conventions: [
        {
          must: [
            {
              if: {
                hasTypeImport: {
                  alias: "ApiClient",
                  name: "Client",
                },
              },
              must: { haveType: "file" },
            },
          ],
          paths: "src/index.ts",
        },
      ],
      version: "v1",
    });
    expect(valid).toBe(false);
  });

  const passingFixtures = readdirSync(fixturesDir).filter((name) => {
    if (name === "invalid-config") {
      return false;
    }
    const fixturePath = resolve(fixturesDir, name);
    if (!statSync(fixturePath).isDirectory()) {
      return false;
    }
    return existsSync(resolve(fixturePath, "konsistent.json"));
  });

  for (const fixture of passingFixtures) {
    it(`validates passing fixture: ${fixture}`, () => {
      const config = readFixtureConfig(fixture);
      const valid = validate(config);
      if (!valid) {
        expect.fail(
          `Schema validation failed for ${fixture}: ${JSON.stringify(validate.errors)}`
        );
      }
    });
  }

  it("rejects the invalid-config fixture", () => {
    const config = readFixtureConfig("invalid-config");
    const valid = validate(config);
    expect(valid).toBe(false);
  });

  it("rejects exportTypes entries with both from and schema", () => {
    const valid = validate({
      conventions: [
        {
          must: {
            exportTypes: [
              {
                from: "./settings",
                name: "Settings",
                schema: { properties: {}, type: "object" },
              },
            ],
          },
          paths: "src/settings.ts",
        },
      ],
      version: "v1",
    });
    expect(valid).toBe(false);
  });

  it("accepts exact top-level type constraints", () => {
    const valid = validate({
      conventions: [
        {
          must: {
            declareConstants: [
              { name: "internalValue", type: "SharedType<'internal'>" },
            ],
            declareTypes: [
              { name: "InternalType", type: "SharedType<'internal'>" },
            ],
            exportConstants: [
              { name: "publicValue", type: "SharedType<'public'>" },
            ],
            exportTypes: [{ name: "PublicType", type: "SharedType<'public'>" }],
          },
          paths: "src/settings.ts",
        },
      ],
      version: "v1",
    });
    expect(valid).toBe(true);
  });

  it("rejects conflicting top-level type constraints", () => {
    const valid = validate({
      conventions: [
        {
          must: {
            exportTypes: [
              {
                from: "./settings",
                name: "Settings",
                type: "SharedSettings",
              },
            ],
          },
          paths: "src/settings.ts",
        },
      ],
      version: "v1",
    });
    expect(valid).toBe(false);
  });

  it("rejects the legacy object form for inner type references", () => {
    const valid = validate({
      conventions: [
        {
          must: {
            exportTypes: [
              {
                name: "Settings",
                schema: {
                  properties: { auth: { type: "MyAuth | null" } },
                  type: "object",
                },
              },
            ],
          },
          paths: "src/settings.ts",
        },
      ],
      version: "v1",
    });
    expect(valid).toBe(false);
  });
});
