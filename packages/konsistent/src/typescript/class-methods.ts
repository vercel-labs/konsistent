import type { PredicateContext } from "../core/context.js";
import type { Diagnostic, DiagnosticSeverity } from "../core/diagnostics.js";
import { createDiagnostic } from "../core/diagnostics.js";
import { typeAnnotationMatches } from "./syntax-comparison.js";
import type { ClassInfo, FunctionInfo } from "./types.js";

export interface ClassMethodDefinition {
  name: string;
  receiveParamsOfTypes?: string[];
  returnValueOfType?: string;
}

export type ClassMethodEntry = string | ClassMethodDefinition;

function checkMethodSignature(opts: {
  context: PredicateContext;
  conventionName?: string;
  methodInfo: FunctionInfo;
  predicateName: "declareClasses" | "exportClasses";
  resolvedClassName: string;
  resolvedMethodName: string;
  resolvedParamTypes?: string[];
  resolvedReturnType?: string;
  severity?: DiagnosticSeverity;
}): Diagnostic[] {
  const {
    context,
    conventionName,
    methodInfo,
    predicateName,
    resolvedClassName,
    resolvedMethodName,
    resolvedParamTypes,
    resolvedReturnType,
    severity,
  } = opts;
  const diagnostics: Diagnostic[] = [];

  if (resolvedParamTypes) {
    for (const [index, expectedType] of resolvedParamTypes.entries()) {
      const param = methodInfo.params[index];
      if (
        typeAnnotationMatches({
          actual: param?.typeName,
          expected: expectedType,
          session: context.typescriptSession,
        })
      ) {
        continue;
      }
      diagnostics.push(
        createDiagnostic({
          column: methodInfo.pos.column,
          conventionName,
          filePath: context.path,
          line: methodInfo.pos.line,
          message: `Method "${resolvedMethodName}" on class "${resolvedClassName}" parameter ${index + 1} must be of type "${expectedType}"`,
          predicateName,
          severity,
        })
      );
    }
  }

  if (
    resolvedReturnType &&
    !typeAnnotationMatches({
      actual: methodInfo.returnType,
      expected: resolvedReturnType,
      session: context.typescriptSession,
    })
  ) {
    diagnostics.push(
      createDiagnostic({
        column: methodInfo.pos.column,
        conventionName,
        filePath: context.path,
        line: methodInfo.pos.line,
        message: `Method "${resolvedMethodName}" on class "${resolvedClassName}" must return value of type "${resolvedReturnType}"`,
        predicateName,
        severity,
      })
    );
  }

  return diagnostics;
}

export function checkClassMethods(opts: {
  classInfo: ClassInfo;
  context: PredicateContext;
  conventionName?: string;
  methods?: ClassMethodEntry[];
  predicateName: "declareClasses" | "exportClasses";
  resolvedClassName: string;
  severity?: DiagnosticSeverity;
}): Diagnostic[] {
  const {
    classInfo,
    context,
    conventionName,
    methods,
    predicateName,
    resolvedClassName,
    severity,
  } = opts;
  if (!methods || methods.length === 0) {
    return [];
  }

  const diagnostics: Diagnostic[] = [];

  for (const entry of methods) {
    const definition: ClassMethodDefinition =
      typeof entry === "string" ? { name: entry } : entry;
    const resolvedMethodName = context.resolveTemplate(definition.name);
    const resolvedParamTypes = definition.receiveParamsOfTypes?.map((type) =>
      context.resolveTemplate(type)
    );
    const resolvedReturnType = definition.returnValueOfType
      ? context.resolveTemplate(definition.returnValueOfType)
      : undefined;

    const candidates = classInfo.methods.filter(
      (method) => method.name === resolvedMethodName
    );
    if (candidates.length === 0) {
      diagnostics.push(
        createDiagnostic({
          column: classInfo.pos.column,
          conventionName,
          filePath: context.path,
          line: classInfo.pos.line,
          message: `Class "${resolvedClassName}" must define method "${resolvedMethodName}"`,
          predicateName,
          severity,
        })
      );
      continue;
    }

    if (!(resolvedParamTypes || resolvedReturnType)) {
      continue;
    }

    const candidateDiagnostics = candidates.map((methodInfo) =>
      checkMethodSignature({
        context,
        conventionName,
        methodInfo,
        predicateName,
        resolvedClassName,
        resolvedMethodName,
        resolvedParamTypes,
        resolvedReturnType,
        severity,
      })
    );

    if (candidateDiagnostics.some((result) => result.length === 0)) {
      continue;
    }

    const [firstFailure] = candidateDiagnostics;
    if (firstFailure) {
      diagnostics.push(...firstFailure);
    }
  }

  return diagnostics;
}
