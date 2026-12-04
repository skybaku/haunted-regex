# Implementation Plan: Haunted Regex Core (day-1 feasibility slice)

## Overview

The plan reaches Milestone 1 first. Milestone 1 is the day-1 feasibility gate and can be run on its own: it covers the project scaffold, the core types, a parser and instrumented matcher that handle the milestone fixtures, one shared fixtures module, the demo and sanity tests, and a plain-text side-by-side page. After Milestone 1, the plan builds corridor drawing, ghost replay, the full Comparison_View, and the step-limit message. It then covers the full Subset parser, the full Reference_Examples suite, Presets, and the static build.

Implementation language is TypeScript (Vite + vanilla TS, Vitest), as set in the design. Tests are example-based over fixed fixtures and the fixed Reference_Examples list. There is no random generation, no growth-ratio target, and no timing target.

## Tasks

- [x] 1. Milestone 1: feasibility gate (parse, instrumented match, demo test, plain-text side-by-side page)
  - [x] 1.1 Scaffold the project with Vite, vanilla TypeScript, and Vitest
    - Create `package.json` with dev dependencies `vite`, `typescript`, `vitest`, `happy-dom`, and these exact scripts:
      - `"dev": "vite"`
      - `"build": "tsc --noEmit && vite build"`
      - `"preview": "vite preview"`
      - `"test": "vitest"` (so `npm test -- --run` runs once and exits)
    - Create `tsconfig.json` (strict mode, ES2022 target, `moduleResolution: "bundler"`), `vite.config.ts` with a `test` block (default environment `node`, include `tests/**/*.test.ts`), and `.gitignore` (`node_modules`, `dist`)
    - Create empty directories `src/core`, `src/ui`, `tests`
    - _Requirements: 8.1, 8.2_

  - [x] 1.2 Define core types in `src/core/types.ts`
    - `SourceSpan`, the `Ast` union (`literal`, `dot`, `anchor`, `class`, `group`, `concat`, `alt`, `quant`), `ClassItem`, `ParseError` (`kind: "parse-error"`, `message`, `offset`)
    - `StepKind`, `StepEvent` (`seq`, `kind`, `span`, `inputPos`)
    - `MatchResult` (`match` with `start`/`end`, or `no-match`) and `Outcome` = `MatchResult | { kind: "limit-reached" }`, a separate third variant
    - `RunResult` (`outcome`, `trace`, `advanceCount`, `backtrackCount`) and a `isParseError` type guard
    - No DOM types or imports
    - _Requirements: 1.3, 3.5, 3.6, 4.1_

  - [x] 1.3 Create the shared demo fixtures module `src/core/fixtures.ts`
    - Export `DANGEROUS_PATTERN = "(a+)+$"`, `REWRITTEN_PATTERN = "a+$"`, `DEMO_INPUT = "aaaaaaaa!"`
    - Export `SANITY_FIXTURE = { pattern: "^h(a|e)llo$", input: "hello", expected: { kind: "match", start: 0, end: 5 } }`
    - Export `STEP_LIMIT = 100_000`
    - No DOM imports. Tests and the page import these constants from this module and do not repeat the literals.
    - _Requirements: 4.1, 5.7, 7.8_

  - [x] 1.4 Implement the milestone parser in `src/core/parser.ts`
    - Recursive-descent `parse(pattern): Ast | ParseError` following the design grammar for literals, `^`, `$`, Groups `(...)`, alternation `|`, and greedy `*`, `+`, `?`
    - Precedence: alternation below concatenation, concatenation below quantifiers
    - Record a `SourceSpan` on every node
    - Return a `ParseError` with offset for an unclosed Group, an unmatched `)`, and a quantifier with nothing to repeat. Full Subset coverage and the remaining error cases come in task 8.
    - _Requirements: 1.1, 1.3, 1.4, 1.6_

  - [x] 1.5 Implement the instrumented backtracking matcher in `src/core/matcher.ts` and export the public API from `src/core/index.ts`
    - `match(ast, input, opts?: { stepLimit?: number }): RunResult`, with `stepLimit` defaulting to `STEP_LIMIT`
    - Try start positions `0..input.length` in increasing order. Use greedy, leftmost-branch-first backtracking with an explicit continuation. Handle `literal`, `anchor`, `group`, `concat`, `alt`, and `quant` nodes.
    - Record an Advance when an Atom succeeds or when a Group, branch, or quantifier iteration is entered. Record a Backtrack when resuming an earlier choice point, and when moving the start position (with `inputPos` set to the new start).
    - Assign `seq` from 1 upward by 1, and keep `advanceCount` and `backtrackCount` as running totals
    - Treat an empty quantifier iteration as failed (empty-check rule). `^` matches only at index 0, `$` only at `input.length`.
    - When Total_Steps reaches the limit, stop and return `limit-reached` with the trace so far and both counters
    - `src/core/index.ts` re-exports `parse`, `match`, the types, and the fixtures
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1_

  - [x] 1.6 Write the Milestone 1 demo test `tests/demo.test.ts`
    - Import `DANGEROUS_PATTERN`, `REWRITTEN_PATTERN`, `DEMO_INPUT`, `STEP_LIMIT` from `src/core/fixtures.ts`
    - Assert that both runs have outcome `no-match` (not `limit-reached`), that both have `advanceCount + backtrackCount < STEP_LIMIT`, and that the rewrite's `backtrackCount` is lower than the dangerous pattern's
    - Log the measured counts. If the dangerous run gets close to the limit, shorten `DEMO_INPUT` in the fixtures module.
    - _Requirements: 5.7, 5.8_

  - [x] 1.7 Write the Milestone 1 sanity test `tests/sanity.test.ts`
    - Import `SANITY_FIXTURE` from `src/core/fixtures.ts`
    - Assert that the outcome is `match` with `start === 0` and `end === 5`
    - Assert that it equals native `new RegExp(pattern).exec(input)` (no flags): same index and `index + match[0].length`
    - _Requirements: 2.7_

  - [x] 1.8 Build the minimal side-by-side page: `index.html` and `src/ui/main.ts`
    - `index.html` at the project root (Vite default entry) loads `src/ui/main.ts`
    - `main.ts` imports the shared fixtures and runs `parse` and `match` on `DANGEROUS_PATTERN` and `REWRITTEN_PATTERN` against `DEMO_INPUT`, plus `SANITY_FIXTURE`
    - Render two columns side by side, plus a sanity row. For each run, show the pattern, the input, the outcome (`match start..end`, `no-match`, or `limit-reached`), the forward-step count, and the backtrack count as plain text measured at runtime. No corridor and no animation.
    - _Requirements: 5.2, 5.3, 5.4, 8.1_

