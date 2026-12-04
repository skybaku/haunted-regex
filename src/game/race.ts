// Race game state for the 3D mode. Pure TypeScript: no DOM, no WebGL.
//
// Both ghosts replay the real Matcher traces of the fixed Rewrite_Comparison: the
// Dangerous_Pattern in the left hallway and the Rewritten_Pattern in the right one,
// both on the shared Demo_Input. One shared cursor drives both, as in the 2D
// Comparison_View; each lane clamps it to its own trace, so the shorter trace
// finishes first and then holds its final step while the other continues.

import { DANGEROUS_PATTERN, DEMO_INPUT, REWRITTEN_PATTERN, isParseError, match, parse } from "../core";
import type { Ast, Outcome, RunResult, StepKind } from "../core";
import { buildReplayModel, countsAt } from "../ui/replayModel";
import type { ReplayModel } from "../ui/replayModel";

export type Side = "left" | "right";
export const SIDES: readonly Side[] = ["left", "right"];

export interface RaceLane {
  side: Side;
  title: string;
  pattern: string;
  run: RunResult;
  model: ReplayModel;
  /** Number of Step_Events in the trace. */
  length: number;
}

export interface LaneStatus {
  /** 0-based index of the shown Step_Event (clamped to this lane's trace). */
  index: number;
  /** 1-based Step_Event number shown (0 for an empty trace). */
  step: number;
  length: number;
  finished: boolean;
  kind: StepKind | null;
  inputPos: number;
  advances: number;
  backtracks: number;
}

export interface RaceData {
  input: string;
  lanes: Record<Side, RaceLane>;
  /** Length of the longer trace: the shared cursor runs from 0 to length - 1. */
  length: number;
  /** The lane whose trace is shorter, or "tie". */
  firstFinisher: Side | "tie";
  outcomesAgree: boolean;
}

export function sameOutcome(a: Outcome, b: Outcome): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "match" && b.kind === "match") return a.start === b.start && a.end === b.end;
  return true;
}

function lane(side: Side, title: string, pattern: string, input: string): RaceLane {
  const ast = parse(pattern);
  if (isParseError(ast)) throw new Error(`demo pattern failed to parse: ${ast.message}`);
  const run = match(ast, input);
  return { side, title, pattern, run, model: buildReplayModel(run), length: run.trace.length };
}

/** Runs both demo patterns once with the existing Matcher and Step_Limit. */
export function createRaceData(input: string = DEMO_INPUT): RaceData {
  const left = lane("left", "Left ghost", DANGEROUS_PATTERN, input);
  const right = lane("right", "Right ghost", REWRITTEN_PATTERN, input);
  return {
    input,
    lanes: { left, right },
    length: Math.max(left.length, right.length),
    firstFinisher: left.length === right.length ? "tie" : left.length < right.length ? "left" : "right",
    outcomesAgree: sameOutcome(left.run.outcome, right.run.outcome),
  };
}

export function laneStatus(l: RaceLane, cursor: number): LaneStatus {
  const n = l.length;
  if (n === 0) {
    return { index: 0, step: 0, length: 0, finished: true, kind: null, inputPos: 0, advances: 0, backtracks: 0 };
  }
  const index = Math.min(n - 1, Math.max(0, Math.floor(cursor)));
  const ev = l.run.trace[index];
  const counts = countsAt(l.model, index);
  return {
    index,
    step: ev.seq,
    length: n,
    finished: index >= n - 1,
    kind: ev.kind,
    inputPos: ev.inputPos,
    advances: counts.advances,
    backtracks: counts.backtracks,
  };
}

export type Phase = "predict" | "racing" | "done";

export type RaceEvent =
  | { type: "lane-finished"; side: Side }
  | { type: "first-finish"; side: Side | "tie"; correct: boolean }
  | { type: "race-done" };

/**
 * The game loop as a small state machine: predict -> (pull lever) -> racing -> done
 * -> (replay) -> predict. It holds no timers; a ReplayController feeds it cursors.
 */
export class RaceGame {
  phase: Phase = "predict";
  guess: Side | null = null;
  cursor = 0;
  firstFinished: Side | "tie" | null = null;
  private finished = new Set<Side>();

  /** When false, the lever works without a prediction (the rescue rounds). */
  readonly needsGuess: boolean;

  constructor(
    readonly data: RaceData,
    options: { needsGuess?: boolean } = {},
  ) {
    this.needsGuess = options.needsGuess ?? true;
  }

