import picomatch from "picomatch";
import type { FileSystem } from "./filesystem.js";
import { PlaceholderValue } from "./placeholder.js";
import {
  parsePlaceholderConstraint,
  validatePlaceholderConstraint,
} from "./placeholder-constraint.js";

/*
 * Matches placeholder expressions in path patterns, with optional inline constraints.
 *
 * Syntax variants:
 *   {name}                  — plain placeholder, no constraint
 *   {name:constraint}       — placeholder with a constraint (no argument)
 *   {name:constraint(arg)}  — placeholder with a constraint and an argument
 *
 * Examples:
 *   {providerId}                     — captures "providerId", no constraint
 *   {modelKind:segments(2)}          — captures "modelKind", constraint raw = "segments(2)"
 *   {providerId:matches(^[a-z]+ai$)} — captures "providerId", constraint raw = "matches(^[a-z]+ai$)"
 *
 * Named capture groups:
 *   name       — placeholder name       (e.g. "modelKind")
 *   constraint — raw constraint string  (e.g. "segments(2)"), undefined when no constraint
 *
 * Breakdown:
 *   \{                                — literal opening brace
 *   (?<name>[a-zA-Z][a-zA-Z0-9]*)     — placeholder name (letter, then alphanumeric)
 *   (?:                               — optional non-capturing group for constraint:
 *     :                               —   literal colon separator
 *     (?<constraint>[a-zA-Z][a-zA-Z0-9]* — constraint name
 *       (?:\([^}]*\))?                —     optional parenthesised argument (anything except `}`)
 *     )                               —   constraint group end
 *   )?                                — end optional constraint group
 *   }                                 — literal closing brace
 */
const PLACEHOLDER_REGEX =
  /\{(?<name>[a-zA-Z][a-zA-Z0-9]*)(?::(?<constraint>[a-zA-Z][a-zA-Z0-9]*(?:\([^}]*\))?))?\}/gu;
const TEMPLATE_IN_PATH_REGEX = /\$\{(?<name>[a-zA-Z][a-zA-Z0-9]*)\}/gu;
const VALID_VALUE_REGEX = /^[a-zA-Z0-9_-]+$/u;
const ESCAPE_REGEX = /[.*+?^${}()|[\]\\]/gu;

export interface MatchedPath {
  path: string;
  placeholders: Record<string, PlaceholderValue>;
}

function normalizeTemplatesInPath(pattern: string): string {
  TEMPLATE_IN_PATH_REGEX.lastIndex = 0;
  return pattern.replace(TEMPLATE_IN_PATH_REGEX, "{$<name>}");
}

export function hasPlaceholders(pattern: string): boolean {
  PLACEHOLDER_REGEX.lastIndex = 0;
  return PLACEHOLDER_REGEX.test(pattern);
}

export function patternToGlob(pattern: string): string {
  PLACEHOLDER_REGEX.lastIndex = 0;
  return pattern.replace(PLACEHOLDER_REGEX, "*");
}

interface CollectedPlaceholder {
  constraintRaw?: string;
  name: string;
}

function collectPlaceholders(segment: string): CollectedPlaceholder[] {
  PLACEHOLDER_REGEX.lastIndex = 0;
  const result: CollectedPlaceholder[] = [];
  let match = PLACEHOLDER_REGEX.exec(segment);
  while (match !== null) {
    result.push({
      constraintRaw: match.groups?.constraint,
      name: match.groups?.name ?? "",
    });
    match = PLACEHOLDER_REGEX.exec(segment);
  }
  return result;
}

interface ExtractedValues {
  constraints: Record<string, string>;
  values: Record<string, string>;
}

const GLOB_WILDCARD_REGEX = /[*?[\]]/u;

function matchSegmentAsGlob(opts: {
  patternSegment: string;
  pathSegment: string;
}): boolean {
  const { patternSegment, pathSegment } = opts;
  const regexStr = patternSegment.replace(ESCAPE_REGEX, (ch) => {
    if (ch === "*") {
      return "[^/]*";
    }
    if (ch === "?") {
      return "[^/]";
    }
    return `\\${ch}`;
  });
  return new RegExp(`^${regexStr}$`, "u").test(pathSegment);
}

