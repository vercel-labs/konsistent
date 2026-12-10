import type { PredicateContext } from "../core/context.js";
import { normalizeArgumentExpression } from "./syntax-comparison.js";

export function parseExpectedArguments(opts: {
  arguments?: string[];
  context: PredicateContext;
}): { expressions?: string[]; valid: boolean } {
  const { arguments: argumentsList, context } = opts;
  if (argumentsList === undefined) {
    return { valid: true };
  }

  const expressions = argumentsList.map((argument) =>
    normalizeArgumentExpression({
      session: context.typescriptSession,
      text: context.resolveTemplate(argument),
    })
  );
  if (expressions.some((expression) => expression === undefined)) {
    return { valid: false };
  }
  return { expressions: expressions as string[], valid: true };
}

export function callArgumentsMatch(opts: {
  actualArguments: string[];
  context: PredicateContext;
  expectedArguments?: string[];
}): boolean {
  const { actualArguments, context, expectedArguments } = opts;
  if (expectedArguments === undefined) {
    return true;
  }
  if (actualArguments.length < expectedArguments.length) {
    return false;
  }

  return expectedArguments.every((expectedArgument, index) => {
    const actualArgumentText = actualArguments[index];
    if (actualArgumentText === undefined) {
      return false;
    }
    const actualArgument = normalizeArgumentExpression({
      session: context.typescriptSession,
      text: actualArgumentText,
    });
    return actualArgument !== undefined && actualArgument === expectedArgument;
  });
}
