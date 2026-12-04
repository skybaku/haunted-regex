// Property 2: Accepted patterns are valid native RegExp. Validates: Requirements 1.1, 1.7

import { describe, expect, it } from "vitest";
import { isParseError, parse } from "../src/core";
import { REFERENCE_EXAMPLES } from "./fixtures/referenceExamples";

describe("Property 2: accepted patterns are valid native RegExp", () => {
  it.each(REFERENCE_EXAMPLES.map((e) => [e.name, e.pattern] as const))("%s", (_name, pattern) => {
    expect(isParseError(parse(pattern))).toBe(false);
    expect(() => new RegExp(pattern)).not.toThrow();
  });
});
