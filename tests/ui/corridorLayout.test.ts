import { describe, expect, it } from "vitest";
import { isParseError, match, parse } from "../../src/core";
import type { Ast } from "../../src/core";
import {
  DANGEROUS_PATTERN,
  DEMO_INPUT,
  REWRITTEN_PATTERN,
  SANITY_FIXTURE,
} from "../../src/core/fixtures";
import { layoutCorridor, tallyDirections } from "../../src/ui/corridorLayout";

function ast(pattern: string): Ast {
  const a = parse(pattern);
  if (isParseError(a)) throw new Error(`parse failed: ${a.message}`);
  return a;
}

const layout = (p: string) => layoutCorridor(ast(p), p);
const brief = (p: string) => {
  const l = layout(p);
  return {
    rooms: l.rooms.map((r) => r.label),
    spans: l.spans.map((s) => [s.label, s.firstRoom, s.lastRoom, s.depth]),
  };
};

// Validates: Requirements 6.1, 6.2, 6.3
describe("layoutCorridor", () => {
  it("lays out the dangerous pattern (a+)+$", () => {
    expect(brief(DANGEROUS_PATTERN)).toEqual({
      rooms: ["a", "$"],
      spans: [
        ["+", 0, 0, 0],
        ["group", 0, 0, 1],
        ["+", 0, 0, 2],
      ],
    });
  });

  it("lays out the rewrite a+$", () => {
    expect(brief(REWRITTEN_PATTERN)).toEqual({ rooms: ["a", "$"], spans: [["+", 0, 0, 0]] });
  });

  it("lays out ^h(a|e)llo$ with rooms in source order", () => {
    expect(brief(SANITY_FIXTURE.pattern)).toEqual({
      rooms: ["^", "h", "a", "e", "l", "l", "o", "$"],
      spans: [
        ["group", 2, 3, 0],
        ["or", 2, 3, 1],
      ],
    });
  });

  it("labels rooms with their source text, including escapes and classes", () => {
    expect(brief("\\.x.").rooms).toEqual(["\\.", "x", "."]);
  });

  it("gives an empty group an empty range at its insertion point", () => {
    expect(brief("a()b").spans).toEqual([["group", 1, 0, 0]]);
  });

  it("has no rooms for the empty pattern", () => {
    const l = layout("");
    expect(l.rooms).toEqual([]);
    expect(l.roomIndexForSpan({ start: 0, end: 0 })).toBe(-1);
  });
});

describe("roomIndexForSpan", () => {
  const l = layout(SANITY_FIXTURE.pattern);

  it("maps an atom span to its own room", () => {
    l.rooms.forEach((r, i) => expect(l.roomIndexForSpan(r.span)).toBe(i));
  });

  it("maps a non-atom span to the first room it covers", () => {
    expect(l.roomIndexForSpan({ start: 0, end: 11 })).toBe(0); // whole pattern
    expect(l.roomIndexForSpan({ start: 2, end: 7 })).toBe(2); // group
    expect(l.roomIndexForSpan({ start: 5, end: 6 })).toBe(3); // branch "e"
  });

  it("maps an empty span to the nearest room after it, else the last room", () => {
    const e = layout("a()b");
    expect(e.roomIndexForSpan({ start: 2, end: 2 })).toBe(1);
    expect(layout("a|").roomIndexForSpan({ start: 2, end: 2 })).toBe(0);
  });
});

describe("tallyDirections", () => {
  for (const [pattern, input] of [
    [DANGEROUS_PATTERN, DEMO_INPUT],
    [REWRITTEN_PATTERN, DEMO_INPUT],
    [SANITY_FIXTURE.pattern, SANITY_FIXTURE.input],
    ["a()b|a|", "xab"],
  ] as const) {
    it(`sums to the run counts for ${JSON.stringify(pattern)}`, () => {
      const a = ast(pattern);
      const run = match(a, input);
      const tally = tallyDirections(layoutCorridor(a, pattern), run.trace);
      expect(tally.reduce((s, t) => s + t.forward, 0)).toBe(run.advanceCount);
      expect(tally.reduce((s, t) => s + t.back, 0)).toBe(run.backtrackCount);
    });
  }
});
