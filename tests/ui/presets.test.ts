// @vitest-environment happy-dom
// Preset buttons. Validates: Requirement 7.8

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PRESETS } from "../../src/core";
import { createSinglePatternSection } from "../../src/ui/main";
import type { SinglePatternSection } from "../../src/ui/main";

function nativeOutcome(pattern: string, input: string) {
  const m = new RegExp(pattern).exec(input);
  return m ? { kind: "match", start: m.index, end: m.index + m[0].length } : { kind: "no-match" };
}

let single: SinglePatternSection;

beforeEach(() => {
  document.body.replaceChildren();
  // Start from empty fields so a click visibly loads the Preset.
  single = createSinglePatternSection("", "");
  document.body.append(single.section);
});

afterEach(() => single.view.dispose());

describe("Preset buttons", () => {
  it("offers one button per Preset, in order", () => {
    const labels = [...single.section.querySelectorAll(".preset-btn")].map((b) => b.textContent);
    expect(labels).toEqual(PRESETS.map((p) => p.label));
  });

  it.each(PRESETS.map((p, i) => [p.label, p, i] as const))(
    "%s loads its Pattern and Input and shows the expected final result",
    (_label, preset, i) => {
      single.section.querySelector<HTMLButtonElement>(`.preset-btn[data-preset-index="${i}"]`)!.click();
      expect(single.patternField.value).toBe(preset.pattern);
      expect(single.inputField.value).toBe(preset.input);

      const ctrl = single.view.controller!;
      expect(ctrl.isPlaying).toBe(true);
      ctrl.seek(ctrl.traceLength - 1);

      const result = single.section.querySelector<HTMLElement>(".replay-result")!;
      expect(result.hidden).toBe(false);
      const expected = nativeOutcome(preset.pattern, preset.input);
      expect(result.dataset.outcome).toBe(expected.kind);
      if (expected.kind === "match") {
        expect(Number(result.dataset.matchStart)).toBe(expected.start);
        expect(Number(result.dataset.matchEnd)).toBe(expected.end);
      }
    },
  );

  it("the passing preset matches and the failing one does not", () => {
    expect(nativeOutcome(PRESETS[0].pattern, PRESETS[0].input).kind).toBe("match");
    expect(nativeOutcome(PRESETS[1].pattern, PRESETS[1].input).kind).toBe("no-match");
  });
});
