import { describe, expect, it } from "vitest";
import type { PredicateContext } from "../../core/context.js";
import { parseFileStructure } from "../parser.js";
import { checkDeclareFunctions } from "./declare-functions.js";

function createMockContext(opts: { path: string }): PredicateContext {
  return {
    directoryExists: () => false,
    fileExists: () => false,
    path: opts.path,
    placeholders: {} as PredicateContext["placeholders"],
    readDir: () => [],
    resolveTemplate: (t: string) => t,
  };
}

function parseSource(opts: { source: string }) {
  return parseFileStructure({ filePath: "src/index.ts", source: opts.source });
}

describe("checkDeclareFunctions", () => {
  it("passes for local function declarations", () => {
    const result = checkDeclareFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: ["createThing"],
      fileStructure: parseSource({
        source: "function createThing() {}",
      }),
    });
    expect(result).toEqual([]);
  });

  it("rejects default exported local functions", () => {
    const result = checkDeclareFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: ["createThing"],
      fileStructure: parseSource({
        source: "function createThing() {}\nexport default createThing;",
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Local function declaration "createThing" must not be exported'
    );
  });

  it("checks local function signatures", () => {
    const result = checkDeclareFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "createThing",
          receiveParamOfType: "ThingConfig",
          returnValueOfType: "Thing",
        },
      ],
      fileStructure: parseSource({
        source:
          "function createThing(config: WrongConfig): WrongThing { return {} as WrongThing; }",
      }),
    });
    expect(result).toHaveLength(2);
    expect(result[0].message).toBe(
      'Function "createThing" must receive a parameter of type "ThingConfig"'
    );
    expect(result[1].message).toBe(
      'Function "createThing" must return value of type "Thing"'
    );
  });

  it("checks ordered local function params", () => {
    const result = checkDeclareFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "createThing",
          receiveParamsOfTypes: ["ThingConfig", "ThingContext"],
        },
      ],
      fileStructure: parseSource({
        source:
          "function createThing(config: ThingConfig, ctx: WrongContext) {}",
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Function "createThing" parameter 2 must be of type "ThingContext"'
    );
  });

  it("ignores formatting whitespace and comments in param and return types", () => {
    const result = checkDeclareFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "createThing",
          receiveParamsOfTypes: [
            "ThingConfig & { retries?: number }",
            "Record<string, unknown>",
          ],
          returnValueOfType: "Promise<Thing | null>",
        },
      ],
      fileStructure: parseSource({
        source: `function createThing(
          config: ThingConfig & {
            /* optional retry count */
            retries?: number;
          },
          meta: Record<
            string,
            unknown
          >
        ): Promise<
          Thing |
          null
        > {
          return Promise.resolve(null);
        }`,
      }),
    });
    expect(result).toEqual([]);
  });

  it("still rejects mismatched formatted param and return types", () => {
    const result = checkDeclareFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "createThing",
          receiveParamsOfTypes: ["ThingConfig & { retries?: number }"],
          returnValueOfType: "Promise<Thing>",
        },
      ],
      fileStructure: parseSource({
        source: `function createThing(
          config: ThingConfig & {
            retries?: string;
          }
        ): Promise<
          OtherThing
        > {
          return Promise.resolve({} as OtherThing);
        }`,
      }),
    });
    expect(result).toHaveLength(2);
    expect(result[0].message).toBe(
      'Function "createThing" parameter 1 must be of type "ThingConfig & { retries?: number }"'
    );
    expect(result[1].message).toBe(
      'Function "createThing" must return value of type "Promise<Thing>"'
    );
  });

  it("handles deeply nested param and return type annotations without exponential blowup", () => {
    const depth = 60;
    const nestedParam = `${"(".repeat(depth)}string${")".repeat(depth)}`;
    const nestedReturn = `${"(".repeat(depth)}number${")".repeat(depth)}`;

    const result = checkDeclareFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "createThing",
          receiveParamsOfTypes: ["ThingConfig"],
          returnValueOfType: "Thing",
        },
      ],
      fileStructure: parseSource({
        source: `function createThing(value: ${nestedParam}): ${nestedReturn} { return 0; }`,
      }),
    });
    expect(result).toHaveLength(2);
  });
});
