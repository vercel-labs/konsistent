import { describe, expect, it } from "vitest";
import type { PredicateContext } from "../../core/context.js";
import { parseFileStructure } from "../parser.js";
import { checkCallMethods } from "./call-methods.js";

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
        /\$\{(?<name>[\w.()]+)\}/gu,
        (match, _name, _offset, _input, groups) =>
          placeholders[groups?.name ?? ""] ?? match
      );
    },
  };
}

function parseSource(opts: { source: string }) {
  return parseFileStructure({ filePath: "src/index.ts", source: opts.source });
}

describe("checkCallMethods", () => {
  it("matches method calls by name on any receiver and ignores standalone calls", () => {
    const passing = checkCallMethods({
      context: createContext({}),
      expected: ["send", "validate"],
      fileStructure: parseSource({
        source: [
          "class Service {",
          "  run() {",
          "    this.validate();",
          "    client.send();",
          "  }",
          "}",
        ].join("\n"),
      }),
    });

    expect(passing).toEqual([]);

    const failing = checkCallMethods({
      context: createContext({}),
      expected: ["send"],
      fileStructure: parseSource({ source: "send();" }),
    });

    expect(failing).toHaveLength(1);
    expect(failing[0]).toMatchObject({
      filePath: "src/index.ts",
      message: 'Missing call to method "send"',
      predicateName: "callMethods",
    });
  });

  it("supports dot shorthand for receiver and method, including chained receivers", () => {
    const result = checkCallMethods({
      context: createContext({}),
      expected: ["console.log", "this.client.send", "this.#validate"],
      fileStructure: parseSource({
        source: [
          "class Service {",
          "  #validate() {}",
          "  run() {",
          '    console.log("ready");',
          "    this.client.send();",
          "    this.#validate();",
          "  }",
          "}",
        ].join("\n"),
      }),
    });

    expect(result).toEqual([]);
  });

  it("matches exact normalized receiver expressions and rejects non-exact chains", () => {
    const passing = checkCallMethods({
      context: createContext({}),
      expected: [
        { name: "send", on: "client" },
        { name: "init", on: "new Client()" },
      ],
      fileStructure: parseSource({
        source: ["(client as Api).send();", "new   Client().init();"].join(
          "\n"
        ),
      }),
    });

    expect(passing).toEqual([]);

    const optionalChainPassing = checkCallMethods({
      context: createContext({}),
      expected: ["client.send", "other.notify"],
      fileStructure: parseSource({
        source: ["client?.send();", "other.notify?.();"].join("\n"),
      }),
    });

    expect(optionalChainPassing).toEqual([]);

    const failing = checkCallMethods({
      context: createContext({}),
      expected: [{ name: "send", on: "client" }],
      fileStructure: parseSource({ source: "this.client.send();" }),
    });

    expect(failing).toHaveLength(1);
    expect(failing[0]).toMatchObject({
      filePath: "src/index.ts",
      message: 'Missing call to method "send" on "client"',
      predicateName: "callMethods",
    });
  });

  it("matches configured arguments by position and does not combine separate calls", () => {
    const passing = checkCallMethods({
      context: createContext({}),
      expected: [
        {
          arguments: ["'email'", "options"],
          name: "send",
          on: "client",
        },
      ],
      fileStructure: parseSource({
        source: 'client.send("email", options, callback);',
      }),
    });

    expect(passing).toEqual([]);

    const failing = checkCallMethods({
      context: createContext({}),
      expected: [
        {
          arguments: ["'email'", "expectedOptions"],
          name: "send",
          on: "client",
        },
      ],
      fileStructure: parseSource({
        source: [
          'client.send("wrong", expectedOptions);',
          "client.send('email', otherOptions);",
        ].join("\n"),
      }),
    });

    expect(failing).toHaveLength(1);
    expect(failing[0]?.message).toBe(
      'Missing call to method "send" on "client" with configured arguments'
    );
  });

  it("resolves templates before splitting dot shorthand", () => {
    const result = checkCallMethods({
      context: createContext({
        placeholders: {
          eventName: "email",
          methodName: "send",
          "service.toCamelCase()": "mailClient",
        },
      }),
      expected: [
        "${service.toCamelCase()}.send",
        {
          arguments: ["'${eventName}'"],
          name: "${methodName}",
          on: "${service.toCamelCase()}",
        },
      ],
      fileStructure: parseSource({ source: 'mailClient.send("email");' }),
    });

    expect(result).toEqual([]);
  });

  it("does not match malformed dot shorthand entries", () => {
    const result = checkCallMethods({
      context: createContext({}),
      expected: [".send", "client."],
      fileStructure: parseSource({ source: "client.send();" }),
    });

    expect(result).toHaveLength(2);
  });
});
