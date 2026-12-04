// Replay model: data derived once per run so replay frames are O(1) lookups.
// Pure TypeScript: no DOM imports, so tests can use it in Node.
//
// Indexing convention (matches design.md, "Derived data for replay"):
// - A cursor is a 0-based index into `run.trace`; cursor `i` is the Step_Event with
//   `seq === i + 1`.
// - `cumulativeAdvances[i]` / `cumulativeBacktracks[i]` are the counts over
//   `trace[0..i]` inclusive, i.e. after the Step_Event at cursor `i` has happened.
//   Both arrays have length `trace.length`.
// - `countsAt(model, cursor)` wraps the lookup and clamps: a cursor below 0 means
//   "before any step" (0, 0); a cursor at or past the last index gives the run's
//   final counts.
//
// Furthest Advance (Requirement 7.7, no-match display): the `advance` Step_Event with
// the greatest `inputPos`; ties go to the earliest `seq`. `null` when the trace has
// no Advance (including an empty trace).

import type { RunResult, SourceSpan } from "../core";

export interface FurthestAdvance {
  /** `seq` of the chosen Advance Step_Event (1-based). */
  seq: number;
  /** Span of the AST node the Advance was on; map to a Room with `roomIndexForSpan`. */
  span: SourceSpan;
  /** Input position of the Advance. */
  inputPos: number;
}

export interface ReplayModel {
  run: RunResult;
  /** Length `trace.length`; `[i]` = advances over `trace[0..i]` inclusive. */
  cumulativeAdvances: Int32Array;
  /** Length `trace.length`; `[i]` = backtracks over `trace[0..i]` inclusive. */
  cumulativeBacktracks: Int32Array;
  /** Furthest Advance in the trace, or `null` if there is none. */
  furthestAdvance: FurthestAdvance | null;
}

export interface StepCounts {
  advances: number;
  backtracks: number;
}

/** Builds the replay model in one O(trace length) pass. */
export function buildReplayModel(run: RunResult): ReplayModel {
  const { trace } = run;
  const n = trace.length;
  const cumulativeAdvances = new Int32Array(n);
  const cumulativeBacktracks = new Int32Array(n);
  let adv = 0;
  let back = 0;
  let furthest: FurthestAdvance | null = null;
  for (let i = 0; i < n; i++) {
    const ev = trace[i];
    if (ev.kind === "advance") {
      adv++;
      // Strictly greater keeps the earliest seq on ties.
      if (furthest === null || ev.inputPos > furthest.inputPos) {
        furthest = { seq: ev.seq, span: ev.span, inputPos: ev.inputPos };
      }
    } else {
      back++;
    }
    cumulativeAdvances[i] = adv;
    cumulativeBacktracks[i] = back;
  }
  return { run, cumulativeAdvances, cumulativeBacktracks, furthestAdvance: furthest };
}

/** Number of Step_Events in the run's trace. */
export function stepCount(model: ReplayModel): number {
  return model.cumulativeAdvances.length;
}

/**
 * Running counts after the Step_Event at `cursor` (0-based trace index), O(1).
 * Clamped: `cursor < 0` (or an empty trace) gives zeros; `cursor >= stepCount`
 * gives the final counts.
 */
export function countsAt(model: ReplayModel, cursor: number): StepCounts {
  const n = stepCount(model);
  if (n === 0 || cursor < 0) return { advances: 0, backtracks: 0 };
  const i = Math.min(Math.floor(cursor), n - 1);
  return { advances: model.cumulativeAdvances[i], backtracks: model.cumulativeBacktracks[i] };
}

/** Final counts of the run (equal to `run.advanceCount` / `run.backtrackCount`). */
export function finalCounts(model: ReplayModel): StepCounts {
  return countsAt(model, stepCount(model) - 1);
}
