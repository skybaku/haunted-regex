// Property 3: Every AST node has an in-range Source_Span. Validates: Requirement 1.3

import { describe, expect, it } from "vitest";
import { isParseError, parse } from "../src/core";
import type { Ast } from "../src/core";
import { REFERENCE_EXAMPLES } from "./fixtures/referenceExamples";

function* nodes(a: Ast): Generator<Ast> {
  yield a;
  if (a.kind === "group" || a.kind === "quant") yield* nodes(a.body);
  if (a.kind === "concat") for (const p of a.parts) yield* nodes(p);
  if (a.kind === "alt") for (const b of a.branches) yield* nodes(b);
}

describe("Property 3: every AST node has an in-range Source_Span", () => {
  it.each(REFERENCE_EXAMPLES.map((e) => [e.name, e.pattern] as const))("%s", (_name, pattern) => {
    const ast = parse(pattern);
    if (isParseError(ast)) throw new Error(ast.message);
    for (const n of nodes(ast)) {
      expect(n.span.start).toBeGreaterThanOrEqual(0);
      expect(n.span.start).toBeLessThanOrEqual(n.span.end);
      expect(n.span.end).toBeLessThanOrEqual(pattern.length);
    }
  });
});
