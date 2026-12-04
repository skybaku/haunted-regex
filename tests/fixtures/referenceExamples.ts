// Reference_Examples (Requirement 2.6): the fixed list of Pattern and Input pairs on
// which the Matcher is compared with native RegExp. Presets and the demo come from
// the shared fixtures module, so no demo literal is repeated here.

import { DANGEROUS_PATTERN, DEMO_INPUT, PRESETS, REWRITTEN_PATTERN } from "../../src/core/fixtures";

/** Constructs listed in Requirement 1.2. Each needs a matching and a non-matching pair. */
export const CONSTRUCTS = [
  "literal",
  "escaped metacharacter",
  "dot",
  "class",
  "class range",
  "negated class",
  "star",
  "plus",
  "optional",
  "group",
  "alternation",
  "start anchor",
  "end anchor",
] as const;
export type Construct = (typeof CONSTRUCTS)[number];

export interface ReferenceExample {
  name: string;
  pattern: string;
  input: string;
  /** The construct this pair exercises, if it is one of the per-construct pairs. */
  construct?: Construct;
  /** Expected native verdict for per-construct pairs; checked by the coverage test. */
  expects?: "match" | "no-match";
  /** Source of the pair, for the coverage test. */
  source?: "preset" | "demo";
}

const pair = (
  construct: Construct,
  pattern: string,
  matching: string,
  nonMatching: string,
): ReferenceExample[] => [
  { name: `${construct}: ${pattern} on ${JSON.stringify(matching)}`, pattern, input: matching, construct, expects: "match" },
  {
    name: `${construct}: ${pattern} on ${JSON.stringify(nonMatching)}`,
    pattern,
    input: nonMatching,
    construct,
    expects: "no-match",
  },
];

export const REFERENCE_EXAMPLES: readonly ReferenceExample[] = [
  ...PRESETS.map((p) => ({ name: `preset: ${p.label}`, pattern: p.pattern, input: p.input, source: "preset" as const })),
  { name: "demo: dangerous", pattern: DANGEROUS_PATTERN, input: DEMO_INPUT, source: "demo" },
  { name: "demo: rewritten", pattern: REWRITTEN_PATTERN, input: DEMO_INPUT, source: "demo" },

  ...pair("literal", "cat", "concatenate", "cart"),
  ...pair("escaped metacharacter", "a\\.b\\*", "xa.b*y", "axb*"),
  ...pair("dot", "a.c", "abc", "ac"),
  ...pair("class", "[xyz]+", "aazyb", "abc"),
  ...pair("class range", "[a-c][0-9]", "zb7", "d7"),
  ...pair("negated class", "[^0-9]", "123x", "4567"),
  ...pair("star", "ab*c", "ac", "abbd"),
  ...pair("plus", "ab+c", "abbbc", "ac"),
  ...pair("optional", "colou?r", "color", "colouur"),
  ...pair("group", "(ab)+c", "xababc", "aabbc"),
  ...pair("alternation", "cat|dog|bird", "hotdog", "cow"),
  ...pair("start anchor", "^ab", "abc", "cab"),
  ...pair("end anchor", "ab$", "cab", "abc"),

  // Leftmost start and greedy / leftmost-branch-first choices.
  { name: "leftmost-first alternation", pattern: "a|ab", input: "ab" },
  { name: "greedy star then backtrack", pattern: "a.*b", input: "aXbYbZ" },
  { name: "greedy optional", pattern: "ab?", input: "abb" },
  { name: "nested groups with alternation", pattern: "((a|b)c)+", input: "xacbcad" },
  { name: "empty branch", pattern: "a(|b)c", input: "ac" },
  { name: "empty pattern", pattern: "", input: "abc" },
  { name: "empty input with star", pattern: "a*", input: "" },
  { name: "empty input, plus", pattern: "a+", input: "" },
  { name: "anchors on empty input", pattern: "^$", input: "" },
  { name: "end anchor mid-input does not match", pattern: "a$b", input: "a b" },

  // `.` and Line_Terminators (Requirement 2.3).
  { name: "dot skips \\n", pattern: "a.b", input: "a\nb" },
  { name: "dot skips \\r", pattern: "a.b", input: "a\rb" },
  { name: "dot skips U+2028", pattern: "a.b", input: "a\u2028b" },
  { name: "dot skips U+2029", pattern: "a.b", input: "a\u2029b" },
  { name: "dot matches tab", pattern: "a.b", input: "a\tb" },
  { name: "negated class matches \\n", pattern: "a[^x]b", input: "a\nb" },
  { name: "dot star stops at a line end", pattern: ".*", input: "ab\ncd" },

  // Empty-iteration rule (Requirement 2.5).
  { name: "empty iteration: (a*)*", pattern: "(a*)*", input: "b" },
  { name: "empty iteration: (a*)* then b", pattern: "(a*)*b", input: "aab" },
  { name: "empty iteration: (a*)+ on empty input", pattern: "(a*)+", input: "" },
  { name: "empty iteration: (a?)+b", pattern: "(a?)+b", input: "aab" },
  { name: "empty iteration: (|a)+", pattern: "(|a)+", input: "aa" },
  { name: "empty iteration: (a|)*$", pattern: "(a|)*$", input: "aab" },
];
