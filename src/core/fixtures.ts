// Shared demo fixtures. Tests and the page import these; do not repeat the literals.
// Pure TypeScript: no DOM imports.

import type { MatchResult } from "./types";

/** Nested quantifier that backtracks heavily on a non-matching input. */
export const DANGEROUS_PATTERN = "(a+)+$";

/** Equivalent rewrite without the nested quantifier. */
export const REWRITTEN_PATTERN = "a+$";

/** Demo input: a run of `a` followed by a character that forces failure. */
export const DEMO_INPUT = "aaaaaaaa!";

export interface SanityFixture {
  pattern: string;
  input: string;
  expected: MatchResult;
}

/** Simple pattern whose result is checked against native RegExp. */
export const SANITY_FIXTURE: SanityFixture = {
  pattern: "^h(a|e)llo$",
  input: "hello",
  expected: { kind: "match", start: 0, end: 5 },
};

/** Default cap on Total_Steps (advances + backtracks) per run. */
export const STEP_LIMIT = 100_000;

/** A built-in Pattern and Input pair loadable with one click (Requirement 7.8). */
export interface Preset {
  label: string;
  pattern: string;
  input: string;
}

/** Failing preset: the email shape almost fits, then `.com` meets `.org`. */
export const FAILING_PRESET: Preset = {
  label: "Failing match",
  pattern: "^[a-z]+@[a-z]+\\.com$",
  input: "bob@mail.org",
};

/** Presets in display order: the passing SANITY_FIXTURE, then FAILING_PRESET. */
export const PRESETS: readonly Preset[] = [
  { label: "Passing match", pattern: SANITY_FIXTURE.pattern, input: SANITY_FIXTURE.input },
  FAILING_PRESET,
];
