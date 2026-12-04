// Comparison_View (Requirements 5.3-5.6), drawn as a race through two haunted
// hallways: a scoreboard (same result, both backtrack totals, a Play comparison
// button), then two lanes, each with a state badge (→ forward, ← backtracking,
// ✓ finished), a progress bar, its corridor, and its detailed stats below.
// Two CorridorViews side by side for one
// shared Input, each with its Match_Result, Advance_Counter and Backtrack_Counter,
// driven by one ReplayController and one control set. The shared cursor runs to the
// longer trace; each view clamps it to its own trace, so a finished side holds its
// final step and result while the other replay continues.

import { isParseError, match, parse } from "../core";
import type { Outcome, RunResult } from "../core";
import { createCorridorView } from "./corridorView";
import type { CorridorView } from "./corridorView";
import { ReplayController } from "./replayController";
import { createReplayControls } from "./replayControls";
import type { ReplayControls } from "./replayControls";

export interface ComparisonSide {
  title: string;
  pattern: string;
}

export interface ComparisonSideResult {
  title: string;
  pattern: string;
  /** `null` when the pattern did not parse. */
  run: RunResult | null;
}

export interface ComparisonView {
  /** Runs both patterns on `input` and shows them side by side at step 1. */
  show(left: ComparisonSide, right: ComparisonSide, input: string): void;
  /** The shared controller, or `null` before `show`. */
  readonly controller: ReplayController | null;
  readonly results: readonly ComparisonSideResult[];
  dispose(): void;
}

export function describeOutcome(outcome: Outcome): string {
  switch (outcome.kind) {
    case "match":
      return `match ${outcome.start}..${outcome.end}`;
    case "no-match":
      return "no-match";
    case "limit-reached":
      return "limit-reached";
  }
}

function sameOutcome(a: Outcome, b: Outcome): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "match" && b.kind === "match") return a.start === b.start && a.end === b.end;
  return true;
}

function row(dl: HTMLDListElement, label: string, value: string, data?: Record<string, string>): HTMLElement {
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = value;
  if (data) Object.assign(dd.dataset, data);
  dl.append(dt, dd);
  return dd;
}

interface Lane {
  section: HTMLElement;
  badge: HTMLElement;
  bar: HTMLElement;
  view: CorridorView;
}

