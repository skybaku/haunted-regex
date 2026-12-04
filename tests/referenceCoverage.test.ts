// Fixture coverage meta-test. Validates: Requirement 2.6

import { describe, expect, it } from "vitest";
import { DANGEROUS_PATTERN, DEMO_INPUT, PRESETS, REWRITTEN_PATTERN } from "../src/core/fixtures";
import { CONSTRUCTS, REFERENCE_EXAMPLES } from "./fixtures/referenceExamples";

describe("Reference_Examples coverage", () => {
  it("contains every Preset", () => {
    for (const p of PRESETS) {
      expect(REFERENCE_EXAMPLES.some((e) => e.pattern === p.pattern && e.input === p.input)).toBe(true);
    }
  });

  it("contains both Rewrite_Comparison patterns on the Demo_Input", () => {
    for (const pattern of [DANGEROUS_PATTERN, REWRITTEN_PATTERN]) {
      expect(REFERENCE_EXAMPLES.some((e) => e.pattern === pattern && e.input === DEMO_INPUT)).toBe(true);
    }
  });

  it.each(CONSTRUCTS.map((c) => [c]))("has a matching and a non-matching pair for %s", (construct) => {
    const pairs = REFERENCE_EXAMPLES.filter((e) => e.construct === construct);
    for (const verdict of ["match", "no-match"] as const) {
      const ex = pairs.find((e) => e.expects === verdict);
      expect(ex, `${construct} ${verdict}`).toBeDefined();
      // The label must agree with native RegExp, so a typo cannot fake coverage.
      expect(new RegExp(ex!.pattern).test(ex!.input)).toBe(verdict === "match");
    }
  });
});
