// Corridor rendering (Requirements 6.1-6.5) and ghost replay (Requirements 7.1-7.7).
// Builds DOM with createElement and textContent only.
//
// Layout: a CSS grid with one column per Room. Labelled spans sit in rows above the
// Rooms, one row per nesting depth (outermost on top). Below the Rooms, when a
// RunResult is given, each Room shows its forward (→) and backtrack (←) tallies,
// and a Ghost row holds the Ghost marker. The Input is drawn as a row of character
// cells under the corridor, followed by the replay panel (status, counters, final
// result, controls).
//
// Replay renders a fixed set of elements once per run and, on each frame, mutates
// only the classes/text for the current step. No DOM is created per Step_Event.

import { isParseError, parse } from "../core";
import type { ParseError, RunResult, StepEvent } from "../core";
import { layoutCorridor, tallyDirections } from "./corridorLayout";
import type { CorridorLayout } from "./corridorLayout";
import { ReplayController } from "./replayController";
import { createReplayControls } from "./replayControls";
import type { ReplayControls } from "./replayControls";
import { buildReplayModel, countsAt, finalCounts, stepCount } from "./replayModel";
import type { ReplayModel } from "./replayModel";

export interface RenderOptions {
  /**
   * When true, the view draws no replay controls and owns no controller; a caller
   * (the ComparisonView) drives it with `showStep`.
   */
  sharedControls?: boolean;
}

