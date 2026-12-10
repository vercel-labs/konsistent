import { describe, expect, it } from "vitest";
import type { PredicateContext } from "../../core/context.js";
import { parseFileStructure } from "../parser.js";
import { checkDeclareClasses } from "./declare-classes.js";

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

describe("checkDeclareClasses", () => {
  it("passes for local class declarations", () => {
    const result = checkDeclareClasses({
      context: createMockContext({ path: "src/index.ts" }),
      expected: ["Thing"],
      fileStructure: parseSource({
        source: "class Thing {}",
      }),
    });
    expect(result).toEqual([]);
  });

  it("checks local class heritage", () => {
    const result = checkDeclareClasses({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        { extend: "BaseThing", implement: ["Serializable"], name: "Thing" },
      ],
      fileStructure: parseSource({
        source: "class Thing extends OtherThing {}",
      }),
    });
    expect(result).toHaveLength(2);
    expect(result[0].message).toBe('Class "Thing" must extend "BaseThing"');
    expect(result[1].message).toBe(
      'Class "Thing" must implement "Serializable"'
    );
  });

  it("ignores formatting whitespace and comments in qualified extend and implement types", () => {
    const result = checkDeclareClasses({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          extend: "Ns.BaseThing",
          implement: ["Ns.Serializable"],
          name: "Thing",
        },
      ],
      fileStructure: parseSource({
        source: `class Thing
          extends Ns.
            BaseThing
          implements Ns.
            Serializable {}`,
      }),
    });
    expect(result).toEqual([]);
  });

  it("checks local class methods and signatures", () => {
    const passing = checkDeclareClasses({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          methods: [
            "connect",
            {
              name: "send",
              receiveParamsOfTypes: ["string"],
              returnValueOfType: "Promise<void>",
            },
          ],
          name: "Thing",
        },
      ],
      fileStructure: parseSource({
        source: [
          "class Thing {",
          "  connect() {}",
          "  async send(msg: string): Promise<void> {}",
          "}",
        ].join("\n"),
      }),
    });
    expect(passing).toEqual([]);

    const failing = checkDeclareClasses({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          methods: [
            "missingMethod",
            {
              name: "send",
              receiveParamsOfTypes: ["number"],
              returnValueOfType: "boolean",
            },
          ],
          name: "Thing",
        },
      ],
      fileStructure: parseSource({
        source: "class Thing {\n  send(msg: string): void {}\n}",
      }),
    });
    expect(failing.map((d) => d.message)).toEqual([
      'Class "Thing" must define method "missingMethod"',
      'Method "send" on class "Thing" parameter 1 must be of type "number"',
      'Method "send" on class "Thing" must return value of type "boolean"',
    ]);
  });
});
