import { describe, expect, it } from "vitest";
import { isParseError, match, parse } from "../src/core";
import type { RunResult } from "../src/core";
import {
  DANGEROUS_PATTERN,
  DEMO_INPUT,
  REWRITTEN_PATTERN,
  STEP_LIMIT,
} from "../src/core/fixtures";

function run(pattern: string): RunResult {
  const ast = parse(pattern);
  if (isParseError(ast)) {
    throw new Error(`parse failed for ${pattern}: ${ast.message} at ${ast.offset}`);
  }
  return match(ast, DEMO_INPUT, { stepLimit: STEP_LIMIT });
}

function log(label: string, pattern: string, r: RunResult): void {
  console.log(
    `[demo] ${label} ${JSON.stringify(pattern)} on ${JSON.stringify(DEMO_INPUT)}: ` +
      `outcome=${r.outcome.kind} advanceCount=${r.advanceCount} ` +
      `backtrackCount=${r.backtrackCount} total=${r.advanceCount + r.backtrackCount}`,
  );
}

// Validates: Requirements 5.7, 5.8
describe("Milestone 1 demo: dangerous vs rewritten pattern", () => {
  const dangerous = run(DANGEROUS_PATTERN);
  const rewritten = run(REWRITTEN_PATTERN);
  log("dangerous", DANGEROUS_PATTERN, dangerous);
  log("rewritten", REWRITTEN_PATTERN, rewritten);

  it("both runs end in no-match, not limit-reached", () => {
    expect(dangerous.outcome.kind).toBe("no-match");
    expect(rewritten.outcome.kind).toBe("no-match");
  });

  it("both runs stay under the step limit", () => {
    expect(dangerous.advanceCount + dangerous.backtrackCount).toBeLessThan(STEP_LIMIT);
    expect(rewritten.advanceCount + rewritten.backtrackCount).toBeLessThan(STEP_LIMIT);
  });

  it("the rewrite backtracks less than the dangerous pattern", () => {
    expect(rewritten.backtrackCount).toBeLessThan(dangerous.backtrackCount);
  });
});