function extractValueFromSegment(opts: {
  patternSegment: string;
  pathSegment: string;
}): ExtractedValues | null {
  const { patternSegment, pathSegment } = opts;
  const placeholders = collectPlaceholders(patternSegment);

  if (placeholders.length === 0) {
    if (patternSegment === pathSegment) {
      return { constraints: {}, values: {} };
    }
    if (GLOB_WILDCARD_REGEX.test(patternSegment)) {
      return matchSegmentAsGlob({ pathSegment, patternSegment })
        ? { constraints: {}, values: {} }
        : null;
    }
    return null;
  }

  const CAPTURE_MARKER = "\x00CAPTURE\x00";
  PLACEHOLDER_REGEX.lastIndex = 0;
  const withMarkers = patternSegment.replace(PLACEHOLDER_REGEX, CAPTURE_MARKER);
  const escaped = withMarkers.replace(ESCAPE_REGEX, (ch) => `\\${ch}`);
  const regexStr = escaped.replaceAll(CAPTURE_MARKER, "([a-zA-Z0-9_-]+)");
  const regex = new RegExp(`^${regexStr}$`, "u");
  const segmentMatch = regex.exec(pathSegment);
  if (!segmentMatch) {
    return null;
  }

  const values: Record<string, string> = Object.create(null);
  const constraints: Record<string, string> = Object.create(null);
  for (let i = 0; i < placeholders.length; i += 1) {
    values[placeholders[i].name] = segmentMatch[i + 1];
    const { constraintRaw } = placeholders[i];
    if (constraintRaw) {
      constraints[placeholders[i].name] = constraintRaw;
    }
  }
  return { constraints, values };
}

function satisfiesConstraints(opts: {
  values: Record<string, string>;
  constraints: Record<string, string>;
}): boolean {
  for (const [name, raw] of Object.entries(opts.constraints)) {
    const constraint = parsePlaceholderConstraint(raw);
    if (
      constraint &&
      !validatePlaceholderConstraint({
        constraint,
        value: opts.values[name],
      })
    ) {
      return false;
    }
  }
  return true;
}

function mergeExtracted(opts: {
  existing: Record<string, string>;
  incoming: Record<string, string>;
}): boolean {
  for (const [name, value] of Object.entries(opts.incoming)) {
    if (!VALID_VALUE_REGEX.test(value)) {
      return false;
    }
    if (Object.hasOwn(opts.existing, name) && opts.existing[name] !== value) {
      return false;
    }
    opts.existing[name] = value;
  }
  return true;
}

/*
 * Matches pattern segments against path segments, extracting placeholder
 * values along the way. Unlike a simple index-by-index walk, this supports a
 * `**` pattern segment consuming a variable number of path segments (zero or
 * more), backtracking through candidate consumption counts until the rest of
 * the pattern also matches. This is what lets `**` coexist with `{placeholder}`
 * segments elsewhere in the same pattern — e.g. `deep/**\/{name}.ts` matching
 * `deep/top.ts`, `deep/a/mid.ts`, and `deep/a/b/leaf.ts` alike.
 *
 * Placeholder consistency and constraints are validated as soon as a segment
 * is bound (via the `values` accumulator threaded through the recursion),
 * not after the fact. That's what lets a `**` above still backtrack to a
 * later split when an earlier structurally-valid one turns out to violate a
 * constraint or conflict with a previously bound placeholder value — e.g.
 * `{name}/**\/{name}/**\/*.ts` matching `foo/bar/foo/nested/baz.ts` by having
 * the first `**` consume `bar` so the second `{name}` lands on `foo`.
 */
function matchPatternSegments(opts: {
  patternSegments: string[];
  pathSegments: string[];
  patternIndex: number;
  pathIndex: number;
  values: Record<string, string>;
}): Record<string, string> | null {
  const { patternSegments, pathSegments, patternIndex, pathIndex, values } =
    opts;

  if (patternIndex === patternSegments.length) {
    return pathIndex === pathSegments.length ? values : null;
  }

  const segment = patternSegments[patternIndex];

  if (segment === "**") {
    for (
      let consumedUpTo = pathIndex;
      consumedUpTo <= pathSegments.length;
      consumedUpTo += 1
    ) {
      const rest = matchPatternSegments({
        pathIndex: consumedUpTo,
        pathSegments,
        patternIndex: patternIndex + 1,
        patternSegments,
        values,
      });
      if (rest !== null) {
        return rest;
      }
    }
    return null;
  }

  if (pathIndex >= pathSegments.length) {
    return null;
  }

  const segmentResult = extractValueFromSegment({
    pathSegment: pathSegments[pathIndex],
    patternSegment: segment,
  });
  if (segmentResult === null) {
    return null;
  }

  if (!satisfiesConstraints(segmentResult)) {
    return null;
  }

  const mergedValues = { ...values };
  if (
    !mergeExtracted({ existing: mergedValues, incoming: segmentResult.values })
  ) {
    return null;
  }

  return matchPatternSegments({
    pathIndex: pathIndex + 1,
    pathSegments,
    patternIndex: patternIndex + 1,
    patternSegments,
    values: mergedValues,
  });
}

