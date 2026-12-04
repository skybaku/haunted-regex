// @vitest-environment happy-dom
// Component tests for the Comparison_View and the one-click Rewrite_Comparison.
// Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 5.6

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DANGEROUS_PATTERN, DEMO_INPUT, REWRITTEN_PATTERN, isParseError, match, parse } from "../../src/core";
import type { RunResult } from "../../src/core";
import { createComparisonSection } from "../../src/ui/main";
import type { ComparisonSection } from "../../src/ui/main";

function runOf(pattern: string): RunResult {
  const ast = parse(pattern);
  if (isParseError(ast)) throw new Error(ast.message);
  return match(ast, DEMO_INPUT);
}

const dangerous = runOf(DANGEROUS_PATTERN);
const rewritten = runOf(REWRITTEN_PATTERN);

let cmp: ComparisonSection;

beforeEach(() => {
  document.body.replaceChildren();
  cmp = createComparisonSection(false);
  document.body.append(cmp.section);
});

afterEach(() => {
  cmp.view.dispose();
});

const side = (which: "left" | "right"): HTMLElement =>
  cmp.section.querySelector<HTMLElement>(`.comparison-side[data-side="${which}"]`)!;
const ghostSeq = (which: "left" | "right"): number =>
  Number(side(which).querySelector<HTMLElement>(".ghost")!.dataset.seq);
const resultOf = (which: "left" | "right"): HTMLElement =>
  side(which).querySelector<HTMLElement>(".replay-result")!;
const click = (action: string): void =>
  cmp.section.querySelector<HTMLButtonElement>(`.comparison-controls [data-action="${action}"]`)!.click();

describe("rewrite comparison", () => {
  it("shows nothing until the one-click load", () => {
    expect(cmp.section.querySelectorAll(".comparison-side").length).toBe(0);
    cmp.loadButton.click();
    expect(cmp.section.querySelectorAll(".comparison-side").length).toBe(2);
    expect(cmp.section.querySelector<HTMLElement>(".comparison-input code")!.dataset.input).toBe(DEMO_INPUT);
  });

  it("runs both patterns on the Demo_Input and shows both results and counter pairs", () => {
    cmp.loadButton.click();
    const expectSide = (which: "left" | "right", pattern: string, run: RunResult) => {
      const s = side(which);
      expect(s.querySelector("dd")!.textContent).toBe(pattern);
      expect(s.querySelector<HTMLElement>("dd[data-outcome]")!.dataset.outcome).toBe(run.outcome.kind);
      expect(Number(s.querySelector<HTMLElement>("dd[data-advances]")!.dataset.advances)).toBe(run.advanceCount);
      expect(Number(s.querySelector<HTMLElement>("dd[data-backtracks]")!.dataset.backtracks)).toBe(
        run.backtrackCount,
      );
    };
    expectSide("left", DANGEROUS_PATTERN, dangerous);
    expectSide("right", REWRITTEN_PATTERN, rewritten);
    expect(dangerous.outcome.kind).toBe("no-match");
    expect(rewritten.outcome.kind).toBe("no-match");

    const verdict = cmp.section.querySelector<HTMLElement>(".comparison-verdict")!;
    expect(verdict.dataset.sameResult).toBe("true");
    expect(verdict.dataset.fewerBacktracks).toBe("true");
  });

  it("has one shared control set; each side has none of its own", () => {
    cmp.loadButton.click();
    expect(cmp.section.querySelectorAll(".replay-controls").length).toBe(1);
    expect(side("left").querySelector(".replay-controls")).toBeNull();
    expect(side("right").querySelector(".replay-controls")).toBeNull();
    expect(cmp.view.controller!.traceLength).toBe(Math.max(dangerous.trace.length, rewritten.trace.length));
  });

  it("the shared controls move both cursors together", () => {
    cmp.loadButton.click();
    expect([ghostSeq("left"), ghostSeq("right")]).toEqual([1, 1]);
    click("step-forward");
    click("step-forward");
    expect([ghostSeq("left"), ghostSeq("right")]).toEqual([3, 3]);
    click("step-back");
    expect([ghostSeq("left"), ghostSeq("right")]).toEqual([2, 2]);
    click("reset");
    expect([ghostSeq("left"), ghostSeq("right")]).toEqual([1, 1]);
  });

  it("the shorter replay holds its final step and result while the other continues", () => {
    cmp.loadButton.click();
    const shortLast = rewritten.trace.length - 1;
    expect(shortLast).toBeLessThan(dangerous.trace.length - 1);

    cmp.view.controller!.seek(shortLast + 10);
    expect(ghostSeq("right")).toBe(rewritten.trace.length);
    expect(resultOf("right").hidden).toBe(false);
    expect(ghostSeq("left")).toBe(shortLast + 11);
    expect(resultOf("left").hidden).toBe(true);

    click("step-forward");
    expect(ghostSeq("right")).toBe(rewritten.trace.length);
    expect(ghostSeq("left")).toBe(shortLast + 12);

    cmp.view.controller!.seek(dangerous.trace.length - 1);
    expect(ghostSeq("left")).toBe(dangerous.trace.length);
    expect(resultOf("left").hidden).toBe(false);
    expect(resultOf("left").dataset.outcome).toBe("no-match");
  });

  it("loading again resets both replays to step 1", () => {
    cmp.loadButton.click();
    cmp.view.controller!.seek(50);
    cmp.loadButton.click();
    expect([ghostSeq("left"), ghostSeq("right")]).toEqual([1, 1]);
    expect(cmp.section.querySelectorAll(".comparison-side").length).toBe(2);
  });

  it("Play comparison toggles the shared replay and restarts from the end", () => {
    cmp.loadButton.click();
    const play = cmp.section.querySelector<HTMLButtonElement>("#play-comparison")!;
    const ctrl = cmp.view.controller!;
    expect(play.textContent).toContain("Play comparison");
    play.click();
    expect(ctrl.isPlaying).toBe(true);
    expect(play.getAttribute("aria-pressed")).toBe("true");
    play.click();
    expect(ctrl.isPlaying).toBe(false);
    ctrl.seek(ctrl.traceLength - 1);
    play.click();
    expect(ctrl.isPlaying).toBe(true);
    expect([ghostSeq("left"), ghostSeq("right")]).toEqual([1, 1]);
    ctrl.pause();
  });

  it("lane badges say forward, backtracking, or finished in text, not colour alone", () => {
    cmp.loadButton.click();
    const badge = (w: "left" | "right") => side(w).querySelector<HTMLElement>(".lane-state")!;
    expect(badge("left").textContent).toMatch(/^→ Moving forward/);
    const ctrl = cmp.view.controller!;
    const back = dangerous.trace.findIndex((ev, i) => ev.kind === "backtrack" && i >= rewritten.trace.length);
    ctrl.seek(back);
    expect(side("left").dataset.state).toBe("backtracking");
    expect(badge("left").textContent).toMatch(/^← Backtracking · step /);
    expect(side("right").dataset.state).toBe("finished");
    expect(badge("right").textContent).toBe(
      `✓ Finished · step ${rewritten.trace.length} / ${rewritten.trace.length}`,
    );
  });

  it("the scoreboard shows both backtrack totals", () => {
    cmp.loadButton.click();
    const nums = [...cmp.section.querySelectorAll(".race-tally-number")].map((n) => n.textContent);
    expect(nums).toEqual([
      `← ${dangerous.backtrackCount.toLocaleString("en-US")}`,
      `← ${rewritten.backtrackCount.toLocaleString("en-US")}`,
    ]);
  });
});
