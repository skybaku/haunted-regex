// Preset buttons (Requirement 7.8). Maps PRESETS from the shared fixtures to
// labelled buttons; clicking one hands its Pattern and Input to `onPick`.

import { PRESETS } from "../core";
import type { Preset } from "../core";

export function createPresetButtons(
  onPick: (preset: Preset) => void,
  presets: readonly Preset[] = PRESETS,
): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "presets";
  const label = document.createElement("span");
  label.className = "presets-label";
  label.textContent = "Presets: ";
  bar.append(label);
  presets.forEach((preset, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "preset-btn";
    b.dataset.action = "preset";
    b.dataset.presetIndex = String(i);
    b.textContent = preset.label;
    b.title = `${preset.pattern} on ${JSON.stringify(preset.input)}`;
    b.addEventListener("click", () => onPick(preset));
    bar.append(b);
  });
  return bar;
}