function tryExtractPlaceholders(opts: {
  pattern: string;
  pathSegments: string[];
}): Record<string, string> | null {
  const { pattern, pathSegments } = opts;
  const patternSegments = pattern.split("/");

  return matchPatternSegments({
    pathIndex: 0,
    pathSegments,
    patternIndex: 0,
    patternSegments,
    values: {},
  });
}

/*
 * Tests whether a single file path matches a path pattern, using real glob
 * semantics (`*`, `?`, `[...]` character classes, `{a,b}` brace expansion,
 * extglobs, and variable-depth `**`) via picomatch, the same matcher backing
 * `fileSystem.glob` (through tinyglobby) for `paths`. Used for `excludeFiles`
 * patterns.
 *
 * `posix: true` mirrors tinyglobby's own hardcoded picomatch option, so a
 * bang-negated character class like `[!ab]` matches the POSIX/shell sense
 * (not "a", not "b") here too, instead of picomatch's non-posix default of
 * treating `!` as a literal member of the class.
 *
 * Does not extract or treat `{name}` as a placeholder: a picomatch brace
 * group only expands when it contains a comma or range, so a bare `{name}`
 * is matched literally rather than acting as a wildcard.
 */
export function matchesPathPattern(opts: {
  pattern: string;
  filePath: string;
}): boolean {
  const { pattern, filePath } = opts;
  return picomatch.isMatch(filePath, pattern, { posix: true });
}

function matchCandidatePaths(opts: {
  patterns: string[];
  candidatePaths: readonly string[];
}): string[] {
  const isMatch = picomatch(opts.patterns, { posix: true });
  return opts.candidatePaths.filter((path) => isMatch(path));
}

/*
 * Tests a single path against one negative pattern that contains placeholders.
 *
 * Such an entry must be matched by the same segment walker the positive
 * entries use, because `patternToGlob` replaces `{name:matches(x)}` with `*`
 * and drops the constraint entirely: converting the entry to a glob would make
 * `!packages/{p:matches(^(a|b)$)}` exclude every `packages/*`, not just `a`
 * and `b`. The glob form stays useful as a coarse candidate set, and this
 * check is what applies the constraint to those candidates.
 *
 * Negations without placeholders are plain globs and never reach this
 * function: they are compiled into one matcher by the caller.
 */
function matchesPlaceholderNegative(opts: {
  pattern: string;
  filePath: string;
}): boolean {
  const { pattern, filePath } = opts;
  return (
    tryExtractPlaceholders({
      pathSegments: filePath.split("/"),
      pattern,
    }) !== null
  );
}

function withAncestors(path: string): string[] {
  const result = [path];
  let current = path;
  while (current.includes("/")) {
    current = current.slice(0, current.lastIndexOf("/"));
    result.push(current);
  }
  return result;
}

function toPlaceholderMap(opts: {
  raw: Record<string, string>;
  kebabToPascalMap?: Record<string, string>;
  kebabToCamelMap?: Record<string, string>;
  pascalToKebabMap?: Record<string, string>;
  camelToKebabMap?: Record<string, string>;
  camelToPascalMap?: Record<string, string>;
  pascalToCamelMap?: Record<string, string>;
}): Record<string, PlaceholderValue> {
  const {
    raw,
    kebabToPascalMap,
    kebabToCamelMap,
    pascalToKebabMap,
    camelToKebabMap,
    camelToPascalMap,
    pascalToCamelMap,
  } = opts;
  const result: Record<string, PlaceholderValue> = Object.create(null);
  for (const [name, value] of Object.entries(raw)) {
    result[name] = new PlaceholderValue({
      camelToKebabMap,
      camelToPascalMap,
      kebabToCamelMap,
      kebabToPascalMap,
      pascalToCamelMap,
      pascalToKebabMap,
      value,
    });
  }
  return result;
}

