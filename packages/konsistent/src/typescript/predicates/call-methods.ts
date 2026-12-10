import type { PredicateContext } from "../../core/context.js";
import type { Diagnostic, DiagnosticSeverity } from "../../core/diagnostics.js";
import { createDiagnostic } from "../../core/diagnostics.js";
import {
  callArgumentsMatch,
  parseExpectedArguments,
} from "../call-arguments.js";
import { normalizeArgumentExpression } from "../syntax-comparison.js";
import type { CallInfo, FileStructure } from "../types.js";

export interface CallMethodDefinition {
  arguments?: string[];
  name: string;
  on?: string;
}

export interface ResolvedCallMethodEntry {
  arguments?: string[];
  name: string;
  on?: string;
  valid: boolean;
}

export function resolveCallMethodEntry(opts: {
  context: PredicateContext;
  entry: string | CallMethodDefinition;
}): ResolvedCallMethodEntry {
  const { context, entry } = opts;
  if (typeof entry === "string") {
    const resolved = context.resolveTemplate(entry);
    const dotIndex = resolved.lastIndexOf(".");
    if (dotIndex === -1) {
      const name = resolved.trim();
      return {
        name,
        valid: name.length > 0,
      };
    }
    const on = resolved.slice(0, dotIndex).trim();
    const name = resolved.slice(dotIndex + 1).trim();
    return {
      name,
      on,
      valid: on.length > 0 && name.length > 0,
    };
  }

  const name = context.resolveTemplate(entry.name).trim();
  const on =
    entry.on === undefined
      ? undefined
      : context.resolveTemplate(entry.on).trim();
  return {
    arguments: entry.arguments,
    name,
    on,
    valid: name.length > 0 && (on === undefined || on.length > 0),
  };
}

function receiverMatches(opts: {
  actualReceiver: string;
  context: PredicateContext;
  expectedOn: string;
  normalizedExpectedOn?: string;
}): boolean {
  const { actualReceiver, context, expectedOn, normalizedExpectedOn } = opts;
  if (actualReceiver === expectedOn) {
    return true;
  }
  if (normalizedExpectedOn === undefined) {
    return false;
  }
  const normalizedActual = normalizeArgumentExpression({
    session: context.typescriptSession,
    text: actualReceiver,
  });
  return (
    normalizedActual !== undefined && normalizedActual === normalizedExpectedOn
  );
}

function methodCallMatches(opts: {
  call: CallInfo;
  context: PredicateContext;
  expectedArguments?: string[];
  expectedName: string;
  expectedOn?: string;
  normalizedExpectedOn?: string;
}): boolean {
  const {
    call,
    context,
    expectedArguments,
    expectedName,
    expectedOn,
    normalizedExpectedOn,
  } = opts;
  if (call.receiver === undefined || call.name !== expectedName) {
    return false;
  }
  if (
    expectedOn !== undefined &&
    !receiverMatches({
      actualReceiver: call.receiver,
      context,
      expectedOn,
      normalizedExpectedOn,
    })
  ) {
    return false;
  }
  return callArgumentsMatch({
    actualArguments: call.arguments,
    context,
    expectedArguments,
  });
}

function formatMissingMethodMessage(opts: {
  hasArguments: boolean;
  name: string;
  on?: string;
}): string {
  const { hasArguments, name, on } = opts;
  const target =
    on === undefined ? `method "${name}"` : `method "${name}" on "${on}"`;
  return hasArguments
    ? `Missing call to ${target} with configured arguments`
    : `Missing call to ${target}`;
}

export function checkCallMethods(opts: {
  context: PredicateContext;
  conventionName?: string;
  expected: (string | CallMethodDefinition)[];
  fileStructure: FileStructure;
  severity?: DiagnosticSeverity;
}): Diagnostic[] {
  const { context, conventionName, expected, fileStructure, severity } = opts;
  const diagnostics: Diagnostic[] = [];

  for (const entry of expected) {
    const resolved = resolveCallMethodEntry({ context, entry });
    const parsedArguments = parseExpectedArguments({
      arguments: resolved.arguments,
      context,
    });
    const normalizedExpectedOn =
      resolved.valid && resolved.on !== undefined
        ? normalizeArgumentExpression({
            session: context.typescriptSession,
            text: resolved.on,
          })
        : undefined;
    const found =
      resolved.valid &&
      parsedArguments.valid &&
      fileStructure.calls.some((call) =>
        methodCallMatches({
          call,
          context,
          expectedArguments: parsedArguments.expressions,
          expectedName: resolved.name,
          expectedOn: resolved.on,
          normalizedExpectedOn,
        })
      );

    if (found) {
      continue;
    }

    diagnostics.push(
      createDiagnostic({
        conventionName,
        filePath: context.path,
        message: formatMissingMethodMessage({
          hasArguments: resolved.arguments !== undefined,
          name: resolved.name,
          on: resolved.on,
        }),
        predicateName: "callMethods",
        severity,
      })
    );
  }

  return diagnostics;
}