- [x] 2. Checkpoint: Milestone 1 verification
  - Run `npm install`, then `npm test -- --run` (or `npx vitest run`). `tests/demo.test.ts` and `tests/sanity.test.ts` must pass.
  - The user runs `npm run dev` manually in their own terminal (it is a long-running dev server) and opens the printed local URL to see the plain-text side-by-side counts
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Draw the Pattern as a straight corridor
  - [x] 3.1 Implement the corridor layout model in `src/ui/corridorLayout.ts`
    - Pure function `layoutCorridor(ast, pattern)` that returns Rooms (one per Atom, ordered by `span.start`, labelled with `pattern.slice(span.start, span.end)`) and labelled spans (`group`, `or`, `*`, `+`, `?`) with the range of Room indices each one covers and a nesting depth
    - Include a `roomIndexForSpan(span)` lookup that the ghost replay uses later
    - _Requirements: 6.1, 6.2, 6.3_

  - [x] 3.2 Implement corridor rendering in `src/ui/corridorView.ts`
    - Render the Rooms left to right, the labelled spans above them stacked by depth, and the Input as a row of character cells below
    - On a `ParseError`, show the message and highlight the Pattern character at the error offset instead of the corridor
    - Expose a `render(pattern, input)` method so callers can redraw
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

  - [x]* 3.3 Write component tests for corridor drawing in `tests/ui/corridorView.test.ts`
    - Use `// @vitest-environment happy-dom`. For a few parsed patterns, assert the Room count equals the Atom count, the Room labels and order, the span labels, the Input cell row, and the parse-error message and highlight.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 4. Replay the Trace with a ghost
  - [x] 4.1 Implement `buildReplayModel(run)` in `src/ui/replayModel.ts`
    - Precompute `cumulativeAdvances` and `cumulativeBacktracks` as `Int32Array`s, so the running counts at any cursor position are an O(1) lookup
    - Compute the furthest Advance (Room span and input position), which the no-match display uses
    - _Requirements: 7.6, 7.7_

  - [x] 4.2 Implement `ReplayController` in `src/ui/replayController.ts`
    - Holds a cursor index and a speed (1, 10, 100, or 1,000 Step_Events per second). Provides `play`, `pause`, `stepForward`, `stepBack`, and `reset`.
    - Drives the cursor with `requestAnimationFrame`, advancing `round(speed * frameDeltaSeconds)` steps per frame and carrying the fraction over. Calls one `onFrame(cursor)` callback per frame. Stops at the last step.
    - Accept an injectable rAF and clock for testing
    - _Requirements: 5.5, 7.2, 7.3_

  - [x] 4.3 Wire ghost replay into `src/ui/corridorView.ts`
    - Add `showRun(runResult)`: build the ReplayModel, place the Ghost at the Room of Step_Event 1, and update only the current step on each frame. Do not create DOM per Step_Event.
    - Move the Ghost to the Room for the current step's span. For a non-Atom span, use the first Room it covers.
    - Highlight the Input cell at `inputPos`, and use a different Ghost style for Backtrack steps
    - Show the current `seq`, the running advance and backtrack counts, and the final counts
    - At the last step, show the matched Input range for a match, or the Room and Input position of the furthest Advance for no match
    - Add play, pause, step forward, step back, and reset controls and a speed selector, bound to a `ReplayController`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_

  - [x] 4.4 Add the step-limit message to `src/ui/corridorView.ts`
    - When the outcome is `limit-reached`, show a message saying the Step_Limit was reached, with the Advance_Counter and Backtrack_Counter recorded
    - _Requirements: 4.2_

  - [x]* 4.5 Write unit tests for the replay model and controller in `tests/ui/replay.test.ts`
    - Check cumulative counts against a hand-made trace. Using a fake rAF and clock, check play, pause, step, reset, cursor clamping, and steps per frame at each speed.
    - _Requirements: 7.2, 7.3, 7.6_

  - [x]* 4.6 Extend `tests/ui/corridorView.test.ts` with replay and limit-message tests
    - Assert the Ghost Room, the Input cell highlight, the Backtrack styling, the counters, the final Match_Result display, and the limit-reached message with both counters
    - _Requirements: 4.2, 7.4, 7.5, 7.6, 7.7_

