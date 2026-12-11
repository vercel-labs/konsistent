import { describe, expect, it } from "vitest";
import type { PredicateContext } from "../core/context.js";
import { checkClassMethods } from "./class-methods.js";
import { parseFileStructure } from "./parser.js";

function createContext(opts: {
  placeholders?: Record<string, string>;
}): PredicateContext {
  const placeholders = opts.placeholders ?? {};
  return {
    directoryExists: () => false,
    fileExists: () => false,
    path: "src/index.ts",
    placeholders: {} as PredicateContext["placeholders"],
    readDir: () => [],
    resolveTemplate(template: string): string {
      return template.replace(
        /\$\{(?<name>\w+)\}/gu,
        (match, _name, _offset, _input, groups) =>
          placeholders[groups?.name ?? ""] ?? match
      );
    },
  };
}

function getFirstClass(opts: { source: string }) {
  const structure = parseFileStructure({
    filePath: "src/index.ts",
    source: opts.source,
  });
  const [classInfo] = structure.classes;
  if (!classInfo) {
    throw new Error("Expected a class declaration");
  }
  return classInfo;
}

describe("checkClassMethods", () => {
  it("matches string and object method definitions, including private methods and modifiers", () => {
    const classInfo = getFirstClass({
      source: [
        "class Adapter {",
        "  static connect(): void {}",
        "  async send(msg: Message, opts: { retry: boolean }): Promise<void> {}",
        "  #validate(input: string): boolean { return true; }",
        "}",
      ].join("\n"),
    });

    const result = checkClassMethods({
      classInfo,
      context: createContext({}),
      methods: [
        "connect",
        {
          name: "send",
          receiveParamsOfTypes: ["Message", "{retry: boolean}"],
          returnValueOfType: "Promise<void>",
        },
        {
          name: "#validate",
          receiveParamsOfTypes: ["string"],
          returnValueOfType: "boolean",
        },
      ],
      predicateName: "exportClasses",
      resolvedClassName: "Adapter",
    });

    expect(result).toEqual([]);
  });

  it("reports missing methods and ignores arrow property fields, getters, setters, and constructors", () => {
    const classInfo = getFirstClass({
      source: [
        "class Adapter {",
        "  constructor(name: string) {}",
        "  send = (msg: string): void => {};",
        "  get value(): string { return ''; }",
        "  set value(v: string) {}",
        "}",
      ].join("\n"),
    });

    const result = checkClassMethods({
      classInfo,
      context: createContext({}),
      methods: ["send", "value", "constructor"],
      predicateName: "exportClasses",
      resolvedClassName: "Adapter",
    });

    expect(result.map((d) => d.message)).toEqual([
      'Class "Adapter" must define method "send"',
      'Class "Adapter" must define method "value"',
      'Class "Adapter" must define method "constructor"',
    ]);
  });

  it("reports parameter and return type mismatches", () => {
    const classInfo = getFirstClass({
      source: "class Adapter {\n  send(msg: number): string { return ''; }\n}",
    });

    const result = checkClassMethods({
      classInfo,
      context: createContext({}),
      methods: [
        {
          name: "send",
          receiveParamsOfTypes: ["string", "Options"],
          returnValueOfType: "Promise<void>",
        },
      ],
      predicateName: "declareClasses",
      resolvedClassName: "Adapter",
    });

    expect(result.map((d) => d.message)).toEqual([
      'Method "send" on class "Adapter" parameter 1 must be of type "string"',
      'Method "send" on class "Adapter" parameter 2 must be of type "Options"',
      'Method "send" on class "Adapter" must return value of type "Promise<void>"',
    ]);
  });

  it("passes when any overload signature matches", () => {
    const classInfo = getFirstClass({
      source: [
        "class Parser {",
        "  parse(input: string): string;",
        "  parse(input: number): number;",
        "  parse(input: string | number): string | number { return input; }",
        "}",
      ].join("\n"),
    });

    const result = checkClassMethods({
      classInfo,
      context: createContext({}),
      methods: [
        {
          name: "parse",
          receiveParamsOfTypes: ["number"],
          returnValueOfType: "number",
        },
      ],
      predicateName: "exportClasses",
      resolvedClassName: "Parser",
    });

    expect(result).toEqual([]);
  });

  it("resolves templates in method names, parameter types, and return types", () => {
    const classInfo = getFirstClass({
      source:
        "class EmailAdapter {\n  sendEmail(payload: EmailPayload): Promise<EmailResult> { return Promise.resolve({} as EmailResult); }\n}",
    });

    const result = checkClassMethods({
      classInfo,
      context: createContext({ placeholders: { kind: "Email" } }),
      methods: [
        {
          name: "send${kind}",
          receiveParamsOfTypes: ["${kind}Payload"],
          returnValueOfType: "Promise<${kind}Result>",
        },
      ],
      predicateName: "exportClasses",
      resolvedClassName: "EmailAdapter",
    });

    expect(result).toEqual([]);
  });
});
