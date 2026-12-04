// Core types for Haunted Regex. Pure TypeScript: no DOM types or imports.

// ---- Source positions ----

/** UTF-16 offsets into the pattern, end exclusive. */
export interface SourceSpan {
  start: number;
  end: number;
}

// ---- AST ----

export type ClassItem =
  | { kind: "char"; char: string }
  | { kind: "range"; from: string; to: string };

export type Ast =
  | { kind: "literal"; char: string; span: SourceSpan }
  | { kind: "dot"; span: SourceSpan }
  | { kind: "anchor"; at: "start" | "end"; span: SourceSpan } // ^ or $
  | { kind: "class"; negated: boolean; items: ClassItem[]; span: SourceSpan }
  | { kind: "group"; body: Ast; span: SourceSpan } // grouping only
  | { kind: "concat"; parts: Ast[]; span: SourceSpan }
  | { kind: "alt"; branches: Ast[]; span: SourceSpan }
  | { kind: "quant"; op: "*" | "+" | "?"; body: Ast; span: SourceSpan };

// ---- Parse errors ----

export interface ParseError {
  kind: "parse-error";
  /** Names the unsupported or malformed construct. */
  message: string;
  /** UTF-16 offset in the pattern where the problem was detected. */
  offset: number;
}

/** Narrows a `parse` result to a ParseError. */
export function isParseError(value: Ast | ParseError): value is ParseError {
  return value.kind === "parse-error";
}

// ---- Trace ----

export type StepKind = "advance" | "backtrack";

export interface StepEvent {
  /** 1-based, contiguous. */
  seq: number;
  kind: StepKind;
  /** Span of the AST node involved, within the pattern. */
  span: SourceSpan;
  /** Input position, 0..input.length inclusive. */
  inputPos: number;
}

// ---- Run result ----

export type MatchResult =
  | { kind: "match"; start: number; end: number }
  | { kind: "no-match" };

/** `limit-reached` is a distinct variant, never folded into `no-match`. */
export type Outcome = MatchResult | { kind: "limit-reached" };

export interface RunResult {
  outcome: Outcome;
  trace: StepEvent[];
  /** Equals the number of `advance` events in `trace`. */
  advanceCount: number;
  /** Equals the number of `backtrack` events in `trace`. */
  backtrackCount: number;
}
