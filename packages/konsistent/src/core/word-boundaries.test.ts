import { describe, expect, it } from "vitest";
import { parseCliPlaceholders } from "../config/cli-placeholders.js";
import { ConfigV1Schema } from "../config/schema.js";
import { splitWords } from "./case-utils.js";
import { validateSegmentsConstraint } from "./constraints/segments.js";
import { PlaceholderValue } from "./placeholder.js";

const BOUNDARIES = [
  { kind: "hyphen", value: "auth-session-store" },
  { kind: "underscore", value: "auth_session_store" },
  { kind: "space", value: "auth session store" },
  { kind: "camelCase", value: "authSessionStore" },
  { kind: "PascalCase", value: "AuthSessionStore" },
  { kind: "mixed", value: "auth-session_store" },
  { kind: "repeated and outer separator", value: " auth--session_ store-" },
];

describe.each(BOUNDARIES)("word boundaries: $kind", ({ value }) => {
  const placeholder = new PlaceholderValue({ value });

  it("splits into the same words", () => {
    expect(splitWords(value).map((word) => word.toLowerCase())).toEqual([
      "auth",
      "session",
      "store",
    ]);
  });

  it("counts the same segments", () => {
    expect(validateSegmentsConstraint({ arg: "3", value })).toBe(true);
  });

  it("returns the same nth segments", () => {
    expect(placeholder.toNthSegment(1).toLowerCase()).toBe("session");
    expect(placeholder.toNthSegment(3)).toBe("");
    expect(placeholder.toNthSegmentPascalCase(1)).toBe("Session");
    expect(placeholder.toNthSegmentCamelCase(1)).toBe("session");
  });

  it("returns the same case transforms", () => {
    expect(placeholder.toPascalCase()).toBe("AuthSessionStore");
    expect(placeholder.toCamelCase()).toBe("authSessionStore");
    expect(placeholder.toKebabCase()).toBe("auth-session-store");
    expect(placeholder.toSnakeCase()).toBe("auth_session_store");
    expect(placeholder.toConstantCase()).toBe("AUTH_SESSION_STORE");
  });

  it("is accepted as a static and a CLI placeholder value", () => {
    expect(parseCliPlaceholders({ raw: [`name:${value}`] })).toEqual({
      placeholders: { name: value },
      success: true,
    });
    expect(
      ConfigV1Schema.safeParse({
        conventions: [
          {
            must: { haveFiles: ["a.ts"] },
            paths: "src",
            placeholders: { name: value },
          },
        ],
        version: "v1",
      }).success
    ).toBe(true);
  });
});