- [x] 5. Add single-pattern mode to the app shell in `src/ui/main.ts`
  - Add Pattern and Input fields that redraw the CorridorView on edit, and a run control that calls `match` and starts replay
  - Keep the Milestone 1 plain-text comparison visible until task 7.2 replaces it
  - _Requirements: 6.6, 7.1_

- [x] 6. Checkpoint: corridor and replay
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Full Comparison_View with shared controls
  - [x] 7.1 Implement `src/ui/comparisonView.ts`
    - Show two CorridorViews side by side for one shared Input. Display the Match_Result, Advance_Counter, and Backtrack_Counter for each run.
    - Drive both replays from one `ReplayController` and one control set. Clamp the cursor to each trace length, so a finished view stays on its final step and result while the other replay continues.
    - _Requirements: 5.3, 5.4, 5.5, 5.6_

  - [x] 7.2 Wire the one-click Rewrite_Comparison into `src/ui/main.ts`
    - A button loads `DANGEROUS_PATTERN` and `REWRITTEN_PATTERN` with `DEMO_INPUT` from the shared fixtures, runs both, and shows them in the ComparisonView. This replaces the Milestone 1 plain-text block.
    - _Requirements: 5.1, 5.2_

  - [x]* 7.3 Write component tests for the ComparisonView in `tests/ui/comparisonView.test.ts`
    - Assert that one click runs both patterns, both results and both counter pairs render, the shared controls move both cursors, and the shorter replay holds on its final step
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