export interface CorridorView {
  /**
   * Redraws the corridor for `pattern` and `input`. With `run`, adds direction
   * tallies and a ghost replay of the run's trace, starting at Step_Event 1.
   * Disposes any previous replay controller.
   */
  render(pattern: string, input: string, run?: RunResult, options?: RenderOptions): void;
  /** Replays `run` on the pattern and input of the last `render` call. */
  showRun(run: RunResult): void;
  /**
   * Shows the step at `cursor`, clamped to this run's last step, so a finished
   * replay holds its final step. No-op when no run is shown.
   */
  showStep(cursor: number): void;
  /** Number of Step_Events in the shown run (0 when no run is shown). */
  readonly stepCount: number;
  /** The current replay controller, or `null` when no run is shown or controls are shared. */
  readonly controller: ReplayController | null;
  /** Stops playback and cancels any pending animation frame. */
  dispose(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function place(node: HTMLElement, row: number, colStart: number, colEnd: number): void {
  node.style.gridRow = String(row);
  node.style.gridColumn = `${colStart} / ${colEnd}`;
}

function renderParseError(pattern: string, error: ParseError): HTMLElement {
  const box = el("div", "corridor-error");
  box.setAttribute("role", "alert");
  box.append(el("p", "corridor-error-message", `Parse error: ${error.message} (at offset ${error.offset})`));

  const chars = el("div", "cells pattern-cells");
  // One extra cell when the error is at the end of the pattern (e.g. a missing `)`).
  const count = Math.max(pattern.length, error.offset + 1);
  for (let i = 0; i < count; i++) {
    const cell = el("span", "cell", i < pattern.length ? pattern[i] : "\u00a0");
    cell.dataset.patternIndex = String(i);
    if (i === error.offset) {
      cell.classList.add("error-at");
      cell.title = "error here";
    }
    chars.append(cell);
  }
  box.append(chars);
  return box;
}

interface DrawnCorridor {
  corridor: HTMLElement;
  /** Room elements by Room index. */
  roomEls: HTMLElement[];
  /** Ghost marker, present when a run was given and there is at least one Room. */
  ghost: HTMLElement | null;
}

function renderCorridor(layout: CorridorLayout, run?: RunResult): DrawnCorridor {
  const { rooms, spans } = layout;
  const corridor = el("div", "corridor");
  if (rooms.length === 0) {
    corridor.append(el("p", "corridor-empty", "(no rooms: the pattern has no atoms)"));
    return { corridor, roomEls: [], ghost: null };
  }

  const maxDepth = spans.reduce((m, s) => Math.max(m, s.depth), -1);
  const roomRow = maxDepth + 2;
  const grid = el("div", "corridor-grid");
  grid.style.gridTemplateColumns = `repeat(${rooms.length}, minmax(3rem, max-content))`;

  for (const s of spans) {
    const bar = el("div", "span-bar", s.label);
    bar.dataset.spanLabel = s.label;
    bar.dataset.depth = String(s.depth);
    bar.title = `${s.label} covering pattern ${s.span.start}..${s.span.end}`;
    if (s.lastRoom < s.firstRoom) {
      // Covers no Room: mark the insertion point at the next Room (or the last one).
      bar.classList.add("span-empty");
      const col = Math.min(s.firstRoom, rooms.length - 1) + 1;
      place(bar, s.depth + 1, col, col + 1);
    } else {
      place(bar, s.depth + 1, s.firstRoom + 1, s.lastRoom + 2);
    }
    grid.append(bar);
  }

  const tallies = run ? tallyDirections(layout, run.trace) : undefined;
  const roomEls: HTMLElement[] = [];
  for (const room of rooms) {
    const box = el("div", `room room-${room.kind}`, room.label);
    box.dataset.roomIndex = String(room.index);
    place(box, roomRow, room.index + 1, room.index + 2);
    grid.append(box);
    roomEls.push(box);

    if (tallies) {
      const t = tallies[room.index];
      const dirs = el("div", "room-dirs");
      dirs.dataset.roomIndex = String(room.index);
      const fwd = el("span", "dir dir-forward", `→ ${t.forward}`);
      fwd.dataset.forward = String(t.forward);
      fwd.title = `${t.forward} forward steps`;
      const back = el("span", "dir dir-back", `← ${t.back}`);
      back.dataset.back = String(t.back);
      back.title = `${t.back} backtracks`;
      dirs.append(fwd, back);
      place(dirs, roomRow + 1, room.index + 1, room.index + 2);
      grid.append(dirs);
    }
  }

  let ghost: HTMLElement | null = null;
  if (run) {
    // One Ghost element, moved between columns of its own row on each frame.
    ghost = el("div", "ghost");
    ghost.setAttribute("aria-label", "Ghost");
    ghost.dataset.ghost = "";
    place(ghost, roomRow + 2, 1, 2);
    grid.append(ghost);
  }
  corridor.append(grid);

  if (tallies) {
    const legend = el("p", "dir-legend");
    legend.append(
      el("span", "dir dir-forward", "→ forward step"),
      document.createTextNode("\u00a0\u00a0"),
      el("span", "dir dir-back", "← backtrack"),
    );
    corridor.append(legend);
  }
  return { corridor, roomEls, ghost };
}

interface DrawnInput {
  row: HTMLElement;
  /** Cells by input index; index `input.length` is the end-of-input marker, if drawn. */
  cells: HTMLElement[];
}

function renderInput(input: string, withEndMarker: boolean): DrawnInput {
  const row = el("div", "cells input-cells");
  row.setAttribute("aria-label", "Input");
  const cells: HTMLElement[] = [];
  if (input.length === 0) {
    row.append(el("span", "cells-empty", "(empty input)"));
  }
  for (let i = 0; i < input.length; i++) {
    const cell = el("span", "cell", input[i] === " " ? "\u00a0" : input[i]);
    cell.dataset.inputIndex = String(i);
    row.append(cell);
    cells.push(cell);
  }
  if (withEndMarker) {
    // A step can sit at inputPos === input.length; give it a cell to highlight.
    // Class `input-end` (not `cell`) so `.input-cells .cell` still lists only characters.
    const end = el("span", "input-end", "⊣");
    end.dataset.inputIndex = String(input.length);
    end.title = "end of input";
    row.append(end);
    cells.push(end);
  }
  return { row, cells };
}

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function describeStep(ev: StepEvent): string {
  return ev.kind === "advance" ? "→ forward" : "← backtrack";
}

/** Replay panel plus the per-frame update. Owns no DOM outside what it is given. */
function createReplay(
  model: ReplayModel,
  layout: CorridorLayout,
  input: string,
  drawn: DrawnCorridor,
  inputCells: HTMLElement[],
  ownControls: boolean,
): { panel: HTMLElement; controller: ReplayController | null; update: (cursor: number) => void; length: number } {
  const { run } = model;
  const n = stepCount(model);
  const final = finalCounts(model);

  const panel = el("div", "replay");
  const status = el("p", "replay-status");
  status.setAttribute("aria-live", "off");
  const stepEl = el("span", "replay-seq");
  const dirEl = el("span", "replay-dir");
  const whereEl = el("span", "replay-where");
  status.append(stepEl, document.createTextNode(" "), dirEl, document.createTextNode(" "), whereEl);

  const counters = el("p", "replay-counters");
  const advEl = el("span", "replay-advances");
  const backEl = el("span", "replay-backtracks");
  const finalEl = el("span", "replay-final");
  finalEl.dataset.finalAdvances = String(final.advances);
  finalEl.dataset.finalBacktracks = String(final.backtracks);
  finalEl.textContent = `final: → ${final.advances} advances, ← ${final.backtracks} backtracks`;
  counters.append(advEl, document.createTextNode(" · "), backEl, document.createTextNode(" · "), finalEl);

  const result = el("p", "replay-result");
  result.dataset.outcome = run.outcome.kind;
  result.hidden = true;

  // Final-result highlights, applied only while on the last step.
  const finalHighlights: { node: HTMLElement; cls: string }[] = [];
  const outcome = run.outcome;
  if (outcome.kind === "match") {
    result.dataset.matchStart = String(outcome.start);
    result.dataset.matchEnd = String(outcome.end);
    result.textContent =
      outcome.end > outcome.start
        ? `Result: match, input ${outcome.start}..${outcome.end} "${input.slice(outcome.start, outcome.end)}"`
        : `Result: empty match at input ${outcome.start}`;
    for (let i = outcome.start; i < outcome.end && i < input.length; i++) {
      finalHighlights.push({ node: inputCells[i], cls: "match-range" });
    }
  } else if (outcome.kind === "no-match") {
    const fa = model.furthestAdvance;
    if (fa) {
      const roomIndex = layout.roomIndexForSpan(fa.span);
      const room = layout.rooms[roomIndex];
      result.dataset.furthestRoom = String(roomIndex);
      result.dataset.furthestInputPos = String(fa.inputPos);
      result.textContent = `Result: no match. Furthest advance: room ${roomIndex}${
        room ? ` (${room.label})` : ""
      } at input ${fa.inputPos}`;
      if (drawn.roomEls[roomIndex]) finalHighlights.push({ node: drawn.roomEls[roomIndex], cls: "room-furthest" });
      if (inputCells[fa.inputPos]) finalHighlights.push({ node: inputCells[fa.inputPos], cls: "furthest-advance" });
    } else {
      result.textContent = "Result: no match (no advance was made)";
    }
  } else {
    result.textContent = "Result: unknown (step limit reached before the matcher finished)";
  }

  // Step_Limit message (Requirement 4.2). Shown from the start of the replay, not
  // only at the last step. On a limit-reached run the Trace length equals the limit.
  let limitMessage: HTMLElement | null = null;
  if (outcome.kind === "limit-reached") {
    limitMessage = el("p", "limit-message");
    limitMessage.setAttribute("role", "status");
    limitMessage.dataset.limitReached = "";
    limitMessage.dataset.stepLimit = String(n);
    limitMessage.dataset.advances = String(run.advanceCount);
    limitMessage.dataset.backtracks = String(run.backtrackCount);
    limitMessage.textContent =
      `Step limit reached (${formatCount(n)} steps): ` +
      `${formatCount(run.advanceCount)} forward steps, ` +
      `${formatCount(run.backtrackCount)} backtracks recorded. ` +
      "The result is unknown, not a no-match.";
  }

  if (limitMessage) panel.append(limitMessage);
  panel.append(status, counters, result);

  // Per-frame state: the elements currently marked, so each frame touches O(1) nodes.
  let curRoom: HTMLElement | null = null;
  let curCell: HTMLElement | null = null;
  let finalShown = false;

  const setFinal = (on: boolean): void => {
    if (on === finalShown) return;
    finalShown = on;
    result.hidden = !on;
    for (const h of finalHighlights) h.node.classList.toggle(h.cls, on);
  };

  const update = (cursor: number): void => {
    if (n === 0) {
      stepEl.textContent = "No steps";
      stepEl.dataset.seq = "0";
      dirEl.textContent = "";
      whereEl.textContent = "";
      advEl.textContent = "→ 0 advances";
      advEl.dataset.advances = "0";
      backEl.textContent = "← 0 backtracks";
      backEl.dataset.backtracks = "0";
      setFinal(true);
      return;
    }
    const ev = run.trace[cursor];
    const roomIndex = layout.roomIndexForSpan(ev.span);
    const kind = ev.kind;

    stepEl.textContent = `Step ${ev.seq} / ${n}`;
    stepEl.dataset.seq = String(ev.seq);
    dirEl.textContent = describeStep(ev);
    dirEl.className = `replay-dir dir ${kind === "advance" ? "dir-forward" : "dir-back"}`;
    dirEl.dataset.kind = kind;
    const room = layout.rooms[roomIndex];
    whereEl.textContent = `room ${roomIndex}${room ? ` (${room.label})` : ""}, input ${ev.inputPos}`;

    const counts = countsAt(model, cursor);
    advEl.textContent = `→ ${counts.advances} advances`;
    advEl.dataset.advances = String(counts.advances);
    backEl.textContent = `← ${counts.backtracks} backtracks`;
    backEl.dataset.backtracks = String(counts.backtracks);

    const ghost = drawn.ghost;
    if (ghost && roomIndex >= 0) {
      ghost.style.gridColumn = `${roomIndex + 1} / ${roomIndex + 2}`;
      ghost.dataset.roomIndex = String(roomIndex);
      ghost.dataset.kind = kind;
      ghost.dataset.seq = String(ev.seq);
      ghost.className = `ghost ${kind === "advance" ? "ghost-advance" : "ghost-backtrack"}`;
      ghost.textContent = kind === "advance" ? "👻 →" : "👻 ←";
      ghost.title = `Step ${ev.seq}: ${describeStep(ev)}`;
    }

    const nextRoom = drawn.roomEls[roomIndex] ?? null;
    if (curRoom !== nextRoom) {
      if (curRoom) {
        curRoom.classList.remove("room-current", "room-current-backtrack");
        delete curRoom.dataset.ghostKind;
      }
      nextRoom?.classList.add("room-current");
      curRoom = nextRoom;
    }
    if (curRoom) {
      curRoom.dataset.ghostKind = kind;
      curRoom.classList.toggle("room-current-backtrack", kind === "backtrack");
    }

    const nextCell = inputCells[ev.inputPos] ?? null;
    if (curCell !== nextCell) {
      if (curCell) {
        curCell.classList.remove("input-current", "input-current-backtrack");
      }
      curCell = nextCell;
    }
    if (curCell) {
      curCell.classList.add("input-current");
      curCell.classList.toggle("input-current-backtrack", kind === "backtrack");
    }

    setFinal(cursor >= n - 1);
  };

  let controller: ReplayController | null = null;
  if (ownControls) {
    let controls: ReplayControls | null = null;
    const ctrl = new ReplayController({
      length: n,
      speed: 10,
      onFrame: update,
      onPlayStateChange: (playing) => {
        controls?.sync(playing);
        panel.dataset.playing = String(playing);
      },
    });
    controls = createReplayControls(ctrl, n);
    panel.append(controls.element);
    panel.dataset.playing = "false";
    controller = ctrl;
  }
  update(0); // Ghost at the Room of Step_Event 1 (Requirement 7.1).
  return { panel, controller, update, length: n };
}

export function createCorridorView(container: HTMLElement): CorridorView {
  const root = el("div", "corridor-view");
  container.append(root);

  let controller: ReplayController | null = null;
  let replay: { update: (cursor: number) => void; length: number } | null = null;
  let last: { pattern: string; input: string } = { pattern: "", input: "" };

  const dispose = (): void => {
    controller?.dispose();
    controller = null;
  };

  const render = (pattern: string, input: string, run?: RunResult, options: RenderOptions = {}): void => {
    dispose();
    replay = null;
    last = { pattern, input };
    const ast = parse(pattern);
    if (isParseError(ast)) {
      root.replaceChildren(renderParseError(pattern, ast));
      return;
    }
    const layout = layoutCorridor(ast, pattern);
    const drawn = renderCorridor(layout, run);
    const inputDrawn = renderInput(input, run !== undefined);
    if (!run) {
      root.replaceChildren(drawn.corridor, inputDrawn.row);
      return;
    }
    const built = createReplay(
      buildReplayModel(run),
      layout,
      input,
      drawn,
      inputDrawn.cells,
      !options.sharedControls,
    );
    controller = built.controller;
    replay = { update: built.update, length: built.length };
    root.replaceChildren(drawn.corridor, inputDrawn.row, built.panel);
  };

  return {
    render,
    showRun(run: RunResult): void {
      render(last.pattern, last.input, run);
    },
    showStep(cursor: number): void {
      if (!replay || replay.length === 0) return;
      replay.update(Math.min(replay.length - 1, Math.max(0, Math.floor(cursor))));
    },
    get stepCount() {
      return replay?.length ?? 0;
    },
    get controller() {
      return controller;
    },
    dispose,
  };
}