export function createComparisonView(container: HTMLElement): ComparisonView {
  const root = document.createElement("div");
  root.className = "comparison-view";
  container.append(root);

  let controller: ReplayController | null = null;
  let views: CorridorView[] = [];
  let results: ComparisonSideResult[] = [];

  const dispose = (): void => {
    controller?.dispose();
    controller = null;
    for (const v of views) v.dispose();
    views = [];
  };

  const show = (left: ComparisonSide, right: ComparisonSide, input: string): void => {
    dispose();
    root.replaceChildren();

    const inputLine = document.createElement("p");
    inputLine.className = "comparison-input";
    inputLine.textContent = "Shared input: ";
    const code = document.createElement("code");
    code.textContent = input;
    code.dataset.input = input;
    inputLine.append(code);

    const columns = document.createElement("div");
    columns.className = "columns race-lanes";

    results = [];
    const lanes: Lane[] = [];
    const sides: [ComparisonSide, string][] = [
      [left, "left"],
      [right, "right"],
    ];
    for (const [side, which] of sides) {
      const section = document.createElement("section");
      section.className = "run comparison-side lane";
      section.dataset.side = which;

      // Lane header: name, pattern, and a text + arrow state badge.
      const header = document.createElement("header");
      header.className = "lane-header";
      const h3 = document.createElement("h3");
      h3.textContent = side.title;
      const pat = document.createElement("code");
      pat.className = "lane-pattern";
      pat.textContent = side.pattern;
      const badge = document.createElement("p");
      badge.className = "lane-state";
      badge.setAttribute("aria-live", "polite");
      header.append(h3, pat, badge);
      const progress = document.createElement("div");
      progress.className = "lane-progress";
      progress.setAttribute("aria-hidden", "true");
      const bar = document.createElement("div");
      bar.className = "lane-progress-bar";
      progress.append(bar);
      section.append(header, progress);

      // The corridor comes first; the detailed stats sit below it.
      const view = createCorridorView(section);
      views.push(view);
      const dl = document.createElement("dl");
      dl.className = "lane-stats";
      section.append(dl);
      row(dl, "Pattern", side.pattern);

      const ast = parse(side.pattern);
      if (isParseError(ast)) {
        row(dl, "Parse error", `${ast.message} (at offset ${ast.offset})`);
        view.render(side.pattern, input);
        results.push({ title: side.title, pattern: side.pattern, run: null });
      } else {
        const run = match(ast, input);
        row(dl, "Outcome", describeOutcome(run.outcome), { outcome: run.outcome.kind });
        row(dl, "Forward steps", run.advanceCount.toLocaleString("en-US"), {
          advances: String(run.advanceCount),
        });
        row(dl, "Backtracks", run.backtrackCount.toLocaleString("en-US"), {
          backtracks: String(run.backtrackCount),
        });
        view.render(side.pattern, input, run, { sharedControls: true });
        results.push({ title: side.title, pattern: side.pattern, run });
      }
      lanes.push({ section, badge, bar, view });
      columns.append(section);
    }

    // Scoreboard: same result, the two backtrack totals, and the main Play button.
    const scoreboard = document.createElement("div");
    scoreboard.className = "race-scoreboard";
    const verdict = document.createElement("p");
    verdict.className = "comparison-verdict";
    const [l, r] = results.map((x) => x.run);
    const tally = document.createElement("div");
    tally.className = "race-tally";
    if (l && r) {
      const same = sameOutcome(l.outcome, r.outcome);
      verdict.dataset.sameResult = String(same);
      verdict.dataset.fewerBacktracks = String(r.backtrackCount < l.backtrackCount);
      verdict.textContent =
        `Same result: ${same ? "yes" : "no"} (${describeOutcome(l.outcome)} / ${describeOutcome(r.outcome)}). ` +
        `Backtracks: ${l.backtrackCount.toLocaleString("en-US")} → ${r.backtrackCount.toLocaleString("en-US")}.`;
      for (const [label, run, which] of [
        [left.title, l, "left"],
        [right.title, r, "right"],
      ] as const) {
        const cell = document.createElement("div");
        cell.className = "race-tally-item";
        cell.dataset.side = which;
        const num = document.createElement("span");
        num.className = "race-tally-number";
        num.textContent = `← ${run.backtrackCount.toLocaleString("en-US")}`;
        const cap = document.createElement("span");
        cap.className = "race-tally-label";
        cap.textContent = `backtracks · ${label}`;
        cell.append(num, cap);
        tally.append(cell);
      }
    } else {
      verdict.textContent = "Cannot compare: a pattern did not parse.";
    }

    const playButton = document.createElement("button");
    playButton.type = "button";
    playButton.className = "play-comparison";
    playButton.id = "play-comparison";
    playButton.dataset.action = "play-comparison";

    const length = Math.max(0, ...views.map((v) => v.stepCount));
    let controls: ReplayControls | null = null;

    const updateLanes = (cursor: number): void => {
      for (const lane of lanes) {
        const n = lane.view.stepCount;
        const at = n === 0 ? 0 : Math.min(cursor, n - 1);
        const finished = n === 0 || at >= n - 1;
        const kind = lane.section.querySelector<HTMLElement>(".ghost")?.dataset.kind;
        const state = finished ? "finished" : kind === "backtrack" ? "backtracking" : "forward";
        lane.section.dataset.state = state;
        const stepText = `step ${(n === 0 ? 0 : at + 1).toLocaleString("en-US")} / ${n.toLocaleString("en-US")}`;
        lane.badge.dataset.state = state;
        lane.badge.textContent =
          state === "finished"
            ? `✓ Finished · ${stepText}`
            : state === "backtracking"
              ? `← Backtracking · ${stepText}`
              : `→ Moving forward · ${stepText}`;
        lane.bar.style.width = `${n === 0 ? 100 : ((at + 1) / n) * 100}%`;
      }
    };

    const ctrl = new ReplayController({
      length,
      speed: 10,
      onFrame: (cursor) => {
        for (const v of views) v.showStep(cursor);
        updateLanes(cursor);
      },
      onPlayStateChange: (playing) => {
        controls?.sync(playing);
        root.dataset.playing = String(playing);
        playButton.textContent = playing ? "⏸ Pause comparison" : "▶ Play comparison";
        playButton.setAttribute("aria-pressed", String(playing));
      },
    });
    controls = createReplayControls(ctrl, length);
    controls.element.classList.add("comparison-controls");
    root.dataset.playing = "false";
    controller = ctrl;

    playButton.textContent = "▶ Play comparison";
    playButton.setAttribute("aria-pressed", "false");
    playButton.disabled = length === 0;
    playButton.addEventListener("click", () => {
      if (ctrl.isPlaying) {
        ctrl.pause();
        return;
      }
      // Replaying from the end starts the race over.
      if (length > 0 && ctrl.cursor >= length - 1) ctrl.reset();
      ctrl.play();
    });

    scoreboard.append(verdict, tally, playButton);
    updateLanes(0);
    root.append(scoreboard, inputLine, columns, controls.element);
  };

  return {
    show,
    get controller() {
      return controller;
    },
    get results() {
      return results;
    },
    dispose,
  };
}
