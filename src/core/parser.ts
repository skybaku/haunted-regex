// Recursive-descent parser for the Haunted Regex Subset. Pure TypeScript: no DOM.
//
// Grammar (precedence lowest to highest: alternation, concatenation, quantifier):
//   alternation   = concatenation ("|" concatenation)*
//   concatenation = quantified*
//   quantified    = atom ("*" | "+" | "?")?
//   atom          = group | class | dot | anchor | escaped | literal
//   group         = "(" alternation ")"
//   class         = "[" "^"? classItem+ "]"
//   classItem     = classChar ("-" classChar)?   (a "-" first or last is literal)
//   classChar     = escaped | any char except "]" and "\"
//
// Shape conventions:
// - An alternation with a single branch is returned as that branch (no `alt` node).
// - A concatenation with a single part is returned as that part (no `concat` node).
// - An empty concatenation (e.g. `()`, `a|`) is a `concat` with no parts and an
//   empty span at its position.
//
// Anything outside the Subset (lazy quantifiers, `{m,n}`, escape classes such as
// `\d`, backreferences, lookaround and other `(?` groups) returns a ParseError that
// names the construct, so it is never silently misread. Empty classes `[]` and `[^]`
// are rejected too: their native meaning (match nothing / anything) is surprising.

import type { Ast, ClassItem, ParseError } from "./types";

/** Characters that may follow `\` in an escaped metacharacter. */
const ESCAPABLE = new Set([
  "\\", "^", "$", ".", "|", "?", "*", "+", "(", ")", "[", "]", "{", "}", "/", "-",
]);

const QUANTIFIERS = new Set(["*", "+", "?"]);

/** Names for escapes outside the Subset, so the error says what was found. */
function describeUnsupportedEscape(e: string): string {
  if ("dDwWsS".includes(e)) return `escape class '\\${e}'`;
  if (e === "b" || e === "B") return `word-boundary assertion '\\${e}'`;
  if (e >= "1" && e <= "9") return `backreference '\\${e}'`;
  if (e === "k") return "named backreference '\\k'";
  if (e === "p" || e === "P") return `Unicode property escape '\\${e}'`;
  if (e === "u" || e === "x" || e === "c" || e === "0") return `character escape '\\${e}'`;
  if ("fnrtv".includes(e)) return `control escape '\\${e}'`;
  return `escape '\\${e}'`;
}

/** Internal control-flow signal; never escapes `parse`. */
class ParseFailure {
  constructor(readonly error: ParseError) {}
}

function fail(message: string, offset: number): never {
  throw new ParseFailure({ kind: "parse-error", message, offset });
}

