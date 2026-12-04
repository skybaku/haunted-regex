// Replay model and ReplayController tests. Requirements 7.2, 7.3, 7.6.
import { describe, expect, it } from "vitest";
import {
  DANGEROUS_PATTERN,
  DEMO_INPUT,
  isParseError,
  match,
  parse,
} from "../../src/core";
import type { RunResult, StepEvent, StepKind } from "../../src/core";
import { buildReplayModel, countsAt, finalCounts, stepCount } from "../../src/ui/replayModel";
import {
  REPLAY_SPEEDS,
  ReplayController,
  type ReplaySpeed,
} from "../../src/ui/replayController";

// ---------------------------------------------------------------------------
// Replay model
// ---------------------------------------------------------------------------

function makeRun(steps: [StepKind, number, number][]): RunResult {
  const trace: StepEvent[] = steps.map(([kind, start, inputPos], i) => ({
    seq: i + 1,
    kind,
    span: { start, end: start + 1 },
    inputPos,
  }));
  return {
    outcome: { kind: "no-match" },
    trace,
    advanceCount: trace.filter((e) => e.kind === "advance").length,
    backtrackCount: trace.filter((e) => e.kind === "backtrack").length,
  };
}

function realRun(pattern: string, input: string): RunResult {
  const ast = parse(pattern);
  if (isParseError(ast)) throw new Error(ast.message);
  return match(ast, input);
}

describe("buildReplayModel", () => {
  it("precomputes inclusive cumulative counts", () => {
    const m = buildReplayModel(
      makeRun([
        ["advance", 0, 0],
        ["advance", 1, 1],
        ["backtrack", 1, 1],
        ["advance", 2, 1],
        ["backtrack", 0, 0],
      ]),
    );
    expect(Array.from(m.cumulativeAdvances)).toEqual([1, 2, 2, 3, 3]);
    expect(Array.from(m.cumulativeBacktracks)).toEqual([0, 0, 1, 1, 2]);
    expect(stepCount(m)).toBe(5);
    expect(countsAt(m, 2)).toEqual({ advances: 2, backtracks: 1 });
    expect(countsAt(m, -1)).toEqual({ advances: 0, backtracks: 0 });
    expect(countsAt(m, 99)).toEqual({ advances: 3, backtracks: 2 });
    expect(finalCounts(m)).toEqual({ advances: 3, backtracks: 2 });
  });

  it("picks the furthest Advance by inputPos, earliest seq on ties, ignoring backtracks", () => {
    const m = buildReplayModel(
      makeRun([
        ["advance", 0, 0],
        ["advance", 1, 2],
        ["backtrack", 3, 5],
        ["advance", 2, 2],
      ]),
    );
    expect(m.furthestAdvance).toEqual({ seq: 2, span: { start: 1, end: 2 }, inputPos: 2 });
  });

  it("handles an empty trace", () => {
    const m = buildReplayModel(makeRun([]));
    expect(stepCount(m)).toBe(0);
    expect(m.furthestAdvance).toBeNull();
    expect(countsAt(m, 0)).toEqual({ advances: 0, backtracks: 0 });
    expect(finalCounts(m)).toEqual({ advances: 0, backtracks: 0 });
  });

  it("final counts agree with a real run", () => {
    const run = realRun("(a|ab)*c", "ababx");
    const m = buildReplayModel(run);
    expect(finalCounts(m)).toEqual({ advances: run.advanceCount, backtracks: run.backtrackCount });
  });

  it("demo fixture: counts at every cursor match a direct tally, final equals run totals", () => {
    const run = realRun(DANGEROUS_PATTERN, DEMO_INPUT);
    const m = buildReplayModel(run);
    expect(stepCount(m)).toBe(run.trace.length);
    expect(run.backtrackCount).toBeGreaterThan(0);

    let adv = 0;
    let back = 0;
    run.trace.forEach((ev, i) => {
      if (ev.kind === "advance") adv++;
      else back++;
      expect(countsAt(m, i)).toEqual({ advances: adv, backtracks: back });
    });
    expect(countsAt(m, stepCount(m) - 1)).toEqual({
      advances: run.advanceCount,
      backtracks: run.backtrackCount,
    });
  });
});

// ---------------------------------------------------------------------------
// ReplayController
// ---------------------------------------------------------------------------

/** Fake rAF + clock: frames run only when the test calls frame(ms). */
function harness(length: number, speed: ReplaySpeed = 10) {
  let time = 0;
  let pending: ((t: number) => void) | null = null;
  let nextHandle = 1;
  const frames: number[] = [];
  const states: boolean[] = [];
  const ctrl = new ReplayController({
    length,
    speed,
    onFrame: (c) => frames.push(c),
    onPlayStateChange: (p) => states.push(p),
    requestAnimationFrame: (cb) => {
      pending = cb;
      return nextHandle++;
    },
    cancelAnimationFrame: () => {
      pending = null;
    },
    now: () => time,
  });
  const frame = (ms: number) => {
    time += ms;
    const cb = pending;
    pending = null;
    cb?.(time);
  };
  return { ctrl, frames, states, frame, hasPending: () => pending !== null };
}

