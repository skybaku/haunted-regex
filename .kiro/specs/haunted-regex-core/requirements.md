# Requirements Document

## Introduction

Haunted Regex draws a regular expression as a haunted house and lets a ghost walk an input string through it, one step at a time. A developer can see the exact pattern element and input character where a match dies, and can watch catastrophic backtracking (ReDoS) as the ghost keeps turning back.

This spec covers only the day-1 feasibility slice for the Kiroween hackathon (solo, submission deadline 2026-12-04 14:00 PT). The slice must prove three things work end to end:

1. A parser for a small regex subset.
2. A backtracking matcher that records every forward step and every backtrack, counts each kind separately, and gives the same match result as the browser's native `RegExp` on a fixed set of reference examples.
3. A minimal web page that draws the pattern as a straight corridor, replays the recorded steps as a ghost moving along it, and shows the main demo: a dangerous pattern and its rewrite run on the same short input, side by side, with equal match results and fewer backtracks after the rewrite.

If this slice does not work by the end of day 1, the project switches to the fallback idea (#8 in `docs/ideas.md`). Visual polish, the full haunted-house layout, capture-group reporting, random property-based comparison against native `RegExp`, sound, and sharing are out of scope.

### Defaults chosen for the open design questions

`docs/ideas.md` section 5 lists open design questions. This document resolves them with the defaults below so that work can start; each default can be changed during review.

| Question | Default in this spec |
|---|---|
| Subset boundary | Included: literals, escaped metacharacters (`\.`, `\*`, `\\`, etc.), character classes `[...]` with ranges and `^` negation, `.`, greedy `*`, `+`, `?`, groups `(...)` used for grouping only (no capture-group output), alternation `\|`, anchors `^` and `$`. Excluded: lazy quantifiers (`*?`, `+?`, `??`), counted quantifiers `{m,n}`, escape classes (`\d`, `\w`, `\s`, etc.), backreferences, lookaround, non-capturing and named group syntax, flags. |
| Definition of one step | Two kinds of step are recorded and counted separately. An Advance is a forward step: a pattern element succeeds at the current input position, or the matcher enters a group, branch, or quantifier iteration. A Backtrack is the matcher returning to an earlier choice point, including moving the match start one position right. The Advance_Counter and Backtrack_Counter count each kind; the total step count is their sum and is used only for the Step_Limit. |
| Correctness check against native `RegExp` | Example-based tests on a small fixed set of Reference_Examples, comparing match or no match and the overall match span. No random pattern generation on day 1, so no Printer is needed. |
| Drawing alternation and quantifiers on a straight corridor | Every atom is a Room placed left to right in pattern source order. Groups, alternation branches, and quantifiers are drawn as labelled spans above the Rooms they cover. Exact visuals are left to design. |
| Main demo | The Rewrite_Comparison: Pattern `(a+)+$` and its rewrite `a+$` run on the same short Input of `a` characters followed by `!` (for example `aaaaaaaa!`), shown side by side. The exact Input length is chosen in design so that both full Traces stay below the Step_Limit and replay comfortably. |
| Execution limit | A fixed Step_Limit on the total number of Step_Events per run. Default 100,000; design may tune the value. No timing target is set. |
| Tech stack and deployment | TypeScript in the browser with no backend; static site hosting. Specific framework and test runner are left to design. |

## Glossary

- **Haunted_Regex**: The whole day-1 application: Parser, Matcher, Corridor_View, and Comparison_View running in a web browser.
- **Parser**: The component that converts a Pattern into an AST or a Parse_Error.
- **Matcher**: The component that runs an AST against an Input using backtracking and produces a Run_Result.
- **Corridor_View**: The web page component that draws one Corridor and replays one Trace.
- **Comparison_View**: The web page component that shows two Corridor_Views side by side for the same Input, together with both Match_Results and both pairs of counters.
- **Native_RegExp**: The JavaScript built-in `RegExp` object of the browser or runtime, constructed with no flags and called through `exec`.
- **Subset**: The regex syntax accepted by the Parser, as defined in Requirement 1.
- **Pattern**: A string of regex source text.
- **Input**: The string the Matcher runs a Pattern against.
- **AST**: Abstract syntax tree produced by the Parser. Every AST node records its Source_Span.
- **Source_Span**: The start offset (inclusive) and end offset (exclusive), in UTF-16 code units, of the Pattern text that an AST node came from.
- **Atom**: An AST node that tests one input position: a literal character, a character class, `.`, `^`, or `$`.
- **Group**: An AST node for `(...)` that groups its contents for quantifiers and alternation. A Group produces no capture output.
- **Line_Terminator**: One of the characters U+000A, U+000D, U+2028, U+2029.
- **Parse_Error**: A result from the Parser containing an error message and the offset in the Pattern where the error was detected.
- **Match_Result**: Either "no match", or "match" with the start index and end index of the overall match in the Input.
- **Step_Event**: One recorded matcher action, containing: the sequence number, the kind (Advance or Backtrack), the AST node involved (with its Source_Span), and the input position after the action.
- **Advance**: A Step_Event kind for a forward step: recorded when an Atom succeeds at the current input position, or when a Group, alternation branch, or quantifier iteration is entered.
- **Backtrack**: A Step_Event kind recorded when the Matcher abandons the current path and resumes from an earlier choice point, or moves the match start to the next input position.
- **Trace**: The ordered list of all Step_Events from one Matcher run.
- **Advance_Counter**: The number of Advance Step_Events in one Trace.
- **Backtrack_Counter**: The number of Backtrack Step_Events in one Trace.
- **Total_Steps**: The sum of the Advance_Counter and the Backtrack_Counter, equal to the number of Step_Events in the Trace.
- **Step_Limit**: The fixed maximum Total_Steps the Matcher records in one run before stopping. Default value: 100,000; the design may tune this value.
- **Run_Result**: The output of one Matcher run: the Trace, the Advance_Counter, the Backtrack_Counter, and either a Match_Result or a "step limit reached" outcome.
- **Corridor**: The straight left-to-right drawing of a Pattern, with one Room per Atom and labelled spans for Groups, alternation, and quantifiers.
- **Room**: The drawing of one Atom in the Corridor.
- **Ghost**: The marker in a Corridor_View that shows the Room of the current Step_Event during replay.
- **Preset**: A built-in Pattern and Input pair that the user can load with one click.
- **Rewrite_Comparison**: The main demo: a built-in pair of Patterns, a Dangerous_Pattern `(a+)+$` and a Rewritten_Pattern `a+$`, together with one shared Demo_Input.
- **Dangerous_Pattern**: The Pattern in the Rewrite_Comparison that causes catastrophic backtracking: `(a+)+$`.
- **Rewritten_Pattern**: The Pattern in the Rewrite_Comparison that matches the same strings as the Dangerous_Pattern without nested quantifiers: `a+$`.
- **Demo_Input**: The shared Input of the Rewrite_Comparison: a short string of `a` characters followed by `!`, with the exact length fixed in design.
- **Reference_Examples**: The fixed list of Pattern and Input pairs, written into the Haunted_Regex test suite, on which the Matcher is compared with Native_RegExp.

## Requirements

### Requirement 1: Parse the regex Subset

**User Story:** As a developer, I want my regex parsed into a structure the tool understands, so that the ghost can walk it.

#### Acceptance Criteria

1. WHEN a Pattern containing only Subset syntax is provided, THE Parser SHALL return an AST.
2. THE Parser SHALL accept literal characters, escaped metacharacters (`\` followed by one of `\ ^ $ . | ? * + ( ) [ ] { } /` or `-`), `.`, character classes with single characters, ranges such as `a-z`, and leading `^` negation, greedy quantifiers `*`, `+`, and `?`, Groups `(...)`, alternation `|`, and anchors `^` and `$`.
3. THE Parser SHALL record a Source_Span on every AST node.
4. THE Parser SHALL give alternation lower precedence than concatenation, and concatenation lower precedence than quantifiers, matching Native_RegExp precedence.
5. IF the Pattern contains syntax outside the Subset (including lazy quantifiers, `{m,n}` quantifiers, escape classes such as `\d`, backreferences, lookaround, and `(?` group prefixes), THEN THE Parser SHALL return a Parse_Error that names the unsupported construct and gives its offset.
6. IF the Pattern is malformed (including an unclosed Group, an unmatched `)`, an unclosed character class, a quantifier with nothing to repeat, a reversed range such as `z-a`, or a trailing `\`), THEN THE Parser SHALL return a Parse_Error with the offset of the problem.
7. WHEN the Parser accepts a Pattern from the Reference_Examples, THE Native_RegExp constructor SHALL also accept the same Pattern without throwing.

### Requirement 2: Match with native-equivalent results on reference examples

**User Story:** As a developer, I want the ghost's verdict to be the same as the real JavaScript engine's, so that I can trust what the tool shows me.

#### Acceptance Criteria

1. WHEN an AST and an Input are provided, THE Matcher SHALL return a Run_Result.
2. THE Matcher SHALL try match start positions from index 0 to the Input length in increasing order and return the first match found, using greedy, leftmost-branch-first backtracking.
3. THE Matcher SHALL match `.` against any single UTF-16 code unit except a Line_Terminator.
4. THE Matcher SHALL match `^` only at Input index 0 and `$` only at the Input length.
5. WHEN a quantifier iteration matches an empty string, THE Matcher SHALL treat that iteration as failed, matching the Native_RegExp empty-check rule.
6. THE Reference_Examples SHALL contain every Preset, both Rewrite_Comparison Patterns paired with the Demo_Input, and at least one matching pair and one non-matching pair for each construct listed in Requirement 1 criterion 2.
7. FOR EACH Reference_Example, THE Matcher SHALL return a Match_Result equal to the result of Native_RegExp `exec` on the same Pattern and Input, comparing match or no match and the overall match start and end index.
8. THE Haunted_Regex test suite SHALL check criterion 7 with one example-based test per Reference_Example.

### Requirement 3: Record forward steps and backtracks

**User Story:** As a developer, I want every forward move and every turn-back of the matcher recorded and counted separately, so that I can replay exactly where it went and see how much work was wasted.

#### Acceptance Criteria

1. WHEN an Atom succeeds at the current input position, THE Matcher SHALL append an Advance Step_Event to the Trace.
2. WHEN the Matcher enters a Group, an alternation branch, or a quantifier iteration, THE Matcher SHALL append an Advance Step_Event to the Trace.
3. WHEN the Matcher abandons the current path and resumes from an earlier choice point, THE Matcher SHALL append a Backtrack Step_Event to the Trace.
4. WHEN the Matcher moves the match start to the next input position after a failed attempt, THE Matcher SHALL append a Backtrack Step_Event whose input position is the new start position.
5. THE Matcher SHALL give each Step_Event a sequence number starting at 1 and increasing by 1.
6. THE Matcher SHALL report an Advance_Counter equal to the number of Advance Step_Events in the Trace and a Backtrack_Counter equal to the number of Backtrack Step_Events in the Trace.
7. FOR EACH Reference_Example, running the Matcher twice SHALL produce identical Traces, identical counters, and identical Match_Results (determinism check).
8. FOR EACH Step_Event in the Trace of each Reference_Example, THE Step_Event input position SHALL be between 0 and the Input length inclusive, and THE Step_Event Source_Span SHALL lie within the Pattern (invariant check).

### Requirement 4: Stop at the Step_Limit

**User Story:** As a developer, I want a runaway pattern to stop at a fixed limit, so that the page stays usable when I try a dangerous regex.

#### Acceptance Criteria

1. IF Total_Steps reaches the Step_Limit before the Matcher finishes, THEN THE Matcher SHALL stop and return a Run_Result containing the Trace recorded so far, both counters, and a "step limit reached" outcome in place of a Match_Result.
2. IF the Matcher returns a "step limit reached" outcome, THEN THE Corridor_View SHALL display a message stating that the Step_Limit was reached, together with the Advance_Counter and the Backtrack_Counter recorded.
3. THE Haunted_Regex test suite SHALL include an automated test that runs the Dangerous_Pattern on an Input long enough to exceed the Step_Limit and checks that the Matcher returns a "step limit reached" outcome with Total_Steps equal to the Step_Limit.

### Requirement 5: Compare a dangerous pattern with its rewrite

**User Story:** As a developer, I want to run a dangerous regex and its rewrite on the same input side by side, so that I can see that both give the same answer while the rewrite wastes far fewer backtracks.

#### Acceptance Criteria

1. THE Comparison_View SHALL offer the Rewrite_Comparison, loadable with one click.
2. WHEN the user loads the Rewrite_Comparison, THE Comparison_View SHALL run the Matcher on the Dangerous_Pattern and on the Rewritten_Pattern, each against the Demo_Input.
3. THE Comparison_View SHALL display the two Corridor_Views side by side, the Dangerous_Pattern on one side and the Rewritten_Pattern on the other.
4. THE Comparison_View SHALL display, for each of the two runs, the Match_Result, the Advance_Counter, and the Backtrack_Counter.
5. THE Comparison_View SHALL provide one set of play, pause, step forward, step back, and reset controls that drives replay in both Corridor_Views at the same time.
6. WHEN one of the two replays reaches the last Step_Event before the other, THE Comparison_View SHALL keep the finished Corridor_View showing the final Step_Event and its Match_Result while the other replay continues.
7. THE Demo_Input SHALL be short enough that the Matcher finishes both Rewrite_Comparison runs below the Step_Limit.
8. THE Haunted_Regex test suite SHALL include an automated test that runs both Rewrite_Comparison Patterns on the Demo_Input and checks that both runs finish below the Step_Limit, that the two Match_Results are equal, and that the Backtrack_Counter of the Rewritten_Pattern run is lower than the Backtrack_Counter of the Dangerous_Pattern run.

### Requirement 6: Draw the Pattern as a straight corridor

**User Story:** As a developer, I want my regex drawn as a corridor of rooms, so that I can see its structure at a glance.

#### Acceptance Criteria

1. WHEN the Parser returns an AST for the entered Pattern, THE Corridor_View SHALL draw one Room per Atom, left to right in Source_Span order.
2. THE Corridor_View SHALL label each Room with the Pattern text of the Atom's Source_Span.
3. THE Corridor_View SHALL draw each Group, each alternation, and each quantifier as a labelled span above the Rooms the construct covers, with the label showing the construct type (`group`, `or`, `*`, `+`, or `?`).
4. THE Corridor_View SHALL display the Input as a row of character cells below the Corridor.
5. IF the Parser returns a Parse_Error, THEN THE Corridor_View SHALL display the Parse_Error message and highlight the Pattern character at the error offset.
6. WHEN the user edits the Pattern or the Input, THE Corridor_View SHALL redraw the Corridor for the new Pattern and Input.

### Requirement 7: Replay the Trace with a ghost

**User Story:** As a developer, I want to watch a ghost walk through the corridor step by step, so that I see where the match fails and where it turns back.

#### Acceptance Criteria

1. WHEN the user starts a run, THE Corridor_View SHALL run the Matcher on the current Pattern and Input and place the Ghost at the Room of Step_Event 1.
2. WHILE replay is playing, THE Corridor_View SHALL move the Ghost to the Room of each successive Step_Event at the speed the user selects, with at least the speeds 1, 10, 100, and 1,000 Step_Events per second.
3. THE Corridor_View SHALL provide play, pause, step forward, step back, and reset controls.
4. WHILE the Ghost is on a Step_Event, THE Corridor_View SHALL highlight the Input cell at the Step_Event input position.
5. WHILE the Ghost is on a Backtrack Step_Event, THE Corridor_View SHALL draw the Ghost in a visibly different state from an Advance Step_Event.
6. THE Corridor_View SHALL display the current Step_Event sequence number, the Advance_Counter and Backtrack_Counter up to the current Step_Event, and the final Advance_Counter and Backtrack_Counter of the run.
7. WHEN replay reaches the last Step_Event, THE Corridor_View SHALL display the Match_Result, showing the matched Input range for a match, or the Room and Input position of the furthest Advance for no match.
8. THE Corridor_View SHALL offer the following Presets, each loadable with one click:
   - a passing match: Pattern `^h(a|e)llo$` with Input `hello`;
   - a failing match: Pattern `^[a-z]+@[a-z]+\.com$` with Input `bob@mail.org`.

### Requirement 8: Run as a static web page

**User Story:** As a hackathon judge, I want to open the demo from a link with nothing to install or log in to, so that I can try it immediately.

#### Acceptance Criteria

1. THE Haunted_Regex SHALL run entirely in the browser with no server-side computation.
2. THE Haunted_Regex SHALL be written in TypeScript and build to static files that can be served from a static hosting service.
3. THE Haunted_Regex SHALL run in the current stable versions of Chrome, Firefox, and Safari.
