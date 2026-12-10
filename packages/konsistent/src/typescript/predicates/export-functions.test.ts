import { describe, expect, it } from "vitest";
import type { PredicateContext } from "../../core/context.js";
import type { FileStructure } from "../types.js";
import { checkExportFunctions } from "./export-functions.js";

function createMockContext(opts: {
  path: string;
  placeholders?: Record<string, { toString: () => string }>;
}): PredicateContext {
  const placeholders = opts.placeholders ?? {};
  return {
    directoryExists: () => false,
    fileExists: () => false,
    path: opts.path,
    placeholders: placeholders as PredicateContext["placeholders"],
    readDir: () => [],
    resolveTemplate(t: string): string {
      return t.replace(
        /\$\{(?<name>\w+)\}/gu,
        (_match, _name, _offset, _input, groups) => {
          const name = groups?.name;
          if (!name) {
            return _match;
          }
          const ph = placeholders[name];
          return ph ? ph.toString() : _match;
        }
      );
    },
  };
}

function createMockFileStructure(opts: {
  exports?: FileStructure["exports"];
  functions?: FileStructure["functions"];
}): FileStructure {
  return {
    calls: [],
    classes: [],
    constants: [],
    declarationSymbols: [],
    defaultExportSymbols: [],
    exports: opts.exports ?? [],
    functions: opts.functions ?? [],
    importSources: [],
    imports: [],
    interfaces: [],
    namedExportSymbols: [],
    nonBarrelStatements: [],
    typeAliases: [],
  };
}

