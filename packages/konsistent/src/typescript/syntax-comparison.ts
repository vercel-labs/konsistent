import type { Node } from "typescript/unstable/ast";
import {
  isBigIntLiteral,
  isExpressionStatement,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isStringLiteral,
  isTemplateLiteralToken,
  isTypeAliasDeclaration,
} from "typescript/unstable/ast";
import { DiagnosticCategory } from "typescript/unstable/sync";
import type { ParsedSource, TypeScriptSession } from "./native-session.js";
import { withTypeScriptSession } from "./native-session.js";
import type { TypeAnnotationInfo } from "./types.js";

type TypeSyntaxNode = [number, string | undefined, TypeSyntaxNode[]];

function buildTypeSyntaxNode(opts: {
  node: Node;
  source: ParsedSource;
}): TypeSyntaxNode {
  const { node, source } = opts;
  let spelling: string | undefined;
  if (
    isBigIntLiteral(node) ||
    (isNumericLiteral(node) && source.getText({ node }).includes("_"))
  ) {
    spelling = node.text;
  } else if (
    isIdentifier(node) ||
    isStringLiteral(node) ||
    isNumericLiteral(node) ||
    isTemplateLiteralToken(node)
  ) {
    spelling = source.getText({ node });
  }
  const children: TypeSyntaxNode[] = [];
  node.forEachChild((child) => {
    children.push(buildTypeSyntaxNode({ node: child, source }));
  });
  return [node.kind, spelling, children];
}

export function typeSyntaxFingerprint(opts: {
  node: Node;
  source: ParsedSource;
}): string {
  return JSON.stringify(buildTypeSyntaxNode(opts));
}

function normalizeTypeExpressionPair(opts: {
  actual: string;
  expected: string;
  session?: TypeScriptSession;
}): { actual: string; expected: string } | undefined {
  const sourceText = `type __KonsistentActual = ${opts.actual}
;type __KonsistentExpected = ${opts.expected}
;`;
  return withTypeScriptSession({
    run: (session) =>
      session.withSourceFile({
        filePath: "type-expression.ts",
        source: sourceText,
        visit(source) {
          if (
            source
              .getSyntacticDiagnostics()
              .some(
                (diagnostic) => diagnostic.category === DiagnosticCategory.Error
              )
          ) {
            return;
          }
          const [actualDeclaration, expectedDeclaration] =
            source.sourceFile.statements;
          if (
            source.sourceFile.statements.length !== 2 ||
            !actualDeclaration ||
            !isTypeAliasDeclaration(actualDeclaration) ||
            !expectedDeclaration ||
            !isTypeAliasDeclaration(expectedDeclaration)
          ) {
            return;
          }
          return {
            actual: JSON.stringify([
              source.printNode({ node: actualDeclaration.type }),
              buildTypeSyntaxNode({ node: actualDeclaration.type, source }),
            ]),
            expected: JSON.stringify([
              source.printNode({ node: expectedDeclaration.type }),
              buildTypeSyntaxNode({ node: expectedDeclaration.type, source }),
            ]),
          };
        },
      }),
    session: opts.session,
  });
}

export function typeExpressionsMatch(opts: {
  actual: string;
  expected: string;
  session?: TypeScriptSession;
}): boolean {
  const { actual, expected, session } = opts;
  if (actual === expected) {
    return true;
  }
  const normalized = normalizeTypeExpressionPair({
    actual,
    expected,
    session,
  });
  return Boolean(normalized && normalized.actual === normalized.expected);
}

export function typeAnnotationMatches(opts: {
  actual?: TypeAnnotationInfo;
  expected: string;
  session?: TypeScriptSession;
}): boolean {
  const { actual, expected, session } = opts;
  if (!actual) {
    return false;
  }
  if (actual.baseName === expected) {
    return true;
  }
  return typeExpressionsMatch({
    actual: actual.text,
    expected,
    session,
  });
}

function expressionFingerprint(opts: {
  node: Node;
  source: ParsedSource;
}): string {
  const { node, source } = opts;
  if (isStringLiteral(node)) {
    return `string:${JSON.stringify(node.text)}`;
  }
  if (isIdentifier(node)) {
    return `identifier:${node.text}`;
  }
  const children: string[] = [];
  node.forEachChild((child) => {
    children.push(expressionFingerprint({ node: child, source }));
  });
  return children.length === 0
    ? `${node.kind}:${source.getText({ node })}`
    : `${node.kind}(${children.join(",")})`;
}

export function normalizeArgumentExpression(opts: {
  text: string;
  session?: TypeScriptSession;
}): string | undefined {
  return withTypeScriptSession({
    run: (session) =>
      session.withSourceFile({
        filePath: "konsistent-expression.ts",
        source: `(${opts.text});`,
        visit(source) {
          if (
            source
              .getSyntacticDiagnostics()
              .some(
                (diagnostic) => diagnostic.category === DiagnosticCategory.Error
              )
          ) {
            return;
          }
          const [statement] = source.sourceFile.statements;
          if (!(statement && isExpressionStatement(statement))) {
            return;
          }
          let { expression } = statement;
          while (isParenthesizedExpression(expression)) {
            const { expression: innerExpression } = expression;
            expression = innerExpression;
          }
          return expressionFingerprint({ node: expression, source });
        },
      }),
    session: opts.session,
  });
}

export function valueExpressionsMatch(opts: {
  actual: string;
  expected: string;
  session?: TypeScriptSession;
}): boolean {
  const { actual, expected, session } = opts;
  const normalizedActual = normalizeArgumentExpression({
    session,
    text: actual,
  });
  if (normalizedActual === undefined) {
    return false;
  }
  const normalizedExpected = normalizeArgumentExpression({
    session,
    text: expected,
  });
  return (
    normalizedExpected !== undefined && normalizedActual === normalizedExpected
  );
}
