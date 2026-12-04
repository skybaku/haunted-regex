import { describe, expect, it } from "vitest";
import { BATCHES, TURN_LIMIT, otherDoor, routeTicket } from "../../src/signpost/puzzle";
import type { Door, Ticket } from "../../src/signpost/puzzle";

describe("signpost routes", () => {
  const routes: { ticket: Ticket; first: Door; doors: Door[]; turns: number }[] = [
    { ticket: "ABC", first: "A", doors: ["A", "AB"], turns: 1 },
    { ticket: "ABC", first: "AB", doors: ["AB"], turns: 0 },
    { ticket: "AC", first: "A", doors: ["A"], turns: 0 },
    { ticket: "AC", first: "AB", doors: ["AB", "A"], turns: 1 },
  ];
  it.each(routes)("$ticket with $first first", ({ ticket, first, doors, turns }) => {
    expect(routeTicket(ticket, first)).toEqual({ doors, turns, escaped: true });
  });

  it("each batch has exactly one sign that meets the turn limit, and it changes between batches", () => {
    expect(BATCHES).toEqual([["ABC", "AC", "ABC"], ["AC", "ABC", "AC"]]);
    expect(TURN_LIMIT).toBe(1);
    const winningDoors: Door[] = ["AB", "A"];
    BATCHES.forEach((tickets, index) => {
      const turns = (door: Door) => tickets.reduce((sum, ticket) => sum + routeTicket(ticket, door).turns, 0);
      expect(turns(winningDoors[index])).toBe(TURN_LIMIT);
      expect(turns(otherDoor(winningDoors[index]))).toBe(2);
    });
  });
});
