# Predicates

Predicates are the assertions inside a convention's `must` or `mustNot` block. Each predicate checks one structural property of the matched path. Listing multiple predicates in the same `must` is equivalent to AND — they all must pass. Listing predicates in `mustNot` reverses the result — a matched path fails when it satisfies one of those predicates.

The full machine-readable schema lives at `node_modules/konsistent/konsistent.schema.json`.

## Catalog

- [Filesystem predicates](#filesystem-predicates)
  - [`haveType`](#havetype)
  - [`haveFiles`](#havefiles)
  - [`haveDirectories`](#havedirectories)
- [Declaration predicates](#declaration-predicates)
  - [`declareTypes`](#declaretypes)
  - [`declareConstants`](#declareconstants)
  - [`declareFunctions`](#declarefunctions)
  - [`declareInterfaces`](#declareinterfaces)
  - [`declareClasses`](#declareclasses)
- [Call predicates](#call-predicates)
  - [`callFunctions`](#callfunctions)
  - [`callMethods`](#callmethods)
- [Export predicates](#export-predicates)
  - [`exportValues`](#exportvalues)
  - [`exportTypes`](#exporttypes)
  - [`exportValuesFrom`](#exportvaluesfrom)
  - [`exportTypesFrom`](#exporttypesfrom)
  - [`exportValuesFromCurrentDir`](#exportvaluesfromcurrentdir)
  - [`exportValuesFromParents`](#exportvaluesfromparents)
  - [`exportValuesFromExternals`](#exportvaluesfromexternals)
  - [`exportTypesFromCurrentDir`](#exporttypesfromcurrentdir)
  - [`exportTypesFromParents`](#exporttypesfromparents)
  - [`exportTypesFromExternals`](#exporttypesfromexternals)
  - [`exportConstants`](#exportconstants)
  - [`exportFunctions`](#exportfunctions)
  - [`exportInterfaces`](#exportinterfaces)
  - [`exportClasses`](#exportclasses)
- [Import predicates](#import-predicates)
  - [`importValues`](#importvalues)
  - [`importTypes`](#importtypes)
  - [`importValuesFrom`](#importvaluesfrom)
  - [`importTypesFrom`](#importtypesfrom)
  - [`importValuesFromCurrentDir`](#importvaluesfromcurrentdir)
  - [`importValuesFromParents`](#importvaluesfromparents)
  - [`importValuesFromExternals`](#importvaluesfromexternals)
  - [`importTypesFromCurrentDir`](#importtypesfromcurrentdir)
  - [`importTypesFromParents`](#importtypesfromparents)
  - [`importTypesFromExternals`](#importtypesfromexternals)
- [Structural predicates](#structural-predicates)
  - [`useDeclarationOrder`](#usedeclarationorder)
  - [`beBarrelFiles`](#bebarrelfiles)

All predicates support template substitutions in their string values — see [path-patterns.md](./path-patterns.md#case-transformations) for the full case-transformation catalog.

TypeScript predicates inspect the contents of the matched file and cannot be applied directly to directories. If a `paths` pattern selects directories, scope TypeScript predicates to files with a `for.files` block or use a file-matching `paths` pattern. During `check`, a directory that reaches a TypeScript predicate is reported as a configuration error.

`mustNot` accepts only the object form:

```json
"mustNot": {
  "exportConstants": ["debug"]
}
```

It does not accept `MustBlock[]` or reusable-convention references.

---

## Filesystem predicates

### `haveType`

Assert that the matched path is a file or a directory.

```json
"must": { "haveType": "directory" }
```

```json
"must": { "haveType": "file" }
```

Values: `"file"` or `"directory"`.

Use this when a glob pattern could match either (e.g., `packages/{name}` could match a file or directory) and you want to be explicit.

### `haveFiles`

Assert that each listed path exists or each listed glob pattern matches at least one file within the matched path. Used with directory paths.

```json
{
  "paths": "packages/{providerId}",
  "must": {
    "haveType": "directory",
    "haveFiles": ["src/index.ts", "src/${providerId}-provider.ts"]
  }
}
```

For `packages/openai`, this requires both `packages/openai/src/index.ts` and `packages/openai/src/openai-provider.ts` to exist. Templates resolve from the parent path placeholders.

`haveFiles` paths are relative to the matched directory and may contain forward slashes for nested paths. Patterns support `*`, `**`, `?`, brace alternation (`*.{md,ts}`), and character classes (`[ab]`). Every array entry must match, but a single entry only requires one matching file. For example, `["src/*.{ts,tsx}", "docs/**/*.md"]` requires at least one matching file for each entry. Literal paths continue to use exact-path existence checks. Unlike `paths`, this predicate does not support negated glob patterns.

In `mustNot.haveFiles`, each entry is forbidden independently: a matching file for any one pattern produces a violation.

### `haveDirectories`

Assert that each listed directory exists, or that each listed glob pattern matches at least one directory, relative to the matched path. Files do not satisfy this predicate. Each array entry is required independently, and templates resolve from the matched path's placeholders.

```json
{
  "paths": "packages/{providerId}",
  "must": { "haveDirectories": ["src", "docs/*.{md,ts}"] },
  "mustNot": { "haveDirectories": ["secret/*"] }
}
```

Patterns support `*`, `**`, `?`, brace alternation, and character classes; negated glob patterns are not supported. `mustNot.haveDirectories` forbids each entry independently: a matching directory for any one entry produces a violation. Literal directory paths use exact directory checks.

---

## Declaration predicates

Declaration predicates assert local declarations that must not be exported. They mirror the kind-specific export predicates, but expect declarations such as `const value = ...` or `function createValue() {}` instead of `export const value = ...`.

All declaration predicates accept an array of bare strings or objects with a `name` field. The string form is shorthand for `{ "name": "<value>" }`.

### `declareTypes`

Assert local type declarations. Interfaces and type aliases qualify. An object
entry can use `schema` to validate a supported declaration shape, or `type` to
require an exact type alias expression while ignoring formatting whitespace
and comments.

```json
"must": {
  "declareTypes": [
    {
      "name": "InternalConfig",
      "schema": {
        "type": "object",
        "properties": { "enabled": { "type": "boolean" } }
      }
    },
    {
      "name": "InternalReference",
      "type": "${providerId.toPascalCase()}Settings<'internal'>"
    }
  ]
}
```

### `declareConstants`

Assert local `const` declarations. Optionally validate an explicit type
annotation or initializer expression using the same `schema`, `type`, and
`value` fields as `exportConstants`.

```json
"must": {
  "declareConstants": [
    { "name": "DEFAULT_PORT", "schema": { "type": "number" } },
    { "name": "settings", "type": "Readonly<ModuleSettings>" }
  ]
}
```

### `declareFunctions`

Assert local function declarations. Optionally validate parameters and return type, using the same fields as `exportFunctions`.

```json
"must": {
  "declareFunctions": [
    {
      "name": "createInternalClient",
      "receiveParamsOfTypes": ["ClientConfig"],
      "returnValueOfType": "Client"
    }
  ]
}
```

### `declareInterfaces`

Assert local interface declarations. Optionally validate `extends`, using the same fields as `exportInterfaces`.

```json
"must": {
  "declareInterfaces": [
    { "name": "InternalClient", "extend": "BaseClient" }
  ]
}
```

### `declareClasses`

Assert local class declarations. Optionally validate `extends`, `implements`, and `methods`, using the same fields as `exportClasses`.

```json
"must": {
  "declareClasses": [
    {
      "name": "InternalClient",
      "extend": "BaseClient",
      "implement": ["Disposable"]
    }
  ]
}
```

---

## Call predicates

### `callFunctions`

Assert that the file calls a function by its local call-site name. The name can
refer to a local function, an imported binding, or the terminal name in a
member call such as `client.send()`.

```json
"must": {
  "callFunctions": [
    "initialize",
    {
      "name": "send",
      "arguments": ["'email'", "options"]
    }
  ]
}
```

The string form checks only the function name. `arguments` contains TypeScript
expression strings and checks them from left to right. It uses prefix matching,
so additional call arguments are allowed. String literals are compared by
their decoded value, which makes `"'email'"` and `"\"email\""` equivalent.

Calls made through computed member access, such as `client["send"]()`, and
constructor calls such as `new Client()` do not match.

### `callMethods`

Assert that the file calls a method (member call expression) on a class,
instance, object, or namespace. Unlike `callFunctions`, standalone function
calls such as `send()` do not match `callMethods`.

```json
"must": {
  "callMethods": [
    "validate",
    "this.client.connect",
    {
      "name": "send",
      "on": "client",
      "arguments": ["'email'", "options"]
    }
  ]
}
```

| Field       | Type       | Description                                                                                                       |
| ----------- | ---------- | ----------------------------------------------------------------------------------------------------------------- |
| `name`      | string     | Expected method name (including private names such as `#validate`). Templates allowed.                            |
| `on`        | string     | Optional. Expected receiver expression, matched by exact normalized expression (ignoring whitespace/parentheses). |
| `arguments` | `string[]` | Optional. TypeScript expression strings checked from left to right using prefix matching.                         |

String entries support two forms (evaluated after template resolution):

- A bare method name such as `"validate"`, which matches `.validate(...)` on any receiver.
- Dot shorthand `"receiver.method"` such as `"console.log"` or `"this.client.connect"`, which splits on the last `.` into `{ "on": "<receiver>", "name": "<method>" }`.

Optional chaining (`client?.send()`, `client.send?.()`) and unwrapped type or
non-null assertions (`(client as Api).send()`, `client!.send()`) match `on: "client"`.
Chained receivers require an exact expression match: `on: "client"` does not match `this.client.send()`.
Calls made through computed member access, such as `client["send"]()`, and
constructor calls such as `new Client()` do not match.

---

## Export predicates

All export predicates accept an array of either:

- A bare string (the expected export name), or
- An object with a `name` field plus optional metadata.

The string form is shorthand for `{ "name": "<value>" }`.

### `exportValues`

Assert named value exports — anything that is not syntactically type-only. Functions, classes, constants, and re-exported values all qualify.

```json
"must": { "exportValues": ["myFunction", "${name}"] }
```

```json
"must": {
  "exportValues": [
    {
      "name": "createProvider",
      "alias": "create${providerId.toPascalCase()}Provider",
      "from": "./${providerId}-provider"
    }
  ]
}
```

| Field   | Type   | Description                                                                                |
| ------- | ------ | ------------------------------------------------------------------------------------------ |
| `name`  | string | The original local or re-exported name. Templates allowed.                                 |
| `alias` | string | Optional. Require a named export to expose the symbol under this name. Templates allowed.  |
| `from`  | string | Optional. If set, the export must come from a re-export pointing at this module specifier. |

When `alias` is omitted, the public export name is ignored. For example,
`{ "name": "createProvider" }` matches both `export { createProvider }` and
`export { createProvider as createOpenAIProvider }`. When `from` is omitted,
only the export's existence is checked. When `from` is set, the export must be
a re-export from that source — useful for enforcing barrel-file structure.

Aliases apply only to non-default named export specifiers. Direct export
declarations, default exports, namespace exports, and star exports cannot
satisfy an entry containing `alias`.

In `mustNot`, an entry with `alias` forbids only that exact original/public-name
pair. Omitting `alias` forbids the original name under every named export alias.

### `exportTypes`

Assert type-only exports. Exported type aliases and interfaces qualify. Use
`from` to require a re-export, `schema` to validate a supported declaration
shape, or `type` to require an exact type alias expression while ignoring
formatting whitespace and comments.

```json
"must": {
  "exportTypes": ["${name.toPascalCase()}Config"]
}
```

```json
"must": {
  "exportTypes": [
    {
      "name": "${providerId.toPascalCase()}Provider",
      "alias": "Provider",
      "from": "./${providerId}-provider"
    }
  ]
}
```

```json
"must": {
  "exportTypes": [
    {
      "name": "ModuleSettings",
      "schema": {
        "type": "object",
        "properties": {
          "auth": "Readonly<MyAuth>",
          "model": { "type": "string" },
          "timeout": { "type": "number" }
        },
        "required": ["auth"]
      }
    }
  ]
}
```

```json
"must": {
  "exportTypes": [
    {
      "name": "ModuleSettings",
      "type": "SharedSettings<'${providerId}'>"
    }
  ]
}
```

| Field    | Type   | Description                                                                                                                          |
| -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `name`   | string | The original local or re-exported type name. Templates allowed.                                                                      |
| `alias`  | string | Optional. Require a named type export to expose the type under this name. Templates allowed.                                         |
| `from`   | string | Optional. Require a type re-export from this module specifier.                                                                       |
| `schema` | object | Optional. Validate a locally declared type definition.                                                                               |
| `type`   | string | Optional. Require the exact syntax of a locally declared type alias, ignoring formatting whitespace and comments. Templates allowed. |

`from`, `schema`, and `type` are mutually exclusive. Neither validation field
resolves a type definition from another file. The `schema` field supports the
same forms and declaration semantics documented under
[`exportConstants`](#exportconstants). The `type` field supports any TypeScript
type expression, including generic instantiations, unions, intersections, and
tuples, but requires a type alias because interfaces have no alias expression.
It compares syntax after ignoring formatting whitespace and comments; it does
not resolve aliases or semantic type equivalence.
When `alias` is combined with `schema` or `type`, the constraint validates the
original local type definition. Alias omission and unsupported export forms
behave as documented for `exportValues`.

### `exportValuesFrom`

Require a value re-export from a module specifier. Accepts a string or array of strings:

```json
"must": { "exportValuesFrom": ["./helpers", "@scope/package/*"] }
```

Matches named re-exports (`export { value } from "./helpers"`) and bare `export * from "./helpers"`. An inline `type` specifier does not count as a value re-export. Local exports, imports, and namespace re-exports (`export * as ns from "pkg"`) do not count.

The matching rules are the same as [`importValuesFrom`](#importvaluesfrom): exact module specifiers, trailing `/*` for subpaths (not the package root), additive array entries, and nested `!` exclusions and re-inclusions. In `mustNot`, each selected source is independently forbidden.

### `exportTypesFrom`

Require a type re-export from a module specifier:

```json
"mustNot": { "exportTypesFrom": ["@internal/*", "!@internal/public/*"] }
```

Matches `export type { Name } from "pkg"`, inline `export { type Name } from "pkg"`, and bare `export type * from "pkg"`. A bare `export * from "pkg"` counts only for `exportValuesFrom`, even if its target exports types. Uses the same exact, array, wildcard, and exclusion rules as `exportValuesFrom`.

### `exportValuesFromCurrentDir`

Require (`true`) or forbid (`false`) a value re-export from `"."` or `"./..."`.

### `exportValuesFromParents`

Require (`true`) or forbid (`false`) a value re-export from `".."` or `"../..."`.

### `exportValuesFromExternals`

Require (`true`) or forbid (`false`) a value re-export from a specifier outside the current or parent directory. Package names, `node:` specifiers, and unresolved aliases count as external.

### `exportTypesFromCurrentDir`

Require (`true`) or forbid (`false`) a type re-export from `"."` or `"./..."`.

### `exportTypesFromParents`

Require (`true`) or forbid (`false`) a type re-export from `".."` or `"../..."`.

### `exportTypesFromExternals`

Require (`true`) or forbid (`false`) a type re-export from a specifier outside the current or parent directory. All six location predicates apply the same re-export and star-export distinctions as `exportValuesFrom` and `exportTypesFrom`.

### `exportConstants`

Assert `const` exports specifically. Stricter than `exportValues` — a `function`
or `let` with the right name will not satisfy this predicate. An object entry
can use `schema` to validate a supported shape, `type` to require its complete
explicit type annotation, and `value` to require a matching initializer
expression.

```json
"must": {
  "exportConstants": [
    "pluginId",
    {
      "name": "settings",
      "type": "ModuleSettings<'public'>"
    },
    {
      "name": "maxRetries",
      "type": "number",
      "value": "4"
    },
    {
      "name": "greeting",
      "value": "'hello world!'"
    },
    {
      "name": "mode",
      "schema": {
        "type": "string",
        "enum": ["development", "production"]
      }
    },
    {
      "name": "tags",
      "schema": {
        "type": "array",
        "items": { "type": "string" }
      }
    },
    {
      "name": "options",
      "schema": {
        "type": "object",
        "properties": {
          "endpoint": { "type": "string" },
          "metadata": {}
        },
        "required": ["endpoint"],
        "additionalProperties": false
      }
    }
  ]
}
```

| Field    | Type   | Description                                                                                                                                |
| -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`   | string | The constant name. Templates allowed.                                                                                                      |
| `schema` | object | Optional. Supported JSON Schema subset for the constant's explicit type annotation.                                                        |
| `type`   | string | Optional. Require the exact TypeScript type annotation, ignoring formatting whitespace and comments. Templates allowed.                    |
| `value`  | string | Optional. Require a matching TypeScript initializer expression, ignoring formatting whitespace outside string literals. Templates allowed. |

`schema` and `type` are mutually exclusive, while `value` can be used on its own or combined with either `schema` or `type`. Single-quoted and double-quoted string literals are treated interchangeably by their decoded text (while template literals such as `` `hello` `` and assertions such as `as const` stay distinct). `exportConstants` checks locally
declared constants and does not accept `from`. A constant can be exported where
it is declared (`export const pluginId = ...`) or later in the file
(`export { pluginId }` or `export { localId as pluginId }`). A re-export from
another module does not count; use `exportValues` with `from` for that.

The supported `schema` forms are:

- Scalar: `{ "type": "string" }`, using `string`, `number`, `boolean`, or `null`.
- Enum: `{ "type": "string", "enum": ["a", "b"] }`. The annotation must contain exactly the configured literal values, although their order does not matter.
- Array: `{ "type": "array", "items": { "type": "string" } }`. Items may use a scalar schema or a TypeScript type reference string such as `"MyAuth"`, `"Namespace.MyAuth"`, or `"Readonly<MyAuth>"`. `T[]`, `Array<T>`, `readonly T[]`, and `ReadonlyArray<T>` annotations qualify.
- Object: `{ "type": "object", "properties": { ... }, "required": [...], "additionalProperties": false }`. Every configured property must be declared. An empty property schema (`{}`) checks its presence and optionality without constraining its type; a scalar schema checks its JSON type; a string checks an exact TypeScript type reference.

Object schemas describe TypeScript declaration shapes rather than ordinary JSON Schema instances. Every name in `properties` must exist in the annotation or definition. Names listed in `required` must be non-optional (`name: Type`); all other configured names must be optional (`name?: Type`). `required` defaults to an empty array. `additionalProperties` defaults to `true`, allowing unconfigured TypeScript properties; set it to `false` to reject them.

Inner TypeScript type references and top-level `type` constraints are compared
directly to the source annotation or type alias expression without resolving
imports or aliases. They support template substitutions, including
transformations such as `"${harnessId.toPascalCase()}Data"`. The comparison
includes formatting, so `Readonly<MyAuth>` does not match
`Readonly< MyAuth >`.

This is deliberately a strict subset of JSON Schema. Unsupported keywords and shapes are rejected during configuration validation, including `integer`, `$ref`, combinators, nested object or array schemas, tuple schemas, enum array items, schema-valued `additionalProperties`, and constraints such as `minItems`.

Constant `schema` and `type` checks require an explicit annotation on a locally
declared constant. Type schema checks require a local type alias or interface
definition; interfaces with `extends` are unsupported. Type checks require a
local type alias. Inferred types, imports, aliases, semantic equivalence, and
cross-file re-exports are not resolved. The limitations on top-level named type
references, tuples, intersections, index signatures, methods, computed
properties, nested inline types, and inherited properties apply only to
`schema`; `type` compares any expression as source text. Enum values and
property names inside `schema` are literal data and do not expand placeholders.

### `exportFunctions`

Assert function exports. Optionally validate parameters and return type.

```json
"must": {
  "exportFunctions": [
    {
      "name": "create${serviceName.toPascalCase()}Service",
      "receiveParamsOfTypes": ["${serviceName.toPascalCase()}Config"],
      "returnValueOfType": "${serviceName.toPascalCase()}Service"
    }
  ]
}
```

| Field                  | Type     | Description                                                                                                                                |
| ---------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                 | string   | The function name. Templates allowed.                                                                                                      |
| `receiveParamsOfTypes` | string[] | Optional. Ordered parameter types to enforce by index, ignoring formatting whitespace and comments. Extra function parameters are allowed. |
| `returnValueOfType`    | string   | Optional. Type the return value must have, ignoring formatting whitespace and comments.                                                    |

The bare-string form (`"exportFunctions": ["myFunction"]`) checks existence only. Parameter and return type checks compare TypeScript type syntax while ignoring formatting whitespace and comments (and allow a bare generic base name such as `"Promise"` to match generic instantiations like `Promise<void>`). They do not resolve aliases or semantic type equivalence.

### `exportInterfaces`

Assert interface exports. Optionally validate the `extends` clause.

```json
"must": {
  "exportInterfaces": [
    { "name": "${providerId.toPascalCase()}Provider", "extend": "ProviderV1" }
  ]
}
```

```json
"must": {
  "exportInterfaces": [
    {
      "name": "${providerId.toPascalCase()}Provider",
      "extend": { "type": "ProviderV1", "allowOmissions": true }
    }
  ]
}
```

| Field    | Type                                  | Description                                                                                      |
| -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `name`   | string                                | The interface name. Templates allowed.                                                           |
| `extend` | string \| `{ type, allowOmissions? }` | Optional. Base interface the interface must extend, ignoring formatting whitespace and comments. |

When `extend` is the object form with `allowOmissions: true`, the interface satisfies the rule even if it extends a generic variant or partial of the base type — useful when implementations omit optional members. Both `extend` and `allowOmissions` target type comparisons ignore formatting whitespace and comments.

### `exportClasses`

Assert class exports. Optionally validate `extends`, `implements`, and `methods`.

```json
"must": {
  "exportClasses": [
    {
      "name": "${adapterName.toPascalCase()}Adapter",
      "extend": "BaseAdapter",
      "implement": ["Connectable", "Disposable"],
      "methods": [
        "connect",
        {
          "name": "send",
          "receiveParamsOfTypes": ["Message", "SendOptions"],
          "returnValueOfType": "Promise<void>"
        }
      ]
    }
  ]
}
```

| Field       | Type                                                                       | Description                                                                                 |
| ----------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `name`      | string                                                                     | The class name. Templates allowed.                                                          |
| `extend`    | string \| `{ type, allowOmissions? }`                                      | Optional. Base class the class must extend, ignoring formatting whitespace and comments.    |
| `implement` | array of (string \| `{ type, allowOmissions? }`)                           | Optional. Interfaces the class must implement, ignoring formatting whitespace and comments. |
| `methods`   | array of (string \| `{ name, receiveParamsOfTypes?, returnValueOfType? }`) | Optional. Methods (`MethodDeclaration`) the class must define locally.                      |

`allowOmissions` works the same as in `exportInterfaces` — relax the contract when the class extends or implements a generic variant.

Each entry in `methods` can be a bare string (method name, including private names like `#validate`) or an object with `name`, optional `receiveParamsOfTypes`, and optional `returnValueOfType`. Modifiers (`static`, `async`, `private`, `protected`, `abstract`) are ignored, and arrow property fields, getters, setters, and constructors are not treated as methods. When a method has TypeScript overload signatures, it passes if any signature matches.

---

## Import predicates

### `importValues`

Assert named value imports.

```json
"must": {
  "importValues": [
    { "name": "createClient", "alias": "createApiClient", "from": "api" }
  ]
}
```

| Field   | Type   | Description                                                                      |
| ------- | ------ | -------------------------------------------------------------------------------- |
| `name`  | string | The original imported name. Templates allowed.                                   |
| `alias` | string | Optional. Require the named import to use this local binding. Templates allowed. |
| `from`  | string | Optional. Module specifier the import must come from.                            |

When `alias` is omitted, the local binding is ignored. For example,
`{ "name": "createClient" }` matches both `import { createClient }` and
`import { createClient as createApiClient }`. The bare-string form is the same
alias-insensitive check without a source constraint.

Aliases apply only to non-default named import specifiers. Default and namespace
imports cannot satisfy an entry containing `alias`; without `alias`, their
existing local-binding behavior is unchanged.

In `mustNot`, an entry with `alias` forbids only that exact original/local-name
pair. Omitting `alias` forbids the original name under every named import alias.

### `importValuesFrom`

Assert that the file has at least one value import from a specific module specifier. Side-effect imports such as `import "./setup"` count as value imports; imports containing only type bindings do not.

```json
"must": { "importValuesFrom": "react" }
```

```json
"must": { "importValuesFrom": ["./setup", "package/*"] }
```

The value is a string or an array of strings. Independent array entries are additive: every entry must be satisfied in `must`, and every entry is forbidden in `mustNot`.

By default, entries match exactly. For example, `"package"` only matches `import ... from "package"` and does not match `import ... from "package/v4"`.

Use a trailing `/*` to select import sources below a prefix:

- `"@vendor/*"` matches every package from that vendor, including package sub-entrypoints such as `"@vendor/project/testing"`.
- `"package/*"` matches unvendored package entrypoints such as `"package/v4"`, but not the package root `"package"`.
- `"@vendor/package/*"` matches vendored package entrypoints such as `"@vendor/package/testing"`, but not the package root `"@vendor/package"`.

Other wildcard positions are invalid.

Within an array, negate part of a wildcard selector by prefixing a nested pattern with `!`:

```json
"must": {
  "importValuesFrom": [
    "react",
    "zod",
    "@ai-sdk/*",
    "!@ai-sdk/harness"
  ]
}
```

This requires imports from `"react"`, `"zod"`, and any package from the `@ai-sdk` vendor except the exact `"@ai-sdk/harness"` package. The exact exclusion does not exclude harness entrypoints; use `"!@ai-sdk/harness/*"` to exclude those as well.

Re-include a more specific part of an excluded wildcard branch with another positive pattern:

```json
"mustNot": {
  "importValuesFrom": [
    "@ai-sdk/*",
    "!@ai-sdk/harness",
    "!@ai-sdk/harness/*",
    "@ai-sdk/harness/bridge"
  ]
}
```

This forbids imports from the `@ai-sdk` vendor, allows the harness package and its entrypoints, then forbids the exact bridge entrypoint again. `must` uses the same selected set but requires at least one matching import instead.

Selector rules must be strictly nested and must change the preceding selector. Dangling or unrelated exclusions, redundant re-inclusions, and overlapping independent entries are invalid configurations. For example, `"@ai-sdk/react"` cannot be combined as an independent requirement with `"@ai-sdk/*"`.

### `importTypes`

Assert named type imports, whether they use `import type { ... } from` or inline `type` specifiers.

```json
"must": {
  "importTypes": [
    { "name": "ProviderV1", "from": "@ai-toolkit/core" }
  ]
}
```

Same shape as `importValues`. Useful for enforcing dependency direction — every adapter's implementation file must `import type` its base from a specific module.

### `importTypesFrom`

Assert that the file has at least one type import from a specific module specifier.

```json
"must": { "importTypesFrom": ["./types", "@scope/package/*"] }
```

It uses the same additive array behavior, trailing `/*` selectors, exclusions, and nested re-inclusions as `importValuesFrom`. Value-only and side-effect imports do not count. A mixed statement such as `import { value, type Options } from "./module"` satisfies both `importValuesFrom` and `importTypesFrom`.

### `importValuesFromCurrentDir`

Assert whether the file has value imports from the current directory via `./...`.

```json
"must": { "importValuesFromCurrentDir": true }
```

`true` requires at least one value import whose module specifier is `"."` or starts with `"./"`. `false` forbids those imports. Imports containing only type bindings are ignored. Side-effect imports such as `import "./setup"` count as value imports.

### `importValuesFromParents`

Assert whether the file has value imports from parent directories via `../...`.

```json
"must": { "importValuesFromParents": false }
```

`true` requires at least one value import whose module specifier is `".."` or starts with `"../"`. `false` forbids those imports. Imports containing only type bindings are ignored.

### `importValuesFromExternals`

Assert whether the file has value imports from external module specifiers.

```json
"must": { "importValuesFromExternals": true }
```

`true` requires at least one value import that is not `./...` or `../...`. `false` forbids those imports. Scoped packages, `node:` modules, and unresolved path aliases such as `@/utils` count as external because `konsistent` does not resolve module aliases. Imports containing only type bindings are ignored.

### `importTypesFromCurrentDir`

Assert whether the file has type imports from the current directory via `./...`.

```json
"must": { "importTypesFromCurrentDir": true }
```

`true` requires at least one type import whose module specifier is `"."` or starts with `"./"`. `false` forbids those imports. Imports containing only value bindings are ignored.

### `importTypesFromParents`

Assert whether the file has type imports from parent directories via `../...`.

```json
"must": { "importTypesFromParents": false }
```

`true` requires at least one type import whose module specifier is `".."` or starts with `"../"`. `false` forbids those imports. Imports containing only value bindings are ignored.

### `importTypesFromExternals`

Assert whether the file has type imports from external module specifiers.

```json
"must": { "importTypesFromExternals": true }
```

`true` requires at least one type import that is not `./...` or `../...`. `false` forbids those imports. Scoped packages, `node:` modules, and unresolved path aliases such as `@/utils` count as external because `konsistent` does not resolve module aliases. Imports containing only value bindings are ignored.

---

## Structural predicates

### `useDeclarationOrder`

Assert relative order for selected symbols.

```json
"must": {
  "useDeclarationOrder": ["schema", "parseInput", "formatOutput"]
}
```

The configured array is the expected order. Only symbols that are present in the file are checked; missing symbols do not produce diagnostics. Local declarations and named exports/re-exports are considered. Default exports and `export * from ...` are ignored.

### `beBarrelFiles`

Assert that the matched files are pure barrel files: every top-level statement must be a re-export of another module, not a local declaration.

```json
{
  "paths": "src/{moduleName}",
  "must": [
    {
      "for": { "files": "index.ts" },
      "must": { "beBarrelFiles": true }
    }
  ]
}
```

A file passes when every top-level statement is one of:

- An `import` declaration of any form, including bare side-effect imports (`import "./polyfill"`).
- A re-export with a module specifier: `export * from "./x"`, `export * as ns from "./x"`, `export { a, b as c } from "./x"`, `export { default } from "./x"`, `export { default as Foo } from "./x"`.
- `export { a, b as c }` where every specifier references an identifier brought in by an `import` statement in the same file. Aliasing (`as`) is allowed because it is a pure re-export.
- `export default <Identifier>` where the identifier was brought in by an `import` statement in the same file.

Every other top-level construct produces a diagnostic:

| Violation kind       | Example                                                                                        | Message                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `declaration`        | `const x = 1;`, `function f() {}`, `class C {}`, `enum E {}`, `type T = ...`, `interface I {}` | `Barrel file must not contain declarations`                        |
| `expression`         | `doSomething();`                                                                               | `Barrel file must not contain top-level expression statements`     |
| `default-expression` | `export default { a: 1 };`, `export default 42;`                                               | `Barrel file default export must re-export an imported identifier` |
| `named-export-local` | `const x = 1; export { x };`                                                                   | `Barrel file must only re-export imported identifiers`             |
| `export-equals`      | `export = x;`                                                                                  | <code>Barrel file must not use &#96;export =&#96;</code>           |

The predicate takes a bare boolean (`true` enables, `false`/omitted disables). It does not enforce a filename — pair it with a `for` block or a `paths` pattern that targets the files you consider barrels.

---

## Composing predicates

Multiple predicates in the same `must` are AND-ed:

```json
"must": {
  "haveType": "file",
  "exportValues": ["createService"],
  "exportTypes": ["ServiceConfig"],
  "importTypes": [{ "name": "ServiceBase", "from": "../base" }]
}
```

For OR-style logic (apply different predicates to different files), use [conditional rules](./conditional-rules.md) — the array form of `must` with `if`/`ifNot`/`for` blocks.

Note that **reusable conventions** (those published via `@konsistent/convention` and consumed via `conventionSources`) are restricted to flat object-form `must` and `mustNot` predicates — the `MustBlock[]` form is unavailable on the author side. Hand-written conventions in your own `konsistent.json` can still use `MustBlock[]` in `must`. See [reusable-conventions.md](./reusable-conventions.md#restrictions).