async function resolvePositivePatterns(opts: {
  patterns: string[];
  fileSystem: FileSystem;
  candidatePaths?: readonly string[];
  kebabToPascalMap?: Record<string, string>;
  kebabToCamelMap?: Record<string, string>;
  pascalToKebabMap?: Record<string, string>;
  camelToKebabMap?: Record<string, string>;
  camelToPascalMap?: Record<string, string>;
  pascalToCamelMap?: Record<string, string>;
}): Promise<MatchedPath[]> {
  const {
    patterns,
    fileSystem,
    candidatePaths,
    kebabToPascalMap,
    kebabToCamelMap,
    pascalToKebabMap,
    camelToKebabMap,
    camelToPascalMap,
    pascalToCamelMap,
  } = opts;

  if (patterns.length === 0) {
    return [];
  }

  const anyPlaceholders = patterns.some((p) => hasPlaceholders(p));
  if (!anyPlaceholders) {
    const paths =
      candidatePaths === undefined
        ? await fileSystem.glob(patterns)
        : matchCandidatePaths({ candidatePaths, patterns });
    return paths.map((p) => ({
      path: p.endsWith("/") ? p.slice(0, -1) : p,
      placeholders: {},
    }));
  }

  const globPatterns = patterns.map(patternToGlob);
  const matchedPaths =
    candidatePaths === undefined
      ? await fileSystem.glob(globPatterns)
      : matchCandidatePaths({
          candidatePaths,
          patterns: globPatterns,
        });
  const results: MatchedPath[] = [];

  for (const rawPath of matchedPaths) {
    const matchedPath = rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
    const pathSegments = matchedPath.split("/");

    for (const pattern of patterns) {
      if (!hasPlaceholders(pattern)) {
        continue;
      }
      const extracted = tryExtractPlaceholders({ pathSegments, pattern });
      if (extracted !== null) {
        results.push({
          path: matchedPath,
          placeholders: toPlaceholderMap({
            camelToKebabMap,
            camelToPascalMap,
            kebabToCamelMap,
            kebabToPascalMap,
            pascalToCamelMap,
            pascalToKebabMap,
            raw: extracted,
          }),
        });
        break;
      }
    }
  }

  return results;
}

export async function matchPaths(opts: {
  patterns: string[];
  fileSystem: FileSystem;
  candidatePaths?: readonly string[];
  kebabToPascalMap?: Record<string, string>;
  kebabToCamelMap?: Record<string, string>;
  pascalToKebabMap?: Record<string, string>;
  camelToKebabMap?: Record<string, string>;
  camelToPascalMap?: Record<string, string>;
  pascalToCamelMap?: Record<string, string>;
}): Promise<MatchedPath[]> {
  const {
    patterns: rawPatterns,
    fileSystem,
    candidatePaths,
    kebabToPascalMap,
    kebabToCamelMap,
    pascalToKebabMap,
    camelToKebabMap,
    camelToPascalMap,
    pascalToCamelMap,
  } = opts;

  if (candidatePaths?.length === 0) {
    return [];
  }

  const positivePatterns: string[] = [];
  const negativePatterns: string[] = [];

  for (const p of rawPatterns) {
    const normalized = normalizeTemplatesInPath(p);
    if (normalized.startsWith("!")) {
      negativePatterns.push(normalized.slice(1));
    } else {
      positivePatterns.push(normalized);
    }
  }

  const positiveResults = await resolvePositivePatterns({
    camelToKebabMap,
    camelToPascalMap,
    candidatePaths,
    fileSystem,
    kebabToCamelMap,
    kebabToPascalMap,
    pascalToCamelMap,
    pascalToKebabMap,
    patterns: positivePatterns,
  });

  if (negativePatterns.length === 0) {
    return positiveResults;
  }

  // Partition once and reuse for both branches below. Plain negations are
  // globs, so they compile into a single picomatch matcher; negations carrying
  // `{name[:constraint]}` need the segment walker on every candidate.
  const plainNegatives = negativePatterns.filter(
    (pattern) => !hasPlaceholders(pattern)
  );
  const constrainedNegatives = negativePatterns.filter((pattern) =>
    hasPlaceholders(pattern)
  );

  if (candidatePaths !== undefined) {
    const isPlainNegative =
      plainNegatives.length === 0
        ? null
        : picomatch(plainNegatives, { posix: true });
    return positiveResults.filter((result) => {
      const pathAndAncestors = withAncestors(result.path);
      if (
        isPlainNegative !== null &&
        pathAndAncestors.some((path) => isPlainNegative(path))
      ) {
        return false;
      }
      return !constrainedNegatives.some((pattern) =>
        pathAndAncestors.some((path) =>
          matchesPlaceholderNegative({ filePath: path, pattern })
        )
      );
    });
  }

  const plainNegatedPaths =
    plainNegatives.length === 0 ? [] : await fileSystem.glob(plainNegatives);

  const constrainedNegatedPaths = (
    await Promise.all(
      constrainedNegatives.map(async (pattern) => {
        const candidates = await fileSystem.glob([patternToGlob(pattern)]);
        return candidates
          .map((p) => (p.endsWith("/") ? p.slice(0, -1) : p))
          .filter((p) => matchesPlaceholderNegative({ filePath: p, pattern }));
      })
    )
  ).flat();

  const excludePaths = plainNegatedPaths
    .map((p) => (p.endsWith("/") ? p.slice(0, -1) : p))
    .concat(constrainedNegatedPaths);

  return positiveResults.filter(
    (r) =>
      !excludePaths.some((ex) => r.path === ex || r.path.startsWith(`${ex}/`))
  );
}
