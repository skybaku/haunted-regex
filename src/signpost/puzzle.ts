import { isParseError, match, parse } from "../core";

export type Door = "A" | "AB";
export type Ticket = "ABC" | "AC";

export const BATCHES: readonly (readonly Ticket[])[] = [
  ["ABC", "AC", "ABC"],
  ["AC", "ABC", "AC"],
];
export const TURN_LIMIT = 1;

export function otherDoor(first: Door): Door {
  return first === "A" ? "AB" : "A";
}

export function routeTicket(ticket: Ticket, first: Door): { doors: Door[]; turns: number; escaped: boolean } {
  const pattern = `^(${first}|${otherDoor(first)})C$`;
  const ast = parse(pattern);
  if (isParseError(ast)) throw new Error(ast.message);

  const run = match(ast, ticket);
  const doors = [first];
  for (const step of run.trace) {
    if (step.kind !== "backtrack") continue;
    // On a branch retry, the matcher records the source span of the next door.
    const branch = pattern.slice(step.span.start, step.span.end);
    if (branch === "A" || branch === "AB") doors.push(branch);
  }
  return { doors, turns: doors.length - 1, escaped: run.outcome.kind === "match" };
}
