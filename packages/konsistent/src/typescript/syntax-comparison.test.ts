import { isTypeAliasDeclaration } from "typescript/unstable/ast";
import { describe, expect, it } from "vitest";
import { withTypeScriptSession } from "./native-session.js";
import {
  normalizeArgumentExpression,
  typeAnnotationMatches,
  typeExpressionsMatch,
  typeSyntaxFingerprint,
  valueExpressionsMatch,
} from "./syntax-comparison.js";

describe("syntax comparisons", () => {
  it("preserves type spelling and grouping while normalizing separator literals", () => {
    withTypeScriptSession({
      run(session) {
        const fingerprint = (type: string) =>
          session.withSourceFile({
            source: `type Value = ${type};`,
            visit(source) {
              const [node] = source.sourceFile.statements;
              if (!(node && isTypeAliasDeclaration(node))) {
                throw new Error("Expected a type alias");
              }
              return typeSyntaxFingerprint({ node: node.type, source });
            },
          });
        for (const [actual, expected] of [
          ["1_000", "1000"],
          ["0x1_0", "16"],
          ["100n", "1_00n"],
          ["0X10n", "0x10n"],
        ]) {
          expect(fingerprint(actual)).toBe(fingerprint(expected));
        }
        for (const [actual, expected] of [
          ["(A)", "A"],
          ["0x10", "16"],
          ["\\u0041", "A"],
          ['"\\u0061"', '"a"'],
          ['"\ud800"', '"\\ud800"'],
        ]) {
          expect(fingerprint(actual)).not.toBe(fingerprint(expected));
        }
      },
    });
  });

  it("decodes only expression identifiers and strings and unwraps outer parentheses", () => {
    withTypeScriptSession({
      run(session) {
        const normalize = (text: string) =>
          normalizeArgumentExpression({ session, text });
        for (const [actual, expected] of [
          ['("email")', "'email'"],
          ['"\\u0061"', '"a"'],
          ["\\u0041", "A"],
          ['"\\ud800"', '"\ud800"'],
          ["{ a: 1 }", "{a:1}"],
        ]) {
          expect(normalize(actual)).toBe(normalize(expected));
        }
        for (const [actual, expected] of [
          ["1_000", "1000"],
          ["100n", "1_00n"],
          ["callback as Fn", "callback"],
          ["1 + 2", "1 - 2"],
          ["`a b`", "`ab`"],
        ]) {
          expect(normalize(actual)).not.toBe(normalize(expected));
        }
      },
    });
  });

  it("matches type expressions while ignoring formatting whitespace and comments", () => {
    withTypeScriptSession({
      run(session) {
        expect(
          typeExpressionsMatch({
            actual: `Promise<
              /* Multi-line intersection type */
              Foo & {
                bar: string;
              }
            >`,
            expected: "Promise<Foo & { bar: string }>",
            session,
          })
        ).toBe(true);
        expect(
          typeExpressionsMatch({
            actual: '"a b"',
            expected: '"ab"',
            session,
          })
        ).toBe(false);
        expect(
          typeExpressionsMatch({
            actual: "A | (B & C)",
            expected: "A | B & C",
            session,
          })
        ).toBe(false);
        expect(
          typeExpressionsMatch({
            actual: "Broken<",
            expected: "Broken<",
            session,
          })
        ).toBe(true);
        expect(
          typeExpressionsMatch({
            actual: "Broken<",
            expected: "Broken< ",
            session,
          })
        ).toBe(false);
      },
    });
  });

  it("matches type annotations by bare baseName or formatting-insensitive expression", () => {
    withTypeScriptSession({
      run(session) {
        expect(
          typeAnnotationMatches({
            actual: undefined,
            expected: "Promise<void>",
            session,
          })
        ).toBe(false);
        expect(
          typeAnnotationMatches({
            actual: { baseName: "Promise", text: "Promise<\n  string\n>" },
            expected: "Promise",
            session,
          })
        ).toBe(true);
        expect(
          typeAnnotationMatches({
            actual: {
              baseName: "Promise",
              text: "Promise<\n  Foo & {\n    bar: string;\n  }\n>",
            },
            expected: "Promise<Foo & { bar: string }>",
            session,
          })
        ).toBe(true);
        expect(
          typeAnnotationMatches({
            actual: { baseName: "Promise", text: "Promise<\n  string\n>" },
            expected: "Promise<void>",
            session,
          })
        ).toBe(false);
      },
    });
  });

  it("fingerprints deeply nested type expressions in linear size", () => {
    const depth = 60;
    const deeplyNested = `${"(".repeat(depth)}string${")".repeat(depth)}`;
    const deeplyNestedFormatted = `${"(\n".repeat(depth)}string${"\n)".repeat(depth)}`;

    withTypeScriptSession({
      run(session) {
        const fingerprint = session.withSourceFile({
          source: `type Value = ${deeplyNested};`,
          visit(source) {
            const [node] = source.sourceFile.statements;
            if (!(node && isTypeAliasDeclaration(node))) {
              throw new Error("Expected a type alias");
            }
            return typeSyntaxFingerprint({ node: node.type, source });
          },
        });
        expect(fingerprint.length).toBeLessThan(depth * 40);
        expect(
          typeExpressionsMatch({
            actual: deeplyNestedFormatted,
            expected: deeplyNested,
            session,
          })
        ).toBe(true);
        expect(
          typeExpressionsMatch({
            actual: deeplyNestedFormatted,
            expected: "string",
            session,
          })
        ).toBe(false);
      },
    });
  });

  it("matches value expressions with quote equivalence, whitespace normalization, and strict syntax", () => {
    withTypeScriptSession({
      run(session) {
        for (const [actual, expected] of [
          ["SomeVar", "SomeVar"],
          ["4", "4"],
          ['"hello world!"', "'hello world!'"],
          ["'hello world!'", '"hello world!"'],
          ["{ a: 1, b: 'x y' }", '{a:1,b:"x y"}'],
          ["'prod'   as   const", "'prod' as const"],
        ]) {
          expect(valueExpressionsMatch({ actual, expected, session })).toBe(
            true
          );
        }
        for (const [actual, expected] of [
          ["`hello world!`", "'hello world!'"],
          ['"hello  world!"', '"hello world!"'],
          ["'prod' as const", "'prod'"],
          ["'hello world\"", "'hello world\""],
          ["4", "5"],
        ]) {
          expect(valueExpressionsMatch({ actual, expected, session })).toBe(
            false
          );
        }
      },
    });
  });
});
