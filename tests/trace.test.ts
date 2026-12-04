// Trace checks over the Reference_Examples.
// Property 4: Trace is well-formed and counters are consistent. Validates: Requirements 3.1-3.6
// Property 5: Trace values stay within bounds. Validates: Requirement 3.8
// Property 6: Matching is deterministic. Validates: Requirement 3.7

import { describe, expect, it } from "vitest";
import { isParseError, match, parse } from "../src/core";
import type { RunResult } from "../src/core";
import { REFERENCE_EXAMPLES } from "./fixtures/referenceExamples";

const cases = REFERENCE_EXAMPLES.map((e) => [e.name, e] as const);

function run(pattern: string, input: string): RunResult {
  const ast = parse(pattern);
  if (isParseError(ast)) throw new Error(ast.message);
  return match(ast, input);
}

describe("Property 4: trace is well-formed and counters are consistent", () => {
  it.each(cases)("%s", (_name, ex) => {
    const r = run(ex.pattern, ex.input);
    r.trace.forEach((ev, i) => expect(ev.seq).toBe(i + 1));
    const advances = r.trace.filter((ev) => ev.kind === "advance").length;
    const backtracks = r.trace.filter((ev) => ev.kind === "backtrack").length;
    expect(r.advanceCount).toBe(advances);
    expect(r.backtrackCount).toBe(backtracks);
    expect(r.advanceCount + r.backtrackCount).toBe(r.trace.length);
  });
});

describe("Property 5: trace values stay within bounds", () => {
  it.each(cases)("%s", (_name, ex) => {
    for (const ev of run(ex.pattern, ex.input).trace) {
      expect(ev.inputPos).toBeGreaterThanOrEqual(0);
      expect(ev.inputPos).toBeLessThanOrEqual(ex.input.length);
      expect(ev.span.start).toBeGreaterThanOrEqual(0);
      expect(ev.span.start).toBeLessThanOrEqual(ev.span.end);
      expect(ev.span.end).toBeLessThanOrEqual(ex.pattern.length);
    }
  });
});

describe("Property 6: matching is deterministic", () => {
  it.each(cases)("%s", (_name, ex) => {
    expect(run(ex.pattern, ex.input)).toEqual(run(ex.pattern, ex.input));
  });
});
