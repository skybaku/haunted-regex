// Milestone 1 sanity test: a simple pattern must agree with native RegExp.
// Validates: Requirements 2.7

import { describe, expect, it } from "vitest";
import { isParseError, match, parse, SANITY_FIXTURE } from "../src/core";

describe("sanity fixture", () => {
  const { pattern, input, expected } = SANITY_FIXTURE;

  function run() {
    const ast = parse(pattern);
    if (isParseError(ast)) {
      throw new Error(`parse failed at ${ast.offset}: ${ast.message}`);
    }
    return match(ast, input);
  }

  it("matches with the expected start and end", () => {
    const { outcome } = run();
    expect(outcome).toEqual(expected);
    expect(outcome).toEqual({ kind: "match", start: 0, end: 5 });
  });

  it("agrees with native RegExp (no flags)", () => {
    const { outcome } = run();
    const native = new RegExp(pattern).exec(input);
    expect(native).not.toBeNull();
    expect(outcome.kind).toBe("match");
    if (native === null || outcome.kind !== "match") return;
    expect(outcome.start).toBe(native.index);
    expect(outcome.end).toBe(native.index + native[0].length);
  });
});
