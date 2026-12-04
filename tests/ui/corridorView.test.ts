// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { isParseError, match, parse } from "../../src/core";
import type { Ast, RunResult } from "../../src/core";
import {
  DANGEROUS_PATTERN,
  DEMO_INPUT,
  REWRITTEN_PATTERN,
  SANITY_FIXTURE,
} from "../../src/core/fixtures";
import { layoutCorridor } from "../../src/ui/corridorLayout";
import { createCorridorView } from "../../src/ui/corridorView";
import type { CorridorView } from "../../src/ui/corridorView";

function ast(pattern: string): Ast {
  const a = parse(pattern);
  if (isParseError(a)) throw new Error(`parse failed: ${a.message}`);
  return a;
}

/** Atom count straight from the AST, independent of the layout model. */
function countAtoms(node: Ast): number {
  switch (node.kind) {
    case "literal":
    case "dot":
    case "class":
    case "anchor":
      return 1;
    case "group":
    case "quant":
      return countAtoms(node.body);
    case "alt":
      return node.branches.reduce((n, b) => n + countAtoms(b), 0);
    case "concat":
      return node.parts.reduce((n, p) => n + countAtoms(p), 0);
  }
}

let container: HTMLElement;
let view: CorridorView;

beforeEach(() => {
  document.body.replaceChildren();
  container = document.createElement("div");
  document.body.append(container);
  view = createCorridorView(container);
});

const texts = (selector: string) =>
  [...container.querySelectorAll<HTMLElement>(selector)].map((n) => n.textContent);

