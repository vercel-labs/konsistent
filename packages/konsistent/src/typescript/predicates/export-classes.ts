import type { PredicateContext } from "../../core/context.js";
import type { Diagnostic, DiagnosticSeverity } from "../../core/diagnostics.js";
import { createDiagnostic } from "../../core/diagnostics.js";
import type { ClassMethodEntry } from "../class-methods.js";
import { checkClassMethods } from "../class-methods.js";
import { typeExpressionsMatch } from "../syntax-comparison.js";
import type { ClassInfo, FileStructure } from "../types.js";

type ExtendConfig =
  | string
  | { type: string; allowOmissions?: boolean }
  | undefined;

function resolveExtendType(opts: {
  extend: ExtendConfig;
  context: PredicateContext;
}): string | undefined {
  const { extend, context } = opts;
  if (!extend) {
    return;
  }
  if (typeof extend === "string") {
    return context.resolveTemplate(extend);
  }
  return context.resolveTemplate(extend.type);
}

type ImplementConfig = ExtendConfig[] | undefined;

function resolveImplementTypes(opts: {
  implement: ImplementConfig;
  context: PredicateContext;
}): string[] {
  const { implement, context } = opts;
  if (!implement) {
    return [];
  }
  return implement
    .filter((entry) => entry !== undefined)
    .map((entry) => {
      if (typeof entry === "string") {
        return context.resolveTemplate(entry);
      }
      return context.resolveTemplate(entry.type);
    });
}

interface ClassCheckContext {
  context: PredicateContext;
  conventionName?: string;
  severity?: DiagnosticSeverity;
}

function checkClassHeritage(opts: {
  definition: { extend?: ExtendConfig; implement?: ImplementConfig };
  classInfo: ClassInfo;
  resolvedName: string;
  checkContext: ClassCheckContext;
}): Diagnostic[] {
  const { definition, classInfo, resolvedName, checkContext } = opts;
  const { context, conventionName, severity } = checkContext;
  const diagnostics: Diagnostic[] = [];

  const resolvedExtend = resolveExtendType({
    context,
    extend: definition.extend,
  });
  if (
    resolvedExtend &&
    (classInfo.extends === undefined ||
      !typeExpressionsMatch({
        actual: classInfo.extends,
        expected: resolvedExtend,
        session: context.typescriptSession,
      }))
  ) {
    diagnostics.push(
      createDiagnostic({
        column: classInfo.pos.column,
        conventionName,
        filePath: context.path,
        line: classInfo.pos.line,
        message: `Class "${resolvedName}" must extend "${resolvedExtend}"`,
        predicateName: "exportClasses",
        severity,
      })
    );
  }

  const resolvedImplements = resolveImplementTypes({
    context,
    implement: definition.implement,
  });
  for (const resolvedImpl of resolvedImplements) {
    const matchesImpl = classInfo.implements.some((actualImpl) =>
      typeExpressionsMatch({
        actual: actualImpl,
        expected: resolvedImpl,
        session: context.typescriptSession,
      })
    );
    if (!matchesImpl) {
      diagnostics.push(
        createDiagnostic({
          column: classInfo.pos.column,
          conventionName,
          filePath: context.path,
          line: classInfo.pos.line,
          message: `Class "${resolvedName}" must implement "${resolvedImpl}"`,
          predicateName: "exportClasses",
          severity,
        })
      );
    }
  }

  return diagnostics;
}

export function checkExportClasses(opts: {
  expected: (
    | string
    | {
        name: string;
        extend?: ExtendConfig;
        implement?: ImplementConfig;
        methods?: ClassMethodEntry[];
      }
  )[];
  context: PredicateContext;
  fileStructure: FileStructure;
  conventionName?: string;
  severity?: DiagnosticSeverity;
}): Diagnostic[] {
  const { expected, context, fileStructure, conventionName, severity } = opts;
  const diagnostics: Diagnostic[] = [];
  const checkContext: ClassCheckContext = { context, conventionName, severity };

  for (const entry of expected) {
    const definition = typeof entry === "string" ? { name: entry } : entry;
    const resolvedName = context.resolveTemplate(definition.name);

    const isExported = fileStructure.exports.some(
      (e) =>
        e.name === resolvedName &&
        (e.kind === "class" || e.kind === "re-export")
    );

    const classInfo = fileStructure.classes.find(
      (c) => c.name === resolvedName
    );

    if (!(isExported || classInfo)) {
      diagnostics.push(
        createDiagnostic({
          conventionName,
          filePath: context.path,
          message: `Missing export class "${resolvedName}"`,
          predicateName: "exportClasses",
          severity,
        })
      );
      continue;
    }

    if (!isExported) {
      diagnostics.push(
        createDiagnostic({
          conventionName,
          filePath: context.path,
          message: `Missing export class "${resolvedName}"`,
          predicateName: "exportClasses",
          severity,
        })
      );
      continue;
    }

    if (classInfo) {
      diagnostics.push(
        ...checkClassHeritage({
          checkContext,
          classInfo,
          definition,
          resolvedName,
        }),
        ...checkClassMethods({
          classInfo,
          context,
          conventionName,
          methods: definition.methods,
          predicateName: "exportClasses",
          resolvedClassName: resolvedName,
          severity,
        })
      );
    }
  }

  return diagnostics;
}
