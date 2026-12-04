// Matcher tests over the fixed Reference_Examples.
// Property 1: Match results equal native RegExp. Validates: Requirements 2.1, 2.7, 2.8
// Step-limit exhaustion. Validates: Requirements 4.1, 4.3

import { describe, expect, it } from "vitest";
import { DANGEROUS_PATTERN, DEMO_INPUT, STEP_LIMIT, isParseError, match, parse } from "../src/core";
import type { Outcome } from "../src/core";
import { REFERENCE_EXAMPLES } from "./fixtures/referenceExamples";

function nativeOutcome(pattern: string, input: string): Outcome {
  const m = new RegExp(pattern).exec(input);
  return m ? { kind: "match", start: m.index, end: m.index + m[0].length } : { kind: "no-match" };
}

describe("Property 1: match results equal native RegExp", () => {
  it.each(REFERENCE_EXAMPLES.map((e) => [e.name, e] as const))("%s", (_name, ex) => {
    const ast = parse(ex.pattern);
    if (isParseError(ast)) throw new Error(`${ex.pattern}: ${ast.message} @${ast.offset}`);
    const run = match(ast, ex.input);
    expect(run.outcome.kind).not.toBe("limit-reached");
    expect(run.outcome).toEqual(nativeOutcome(ex.pattern, ex.input));
  });
});

describe("step limit", () => {
  it("stops the dangerous pattern exactly at STEP_LIMIT on a long input", () => {
    const ast = parse(DANGEROUS_PATTERN);
    if (isParseError(ast)) throw new Error(ast.message);
    // 30 `a`s would need on the order of 2^30 steps; the limit stops it long before.
    const input = "a".repeat(30) + "!";
    const run = match(ast, input);
    expect(run.outcome).toEqual({ kind: "limit-reached" });
    expect(run.advanceCount + run.backtrackCount).toBe(STEP_LIMIT);
    expect(run.trace.length).toBe(STEP_LIMIT);
  });

  it("honours a smaller stepLimit option the same way", () => {
    const ast = parse(DANGEROUS_PATTERN);
    if (isParseError(ast)) throw new Error(ast.message);
    const run = match(ast, DEMO_INPUT, { stepLimit: 100 });
    expect(run.outcome.kind).toBe("limit-reached");
    expect(run.trace.length).toBe(100);
    expect(run.advanceCount + run.backtrackCount).toBe(100);
  });
});
