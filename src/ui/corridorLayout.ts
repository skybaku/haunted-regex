// Corridor layout model: turns an AST into Rooms and labelled spans. Pure TypeScript:
// no DOM imports, so tests can use it in Node.
//
// - One Room per Atom (literal, dot, class, anchor), ordered by `span.start`,
//   labelled with the Pattern text of the Atom's span (Requirements 6.1, 6.2).
// - One labelled span per group (`group`), alternation (`or`) and quantifier
//   (`*`, `+`, `?`), with the inclusive range of Room indices it covers and its
//   nesting depth among labelled spans, outermost = 0 (Requirement 6.3).
//   Concatenations and individual alternation branches are not labelled.
// - A labelled span that covers no Room (e.g. `()`) has `lastRoom = firstRoom - 1`,
//   where `firstRoom` is the index of the first Room after it (the insertion point).

import type { Ast, SourceSpan, StepEvent } from "../core";

export type AtomKind = "literal" | "dot" | "class" | "anchor";
export type SpanLabel = "group" | "or" | "*" | "+" | "?";

export interface Room {
  index: number;
  kind: AtomKind;
  /** `pattern.slice(span.start, span.end)`. */
  label: string;
  span: SourceSpan;
}

export interface LabelledSpan {
  label: SpanLabel;
  span: SourceSpan;
  /** First covered Room index (inclusive). */
  firstRoom: number;
  /** Last covered Room index (inclusive). `lastRoom < firstRoom` means no Room covered. */
  lastRoom: number;
  /** Number of labelled ancestors; outermost = 0. */
  depth: number;
}

export interface CorridorLayout {
  rooms: Room[];
  /** Pre-order: an enclosing span comes before the spans nested inside it. */
  spans: LabelledSpan[];
  /**
   * Room for a step's span: the first Room whose start is at or after `span.start`
   * (for an Atom span that is its own Room; for a group, branch, quantifier,
   * concatenation or the whole pattern it is the first Room covered, or the nearest
   * Room after an empty span). Falls back to the last Room, or -1 with no Rooms.
   */
  roomIndexForSpan(span: SourceSpan): number;
}

export interface RoomTally {
  forward: number;
  back: number;
}

export function layoutCorridor(ast: Ast, pattern: string): CorridorLayout {
  const atoms: { kind: AtomKind; span: SourceSpan }[] = [];
  const pending: { label: SpanLabel; span: SourceSpan; depth: number }[] = [];

  const walk = (node: Ast, depth: number): void => {
    switch (node.kind) {
      case "literal":
      case "dot":
      case "class":
      case "anchor":
        atoms.push({ kind: node.kind, span: node.span });
        return;
      case "group":
        pending.push({ label: "group", span: node.span, depth });
        walk(node.body, depth + 1);
        return;
      case "quant":
        pending.push({ label: node.op, span: node.span, depth });
        walk(node.body, depth + 1);
        return;
      case "alt":
        pending.push({ label: "or", span: node.span, depth });
        for (const b of node.branches) walk(b, depth + 1);
        return;
      case "concat":
        for (const p of node.parts) walk(p, depth);
        return;
    }
  };
  walk(ast, 0);

  // The walk already visits atoms in source order; sort to make that explicit.
  atoms.sort((a, b) => a.span.start - b.span.start);
  const rooms: Room[] = atoms.map((a, index) => ({
    index,
    kind: a.kind,
    label: pattern.slice(a.span.start, a.span.end),
    span: a.span,
  }));

  // firstAtOrAfter[p] = index of the first Room with start >= p (rooms.length if none),
  // for p in 0..maxPos. Makes every lookup O(1).
  const maxPos = Math.max(pattern.length, ...rooms.map((r) => r.span.end));
  const firstAtOrAfter = new Int32Array(maxPos + 1);
  {
    let r = rooms.length;
    for (let p = maxPos; p >= 0; p--) {
      while (r > 0 && rooms[r - 1].span.start >= p) r--;
      firstAtOrAfter[p] = r;
    }
  }
  const firstFrom = (p: number): number =>
    p <= 0 ? firstAtOrAfter[0] : p > maxPos ? rooms.length : firstAtOrAfter[p];

  const spans: LabelledSpan[] = pending.map(({ label, span, depth }) => {
    const firstRoom = firstFrom(span.start);
    // Rooms with start < span.end lie inside the span (Atoms never straddle a span edge).
    const lastRoom = firstFrom(span.end) - 1;
    return { label, span, firstRoom, lastRoom, depth };
  });

  const roomIndexForSpan = (span: SourceSpan): number => {
    if (rooms.length === 0) return -1;
    const i = firstFrom(span.start);
    return i < rooms.length ? i : rooms.length - 1;
  };

  return { rooms, spans, roomIndexForSpan };
}

/**
 * Per-Room counts of Step_Events, mapping each event to a Room with
 * `roomIndexForSpan`: advance -> forward, backtrack -> back. O(trace length).
 * With at least one Room, the sums equal the run's advanceCount and backtrackCount.
 */
export function tallyDirections(layout: CorridorLayout, trace: readonly StepEvent[]): RoomTally[] {
  const n = layout.rooms.length;
  const forward = new Int32Array(n);
  const back = new Int32Array(n);
  for (const ev of trace) {
    const i = layout.roomIndexForSpan(ev.span);
    if (i < 0) continue;
    if (ev.kind === "advance") forward[i]++;
    else back[i]++;
  }
  const out: RoomTally[] = new Array(n);
  for (let i = 0; i < n; i++) out[i] = { forward: forward[i], back: back[i] };
  return out;
}
