import type { PredicateContext } from "../../core/context.js";
import type { Diagnostic, DiagnosticSeverity } from "../../core/diagnostics.js";
import { createDiagnostic } from "../../core/diagnostics.js";
import {
  callArgumentsMatch,
  parseExpectedArguments,
} from "../call-arguments.js";
import type { CallInfo, FileStructure } from "../types.js";

interface CallFunctionDefinition {
  arguments?: string[];
  name: string;
}

function callMatches(opts: {
  call: CallInfo;
  context: PredicateContext;
  expectedArguments?: string[];
  expectedName: string;
}): boolean {
  const { call, context, expectedArguments, expectedName } = opts;
  if (call.name !== expectedName) {
    return false;
  }
  return callArgumentsMatch({
    actualArguments: call.arguments,
    context,
    expectedArguments,
  });
}

export function checkCallFunctions(opts: {
  context: PredicateContext;
  conventionName?: string;
  expected: (string | CallFunctionDefinition)[];
  fileStructure: FileStructure;
  predicateName?: "callFunction" | "callFunctions";
  severity?: DiagnosticSeverity;
}): Diagnostic[] {
  const {
    context,
    conventionName,
    expected,
    fileStructure,
    predicateName = "callFunctions",
    severity,
  } = opts;
  const diagnostics: Diagnostic[] = [];

  for (const entry of expected) {
    const definition: CallFunctionDefinition =
      typeof entry === "string" ? { name: entry } : entry;
    const expectedName = context.resolveTemplate(definition.name);
    const parsedArguments = parseExpectedArguments({
      arguments: definition.arguments,
      context,
    });
    const found =
      parsedArguments.valid &&
      fileStructure.calls.some((call) =>
        callMatches({
          call,
          context,
          expectedArguments: parsedArguments.expressions,
          expectedName,
        })
      );

    if (found) {
      continue;
    }

    diagnostics.push(
      createDiagnostic({
        conventionName,
        filePath: context.path,
        message:
          definition.arguments === undefined
            ? `Missing call to function "${expectedName}"`
            : `Missing call to function "${expectedName}" with configured arguments`,
        predicateName,
        severity,
      })
    );
  }

  return diagnostics;
}
