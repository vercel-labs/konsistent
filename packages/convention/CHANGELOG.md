# @konsistent/convention

## 1.0.0-beta.15

### Patch Changes

- 6c37f17: feat(konsistent): support enforcing specific class methods on `declareClasses` and `exportClasses`
- e8df57e: feat(konsistent): add `callMethods` predicate
- 0a3105d: feat(konsistent): add ability to enforce a specific value on constants in `declareConstants` and `exportConstants`

## 1.0.0-beta.14

### Patch Changes

- 286b16b: fix(konsistent): deprecate `areBarrelFiles` predicate name in favor of `beBarrelFiles`
- be39c40: fix(konsistent): deprecate `callFunction` predicate name in favor of `callFunctions`
- 506ff7f: chore(konsistent): streamline TS and tsdown config for more appropriate build setup
- 82d3e94: chore(konsistent): harden against certain problematic security and API design patterns

## 1.0.0-beta.13

### Patch Changes

- 813a510: feat(konsistent): support `if` and `ifNot` to support top-level condition sets with `and` / `or` operator
- 2038913: chore(konsistent): migrate from `tsup` to `tsdown`
- 170417b: feat(konsistent): use TypeScript 7 for TS parsing and internal tooling
- f7f0234: chore(konsistent): update linting dependencies and fix newly flagged violations

## 1.0.0-beta.12

### Patch Changes

- d85c1ae: feat(konsistent): add `hasDirectory` conditional predicate and `haveDirectories` predicate

## 1.0.0-beta.11

### Patch Changes

- 58271ed: feat(konsistent): add value and type re-export source predicates with exact, wildcard, exclusion, and location matching

## 1.0.0-beta.10

### Patch Changes

- c0d3164: feat(konsistent): add `callFunction` predicate

## 1.0.0-beta.9

### Patch Changes

- 4e8baa6: fix(konsistent): represent exact TypeScript type references as string alternatives to JSON Schema shapes
- 1f3717c: feat(konsistent): support exact top-level TypeScript type constraints alternatively to JSON schema

## 1.0.0-beta.8

### Patch Changes

- 5910917: feat(konsistent): add negative conditional rules with `ifNot`
- ba93b78: feat(konsistent): add value and type import conditions for conditional rules

## 1.0.0-beta.7

### Patch Changes

- b24deb6: feat(konsistent): allow object properties and array items in constant and type definition schemas to enforce exact TypeScript type references
- 5b5deea: chore(konsistent): restructure packages following konsistent enforcement

## 1.0.0-beta.6

### Patch Changes

- f05e8b3: fix(konsistent): match variable-depth `**` alongside `{placeholder}` segments and glob-style `excludeFiles` patterns

  `**` in a `paths` pattern next to a `{placeholder}` segment previously only matched a single intermediate directory level instead of every depth, because placeholder extraction required the pattern and path to have the same number of segments. `excludeFiles` entries prefixed with `**/` were silently ignored for the same reason. Path matching now backtracks through variable-depth `**` segments when extracting placeholders and when matching `excludeFiles` glob patterns, so both now behave as documented.

  `excludeFiles` glob matching now delegates to picomatch, so it also correctly supports brace alternation (`{a,b}`) and character classes (`[ab]`), matching the same glob syntax `paths` resolves through. It no longer treats a `{name}` segment as a capturing placeholder: a brace group with no comma or range is matched literally, since `excludeFiles` patterns are plain glob patterns rather than placeholder patterns.

## 1.0.0-beta.5

### Patch Changes

- 81f7863: feat(konsistent): add nested source selector handling for both `importValuesFrom` and `importTypesFrom`
- 949472f: feat(konsistent): split `importFrom` into `importValuesFrom` and `importTypesFrom` and rename existing bare import predicates to their `importValues*` equivalents for clarity and consistency
- ed02f5c: feat(konsistent): support requiring aliases for value and type imports and exports

## 1.0.0-beta.4

### Patch Changes

- 8455569: feat(konsistent): validate schemas for declared and exported type definitions

## 1.0.0-beta.3

### Patch Changes

- aac62d5: feat(konsistent): allow enforcing types for declared or exported constants

## 1.0.0-beta.2

### Patch Changes

- b424bab: fix(konsistent): fix `importFrom` predicate to distinguish between exact vs sub match imports

## 1.0.0-beta.1

### Patch Changes

- dd58f74: feat(konsistent): add new `importFrom` predicate to check for imports from a specific location

## 1.0.0-beta.0

### Major Changes

- 33e0606: feat(konsistent): initial beta release
