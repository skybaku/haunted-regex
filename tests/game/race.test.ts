// Race game rules over the real demo traces (no WebGL).

import { describe, expect, it } from "vitest";
import { DANGEROUS_PATTERN, DEMO_INPUT, REWRITTEN_PATTERN, isParseError, match, parse } from "../../src/core";
import { RaceGame, createRaceData, laneStatus } from "../../src/game/race";

const run = (p: string) => {
  const ast = parse(p);
  if (isParseError(ast)) throw new Error(ast.message);
  return match(ast, DEMO_INPUT);
};

describe("race data", () => {
  const data = createRaceData();

  it("replays the existing matcher traces for the fixed demo, unchanged", () => {
    expect(data.input).toBe(DEMO_INPUT);
    expect(data.lanes.left.pattern).toBe(DANGEROUS_PATTERN);
    expect(data.lanes.right.pattern).toBe(REWRITTEN_PATTERN);
    expect(data.lanes.left.run).toEqual(run(DANGEROUS_PATTERN));
    expect(data.lanes.right.run).toEqual(run(REWRITTEN_PATTERN));
    expect(data.length).toBe(Math.max(data.lanes.left.length, data.lanes.right.length));
  });

  it("the rewrite finishes first and the outcomes agree", () => {
    expect(data.firstFinisher).toBe("right");
    expect(data.outcomesAgree).toBe(true);
    expect(data.lanes.left.run.outcome.kind).toBe("no-match");
  });

  it("lane status follows the trace: position, kind, running counts, clamping", () => {
    const lane = data.lanes.right;
    for (const i of [0, 17, 18, lane.length - 1]) {
      const s = laneStatus(lane, i);
      const ev = lane.run.trace[i];
      expect(s.step).toBe(ev.seq);
      expect(s.kind).toBe(ev.kind);
      expect(s.inputPos).toBe(ev.inputPos);
      const upTo = lane.run.trace.slice(0, i + 1);
      expect(s.advances).toBe(upTo.filter((e) => e.kind === "advance").length);
      expect(s.backtracks).toBe(upTo.filter((e) => e.kind === "backtrack").length);
    }
    const end = laneStatus(lane, 10_000);
    expect(end.finished).toBe(true);
    expect(end.step).toBe(lane.length);
    expect(end.advances).toBe(lane.run.advanceCount);
    expect(end.backtracks).toBe(lane.run.backtrackCount);
  });

  it("the traces really move backward, so ghosts reverse", () => {
    for (const lane of [data.lanes.left, data.lanes.right]) {
      const pos = lane.run.trace.map((e) => e.inputPos);
      expect(pos.some((p, i) => i > 0 && p < pos[i - 1])).toBe(true);
    }
  });
});

describe("RaceGame", () => {
  const data = createRaceData();

  it("needs a prediction before the lever works", () => {
    const g = new RaceGame(data);
    expect(g.canPull()).toBe(false);
    expect(g.pull()).toBe(false);
    expect(g.predict("left")).toBe(true);
    expect(g.predict("right")).toBe(true);
    expect(g.guess).toBe("right");
    expect(g.pull()).toBe(true);
    expect(g.phase).toBe("racing");
    expect(g.predict("left")).toBe(false);
  });

  it("ignores cursors before the race starts", () => {
    const g = new RaceGame(data);
    expect(g.advanceTo(500)).toEqual([]);
    expect(g.status("left").step).toBe(1);
  });

  it.each([
    ["right", true],
    ["left", false],
  ] as const)("guessing %s: the right ghost finishes first, the left keeps going, correct = %s", (guess, correct) => {
    const g = new RaceGame(data);
    g.predict(guess);
    g.pull();
    const rLen = data.lanes.right.length;
    expect(g.advanceTo(rLen - 2)).toEqual([]);
    expect(g.advanceTo(rLen - 1)).toEqual([
      { type: "lane-finished", side: "right" },
      { type: "first-finish", side: "right", correct },
    ]);
    expect(g.guessCorrect()).toBe(correct);
    expect(g.phase).toBe("racing");
    expect(g.status("right").finished).toBe(true);
    expect(g.status("left").finished).toBe(false);

    g.advanceTo(rLen + 100);
    expect(g.status("right").step).toBe(rLen);
    expect(g.status("left").step).toBe(rLen + 101);

    expect(g.advanceTo(data.length - 1)).toEqual([{ type: "lane-finished", side: "left" }, { type: "race-done" }]);
    expect(g.phase).toBe("done");
  });

  it("replay returns to a fresh prediction without rebuilding anything", () => {
    const g = new RaceGame(data);
    g.predict("left");
    g.pull();
    g.advanceTo(data.length - 1);
    g.replay();
    expect(g.phase).toBe("predict");
    expect(g.guess).toBeNull();
    expect(g.firstFinished).toBeNull();
    expect(g.status("right").step).toBe(1);
    g.predict("right");
    g.pull();
    expect(g.advanceTo(data.lanes.right.length - 1).some((e) => e.type === "first-finish")).toBe(true);
  });
});