// Validates: Requirements 6.1, 6.2, 6.3, 6.4
describe("corridor view drawing", () => {
  const cases: { pattern: string; input: string; rooms: string[]; spans: string[] }[] = [
    { pattern: DANGEROUS_PATTERN, input: DEMO_INPUT, rooms: ["a", "$"], spans: ["+", "group", "+"] },
    { pattern: REWRITTEN_PATTERN, input: DEMO_INPUT, rooms: ["a", "$"], spans: ["+"] },
    {
      pattern: SANITY_FIXTURE.pattern,
      input: SANITY_FIXTURE.input,
      rooms: ["^", "h", "a", "e", "l", "l", "o", "$"],
      spans: ["group", "or"],
    },
    { pattern: "\\.x.*y?", input: ".xyz", rooms: ["\\.", "x", ".", "y"], spans: ["*", "?"] },
  ];

  for (const c of cases) {
    describe(JSON.stringify(c.pattern), () => {
      it("draws one room per atom, labelled with source text, left to right", () => {
        view.render(c.pattern, c.input);
        const rooms = [...container.querySelectorAll<HTMLElement>(".room")];
        expect(rooms.length).toBe(countAtoms(ast(c.pattern)));
        expect(rooms.map((r) => r.textContent)).toEqual(c.rooms);
        expect(rooms.map((r) => r.dataset.roomIndex)).toEqual(c.rooms.map((_, i) => String(i)));
        // Grid columns increase left to right.
        expect(rooms.map((r) => r.style.gridColumn.replace(/\s/g, ""))).toEqual(
          c.rooms.map((_, i) => `${i + 1}/${i + 2}`),
        );
      });

      it("draws labelled spans above the rooms", () => {
        view.render(c.pattern, c.input);
        expect(texts(".span-bar")).toEqual(c.spans);
        const roomRow = Number(container.querySelector<HTMLElement>(".room")!.style.gridRow);
        for (const bar of container.querySelectorAll<HTMLElement>(".span-bar")) {
          expect(Number(bar.style.gridRow)).toBeLessThan(roomRow);
        }
      });

      it("draws the input as a row of character cells below the corridor", () => {
        view.render(c.pattern, c.input);
        const cells = [...container.querySelectorAll<HTMLElement>(".input-cells .cell")];
        expect(cells.map((n) => n.textContent)).toEqual([...c.input]);
        expect(cells.map((n) => n.dataset.inputIndex)).toEqual([...c.input].map((_, i) => String(i)));
        const corridor = container.querySelector(".corridor")!;
        const inputRow = container.querySelector(".input-cells")!;
        expect(corridor.compareDocumentPosition(inputRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });

      it("shows → / ← tallies that sum to the run's counts", () => {
        const run = match(ast(c.pattern), c.input);
        view.render(c.pattern, c.input, run);
        const sum = (sel: string, key: string) =>
          [...container.querySelectorAll<HTMLElement>(sel)].reduce(
            (s, n) => s + Number(n.dataset[key]),
            0,
          );
        expect(container.querySelectorAll(".room-dirs").length).toBe(c.rooms.length);
        expect(sum(".room-dirs .dir-forward", "forward")).toBe(run.advanceCount);
        expect(sum(".room-dirs .dir-back", "back")).toBe(run.backtrackCount);
      });
    });
  }

  it("omits tallies when no run is passed", () => {
    view.render(DANGEROUS_PATTERN, DEMO_INPUT);
    expect(container.querySelectorAll(".room-dirs").length).toBe(0);
  });

  it("shows a placeholder for empty input", () => {
    view.render(REWRITTEN_PATTERN, "");
    expect(container.querySelectorAll(".input-cells .cell").length).toBe(0);
    expect(container.querySelector(".input-cells .cells-empty")).not.toBeNull();
  });

  it("redraws on each render call instead of appending", () => {
    view.render(SANITY_FIXTURE.pattern, SANITY_FIXTURE.input);
    view.render(REWRITTEN_PATTERN, "aa");
    expect(container.querySelectorAll(".corridor-view").length).toBe(1);
    expect(texts(".room")).toEqual(["a", "$"]);
    expect(texts(".input-cells .cell")).toEqual(["a", "a"]);
  });
});

// Validates: Requirement 6.5
describe("corridor view parse errors", () => {
  for (const pattern of ["a(b", "ab)", "a+*"]) {
    it(`shows the message and highlights the offset for ${JSON.stringify(pattern)}`, () => {
      const err = parse(pattern);
      if (!isParseError(err)) throw new Error("expected a parse error");
      view.render(pattern, "abc");

      expect(container.querySelector(".corridor")).toBeNull();
      expect(container.querySelector(".input-cells")).toBeNull();
      const alert = container.querySelector('[role="alert"]')!;
      expect(alert.textContent).toContain(err.message);

      const highlighted = [...container.querySelectorAll<HTMLElement>(".pattern-cells .error-at")];
      expect(highlighted.length).toBe(1);
      expect(highlighted[0].dataset.patternIndex).toBe(String(err.offset));
      expect(highlighted[0].textContent).toBe(pattern[err.offset]);
    });
  }

  it("reports an unclosed group in a(b at the '(' offset", () => {
    view.render("a(b", "");
    expect(container.querySelector(".corridor-error-message")!.textContent).toContain(
      "Unclosed group",
    );
    expect(container.querySelector<HTMLElement>(".error-at")!.dataset.patternIndex).toBe("1");
  });
});

// ---------------------------------------------------------------------------
// Ghost replay and the Step_Limit message
// ---------------------------------------------------------------------------

const q = <T extends HTMLElement = HTMLElement>(selector: string): T => {
  const node = container.querySelector<T>(selector);
  if (!node) throw new Error(`missing ${selector}`);
  return node;
};
const clickAction = (action: string) => q<HTMLButtonElement>(`button[data-action="${action}"]`).click();

/** Expected Room for a step, from the layout model used by the corridor. */
const layouts = new Map<string, ReturnType<typeof layoutCorridor>>();
function expectedRoom(pattern: string, span: { start: number; end: number }): number {
  let layout = layouts.get(pattern);
  if (!layout) layouts.set(pattern, (layout = layoutCorridor(ast(pattern), pattern)));
  return layout.roomIndexForSpan(span);
}

/** Running counts after trace index `cursor`, counted straight from the trace. */
function countsThrough(run: RunResult, cursor: number) {
  let advances = 0;
  let backtracks = 0;
  for (let i = 0; i <= cursor; i++) {
    if (run.trace[i].kind === "advance") advances++;
    else backtracks++;
  }
  return { advances, backtracks };
}

/** Checks every per-step marker against trace index `cursor`. */
function expectStep(pattern: string, input: string, run: RunResult, cursor: number) {
  const ev = run.trace[cursor];
  const room = expectedRoom(pattern, ev.span);
  const back = ev.kind === "backtrack";

  // Ghost position and style (Requirement 7.4, 7.5).
  const ghost = q("[data-ghost]");
  expect(ghost.dataset.roomIndex).toBe(String(room));
  expect(ghost.dataset.seq).toBe(String(ev.seq));
  expect(ghost.dataset.kind).toBe(ev.kind);
  expect(ghost.style.gridColumn.replace(/\s/g, "")).toBe(`${room + 1}/${room + 2}`);
  expect(ghost.classList.contains("ghost-backtrack")).toBe(back);
  expect(ghost.classList.contains("ghost-advance")).toBe(!back);
  expect(ghost.textContent).toContain(back ? "←" : "→");

  // Exactly one current Room and one current Input cell.
  const rooms = [...container.querySelectorAll<HTMLElement>(".room.room-current")];
  expect(rooms.map((r) => r.dataset.roomIndex)).toEqual([String(room)]);
  expect(rooms[0].classList.contains("room-current-backtrack")).toBe(back);
  const cells = [...container.querySelectorAll<HTMLElement>(".input-current")];
  expect(cells.map((c) => c.dataset.inputIndex)).toEqual([String(ev.inputPos)]);
  expect(cells[0].classList.contains("input-current-backtrack")).toBe(back);
  if (ev.inputPos === input.length) expect(cells[0].classList.contains("input-end")).toBe(true);
  else expect(cells[0].textContent).toBe(input[ev.inputPos] === " " ? "\u00a0" : input[ev.inputPos]);

  // Status line and running counters (Requirement 7.6).
  expect(q(".replay-seq").dataset.seq).toBe(String(ev.seq));
  expect(q(".replay-dir").dataset.kind).toBe(ev.kind);
  expect(q(".replay-dir").textContent).toContain(back ? "backtrack" : "forward");
  const c = countsThrough(run, cursor);
  expect(q(".replay-advances").dataset.advances).toBe(String(c.advances));
  expect(q(".replay-backtracks").dataset.backtracks).toBe(String(c.backtracks));
  expect(q(".replay-final").dataset.finalAdvances).toBe(String(run.advanceCount));
  expect(q(".replay-final").dataset.finalBacktracks).toBe(String(run.backtrackCount));
}

function goToLast(run: RunResult) {
  const ctrl = view.controller!;
  ctrl.seek(run.trace.length - 1);
  expect(ctrl.cursor).toBe(Math.max(0, run.trace.length - 1));
}

// Validates: Requirements 7.4, 7.5, 7.6
describe("corridor view ghost replay", () => {
  const cases = [
    { name: "sanity fixture", pattern: SANITY_FIXTURE.pattern, input: SANITY_FIXTURE.input },
    // Short input so the exhaustive walk stays fast; still backtracks.
    { name: "dangerous pattern", pattern: DANGEROUS_PATTERN, input: "aaa!" },
  ];

  for (const c of cases) {
    it(`tracks every step via the step buttons (${c.name})`, () => {
      const run = match(ast(c.pattern), c.input);
      expect(run.trace.length).toBeGreaterThan(1);
      view.render(c.pattern, c.input, run);

      // Starts at Step_Event 1.
      expect(view.controller!.cursor).toBe(0);
      expectStep(c.pattern, c.input, run, 0);

      for (let i = 1; i < run.trace.length; i++) {
        clickAction("step-forward");
        expect(view.controller!.cursor).toBe(i);
        expectStep(c.pattern, c.input, run, i);
      }
      // Stepping past the end clamps.
      clickAction("step-forward");
      expect(view.controller!.cursor).toBe(run.trace.length - 1);

      clickAction("step-back");
      expectStep(c.pattern, c.input, run, run.trace.length - 2);

      clickAction("reset");
      expect(view.controller!.cursor).toBe(0);
      expectStep(c.pattern, c.input, run, 0);
    });
  }

  it("uses backtrack styling on the dangerous pattern's backtrack steps", () => {
    const run = match(ast(DANGEROUS_PATTERN), DEMO_INPUT);
    const firstBack = run.trace.findIndex((e) => e.kind === "backtrack");
    expect(firstBack).toBeGreaterThan(0);
    view.render(DANGEROUS_PATTERN, DEMO_INPUT, run);
    for (let i = 0; i < firstBack; i++) view.controller!.stepForward();
    expect(q("[data-ghost]").classList.contains("ghost-backtrack")).toBe(true);
    expect(q("[data-ghost]").textContent).toContain("←");
    expect(container.querySelector(".room-current-backtrack")).not.toBeNull();
    expect(container.querySelector(".input-current-backtrack")).not.toBeNull();
  });

  it("offers the four speeds", () => {
    const run = match(ast(SANITY_FIXTURE.pattern), SANITY_FIXTURE.input);
    view.render(SANITY_FIXTURE.pattern, SANITY_FIXTURE.input, run);
    const select = q<HTMLSelectElement>("select.replay-speed");
    expect([...select.options].map((o) => o.value)).toEqual(["1", "10", "100", "1000"]);
    select.value = "1000";
    select.dispatchEvent(new Event("change"));
    expect(view.controller!.speed).toBe(1000);
  });

  it("showRun replays on the last rendered pattern and input", () => {
    view.render(SANITY_FIXTURE.pattern, SANITY_FIXTURE.input);
    expect(view.controller).toBeNull();
    const run = match(ast(SANITY_FIXTURE.pattern), SANITY_FIXTURE.input);
    view.showRun(run);
    expect(view.controller).not.toBeNull();
    expectStep(SANITY_FIXTURE.pattern, SANITY_FIXTURE.input, run, 0);
  });
});

// Validates: Requirement 7.7
describe("corridor view final result", () => {
  it("shows the matched input range for the sanity fixture at the last step only", () => {
    const { pattern, input, expected } = SANITY_FIXTURE;
    const run = match(ast(pattern), input);
    expect(run.outcome).toEqual(expected);
    view.render(pattern, input, run);

    const result = q(".replay-result");
    expect(result.hidden).toBe(true);
    expect(container.querySelectorAll(".match-range").length).toBe(0);

    goToLast(run);
    expect(result.hidden).toBe(false);
    expect(result.dataset.outcome).toBe("match");
    expect(result.dataset.matchStart).toBe("0");
    expect(result.dataset.matchEnd).toBe("5");
    expect(result.textContent).toContain("hello");
    const range = [...container.querySelectorAll<HTMLElement>(".match-range")];
    expect(range.map((n) => n.dataset.inputIndex)).toEqual(["0", "1", "2", "3", "4"]);

    // Leaving the last step hides the result again.
    clickAction("step-back");
    expect(result.hidden).toBe(true);
    expect(container.querySelectorAll(".match-range").length).toBe(0);
  });

  it("shows the furthest advance's room and input for a no-match", () => {
    const run = match(ast(DANGEROUS_PATTERN), DEMO_INPUT);
    expect(run.outcome.kind).toBe("no-match");
    // Furthest advance straight from the trace: largest inputPos, earliest on ties.
    let best = run.trace.find((e) => e.kind === "advance")!;
    for (const e of run.trace) if (e.kind === "advance" && e.inputPos > best.inputPos) best = e;
    const room = expectedRoom(DANGEROUS_PATTERN, best.span);

    view.render(DANGEROUS_PATTERN, DEMO_INPUT, run);
    goToLast(run);
    const result = q(".replay-result");
    expect(result.hidden).toBe(false);
    expect(result.dataset.outcome).toBe("no-match");
    expect(result.dataset.furthestRoom).toBe(String(room));
    expect(result.dataset.furthestInputPos).toBe(String(best.inputPos));
    expect(result.textContent).toContain("no match");
    expect(
      [...container.querySelectorAll<HTMLElement>(".room-furthest")].map((n) => n.dataset.roomIndex),
    ).toEqual([String(room)]);
    expect(
      [...container.querySelectorAll<HTMLElement>(".furthest-advance")].map((n) => n.dataset.inputIndex),
    ).toEqual([String(best.inputPos)]);
    expect(container.querySelector(".limit-message")).toBeNull();
  });
});

// Validates: Requirement 4.2
describe("corridor view step-limit message", () => {
  it("reports the limit with both counters, distinct from a no-match", () => {
    const stepLimit = 500;
    const run = match(ast(DANGEROUS_PATTERN), DEMO_INPUT, { stepLimit });
    expect(run.outcome.kind).toBe("limit-reached");
    expect(run.trace.length).toBe(stepLimit);
    view.render(DANGEROUS_PATTERN, DEMO_INPUT, run);

    // Visible from the start of the replay.
    const msg = q(".limit-message");
    expect(msg.dataset.limitReached).toBe("");
    expect(msg.dataset.stepLimit).toBe(String(stepLimit));
    expect(msg.dataset.advances).toBe(String(run.advanceCount));
    expect(msg.dataset.backtracks).toBe(String(run.backtrackCount));
    expect(run.advanceCount + run.backtrackCount).toBe(stepLimit);
    expect(msg.textContent).toContain(String(run.advanceCount));
    expect(msg.textContent).toContain(String(run.backtrackCount));
    expect(msg.textContent).toMatch(/step limit reached/i);

    goToLast(run);
    const result = q(".replay-result");
    expect(result.dataset.outcome).toBe("limit-reached");
    expect(result.dataset.furthestRoom).toBeUndefined();
    expect(result.textContent).not.toContain("no match");
    expect(container.querySelectorAll(".room-furthest, .furthest-advance").length).toBe(0);
  });
});
