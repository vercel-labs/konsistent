import { describe, expect, it } from "vitest";
import type { PredicateContext } from "../core/context.js";
import {
  checkConstantDefinitionConstraint,
  checkTypeDefinitionConstraint,
} from "./definition-type-constraint.js";
import { parseFileStructure } from "./parser.js";

function createContext(): PredicateContext {
  return {
    directoryExists: () => false,
    fileExists: () => false,
    path: "src/index.ts",
    placeholders: {},
    readDir: () => [],
    resolveTemplate: (template) =>
      template.replace("${scope}", "ModuleSettings"),
  };
}

describe("definition type constraints", () => {
  it("matches exact constant annotations after template resolution", () => {
    const result = checkConstantDefinitionConstraint({
      context: createContext(),
      definition: { type: "Readonly<${scope}>" },
      fileStructure: parseFileStructure({
        source: `const settings: Readonly<
          /*
           * The settings object should not be mutated.
           */
          ModuleSettings
        > = {};`,
      }),
      name: "settings",
      predicateName: "declareConstants",
    });

    expect(result).toEqual([]);
  });

  it("matches constant value constraints alone and combined with type", () => {
    const passing = checkConstantDefinitionConstraint({
      context: createContext(),
      definition: { type: "string", value: "'hello world!'" },
      fileStructure: parseFileStructure({
        source: 'const greeting: string = "hello world!";',
      }),
      name: "greeting",
      predicateName: "declareConstants",
    });

    expect(passing).toEqual([]);

    const bothFailing = checkConstantDefinitionConstraint({
      context: createContext(),
      definition: { type: "number", value: "4" },
      fileStructure: parseFileStructure({
        source: "const count: string = '4';",
      }),
      name: "count",
      predicateName: "declareConstants",
    });

    expect(bothFailing.map((d) => d.message)).toEqual([
      'Constant "count" must have type "number"',
      'Constant "count" must have value "4"',
    ]);
  });

  it("matches type alias expressions regardless of formatting", () => {
    const result = checkTypeDefinitionConstraint({
      context: createContext(),
      definition: {
        type: "Prettify<ModuleSettings<'public'> & {sandbox?: never;}>",
      },
      fileStructure: parseFileStructure({
        source: `type Settings = Prettify<
          ModuleSettings<'public'> & {
            sandbox?: never;
          }
        >;`,
      }),
      name: "Settings",
      predicateName: "declareTypes",
    });

    expect(result).toBeUndefined();
  });

  it("reports exact type alias expression mismatches", () => {
    const result = checkTypeDefinitionConstraint({
      context: createContext(),
      definition: { type: "ModuleSettings<'public'>" },
      fileStructure: parseFileStructure({
        source: "type Settings = ModuleSettings<'internal'>;",
      }),
      name: "Settings",
      predicateName: "declareTypes",
    });

    expect(result).toMatchObject({
      message: `Type "Settings" must have type "ModuleSettings<'public'>"`,
      predicateName: "declareTypes",
    });
  });

  it("keeps JSON schema constraints supported", () => {
    const result = checkTypeDefinitionConstraint({
      context: createContext(),
      definition: {
        schema: {
          properties: { enabled: { type: "boolean" } },
          type: "object",
        },
      },
      fileStructure: parseFileStructure({
        source: "interface Settings { enabled?: boolean }",
      }),
      name: "Settings",
      predicateName: "declareTypes",
    });

    expect(result).toBeUndefined();
  });
});