export function parse(pattern: string): Ast | ParseError {
  let pos = 0;

  const peek = (): string | undefined => pattern[pos];

  function parseAlternation(): Ast {
    const start = pos;
    const branches: Ast[] = [parseConcatenation()];
    while (peek() === "|") {
      pos++;
      branches.push(parseConcatenation());
    }
    if (branches.length === 1) return branches[0];
    return { kind: "alt", branches, span: { start, end: pos } };
  }

  function parseConcatenation(): Ast {
    const start = pos;
    const parts: Ast[] = [];
    for (;;) {
      const c = peek();
      if (c === undefined || c === "|" || c === ")") break;
      parts.push(parseQuantified());
    }
    if (parts.length === 1) return parts[0];
    return { kind: "concat", parts, span: { start, end: pos } };
  }

  function parseQuantified(): Ast {
    const start = pos;
    const atom = parseAtom();
    const c = peek();
    if (c === undefined || !QUANTIFIERS.has(c)) {
      if (c === "{") fail("Unsupported construct: {m,n} quantifier", pos);
      return atom;
    }
    if (atom.kind === "anchor") {
      fail(`Nothing to repeat: quantifier '${c}' follows an anchor`, pos);
    }
    const op = c as "*" | "+" | "?";
    pos++;
    const next = peek();
    if (next === "?") fail("Unsupported construct: lazy quantifier", pos);
    if (next !== undefined && QUANTIFIERS.has(next)) {
      fail(`Nothing to repeat: quantifier '${next}' follows a quantifier`, pos);
    }
    if (next === "{") fail("Unsupported construct: {m,n} quantifier", pos);
    return { kind: "quant", op, body: atom, span: { start, end: pos } };
  }

  /** One class character at `pos` (an escaped metacharacter or a plain char). */
  function parseClassChar(classStart: number): string {
    const c = peek();
    if (c === undefined) fail("Unclosed character class: missing ']'", classStart);
    if (c !== "\\") {
      pos++;
      return c;
    }
    const e = pattern[pos + 1];
    if (e === undefined) fail("Trailing '\\' with nothing to escape", pos);
    if (!ESCAPABLE.has(e)) fail(`Unsupported construct: ${describeUnsupportedEscape(e)} in a character class`, pos);
    pos += 2;
    return e;
  }

  function parseClass(): Ast {
    const start = pos;
    pos++; // "["
    let negated = false;
    if (peek() === "^") {
      negated = true;
      pos++;
    }
    if (peek() === "]") {
      fail(`Unsupported construct: empty character class '[${negated ? "^" : ""}]'`, start);
    }
    const items: ClassItem[] = [];
    for (;;) {
      const c = peek();
      if (c === undefined) fail("Unclosed character class: missing ']'", start);
      if (c === "]") break;
      const itemStart = pos;
      const from = parseClassChar(start);
      // A "-" between two class chars makes a range; first or last, it is literal.
      if (peek() === "-" && pattern[pos + 1] !== undefined && pattern[pos + 1] !== "]") {
        pos++; // "-"
        const to = parseClassChar(start);
        if (to < from) {
          fail(`Reversed range '${from}-${to}' in character class`, itemStart);
        }
        items.push({ kind: "range", from, to });
      } else {
        items.push({ kind: "char", char: from });
      }
    }
    pos++; // "]"
    return { kind: "class", negated, items, span: { start, end: pos } };
  }

  function parseAtom(): Ast {
    const start = pos;
    const c = peek() as string; // callers guarantee pos < pattern.length
    switch (c) {
      case "(": {
        if (pattern[pos + 1] === "?") {
          const a = pattern[pos + 2];
          const b = pattern[pos + 3];
          const what =
            a === "=" ? "lookahead '(?='"
            : a === "!" ? "negative lookahead '(?!'"
            : a === "<" && b === "=" ? "lookbehind '(?<='"
            : a === "<" && b === "!" ? "negative lookbehind '(?<!'"
            : a === "<" ? "named group '(?<name>'"
            : a === ":" ? "non-capturing group '(?:'"
            : "'(?' group prefix";
          fail(`Unsupported construct: ${what}`, pos);
        }
        pos++;
        const body = parseAlternation();
        if (peek() !== ")") fail("Unclosed group: missing ')'", start);
        pos++;
        return { kind: "group", body, span: { start, end: pos } };
      }
      case "*":
      case "+":
      case "?":
        return fail(`Nothing to repeat: quantifier '${c}' has no preceding atom`, pos);
      case "{":
        return fail("Unsupported construct: {m,n} quantifier", pos);
      case "[":
        return parseClass();
      case "^":
        pos++;
        return { kind: "anchor", at: "start", span: { start, end: pos } };
      case "$":
        pos++;
        return { kind: "anchor", at: "end", span: { start, end: pos } };
      case ".":
        pos++;
        return { kind: "dot", span: { start, end: pos } };
      case "\\": {
        const e = pattern[pos + 1];
        if (e === undefined) fail("Trailing '\\' with nothing to escape", pos);
        if (!ESCAPABLE.has(e)) fail(`Unsupported construct: ${describeUnsupportedEscape(e)}`, pos);
        pos += 2;
        return { kind: "literal", char: e, span: { start, end: pos } };
      }
      default:
        pos++;
        return { kind: "literal", char: c, span: { start, end: pos } };
    }
  }

  try {
    const ast = parseAlternation();
    // parseAlternation stops only at end of input or at a ')' with no open group.
    if (pos < pattern.length) fail("Unmatched ')'", pos);
    return ast;
  } catch (e) {
    if (e instanceof ParseFailure) return e.error;
    throw e;
  }
}
