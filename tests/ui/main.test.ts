// @vitest-environment happy-dom
// Single-pattern mode in the app shell. Requirements 6.6, 7.1.
import { afterEach, describe, expect, it } from "vitest";
import { DANGEROUS_PATTERN, SANITY_FIXTURE } from "../../src/core/fixtures";
import { createSinglePatternSection } from "../../src/ui/main";
import type { SinglePatternSection } from "../../src/ui/main";

let current: SinglePatternSection | null = null;

function mount(pattern?: string, input?: string): SinglePatternSection {
  current = createSinglePatternSection(pattern, input);
  document.body.append(current.section);
  return current;
}

function type(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function roomLabels(s: SinglePatternSection): string[] {
  return [...s.section.querySelectorAll<HTMLElement>(".room")].map((r) => r.textContent ?? "");
}

afterEach(() => {
  current?.view.dispose();
  current?.section.remove();
  current = null;
});

describe("single-pattern section", () => {
  it("starts from the sanity fixture with a static corridor", () => {
    const s = mount();
    expect(s.patternField.value).toBe(SANITY_FIXTURE.pattern);
    expect(s.inputField.value).toBe(SANITY_FIXTURE.input);
    expect(roomLabels(s).length).toBeGreaterThan(0);
    expect(s.section.querySelector(".ghost")).toBeNull();
    expect(s.view.controller).toBeNull();
  });

  it("redraws the corridor and input cells on edit", () => {
    const s = mount();
    type(s.patternField, "ab");
    expect(roomLabels(s)).toEqual(["a", "b"]);
    type(s.inputField, "xyz");
    const cells = [...s.section.querySelectorAll(".input-cells .cell")].map((c) => c.textContent);
    expect(cells).toEqual(["x", "y", "z"]);
  });

  it("shows a parse error on edit and on run", () => {
    const s = mount();
    type(s.patternField, "(ab");
    expect(s.section.querySelector(".corridor-error")).not.toBeNull();
    s.runButton.click();
    expect(s.section.querySelector(".corridor-error")).not.toBeNull();
    expect(s.view.controller).toBeNull();
  });

  it("runs the matcher, places the ghost at step 1, and starts playing", () => {
    const s = mount();
    s.runButton.click();
    expect(s.view.controller).not.toBeNull();
    expect(s.view.controller!.isPlaying).toBe(true);
    const ghost = s.section.querySelector<HTMLElement>(".ghost");
    expect(ghost?.dataset.seq).toBe("1");
  });

  it("shows the limit message when the step limit is reached", () => {
    const s = mount(DANGEROUS_PATTERN, `${"a".repeat(30)}!`);
    s.runButton.click();
    expect(s.section.querySelector("[data-limit-reached]")).not.toBeNull();
  });
});
