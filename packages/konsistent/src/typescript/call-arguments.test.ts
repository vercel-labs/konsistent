import { describe, expect, it } from "vitest";
import type { PredicateContext } from "../core/context.js";
import {
  callArgumentsMatch,
  parseExpectedArguments,
} from "./call-arguments.js";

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

describe("call-arguments", () => {
  it("parses expected arguments with template resolution", () => {
    const context = createContext({ placeholders: { kind: "email" } });
    const parsed = parseExpectedArguments({
      arguments: ["'${kind}'", "options"],
      context,
    });

    expect(parsed.valid).toBe(true);
    expect(parsed.expressions).toHaveLength(2);
  });

  it("matches normalized arguments as a left-to-right prefix", () => {
    const context = createContext({});
    const parsed = parseExpectedArguments({
      arguments: ["'email'", "{ a: 1 }"],
      context,
    });

    expect(
      callArgumentsMatch({
        actualArguments: ['"email"', "{a:1}", "extra"],
        context,
        expectedArguments: parsed.expressions,
      })
    ).toBe(true);
    expect(
      callArgumentsMatch({
        actualArguments: ['"email"'],
        context,
        expectedArguments: parsed.expressions,
      })
    ).toBe(false);
  });
});