describe("ReplayController", () => {
  it("starts at cursor 0, paused", () => {
    const { ctrl } = harness(5);
    expect(ctrl.cursor).toBe(0);
    expect(ctrl.isPlaying).toBe(false);
    expect([...REPLAY_SPEEDS]).toEqual([1, 10, 100, 1000]);
  });

  it("steps forward and back, clamped to [0, length-1]", () => {
    const { ctrl, frames } = harness(3);
    ctrl.stepBack();
    expect(ctrl.cursor).toBe(0);
    ctrl.stepForward();
    ctrl.stepForward();
    ctrl.stepForward();
    expect(ctrl.cursor).toBe(2);
    ctrl.stepBack();
    expect(ctrl.cursor).toBe(1);
    expect(frames).toEqual([1, 2, 1]);
  });

  it("seek jumps in one emit, clamps, and pauses", () => {
    const { ctrl, frames, frame } = harness(10, 100);
    ctrl.play();
    frame(20);
    ctrl.seek(7);
    expect(ctrl.isPlaying).toBe(false);
    expect(ctrl.cursor).toBe(7);
    ctrl.seek(99);
    expect(ctrl.cursor).toBe(9);
    ctrl.seek(-5);
    expect(ctrl.cursor).toBe(0);
    ctrl.seek(0);
    expect(frames.slice(-3)).toEqual([7, 9, 0]);
  });

  it("reset pauses and emits cursor 0", () => {
    const { ctrl, frames, frame } = harness(100, 100);
    ctrl.play();
    frame(50);
    expect(ctrl.cursor).toBe(5);
    ctrl.reset();
    expect(ctrl.cursor).toBe(0);
    expect(ctrl.isPlaying).toBe(false);
    expect(frames.at(-1)).toBe(0);
  });

  it.each([
    [1, 1000, 1],
    [10, 100, 1],
    [100, 20, 2],
    [1000, 16, 16],
  ] as const)("speed %i advances %i ms -> %i steps", (speed, ms, steps) => {
    const { ctrl, frame } = harness(1_000_000, speed);
    ctrl.play();
    frame(ms);
    expect(ctrl.cursor).toBe(steps);
  });

  it.each(REPLAY_SPEEDS.map((s) => [s] as const))(
    "speed %i covers speed * seconds steps over one second of 60 fps frames",
    (speed) => {
      const { ctrl, frame } = harness(1_000_000, speed);
      ctrl.play();
      for (let i = 0; i < 60; i++) frame(1000 / 60);
      // Floating-point frame deltas may leave the last step just short.
      expect(ctrl.cursor).toBeGreaterThanOrEqual(speed - 1);
      expect(ctrl.cursor).toBeLessThanOrEqual(speed);
    },
  );

  it("setSpeed changes the rate mid-playback", () => {
    const { ctrl, frame } = harness(1_000_000, 10);
    ctrl.play();
    frame(100);
    expect(ctrl.cursor).toBe(1);
    ctrl.setSpeed(1000);
    expect(ctrl.speed).toBe(1000);
    frame(10);
    expect(ctrl.cursor).toBe(11);
  });

  it("carries fractional steps across frames at 1 step/s", () => {
    const { ctrl, frames, frame } = harness(10, 1);
    ctrl.play();
    for (let i = 0; i < 59; i++) frame(1000 / 60);
    expect(ctrl.cursor).toBe(0);
    frame(1000 / 60 + 0.001);
    expect(ctrl.cursor).toBe(1);
    expect(frames).toEqual([1]); // one callback, only when the cursor changed
  });

  it("emits one onFrame per frame even when many steps are taken", () => {
    const { ctrl, frames, frame } = harness(10_000, 1000);
    ctrl.play();
    frame(16);
    frame(16);
    expect(frames).toEqual([16, 32]);
  });

  it("pause stops advancing; play resumes without a time jump", () => {
    const { ctrl, frame, hasPending } = harness(1000, 100);
    ctrl.play();
    frame(100);
    expect(ctrl.cursor).toBe(10);
    ctrl.pause();
    expect(hasPending()).toBe(false);
    frame(5000);
    expect(ctrl.cursor).toBe(10);
    ctrl.play();
    frame(100);
    expect(ctrl.cursor).toBe(20);
  });

  it("auto-pauses at the last step and play is a no-op there", () => {
    const { ctrl, states, frame, hasPending } = harness(5, 1000);
    ctrl.play();
    frame(1000);
    expect(ctrl.cursor).toBe(4);
    expect(ctrl.isPlaying).toBe(false);
    expect(hasPending()).toBe(false);
    expect(states).toEqual([true, false]);
    ctrl.play();
    expect(ctrl.isPlaying).toBe(false);
  });

  it("stepping pauses playback", () => {
    const { ctrl } = harness(10);
    ctrl.play();
    ctrl.stepForward();
    expect(ctrl.isPlaying).toBe(false);
    expect(ctrl.cursor).toBe(1);
  });

  it("handles length 0 and setLength clamping", () => {
    const { ctrl, frames } = harness(0);
    ctrl.play();
    ctrl.stepForward();
    expect(ctrl.cursor).toBe(0);
    expect(ctrl.isPlaying).toBe(false);
    expect(frames).toEqual([]);

    ctrl.setLength(10);
    for (let i = 0; i < 8; i++) ctrl.stepForward();
    expect(ctrl.cursor).toBe(8);
    ctrl.setLength(3);
    expect(ctrl.cursor).toBe(2);
  });

  it("replays a real demo trace to its last step with matching final counts", () => {
    const m = buildReplayModel(realRun(DANGEROUS_PATTERN, DEMO_INPUT));
    const n = stepCount(m);
    const { ctrl, frame } = harness(n, 1000);
    ctrl.play();
    for (let i = 0; i < 10_000 && ctrl.isPlaying; i++) frame(16);
    expect(ctrl.cursor).toBe(n - 1);
    expect(countsAt(m, ctrl.cursor)).toEqual({
      advances: m.run.advanceCount,
      backtracks: m.run.backtrackCount,
    });
  });
});