describe("checkExportFunctions", () => {
  it("returns no diagnostics when exported function is found", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: ["myFunc"],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 1 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [],
            pos: { column: 1, line: 1 },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("returns diagnostic when function is missing", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: ["myFunc"],
      fileStructure: createMockFileStructure({ exports: [], functions: [] }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe('Missing export function "myFunc"');
    expect(result[0].predicateName).toBe("exportFunctions");
    expect(result[0].filePath).toBe("src/index.ts");
    expect(result[0].line).toBeUndefined();
  });

  it("returns diagnostic when function exists but is not exported", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: ["myFunc"],
      fileStructure: createMockFileStructure({
        exports: [],
        functions: [
          {
            name: "myFunc",
            params: [],
            pos: { column: 1, line: 5 },
          },
        ],
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe('Missing export function "myFunc"');
  });

  it("returns diagnostic when param type does not match", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [{ name: "myFunc", receiveParamOfType: "Request" }],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 3 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "input",
                typeName: { baseName: "string", text: "string" },
              },
            ],
            pos: { column: 1, line: 3 },
          },
        ],
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Function "myFunc" must receive a parameter of type "Request"'
    );
    expect(result[0].line).toBe(3);
  });

  it("returns no diagnostic when param type matches", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [{ name: "myFunc", receiveParamOfType: "Request" }],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 3 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "req",
                typeName: { baseName: "Request", text: "Request" },
              },
            ],
            pos: { column: 1, line: 3 },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("returns no diagnostic when ordered param types match", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        { name: "myFunc", receiveParamsOfTypes: ["Request", "Context"] },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 3 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "req",
                typeName: { baseName: "Request", text: "Request" },
              },
              {
                name: "ctx",
                typeName: { baseName: "Context", text: "Context" },
              },
              {
                name: "signal",
                typeName: { baseName: "AbortSignal", text: "AbortSignal" },
              },
            ],
            pos: { column: 1, line: 3 },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("returns diagnostic when ordered param type does not match", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        { name: "myFunc", receiveParamsOfTypes: ["Request", "Context"] },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 3 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "req",
                typeName: { baseName: "Request", text: "Request" },
              },
              {
                name: "ctx",
                typeName: { baseName: "WrongContext", text: "WrongContext" },
              },
            ],
            pos: { column: 1, line: 3 },
          },
        ],
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Function "myFunc" parameter 2 must be of type "Context"'
    );
  });

  it("returns diagnostic when ordered param is missing", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        { name: "myFunc", receiveParamsOfTypes: ["Request", "Context"] },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 3 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "req",
                typeName: { baseName: "Request", text: "Request" },
              },
            ],
            pos: { column: 1, line: 3 },
          },
        ],
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Function "myFunc" parameter 2 must be of type "Context"'
    );
  });

  it("enforces deprecated and ordered param checks when both are present", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "myFunc",
          receiveParamOfType: "LegacyRequest",
          receiveParamsOfTypes: ["Request"],
        },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 3 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "req",
                typeName: { baseName: "Request", text: "Request" },
              },
            ],
            pos: { column: 1, line: 3 },
          },
        ],
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Function "myFunc" must receive a parameter of type "LegacyRequest"'
    );
  });

  it("returns diagnostic when return type does not match", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [{ name: "myFunc", returnValueOfType: "Promise<Response>" }],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 7 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [],
            pos: { column: 1, line: 7 },
            returnType: { baseName: "void", text: "void" },
          },
        ],
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Function "myFunc" must return value of type "Promise<Response>"'
    );
    expect(result[0].line).toBe(7);
  });

  it("returns no diagnostic when return type matches", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [{ name: "myFunc", returnValueOfType: "void" }],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 7 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [],
            pos: { column: 1, line: 7 },
            returnType: { baseName: "void", text: "void" },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("returns no diagnostic when bare config matches generic return type", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [{ name: "myFunc", returnValueOfType: "MyClass" }],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 7 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [],
            pos: { column: 1, line: 7 },
            returnType: { baseName: "MyClass", text: "MyClass<Foo>" },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("returns no diagnostic when bare config matches generic param type", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [{ name: "myFunc", receiveParamOfType: "MyClass" }],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 3 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "value",
                typeName: { baseName: "MyClass", text: "MyClass<Foo>" },
              },
            ],
            pos: { column: 1, line: 3 },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("preserves exact match when configured return type has generics", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [{ name: "myFunc", returnValueOfType: "Promise<void>" }],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 7 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [],
            pos: { column: 1, line: 7 },
            returnType: { baseName: "Promise", text: "Promise<string>" },
          },
        ],
      }),
    });
    expect(result).toHaveLength(1);
    expect(result[0].message).toBe(
      'Function "myFunc" must return value of type "Promise<void>"'
    );
  });

  it("ignores formatting whitespace and comments in param and return types", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "myFunc",
          receiveParamOfType: "Options & { debug?: boolean }",
          receiveParamsOfTypes: [
            "Options & { debug?: boolean }",
            "Record<string, number>",
          ],
          returnValueOfType: "Promise<Result<string> | null>",
        },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 7 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "opts",
                typeName: {
                  baseName:
                    "Options & {\n  /* inline comment */\n  debug?: boolean;\n}",
                  text: "Options & {\n  /* inline comment */\n  debug?: boolean;\n}",
                },
              },
              {
                name: "counts",
                typeName: {
                  baseName: "Record",
                  text: "Record<\n  string,\n  number\n>",
                },
              },
            ],
            pos: { column: 1, line: 7 },
            returnType: {
              baseName: "Promise",
              text: "Promise<\n  Result<string> |\n  null\n>",
            },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("still rejects mismatched formatted param and return types", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "myFunc",
          receiveParamsOfTypes: ["Options & { debug?: boolean }"],
          returnValueOfType: "Promise<Result<string>>",
        },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 7 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "opts",
                typeName: {
                  baseName: "Options & {\n  debug?: string;\n}",
                  text: "Options & {\n  debug?: string;\n}",
                },
              },
            ],
            pos: { column: 1, line: 7 },
            returnType: {
              baseName: "Promise",
              text: "Promise<\n  Result<number>\n>",
            },
          },
        ],
      }),
    });
    expect(result).toHaveLength(2);
    expect(result[0].message).toBe(
      'Function "myFunc" parameter 1 must be of type "Options & { debug?: boolean }"'
    );
    expect(result[1].message).toBe(
      'Function "myFunc" must return value of type "Promise<Result<string>>"'
    );
  });

  it("handles deeply nested param and return type annotations without exponential blowup", () => {
    const depth = 60;
    const nestedParam = `${"(".repeat(depth)}string${")".repeat(depth)}`;
    const nestedReturn = `${"(".repeat(depth)}number${")".repeat(depth)}`;

    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: [
        {
          name: "myFunc",
          receiveParamsOfTypes: ["Request"],
          returnValueOfType: "Response",
        },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "myFunc",
            pos: { column: 1, line: 1 },
          },
        ],
        functions: [
          {
            name: "myFunc",
            params: [
              {
                name: "value",
                typeName: { baseName: nestedParam, text: nestedParam },
              },
            ],
            pos: { column: 1, line: 1 },
            returnType: { baseName: nestedReturn, text: nestedReturn },
          },
        ],
      }),
    });
    expect(result).toHaveLength(2);
  });

  it("resolves template placeholders in name, param type, and return type", () => {
    const result = checkExportFunctions({
      context: createMockContext({
        path: "src/index.ts",
        placeholders: { action: { toString: () => "Create" } },
      }),
      expected: [
        {
          name: "${action}Handler",
          receiveParamOfType: "${action}Request",
          returnValueOfType: "${action}Response",
        },
      ],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "CreateHandler",
            pos: { column: 1, line: 1 },
          },
        ],
        functions: [
          {
            name: "CreateHandler",
            params: [
              {
                name: "req",
                typeName: { baseName: "CreateRequest", text: "CreateRequest" },
              },
            ],
            pos: { column: 1, line: 1 },
            returnType: {
              baseName: "CreateResponse",
              text: "CreateResponse",
            },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("accepts string shorthand expanding to { name }", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      expected: ["handler"],
      fileStructure: createMockFileStructure({
        exports: [
          {
            isType: false,
            kind: "function",
            name: "handler",
            pos: { column: 1, line: 1 },
          },
        ],
        functions: [
          {
            name: "handler",
            params: [],
            pos: { column: 1, line: 1 },
          },
        ],
      }),
    });
    expect(result).toEqual([]);
  });

  it("includes conventionName when provided", () => {
    const result = checkExportFunctions({
      context: createMockContext({ path: "src/index.ts" }),
      conventionName: "func-exports",
      expected: ["missing"],
      fileStructure: createMockFileStructure({ exports: [], functions: [] }),
    });
    expect(result[0].conventionName).toBe("func-exports");
  });
});
