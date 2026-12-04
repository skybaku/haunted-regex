# Design Document

## Overview

Haunted Regex draws a regular expression as a straight corridor and walks a ghost
through it, one recorded step at a time, so a developer can see exactly where a
match dies and watch catastrophic backtracking (ReDoS) pile up. This design covers
the day-1 feasibility slice defined in `requirements.md`: a parser for a small regex
subset, a backtracking matcher that records and counts every forward step and every
backtrack and agrees with the browser's native `RegExp` on a fixed set of reference
examples, and a minimal web page that draws the corridor, replays the trace, and
shows the headline demo (a dangerous pattern beside its rewrite).

The architecture separates a **pure core module** (parser, matcher, trace) from a
**thin UI layer** (corridor and comparison views). The core has no DOM or browser
dependencies and is unit-tested in Node; the UI depends on the core and never the
reverse. This split is what makes the correctness story testable without a browser
and keeps the risky algorithmic work isolated behind a small, stable API.

### Design goals and non-goals

- **Goal:** prove the three day-1 claims (parse, match-equivalence with counted
  trace, corridor replay) end to end, with the Rewrite_Comparison as the headline.
- **Goal:** a core API small enough to test exhaustively over a fixed list of
  reference examples.
- **Non-goal (out of scope for day 1):** full haunted-house layout, capture-group
  reporting, random/property-generated comparison against `RegExp`, sound, sharing,
  and visual polish beyond a legible corridor.

### Key decisions at a glance

| Decision | Choice | Rationale |
|---|---|---|
| Core/UI split | Pure TS core (`src/core`), UI layer (`src/ui`) depends on core only | Node-testable core; isolates the hard algorithm from rendering |
| Match result shape | Discriminated union: `match` / `no-match` / `limit-reached` | "Limit reached" is a real outcome, not a failed match; carried through API, tests, and UI |
| Matcher strategy | Explicit recursive backtracking with a continuation list, instrumented to emit `Step_Event`s | Lets us record advances and backtracks precisely and reproduce native semantics |
| Replay rendering | Render only the current step plus running counts; cursor driven by `requestAnimationFrame`; advance multiple steps per frame at high speeds | Keeps replay responsive without building DOM for every `Step_Event` |
| Correctness verification | Example-based over a fixed `Reference_Examples` list, compared with native `RegExp` | Matches the day-1 constraint: no random generation, no printer needed |
| Tech stack | Vite + vanilla TypeScript, Vitest for tests | Minimal, fast static build; Vitest shares Vite config and runs the pure core in Node |

### Research notes informing the design

- **Native `RegExp` semantics to mirror.** JavaScript regex matching is leftmost and
  greedy with leftmost-branch-first alternation, and `RegExp.prototype.exec` without
  the global flag returns the first match searching start positions left to right.
  The matcher reproduces this so results equal `exec` on the reference examples.
- **Empty-iteration guard.** JavaScript stops a quantifier iteration that consumes no
  input to avoid infinite loops (for example `(a*)*`). The matcher applies the same
  rule (Requirement 2.5), treating an empty iteration as a failed iteration.
- **Default `.` semantics.** Without the `s` (dotAll) flag, `.` matches any one UTF-16
  code unit except a line terminator (U+000A, U+000D, U+2028, U+2029). The core builds
  reference `RegExp`s with no flags, so this is the behavior to match.
- **Catastrophic backtracking.** Nested quantifiers such as `(a+)+$` over a string of
  `a`s followed by a non-matching character explore a number of partitions that grows
  exponentially with input length, which is exactly the effect the demo visualizes and
  the reason a `Step_Limit` is required.

Sources: the behaviors above are the documented default semantics of ECMAScript
`RegExp` (MDN `RegExp.prototype.exec`, "Regular expression syntax cheatsheet", and the
ReDoS / catastrophic backtracking guidance). Content was rephrased for compliance with
licensing restrictions.

## Architecture

