// Instrumented backtracking matcher for the Haunted Regex Subset. Pure TypeScript: no DOM.
//
// Strategy: recursive matching over the AST with an explicit continuation `k`
// ("match the rest of the pattern from this input position"). A node calls `k`
// with each candidate end position in priority order; the first `k` that returns
// true wins. This gives native RegExp semantics: leftmost start, greedy
// quantifiers, leftmost-branch-first alternation.
//
// Instrumentation:
// - Advance: an atom (literal, dot, class, anchor) succeeds, or a group, an
//   alternation branch, or a quantifier iteration is entered.
// - Backtrack: an earlier choice point is resumed (next alternation branch, or a
//   quantifier giving up an iteration), or the start position moves on
//   (`inputPos` = the new start).
//
// Step limit: before recording an event, if Total_Steps already equals the limit,
// the run stops with `limit-reached`. So a stopped run has exactly `stepLimit`
// events, and a run that finishes in `stepLimit` events or fewer keeps its result.

import { STEP_LIMIT } from "./fixtures";
import type { Ast, ClassItem, Outcome, RunResult, SourceSpan, StepEvent, StepKind } from "./types";

export interface MatchOptions {
  stepLimit?: number;
}

type Cont = (pos: number) => boolean;

/** Internal control-flow signal; never escapes `match`. */
class LimitReached {}

function isLineTerminator(c: string): boolean {
  return c === "\n" || c === "\r" || c === "\u2028" || c === "\u2029";
}

function classMatches(items: ClassItem[], c: string): boolean {
  for (const item of items) {
    if (item.kind === "char" ? item.char === c : item.from <= c && c <= item.to) return true;
  }
  return false;
}

export function match(ast: Ast, input: string, opts: MatchOptions = {}): RunResult {
  const stepLimit = opts.stepLimit ?? STEP_LIMIT;
  const trace: StepEvent[] = [];
  let advanceCount = 0;
  let backtrackCount = 0;

  function record(kind: StepKind, span: SourceSpan, inputPos: number): void {
    if (trace.length >= stepLimit) throw new LimitReached();
    trace.push({ seq: trace.length + 1, kind, span, inputPos });
    if (kind === "advance") advanceCount++;
    else backtrackCount++;
  }

  /** Single-character atom: consume input[pos] if `test` accepts it. */
  function atom(span: SourceSpan, pos: number, test: (c: string) => boolean, k: Cont): boolean {
    if (pos >= input.length) return false;
    if (!test(input[pos])) return false;
    record("advance", span, pos);
    return k(pos + 1);
  }

  function m(node: Ast, pos: number, k: Cont): boolean {
    switch (node.kind) {
      case "literal": {
        const ch = node.char;
        return atom(node.span, pos, (c) => c === ch, k);
      }
      case "dot":
        return atom(node.span, pos, (c) => !isLineTerminator(c), k);
      case "class": {
        const { items, negated } = node;
        return atom(node.span, pos, (c) => classMatches(items, c) !== negated, k);
      }
      case "anchor": {
        const ok = node.at === "start" ? pos === 0 : pos === input.length;
        if (!ok) return false;
        record("advance", node.span, pos);
        return k(pos);
      }
      case "group":
        record("advance", node.span, pos);
        return m(node.body, pos, k);
      case "concat": {
        const parts = node.parts;
        const seq = (i: number, p: number): boolean =>
          i === parts.length ? k(p) : m(parts[i], p, (q) => seq(i + 1, q));
        return seq(0, pos);
      }
      case "alt": {
        const branches = node.branches;
        for (let i = 0; i < branches.length; i++) {
          if (i > 0) record("backtrack", branches[i].span, pos);
          record("advance", branches[i].span, pos);
          if (m(branches[i], pos, k)) return true;
        }
        return false;
      }
      case "quant":
        return quant(node.op, node.body, node.span, pos, k);
    }
  }

  /**
   * Greedy quantifier. Optional iterations (those beyond the minimum) apply the
   * empty-check rule: an iteration that ends where it started counts as failed,
   * as in ECMAScript RepeatMatcher. The single mandatory iteration of `+` is
   * exempt, matching native behavior (e.g. `(a*)+` matches "" in RegExp).
   */
  function quant(op: "*" | "+" | "?", body: Ast, span: SourceSpan, pos: number, k: Cont): boolean {
    // Zero-or-more optional iterations from `p`, then `k`.
    const star = (p: number): boolean => {
      record("advance", span, p);
      if (m(body, p, (q) => q !== p && star(q))) return true;
      record("backtrack", span, p);
      return k(p);
    };

    switch (op) {
      case "*":
        return star(pos);
      case "+":
        record("advance", span, pos);
        return m(body, pos, (q) => star(q));
      case "?":
        record("advance", span, pos);
        if (m(body, pos, (q) => q !== pos && k(q))) return true;
        record("backtrack", span, pos);
        return k(pos);
    }
  }

  let outcome: Outcome = { kind: "no-match" };
  try {
    for (let start = 0; start <= input.length; start++) {
      if (start > 0) record("backtrack", ast.span, start);
      let end = -1;
      const found = m(ast, start, (p) => {
        end = p;
        return true;
      });
      if (found) {
        outcome = { kind: "match", start, end };
        break;
      }
    }
  } catch (e) {
    if (!(e instanceof LimitReached)) throw e;
    outcome = { kind: "limit-reached" };
  }

  return { outcome, trace, advanceCount, backtrackCount };
}
