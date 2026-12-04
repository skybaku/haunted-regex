// Demo page: the main demo first (the one-click Rewrite_Comparison of the dangerous
// pattern and its rewrite on the shared Demo_Input, one control set for both
// corridors), then a single-pattern section (Pattern and Input fields, a Run
// control, one corridor with ghost replay). UI imports core; core never imports UI.

import {
  DANGEROUS_PATTERN,
  DEMO_INPUT,
  REWRITTEN_PATTERN,
  SANITY_FIXTURE,
  isParseError,
  match,
  parse,
} from "../core";
import { createComparisonView } from "./comparisonView";
import type { ComparisonView } from "./comparisonView";
import { createCorridorView } from "./corridorView";
import { createPresetButtons } from "./presets";
import type { CorridorView } from "./corridorView";

export interface SinglePatternSection {
  section: HTMLElement;
  patternField: HTMLInputElement;
  inputField: HTMLInputElement;
  runButton: HTMLButtonElement;
  view: CorridorView;
  /** Fills both fields and starts a run, as a Preset button does. */
  load(pattern: string, input: string): void;
}

function field(id: string, name: string, label: string, value: string): { wrap: HTMLElement; input: HTMLInputElement } {
  const wrap = document.createElement("label");
  wrap.className = "field";
  wrap.htmlFor = id;
  wrap.textContent = `${label} `;
  const input = document.createElement("input");
  input.type = "text";
  input.id = id;
  input.name = name;
  input.dataset.field = name;
  input.value = value;
  input.autocomplete = "off";
  input.spellcheck = false;
  wrap.append(input);
  return { wrap, input };
}

/**
 * Single-pattern mode (Requirements 6.6, 7.1). Editing either field redraws the
 * static corridor (parse errors are shown by the CorridorView). Run, or Enter in a
 * field, matches the current Pattern and Input and starts the ghost replay.
 */
export function createSinglePatternSection(
  initialPattern: string = SANITY_FIXTURE.pattern,
  initialInput: string = SANITY_FIXTURE.input,
): SinglePatternSection {
  const section = document.createElement("section");
  section.className = "run single";
  section.id = "single-pattern";
  const h2 = document.createElement("h2");
  h2.textContent = "Try a pattern";

  const form = document.createElement("form");
  form.className = "single-form";
  const pattern = field("pattern-field", "pattern", "Pattern", initialPattern);
  const input = field("input-field", "input", "Input", initialInput);
  const runButton = document.createElement("button");
  runButton.type = "submit";
  runButton.id = "run-button";
  runButton.dataset.action = "run";
  runButton.textContent = "Run";
  form.append(pattern.wrap, input.wrap, runButton);
  section.append(h2, form);

  const view = createCorridorView(section);

  const redraw = (): void => {
    view.render(pattern.input.value, input.input.value);
  };

  const run = (): void => {
    const p = pattern.input.value;
    const s = input.input.value;
    const ast = parse(p);
    if (isParseError(ast)) {
      view.render(p, s); // The view shows the Parse_Error.
      return;
    }
    // match() stops at STEP_LIMIT; the view then shows the limit message.
    view.render(p, s, match(ast, s));
    view.controller?.play();
  };

  const load = (p: string, s: string): void => {
    pattern.input.value = p;
    input.input.value = s;
    run();
  };
  // Preset buttons sit between the form and the corridor (Requirement 7.8).
  form.after(createPresetButtons((preset) => load(preset.pattern, preset.input)));

  pattern.input.addEventListener("input", redraw);
  input.input.addEventListener("input", redraw);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run();
  });

  redraw();
  return { section, patternField: pattern.input, inputField: input.input, runButton, view, load };
}

export interface ComparisonSection {
  section: HTMLElement;
  loadButton: HTMLButtonElement;
  view: ComparisonView;
}

/** Loads the Rewrite_Comparison from the shared fixtures (Requirements 5.1, 5.2). */
export function loadRewriteComparison(view: ComparisonView): void {
  view.show(
    { title: "Dangerous pattern", pattern: DANGEROUS_PATTERN },
    { title: "Rewritten pattern", pattern: REWRITTEN_PATTERN },
    DEMO_INPUT,
  );
}

/**
 * The main demo. One click on the load button runs both patterns on the Demo_Input
 * and shows them side by side, back at step 1. `autoLoad` also loads it at once.
 */
export function createComparisonSection(autoLoad = true): ComparisonSection {
  const section = document.createElement("section");
  section.className = "comparison";
  section.id = "comparison";
  const h2 = document.createElement("h2");
  h2.textContent = "Two haunted hallways, one input";
  const lede = document.createElement("p");
  lede.className = "comparison-lede";
  lede.textContent =
    "Both ghosts reach the same verdict. One takes the straight hallway; the other keeps turning back.";
  const loadButton = document.createElement("button");
  loadButton.type = "button";
  loadButton.id = "load-comparison";
  loadButton.dataset.action = "load-comparison";
  loadButton.textContent = "Load the rewrite comparison";
  loadButton.className = "load-comparison";
  section.append(h2, lede, loadButton);

  const view = createComparisonView(section);
  loadButton.addEventListener("click", () => loadRewriteComparison(view));
  if (autoLoad) loadRewriteComparison(view);
  return { section, loadButton, view };
}

function render(root: HTMLElement): void {
  const comparison = createComparisonSection();
  const single = createSinglePatternSection();
  root.append(comparison.section, single.section);
}

const app = typeof document !== "undefined" ? document.getElementById("app") : null;
if (app) render(app);