  /** Choose the ghost expected to finish first. Only while predicting. */
  predict(side: Side): boolean {
    if (this.phase !== "predict") return false;
    this.guess = side;
    return true;
  }

  canPull(): boolean {
    return this.phase === "predict" && (!this.needsGuess || this.guess !== null);
  }

  /** Pull the lever: both ghosts start from Step_Event 1. */
  pull(): boolean {
    if (!this.canPull()) return false;
    this.phase = "racing";
    this.cursor = 0;
    this.finished.clear();
    this.firstFinished = null;
    return true;
  }

  /** Move the shared cursor; returns what happened. Ignored unless racing. */
  advanceTo(cursor: number): RaceEvent[] {
    if (this.phase !== "racing") return [];
    this.cursor = Math.min(this.data.length - 1, Math.max(0, Math.floor(cursor)));
    const events: RaceEvent[] = [];
    const now: Side[] = [];
    for (const side of SIDES) {
      if (!this.finished.has(side) && laneStatus(this.data.lanes[side], this.cursor).finished) {
        this.finished.add(side);
        now.push(side);
        events.push({ type: "lane-finished", side });
      }
    }
    if (this.firstFinished === null && now.length > 0) {
      this.firstFinished = now.length > 1 ? "tie" : now[0];
      events.push({ type: "first-finish", side: this.firstFinished, correct: this.guessCorrect() === true });
    }
    if (this.finished.size === SIDES.length) {
      this.phase = "done";
      events.push({ type: "race-done" });
    }
    return events;
  }

  /** Whether the guess matched the first finisher; null before anyone finishes. */
  guessCorrect(): boolean | null {
    if (this.firstFinished === null || this.guess === null) return null;
    return this.firstFinished === "tie" || this.firstFinished === this.guess;
  }

  status(side: Side): LaneStatus {
    return laneStatus(this.data.lanes[side], this.phase === "predict" ? 0 : this.cursor);
  }

  /** Back to the prediction step, ready for another race without reloading. */
  replay(): void {
    this.phase = "predict";
    this.guess = null;
    this.cursor = 0;
    this.firstFinished = null;
    this.finished.clear();
  }
}

// ---- Journeys: what a ghost did, read from its real trace -----------------------

/** One retreat: the ghost stood at `peakPos`, then walked back to `lowPos`. */
export interface Turn {
  /** Trace index of the last step before the ghost moved back. */
  peakIndex: number;
  peakPos: number;
  /** Trace index where this retreat bottomed out. */
  lowIndex: number;
  lowPos: number;
}

/** Every place in the trace where the input position goes down (the ghost turns back). */
export function findTurns(run: RunResult): Turn[] {
  const pos = run.trace.map((e) => e.inputPos);
  const turns: Turn[] = [];
  let i = 1;
  while (i < pos.length) {
    if (pos[i] < pos[i - 1]) {
      let j = i;
      while (j + 1 < pos.length && pos[j + 1] <= pos[j]) j++;
      turns.push({ peakIndex: i - 1, peakPos: pos[i - 1], lowIndex: j, lowPos: pos[j] });
      i = j + 1;
    } else {
      i++;
    }
  }
  return turns;
}

function consumingSpans(ast: Ast, out: Set<string> = new Set()): Set<string> {
  switch (ast.kind) {
    case "literal":
    case "dot":
    case "class":
      out.add(`${ast.span.start}:${ast.span.end}`);
      break;
    case "group":
    case "quant":
      consumingSpans(ast.body, out);
      break;
    case "concat":
      ast.parts.forEach((p) => consumingSpans(p, out));
      break;
    case "alt":
      ast.branches.forEach((b) => consumingSpans(b, out));
      break;
    case "anchor":
      break;
  }
  return out;
}

export interface Journey {
  /** Matched all the way to the end of the input: the ghost walks out through the door. */
  reachedDoor: boolean;
  /** The rescue objective: reached the door and never turned back. */
  escaped: boolean;
  turns: Turn[];
  /** First retreat of two or more tiles, else the first retreat, else null. */
  firstBigTurn: Turn | null;
  /** For a no-match: the first input index no character test ever got past. */
  blockedAt: number | null;
  steps: number;
  backtracks: number;
  outcome: Outcome;
}

