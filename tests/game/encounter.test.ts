// "The Last Door": journeys read from real traces, and the rescue state machine.

import { describe, expect, it } from "vitest";
import { DEMO_INPUT } from "../../src/core";
import { Encounter, LAST_TILES, RESCUE_SIDE, createRaceData, findTurns, journey, turnsBy } from "../../src/game/race";

const j = (input: string, side: "left" | "right") => journey(createRaceData(input).lanes[side], input);

describe("journeys from real traces", () => {
  it("baseline: both ghosts are trapped at the last tile '!' and turn back", () => {
    for (const side of ["left", "right"] as const) {
      const r = j(DEMO_INPUT, side);
      expect(r.outcome.kind).toBe("no-match");
      expect(r.reachedDoor).toBe(false);
      expect(r.escaped).toBe(false);
      expect(r.blockedAt).toBe(DEMO_INPUT.length - 1);
      expect(DEMO_INPUT[r.blockedAt!]).toBe("!");
      expect(r.turns.length).toBeGreaterThan(0);
    }
    expect(j(DEMO_INPUT, "left").turns.length).toBe(254);
    expect(j(DEMO_INPUT, "right").turns.length).toBe(7);
  });

  it("the first big turn starts in front of the last tile", () => {
    const left = j(DEMO_INPUT, "left").firstBigTurn!;
    expect(left).toEqual({ peakIndex: 34, peakPos: 8, lowIndex: 40, lowPos: 6 });
    const right = j(DEMO_INPUT, "right").firstBigTurn!;
    expect(right).toEqual({ peakIndex: 17, peakPos: 8, lowIndex: 27, lowPos: 1 });
  });

  it("turns agree with the trace: the position really drops at each one", () => {
    const lane = createRaceData(DEMO_INPUT).lanes.left;
    for (const t of findTurns(lane.run).slice(0, 20)) {
      expect(lane.run.trace[t.peakIndex + 1].inputPos).toBeLessThan(lane.run.trace[t.peakIndex].inputPos);
      expect(lane.run.trace[t.lowIndex].inputPos).toBe(t.lowPos);
    }
    const turns = findTurns(lane.run);
    expect(turnsBy(turns, 0)).toBe(0);
    expect(turnsBy(turns, lane.length - 1)).toBe(turns.length);
  });

  it("tile 'b' keeps the ghost trapped; tile 'a' lets it walk straight out", () => {
    const b = j("aaaaaaaab", RESCUE_SIDE);
    expect(b.escaped).toBe(false);
    expect(b.blockedAt).toBe(8);
    expect(b.steps).toBe(3553);
    const a = j("aaaaaaaaa", RESCUE_SIDE);
    expect(a.outcome).toEqual({ kind: "match", start: 0, end: 9 });
    expect(a.escaped).toBe(true);
    expect(a.turns).toEqual([]);
    expect(a.steps).toBe(27);
    expect(a.blockedAt).toBeNull();
  });

  it("exactly one offered tile achieves the objective", () => {
    const winners = LAST_TILES.filter((t) => j(DEMO_INPUT.slice(0, -1) + t, RESCUE_SIDE).escaped);
    expect(winners).toEqual(["a"]);
  });
});

describe("Encounter", () => {
  const finish = (e: Encounter) => {
    e.game.advanceTo(e.game.data.length - 1);
    expect(e.game.phase).toBe("done");
  };

  it("opening: predict, pull, race to the end, then rescue with the original input", () => {
    const e = new Encounter();
    expect(e.canPull()).toBe(false);
    e.game.predict("right");
    expect(e.pull()).toBe(true);
    expect(e.beginRescue()).toBe(false);
    finish(e);
    expect(e.beginRescue()).toBe(true);
    expect(e.stage).toBe("rescue");
    expect(e.input).toBe(DEMO_INPUT);
    expect(e.canPull()).toBe(false);
  });

  it("rescue: choosing a tile changes the real input and the lever needs no prediction", () => {
    const e = new Encounter();
    e.game.predict("left");
    e.pull();
    finish(e);
    e.beginRescue();
    expect(e.chooseTile("z")).toBe(false);
    expect(e.chooseTile("b")).toBe(true);
    expect(e.input).toBe("aaaaaaaab");
    expect(e.changedIndex).toBe(8);
    expect(e.chooseTile("a")).toBe(true);
    expect(e.input).toBe("aaaaaaaaa");
    expect(e.pull()).toBe(true);
    expect(e.chooseTile("b")).toBe(false);
    finish(e);
    expect(e.settle()!.escaped).toBe(true);
    expect(e.tried.get("a")).toBe(true);
  });

  it("failure then 'try the other character' then success, then replay from the start", () => {
    const e = new Encounter();
    e.game.predict("right");
    e.pull();
    finish(e);
    e.beginRescue();
    e.chooseTile("b");
    e.pull();
    finish(e);
    expect(e.settle()!.escaped).toBe(false);
    expect(e.otherTile()).toBe("a");
    expect(e.retry("a")).toBe(true);
    expect(e.pull()).toBe(true);
    finish(e);
    expect(e.settle()!.escaped).toBe(true);
    expect([...e.tried]).toEqual([
      ["b", false],
      ["a", true],
    ]);
    expect(e.retry("b")).toBe(true); // replay after success is allowed
    e.restart();
    expect(e.stage).toBe("opening");
    expect(e.input).toBe(DEMO_INPUT);
    expect(e.game.needsGuess).toBe(true);
  });
});