- [x] 8. Full Subset parser coverage and matcher semantics
  - [x] 8.1 Extend `src/core/parser.ts` with the remaining Subset syntax
    - Escaped metacharacters (`\` followed by one of `\ ^ $ . | ? * + ( ) [ ] { } /` or `-`), `.`, and character classes with single characters, ranges, and leading `^` negation
    - _Requirements: 1.1, 1.2, 1.3_

  - [x] 8.2 Add out-of-subset rejection to `src/core/parser.ts`
    - Return a `ParseError` that names the construct and gives its offset for lazy quantifiers, `{m,n}`, escape classes (`\d`, `\w`, `\s`, etc.), backreferences, lookaround, and `(?` prefixes
    - _Requirements: 1.5_

  - [x] 8.3 Add the remaining malformed-pattern errors to `src/core/parser.ts`
    - Unclosed character class, reversed range such as `z-a`, and trailing `\`, each with the offset
    - _Requirements: 1.6_

  - [x]* 8.4 Write parser unit tests in `tests/parser.test.ts`
    - One case per out-of-subset construct (message names it, offset correct) and one per malformed case (offset correct). Also check precedence shape for `ab|c*`.
    - _Requirements: 1.4, 1.5, 1.6_

  - [x] 8.5 Add `dot` and `class` matching to `src/core/matcher.ts`
    - `.` matches any UTF-16 code unit except U+000A, U+000D, U+2028, and U+2029. Classes match by char or range and apply negation.
    - _Requirements: 2.3_

- [x] 9. Reference_Examples and core correctness tests
  - [x] 9.1 Create `tests/fixtures/referenceExamples.ts` and add the failing preset to `src/core/fixtures.ts`
    - Add `FAILING_PRESET = { pattern: "^[a-z]+@[a-z]+\\.com$", input: "bob@mail.org" }` and a `PRESETS` list (`SANITY_FIXTURE` as the passing preset, then `FAILING_PRESET`) to `src/core/fixtures.ts`
    - Build `REFERENCE_EXAMPLES: { name, pattern, input }[]` by importing both Presets and both Rewrite_Comparison patterns with `DEMO_INPUT` from the fixtures module. Add one matching and one non-matching pair for each construct in Requirement 1.2, plus line-terminator cases for `.`, anchor cases, and an empty-iteration case such as `(a*)*`.
    - _Requirements: 2.3, 2.4, 2.5, 2.6_

  - [x] 9.2 Write native-equivalence tests in `tests/matcher.test.ts`
    - **Property 1: Match results equal native `RegExp`**
    - Write one `it` per Reference_Example (`it.each`) comparing the outcome with `new RegExp(pattern).exec(input)` on match or no match and on start and end
    - **Validates: Requirements 2.1, 2.7, 2.8**

  - [x]* 9.3 Write the fixture coverage meta-test in `tests/referenceCoverage.test.ts`
    - Assert that the list contains both Presets, both Rewrite_Comparison patterns with `DEMO_INPUT`, and a matching and a non-matching pair per construct
    - _Requirements: 2.6_

  - [x]* 9.4 Write the accepted-patterns test in `tests/parserAccepts.test.ts`
    - **Property 2: Accepted patterns are valid native `RegExp`**
    - For each Reference_Example the Parser accepts, assert that `new RegExp(pattern)` does not throw
    - **Validates: Requirements 1.1, 1.7**

  - [x]* 9.5 Write the AST span test in `tests/astSpans.test.ts`
    - **Property 3: Every AST node has an in-range Source_Span**
    - Walk every node and assert `0 <= start <= end <= pattern.length`
    - **Validates: Requirements 1.3**

  - [x]* 9.6 Write the trace well-formedness test in `tests/trace.test.ts`
    - **Property 4: Trace is well-formed and counters are consistent**
    - For each Reference_Example: `seq` runs contiguously from 1 to n, the counters equal the per-kind event counts, and their sum equals the trace length
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

  - [x]* 9.7 Add the trace bounds test to `tests/trace.test.ts`
    - **Property 5: Trace values stay within bounds**
    - Every `inputPos` lies in `0..input.length` and every span lies within the Pattern
    - **Validates: Requirements 3.8**

  - [x]* 9.8 Add the determinism test to `tests/trace.test.ts`
    - **Property 6: Matching is deterministic**
    - Run each Reference_Example twice and deep-equal the traces, counters, and outcomes
    - **Validates: Requirements 3.7**

  - [x] 9.9 Add the step-limit exhaustion test to `tests/matcher.test.ts`
    - Run `DANGEROUS_PATTERN` on an input of many `a` characters followed by `!` that exceeds `STEP_LIMIT`. Assert outcome `limit-reached`, `advanceCount + backtrackCount === STEP_LIMIT`, and a trace length equal to `STEP_LIMIT`.
    - _Requirements: 4.1, 4.3_

- [x] 10. Presets in the UI
  - [x] 10.1 Create `src/ui/presets.ts` and wire Preset buttons into `src/ui/main.ts`
    - `presets.ts` maps `PRESETS` from `src/core/fixtures.ts` to labelled buttons. Clicking one fills the Pattern and Input and starts a run.
    - _Requirements: 7.8_

  - [x]* 10.2 Write a Preset component test in `tests/ui/presets.test.ts`
    - Clicking each Preset loads its Pattern and Input and shows the expected final Match_Result
    - _Requirements: 7.8_

- [x] 11. Static build and core isolation
  - [x] 11.1 Configure the static build
    - Set `base: "./"` in `vite.config.ts` so `dist/` works from any static host path
    - Add `tsconfig.core.json` covering `src/core` with `lib: ["ES2022"]` (no DOM), and a `"typecheck:core": "tsc -p tsconfig.core.json --noEmit"` script that `build` runs first
    - _Requirements: 8.1, 8.2, 8.3_

  - [x]* 11.2 Write a core isolation test in `tests/coreIsolation.test.ts`
    - Read the `src/core/*.ts` sources and assert that none of them reference `window`, `document`, or `src/ui`
    - _Requirements: 8.1_

- [x] 12. Final checkpoint
  - Run `npm test -- --run` and `npm run build`. The build must produce static files in `dist/`.
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Tests that the requirements or the Milestone 1 directions require (1.6, 1.7, 9.2, 9.9) are not optional.
- The Correctness Properties (tasks 9.2, 9.4 to 9.8) are checked example-based over the fixed Reference_Examples list, as the design specifies. There is no random generation, no growth-ratio target, and no timing target.
- Two small layout choices differ from the design's module listing. The shared constants live in `src/core/fixtures.ts`, so the page, the Presets, and `tests/fixtures/referenceExamples.ts` import one source and no literal is duplicated. `index.html` sits at the project root, which is the Vite default entry.
- `npm run dev` starts a long-running dev server. The user runs it manually in their own terminal.
- Cross-browser support (Requirement 8.3) beyond the build config is a manual check on the built site and is not a coding task.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "1.4"] },
    { "id": 3, "tasks": ["1.5"] },
    { "id": 4, "tasks": ["1.6", "1.7", "1.8"] },
    { "id": 5, "tasks": ["2"] },
    { "id": 6, "tasks": ["3.1", "4.1", "4.2"] },
    { "id": 7, "tasks": ["3.2", "4.5"] },
    { "id": 8, "tasks": ["3.3", "4.3"] },
    { "id": 9, "tasks": ["4.4"] },
    { "id": 10, "tasks": ["4.6", "5"] },
    { "id": 11, "tasks": ["6"] },
    { "id": 12, "tasks": ["7.1"] },
    { "id": 13, "tasks": ["7.2", "7.3"] },
    { "id": 14, "tasks": ["8.1", "8.5"] },
    { "id": 15, "tasks": ["8.2"] },
    { "id": 16, "tasks": ["8.3"] },
    { "id": 17, "tasks": ["8.4", "9.1"] },
    { "id": 18, "tasks": ["9.2", "9.3", "9.4", "9.5", "9.6"] },
    { "id": 19, "tasks": ["9.7", "9.9"] },
    { "id": 20, "tasks": ["9.8"] },
    { "id": 21, "tasks": ["10.1"] },
    { "id": 22, "tasks": ["10.2", "11.1"] },
    { "id": 23, "tasks": ["11.2"] },
    { "id": 24, "tasks": ["12"] }
  ]
}
```