```mermaid
flowchart TD
  subgraph core["src/core (pure TypeScript, no DOM)"]
    P["Parser\nPattern -> AST | ParseError"]
    M["Matcher\n(AST, Input) -> RunResult"]
    T["Trace + counters\n(StepEvent[])"]
    P --> M
    M --> T
  end

  subgraph ui["src/ui (browser, depends on core)"]
    CV["CorridorView\ndraw + replay one run"]
    CMP["ComparisonView\ntwo CorridorViews, synced controls"]
    APP["App shell\ninputs, presets, demo loader"]
  end

  APP --> P
  APP --> M
  CV --> T
  CMP --> CV
  ui --> core
```

Dependency rule: the UI imports from the core; the core imports nothing from the UI
and nothing from the DOM. This is enforced by keeping the core in `src/core` with no
references to `window`, `document`, or DOM types, and is checked in review.

### Data flow for one run

1. The app reads the current `Pattern` and `Input` from the UI.
2. `parse(pattern)` returns an `Ast` or a `ParseError`.
3. On a `ParseError`, the UI shows the message and highlights the error offset; no run.
4. On an `Ast`, `match(ast, input)` returns a `RunResult` containing the `Trace`, the
   `advanceCount`, the `backtrackCount`, and an `outcome` (`match` / `no-match` /
   `limit-reached`).
5. The UI draws the corridor once from the `Ast`, then drives a replay cursor over the
   `Trace`, rendering only the current step and the running counts.

### Module layout

```
src/
  core/
    types.ts        # Ast nodes, StepEvent, RunResult, ParseError, discriminated unions
    parser.ts       # parse(pattern): Ast | ParseError
    matcher.ts      # match(ast, input, opts?): RunResult  (instrumented backtracking)
    index.ts        # public core API re-exports
  ui/
    corridorView.ts # draw one corridor + replay one Trace
    comparisonView.ts
    replayController.ts # rAF cursor, play/pause/step/reset, multi-step-per-frame
    presets.ts      # Presets + Rewrite_Comparison + Demo_Input constant
    main.ts         # app shell / entry
  index.html
tests/
  fixtures/referenceExamples.ts  # the Reference_Examples list
  parser.test.ts
  matcher.test.ts
  trace.test.ts
  demo.test.ts      # Milestone 1 assertions
```

## Milestone 1 (first implementation milestone)

Milestone 1 is the smallest slice that demonstrates the project's value and gates
whether work continues. Tasks should be ordered to reach it first; full corridor
drawing and ghost replay come after.

**Milestone 1 scope:**

1. Core `parse` + `match` sufficient for `(a+)+$` and `a+$` and for the
   `^h(a|e)llo$` sanity fixture.
2. The discriminated `RunResult` with `advanceCount` and `backtrackCount`.
3. An automated test (`tests/demo.test.ts`) that runs both Rewrite_Comparison patterns
   on the Demo_Input and asserts:
   - both runs finish below the `Step_Limit`,
   - the two `Match_Result`s are equal (both `no-match` on the Demo_Input), and
   - `backtrackCount` of `a+$` is lower than `backtrackCount` of `(a+)+$`.
4. The `^h(a|e)llo$` on `hello` sanity fixture, compared with native `RegExp`.
5. A simple side-by-side view that shows, for each pattern, the result and the two
   counts (forward steps and backtracks) as plain numbers, with no corridor drawing or
   animation yet.

Reaching Milestone 1 confirms the parser, the instrumented matcher, and native
equivalence all work, which is the day-1 feasibility gate. Everything in Requirements
6 and 7 (corridor rendering and ghost replay) and the richer Comparison_View controls
in Requirement 5 build on top of it.

## Components and Interfaces

### Core: Parser

`parse(pattern: string): Ast | ParseError`

- Recursive-descent parser over the subset grammar below. Produces an `Ast` whose
  every node carries a `Source_Span` (`{ start, end }`, UTF-16 offsets, end exclusive).
