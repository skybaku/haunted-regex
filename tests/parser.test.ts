// Parser unit tests. Validates: Requirements 1.1, 1.2, 1.4, 1.5, 1.6

import { describe, expect, it } from "vitest";
import { isParseError, parse } from "../src/core";
import type { Ast, ParseError } from "../src/core";

function ok(pattern: string): Ast {
  const r = parse(pattern);
  if (isParseError(r)) throw new Error(`expected an AST for ${pattern}: ${r.message} @${r.offset}`);
  expect(() => new RegExp(pattern)).not.toThrow();
  return r;
}

function err(pattern: string): ParseError {
  const r = parse(pattern);
  if (!isParseError(r)) throw new Error(`expected a ParseError for ${pattern}`);
  return r;
}

/** Structure without spans, for shape assertions. */
function shape(a: Ast): unknown {
  switch (a.kind) {
    case "literal":
      return a.char;
    case "dot":
      return ".";
    case "anchor":
      return a.at === "start" ? "^" : "$";
    case "class":
      return { class: a.items, negated: a.negated };
    case "group":
      return { group: shape(a.body) };
    case "concat":
      return { concat: a.parts.map(shape) };
    case "alt":
      return { alt: a.branches.map(shape) };
    case "quant":
      return { [a.op]: shape(a.body) };
  }
}

describe("precedence", () => {
  it("ab|c* is alt(concat(a, b), star(c))", () => {
    expect(shape(ok("ab|c*"))).toEqual({ alt: [{ concat: ["a", "b"] }, { "*": "c" }] });
  });

  it("quantifiers bind to the preceding atom only", () => {
    expect(shape(ok("ab+"))).toEqual({ concat: ["a", { "+": "b" }] });
    expect(shape(ok("(ab)+"))).toEqual({ "+": { group: { concat: ["a", "b"] } } });
  });
});

describe("Subset syntax", () => {
  it("escaped metacharacters become literals", () => {
    for (const c of ["\\", "^", "$", ".", "|", "?", "*", "+", "(", ")", "[", "]", "{", "}", "/", "-"]) {
      expect(shape(ok(`\\${c}`))).toBe(c);
    }
  });

  it("dot and anchors", () => {
    expect(shape(ok("^.$"))).toEqual({ concat: ["^", ".", "$"] });
  });

  it("character classes: chars, ranges, negation, literal dashes and escapes", () => {
    expect(shape(ok("[abc]"))).toEqual({
      class: [
        { kind: "char", char: "a" },
        { kind: "char", char: "b" },
        { kind: "char", char: "c" },
      ],
      negated: false,
    });
    expect(shape(ok("[^a-z0-9]"))).toEqual({
      class: [
        { kind: "range", from: "a", to: "z" },
        { kind: "range", from: "0", to: "9" },
      ],
      negated: true,
    });
    expect(shape(ok("[-a]"))).toEqual({
      class: [
        { kind: "char", char: "-" },
        { kind: "char", char: "a" },
      ],
      negated: false,
    });
    expect(shape(ok("[a-]"))).toEqual({
      class: [
        { kind: "char", char: "a" },
        { kind: "char", char: "-" },
      ],
      negated: false,
    });
    expect(shape(ok("[\\]\\-.]"))).toEqual({
      class: [
        { kind: "char", char: "]" },
        { kind: "char", char: "-" },
        { kind: "char", char: "." },
      ],
      negated: false,
    });
    expect(shape(ok("[a-c-e]"))).toEqual({
      class: [
        { kind: "range", from: "a", to: "c" },
        { kind: "char", char: "-" },
        { kind: "char", char: "e" },
      ],
      negated: false,
    });
  });

  it("a class span covers the brackets", () => {
    const a = ok("x[a-z]+");
    expect(a.kind).toBe("concat");
    if (a.kind !== "concat") return;
    expect(a.parts[1].span).toEqual({ start: 1, end: 7 });
    if (a.parts[1].kind !== "quant") throw new Error("expected quant");
    expect(a.parts[1].body.span).toEqual({ start: 1, end: 6 });
  });

  it("the failing preset's pattern parses", () => {
    expect(shape(ok("^[a-z]+@[a-z]+\\.com$"))).toBeTruthy();
  });
});

describe("out-of-subset constructs (Requirement 1.5)", () => {
  it.each([
    ["a*?", /lazy quantifier/, 2],
    ["a+?", /lazy quantifier/, 2],
    ["a??", /lazy quantifier/, 2],
    ["a{2,3}", /\{m,n\} quantifier/, 1],
    ["x{2}", /\{m,n\} quantifier/, 1],
    ["\\d", /escape class '\\d'/, 0],
    ["a\\w", /escape class '\\w'/, 1],
    ["\\s+", /escape class '\\s'/, 0],
    ["[\\d]", /escape class '\\d' in a character class/, 1],
    ["(a)\\1", /backreference '\\1'/, 3],
    ["\\b", /word-boundary assertion/, 0],
    ["a(?=b)", /lookahead '\(\?='/, 1],
    ["a(?!b)", /negative lookahead/, 1],
    ["(?<=a)b", /lookbehind '\(\?<='/, 0],
    ["(?<!a)b", /negative lookbehind/, 0],
    ["(?:ab)", /non-capturing group/, 0],
    ["(?<n>a)", /named group/, 0],
  ])("%s is rejected and named", (pattern, message, offset) => {
    const e = err(pattern);
    expect(e.message).toMatch(/^Unsupported construct: /);
    expect(e.message).toMatch(message);
    expect(e.offset).toBe(offset);
  });

  it("empty classes are rejected", () => {
    expect(err("a[]").offset).toBe(1);
    expect(err("[^]").message).toMatch(/empty character class/);
  });
});

describe("malformed patterns (Requirement 1.6)", () => {
  it.each([
    ["a(b", /Unclosed group/, 1],
    ["ab)", /Unmatched '\)'/, 2],
    ["*a", /Nothing to repeat/, 0],
    ["a|+", /Nothing to repeat/, 2],
    ["a**", /Nothing to repeat/, 2],
    ["^*", /Nothing to repeat/, 1],
    ["[abc", /Unclosed character class/, 0],
    ["x[a-", /Unclosed character class/, 1],
    ["[z-a]", /Reversed range 'z-a'/, 1],
    ["ab[c9-0]", /Reversed range '9-0'/, 4],
    ["ab\\", /Trailing '\\'/, 2],
    ["[a\\", /Trailing '\\'/, 2],
  ])("%s gives an error at the right offset", (pattern, message, offset) => {
    const e = err(pattern);
    expect(e.message).toMatch(message);
    expect(e.offset).toBe(offset);
    expect(() => new RegExp(pattern)).toThrow();
  });
});