export function journey(lane: RaceLane, input: string): Journey {
  const { run } = lane;
  const turns = findTurns(run);
  const reachedDoor = run.outcome.kind === "match" && run.outcome.end === input.length;
  let blockedAt: number | null = null;
  if (run.outcome.kind !== "match") {
    const ast = parse(lane.pattern);
    const spans = isParseError(ast) ? new Set<string>() : consumingSpans(ast);
    let furthest = -1;
    for (const ev of run.trace) {
      if (ev.kind === "advance" && spans.has(`${ev.span.start}:${ev.span.end}`)) furthest = Math.max(furthest, ev.inputPos);
    }
    blockedAt = Math.min(input.length, furthest + 1);
  }
  return {
    reachedDoor,
    escaped: reachedDoor && turns.length === 0,
    turns,
    firstBigTurn: turns.find((t) => t.peakPos - t.lowPos >= 2) ?? turns[0] ?? null,
    blockedAt,
    steps: run.trace.length,
    backtracks: run.backtrackCount,
    outcome: run.outcome,
  };
}

/** Number of turn-backs that have started by trace index `index`. */
export function turnsBy(turns: readonly Turn[], index: number): number {
  let n = 0;
  for (const t of turns) if (t.peakIndex + 1 <= index) n++;
  return n;
}

// ---- The Last Door: opening race, then a rescue by swapping the last tile -------

/** The lane the rescue objective is about. */
export const RESCUE_SIDE: Side = "left";
/** Replacement tiles offered for the last input character, in display order. */
export const LAST_TILES: readonly string[] = ["b", "a"];

export type Stage = "opening" | "rescue";

export class Encounter {
  stage: Stage = "opening";
  /** The tile swapped into the last input position, once chosen in the rescue. */
  tile: string | null = null;
  game: RaceGame;
  /** Tiles tried so far in the rescue, with whether the ghost escaped. */
  readonly tried = new Map<string, boolean>();
  private readonly cache = new Map<string, RaceData>();

  constructor(
    readonly baseInput: string = DEMO_INPUT,
    readonly tiles: readonly string[] = LAST_TILES,
  ) {
    this.game = new RaceGame(this.dataFor(baseInput));
  }

  /** Race data for an input, computed once with the existing Matcher. */
  dataFor(input: string): RaceData {
    let d = this.cache.get(input);
    if (!d) {
      d = createRaceData(input);
      this.cache.set(input, d);
    }
    return d;
  }

  inputWith(tile: string): string {
    return this.baseInput.slice(0, -1) + tile;
  }

  get input(): string {
    return this.game.data.input;
  }

  /** Index of the swapped character, when a tile has been chosen. */
  get changedIndex(): number | null {
    return this.stage === "rescue" && this.tile !== null ? this.baseInput.length - 1 : null;
  }

  journey(side: Side): Journey {
    return journey(this.game.data.lanes[side], this.input);
  }

  /** After the opening race: set up the rescue with the original input. */
  beginRescue(): boolean {
    if (this.stage !== "opening" || this.game.phase !== "done") return false;
    this.stage = "rescue";
    this.tile = null;
    this.game = new RaceGame(this.dataFor(this.baseInput), { needsGuess: false });
    return true;
  }

  /** Swap a tile in (rescue, before pulling the lever). */
  chooseTile(tile: string): boolean {
    if (this.stage !== "rescue" || this.game.phase !== "predict" || !this.tiles.includes(tile)) return false;
    this.tile = tile;
    this.game = new RaceGame(this.dataFor(this.inputWith(tile)), { needsGuess: false });
    return true;
  }

  canPull(): boolean {
    return this.game.canPull() && (this.stage === "opening" || this.tile !== null);
  }

  pull(): boolean {
    return this.canPull() && this.game.pull();
  }

  /** The tile not chosen most recently (the "try the other character" choice). */
  otherTile(): string | null {
    if (this.tile === null) return null;
    return this.tiles.find((t) => t !== this.tile) ?? null;
  }

  /** Records the result of a finished rescue round. */
  settle(): Journey | null {
    if (this.stage !== "rescue" || this.game.phase !== "done" || this.tile === null) return null;
    const j = this.journey(RESCUE_SIDE);
    this.tried.set(this.tile, j.escaped);
    return j;
  }

  /** From a finished rescue round: swap to another tile and get ready to pull again. */
  retry(tile: string): boolean {
    if (this.stage !== "rescue" || this.game.phase !== "done") return false;
    this.game = new RaceGame(this.dataFor(this.baseInput), { needsGuess: false });
    return this.chooseTile(tile);
  }

  /** Back to the opening race, as on a fresh visit. */
  restart(): void {
    this.stage = "opening";
    this.tile = null;
    this.tried.clear();
    this.game = new RaceGame(this.dataFor(this.baseInput));
  }
}