- Precedence, from lowest to highest: alternation (`|`), then concatenation, then
  quantifiers (`*`, `+`, `?`) binding to the immediately preceding atom, matching
  native `RegExp` precedence (Requirement 1.4).
- Rejects out-of-subset constructs (lazy quantifiers, `{m,n}`, escape classes like
  `\d`, backreferences, lookaround, `(?` prefixes) with a `ParseError` that names the
  construct and gives its offset (Requirement 1.5).
- Rejects malformed input (unclosed group, unmatched `)`, unclosed class, quantifier
  with nothing to repeat, reversed range `z-a`, trailing `\`) with a `ParseError` and
  offset (Requirement 1.6).

Grammar (EBNF, subset only):

```
alternation  = concatenation ("|" concatenation)*
concatenation = quantified*
quantified   = atom ("*" | "+" | "?")?
atom         = group | class | dot | anchor | escaped | literal
group        = "(" alternation ")"
class        = "[" "^"? classItem+ "]"
classItem    = classChar ("-" classChar)?
anchor       = "^" | "$"
dot          = "."
escaped      = "\" metachar
```

### Core: Matcher

`match(ast: Ast, input: string, opts?: { stepLimit?: number }): RunResult`

- Explicit backtracking engine. It tries match start positions from `0` to
  `input.length` in increasing order and returns the first match, using greedy,
  leftmost-branch-first backtracking (Requirement 2.2).
- Instrumentation emits a `StepEvent` for each advance and each backtrack as described
  in Requirement 3; the engine maintains `advanceCount` and `backtrackCount` as it
  runs so the counts are available in O(1) at the end.
- Applies the empty-iteration guard (Requirement 2.5) and the `.` / `^` / `$`
  semantics (Requirements 2.3, 2.4).
- Stops and returns a `limit-reached` outcome when `Total_Steps` reaches `stepLimit`
  (default 100,000), carrying the trace recorded so far and both counters
  (Requirement 4).

The matcher is written as a recursive matcher over the AST with an explicit
continuation (the "rest of the pattern to match"). Each choice point (a quantifier
deciding whether to consume another iteration, an alternation choosing a branch)
records an Advance when it commits to a path and a Backtrack when it abandons that path
and resumes an earlier choice. Moving the start position to the next index after a
failed attempt records a Backtrack whose input position is the new start
(Requirement 3.4).

### UI: CorridorView

- Draws the corridor once from an `Ast`: one `Room` per `Atom`, left to right in
  `Source_Span` order (Requirement 6.1-6.2), with labelled spans above the rooms for
  each group, alternation, and quantifier (Requirement 6.3), and the input as a row of
  character cells below (Requirement 6.4).
- On a `ParseError`, shows the message and highlights the pattern character at the
  error offset instead of drawing a corridor (Requirement 6.5).
- Replay: given a `RunResult`, uses a `ReplayController` to move a `Ghost` marker to the
  room of the current `StepEvent`, highlight the input cell at the step's input
  position, and render the ghost in a visibly different state on a Backtrack step
  (Requirement 7.4-7.5). It renders only the current step plus running counts, not DOM
  per step.

### UI: ReplayController

- Holds a cursor index into the `Trace` and a playback speed (1, 10, 100, 1000
  steps/second, Requirement 7.2).
- Drives the cursor with `requestAnimationFrame`. Per frame it advances the cursor by
  `round(speed * frameDeltaSeconds)` steps so high speeds stay smooth without a
  timer per step; it then renders a single frame for the resulting cursor position.
- Exposes play, pause, step forward, step back, and reset (Requirements 7.3, 5.5).
- Running counts up to the cursor use precomputed cumulative arrays (see Data Models)
  so each frame is an O(1) lookup, not a re-count.

### UI: ComparisonView

- Composes two `CorridorView`s for one shared `Input`, dangerous pattern on one side
  and rewrite on the other (Requirement 5.3), and shows each run's result and both
  counters (Requirement 5.4).
- One shared set of controls drives both replays together via a single
  `ReplayController` whose cursor maps into each trace independently (Requirement 5.5).
  When one trace ends before the other, its view holds on its final step and result
  while the other continues (Requirement 5.6).
- Offers the Rewrite_Comparison as a one-click load (Requirement 5.1-5.2).

### UI: App shell and presets

- Provides the pattern and input fields, redrawing on edit (Requirement 6.6).
- Offers the Presets (Requirement 7.8) and the Rewrite_Comparison, each one click.
- Runs entirely in the browser, no backend (Requirement 8).

## Data Models

```ts
// ---- Source positions ----
interface SourceSpan { start: number; end: number } // UTF-16 offsets, end exclusive

// ---- AST ----
type Ast =
  | { kind: "literal"; char: string; span: SourceSpan }
  | { kind: "dot"; span: SourceSpan }
  | { kind: "anchor"; at: "start" | "end"; span: SourceSpan }       // ^ or $
  | { kind: "class"; negated: boolean; items: ClassItem[]; span: SourceSpan }
  | { kind: "group"; body: Ast; span: SourceSpan }                  // grouping only
  | { kind: "concat"; parts: Ast[]; span: SourceSpan }
  | { kind: "alt"; branches: Ast[]; span: SourceSpan }
  | { kind: "quant"; op: "*" | "+" | "?"; body: Ast; span: SourceSpan };

type ClassItem =
  | { kind: "char"; char: string }
  | { kind: "range"; from: string; to: string };

// ---- Parse errors ----
interface ParseError {
  kind: "parse-error";
  message: string;      // names the unsupported/malformed construct
  offset: number;       // UTF-16 offset in the pattern where detected
}

// ---- Trace ----
type StepKind = "advance" | "backtrack";
interface StepEvent {
  seq: number;          // 1-based, contiguous
  kind: StepKind;
  span: SourceSpan;     // AST node involved, within the pattern
  inputPos: number;     // 0..input.length
}

// ---- Run result (discriminated union of outcomes) ----
type MatchResult =
  | { kind: "match"; start: number; end: number }
  | { kind: "no-match" };

type Outcome =
  | MatchResult
  | { kind: "limit-reached" };   // distinct variant, not folded into no-match

interface RunResult {
  outcome: Outcome;
  trace: StepEvent[];
  advanceCount: number;   // == number of advance events in trace
  backtrackCount: number; // == number of backtrack events in trace
}
```

Derived data for replay (built once per run, in the UI):

```ts
// cumulativeAdvances[i] / cumulativeBacktracks[i] = counts over trace[0..i]
// Enables O(1) running-count lookup at any cursor position during replay.
interface ReplayModel {
  run: RunResult;
  cumulativeAdvances: Int32Array;
  cumulativeBacktracks: Int32Array;
}
```

### Reference_Examples and the demo

```ts
interface ReferenceExample { name: string; pattern: string; input: string }
```

- `Reference_Examples` is a fixed list in `tests/fixtures/referenceExamples.ts`. It
  contains both Presets, both Rewrite_Comparison patterns paired with the Demo_Input,
  and at least one matching and one non-matching pair for each construct in
  Requirement 1.2 (Requirement 2.6).
- **Presets:** `^h(a|e)llo$` on `hello` (match), and `^[a-z]+@[a-z]+\.com$` on
  `bob@mail.org` (no match).
- **Rewrite_Comparison:** Dangerous_Pattern `(a+)+$`, Rewritten_Pattern `a+$`, shared
  Demo_Input.

### Chosen Demo_Input length

**Demo_Input = `"aaaaaaaa!"`** — eight `a` characters followed by `!` (length 9).

Justification (estimated; actual counts recorded once the matcher runs): on an input of
eight `a`s followed by a non-matching `!`, `(a+)+$` can never match, because `$`
requires the end of input but `!` remains. The engine explores the ways to split the
run of `a`s across the outer and inner `+` iterations before each final `$` check
fails; the number of such partitions grows with the `a` count (on the order of
2^(n-1) for n `a`s, so roughly 128 partitions at n = 8). Each partition contributes a
bounded handful of advance and backtrack events, which keeps the total trace in the
low thousands of `Step_Event`s, comfortably under the 100,000 `Step_Limit` and short
enough to replay smoothly. The rewrite `a+$` matches the `a`s once, fails `$` at the
`!`, and backtracks far fewer times. Both patterns produce **`no-match`** on this
Demo_Input. The exact advance and backtrack counts will be captured by
`tests/demo.test.ts` once the matcher is implemented; if eight `a`s turns out to be
closer to the limit than expected, the length is tuned down in that test, which is the
single source of truth for the demo numbers.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid
executions of a system — essentially, a formal statement about what the system should
do. Properties serve as the bridge between human-readable specifications and
machine-verifiable correctness guarantees.*

Per the day-1 scope, these properties are **verified example-based over the fixed
`Reference_Examples` list**, not by random generation. Each "for every" below ranges
over that fixed finite set (and, where stated, over every node or step produced for
those examples). There are no random-generation targets, no growth-ratio thresholds,
and no timing targets.

### Property 1: Match results equal native `RegExp`

*For every* `Reference_Example`, the `Matcher`'s `Match_Result` equals the result of
native `RegExp` `exec` (built with no flags) on the same pattern and input, comparing
match versus no match and, when matched, the overall match start and end index. (This
also establishes that the matcher returns a well-formed `RunResult` for every example.)

**Validates: Requirements 2.1, 2.7**

### Property 2: Accepted patterns are valid native `RegExp`

*For every* accepting `Reference_Example`, if the `Parser` returns an `Ast` then
constructing `new RegExp(pattern)` does not throw.

**Validates: Requirements 1.1, 1.7**

### Property 3: Every AST node has an in-range Source_Span

*For every* accepting `Reference_Example`, every node of the returned `Ast` has a
`Source_Span` whose `start` and `end` satisfy `0 <= start <= end <= pattern.length`.

**Validates: Requirements 1.3**

### Property 4: Trace is well-formed and counters are consistent

*For every* `Reference_Example`, in the resulting `Trace` the `seq` numbers are the
contiguous sequence `1..n`, the `advanceCount` equals the number of `advance` events,
the `backtrackCount` equals the number of `backtrack` events, and
`advanceCount + backtrackCount` equals the trace length (`Total_Steps`).

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

### Property 5: Trace values stay within bounds

*For every* `Reference_Example`, every `StepEvent` in the `Trace` has an `inputPos`
between `0` and `input.length` inclusive and a `Source_Span` lying within the pattern.

**Validates: Requirements 3.8**

### Property 6: Matching is deterministic

*For every* `Reference_Example`, running the `Matcher` twice produces identical
`Trace`s, identical counters, and identical `Match_Result`s.

**Validates: Requirements 3.7**

## Error Handling

- **Parse errors** are values, not exceptions: `parse` returns `ParseError` with a
  message and offset. The UI renders the message and highlights the offending pattern
  character (Requirement 6.5) and does not run the matcher.
- **Step-limit exhaustion** is a normal outcome, not an error: `match` returns
  `{ kind: "limit-reached" }` as the `outcome`, keeping the trace recorded so far and
  both counters (Requirement 4.1). The UI shows a "step limit reached" message with the
  counters (Requirement 4.2). Because `limit-reached` is a separate union variant, no
  caller can mistake a runaway pattern for a genuine `no-match`.
- **Unsupported / malformed input** never reaches the matcher; it is caught in the
  parser as a `ParseError`.
- **Invariant violations** (a step out of range, a non-contiguous sequence number) are
  not expected in production but are asserted by the trace tests (Properties 4 and 5)
  so a regression in the instrumentation fails the suite.
- The core performs no I/O and throws no exceptions for in-subset input; the only
  thrown errors would be programmer errors (bugs), surfaced in tests.

## Testing Strategy

The core is tested in Node with **Vitest**; no browser is needed for the correctness
suite. Because the day-1 requirements use a fixed `Reference_Examples` list rather than
random generation, correctness is checked example-based: the properties above are
asserted by iterating over that list. This is a deliberate narrowing from
property-based testing — the input set is fixed and finite, so a printer/generator is
not needed on day 1.

### Unit and example-based tests (core)

- **Parser tests** (`parser.test.ts`): accepting examples parse to an `Ast`
  (Property 2, 3); each out-of-subset construct (lazy quantifier, `{m,n}`, `\d`,
  `(?...`, backreference, lookaround) yields a `ParseError` naming it with the right
  offset (Requirement 1.5, EDGE_CASE); each malformed input (unclosed group, unmatched
  `)`, unclosed class, quantifier with nothing to repeat, reversed range, trailing `\`)
  yields a `ParseError` with offset (Requirement 1.6, EDGE_CASE).
- **Matcher equivalence** (`matcher.test.ts`): one test per `Reference_Example`
  comparing `Match_Result` with native `RegExp` `exec` (Property 1; Requirement 2.8
  requires exactly one example-based test per example). Dedicated examples exercise
  `.` vs line terminators (2.3), `^`/`$` anchoring (2.4), and the empty-iteration guard
  such as `(a*)*` (2.5).
- **Fixture coverage** (`matcher.test.ts`): a meta-test asserts the `Reference_Examples`
  list includes both Presets, both Rewrite_Comparison patterns with the Demo_Input, and
  a matching and non-matching pair per construct (Requirement 2.6, SMOKE).
- **Trace tests** (`trace.test.ts`): over every `Reference_Example`, assert Property 4
  (well-formed sequence, counter consistency), Property 5 (bounds), and Property 6
  (determinism via running twice and deep-equal).
- **Step-limit test** (`matcher.test.ts`): run the Dangerous_Pattern on an input long
  enough to exceed the limit and assert a `limit-reached` outcome with
  `Total_Steps === stepLimit` (Requirement 4.3, EDGE_CASE).

### Milestone 1 demo test (core)

- `demo.test.ts`: run `(a+)+$` and `a+$` on the Demo_Input and assert both finish below
  the `Step_Limit`, the two `Match_Result`s are equal (both `no-match`), and the
  rewrite's `backtrackCount` is strictly lower than the dangerous pattern's
  (Requirement 5.8). This test also records the observed counts, which become the demo's
  source of truth. No growth-ratio or timing assertion is made — only "fewer
  backtracks".

### UI tests

The UI is rendering and interaction, so it is covered by example/component tests and
manual checks, not property-based tests:

- Component tests (Vitest with a DOM environment such as `jsdom` or
  `@vitest-environment happy-dom`) over a few parsed patterns assert the corridor draws
  one room per atom with labelled spans and an input row (Requirement 6), and that the
  replay controls move the cursor, highlight the right input cell, and distinguish
  backtrack steps (Requirement 7).
- A Comparison_View test asserts the Rewrite_Comparison loads, runs both patterns,
  shows both results and counter pairs, drives both replays from one control set, and
  holds the finished side on its final step (Requirement 5).
- A limit-reached UI test asserts the message and counters render (Requirement 4.2).

### Build and environment (smoke)

- The Vite build produces static files served without a backend (Requirement 8.1-8.2),
  verified by a production build in CI.
- Cross-browser support (Chrome, Firefox, Safari — Requirement 8.3) is a manual smoke
  check on the built site, since it concerns runtime environment rather than logic.

### Why not property-based (random) testing on day 1

The subset and matcher are pure functions and would normally be excellent
property-based-testing targets (a round-trip or oracle property against native
`RegExp`). The day-1 requirements deliberately fix a finite `Reference_Examples` list
and defer random generation, so the oracle comparison with native `RegExp` is run
over that fixed list instead of generated inputs. The properties above are written so
that reintroducing generation later (feeding generated patterns/inputs through the same
Property 1 oracle) is a natural extension, but it is explicitly out of day-1 scope.
