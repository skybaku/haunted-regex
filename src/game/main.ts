// Haunted Regex 3D mode: "The Last Door", a one-room encounter in plain WebGL.
//
// Opening: the player stands in a hall facing two hallways, predicts which ghost
// finishes first, and pulls a lever. Both ghosts replay the real Matcher traces of
// the fixed Rewrite_Comparison through one ReplayController. A ghost stands on the
// tile of its trace's current input position, so forward steps carry it deeper and
// backtracks pull it back. The first big turn-back is slowed down, its turning tile
// flashes, and a short trail shows how far the ghost retreats. Neither ghost gets
// through its door: both are trapped at the last tile.
//
// Rescue: the player swaps the last input character for one of two tiles and pulls
// the lever again, aiming to get the left ghost through the last door without ever
// turning back. Outcomes, turn-backs and counts all come from the Matcher. If WebGL
// is unavailable, the page shows a link to the 2D comparison instead.

import { box, cylinder, sphere } from "./geometry";
import {
  chain,
  direction,
  invert,
  lookAt,
  multiply,
  normalize,
  perspective,
  place,
  rayAabb,
  rotationX,
  rotationY,
  scaling,
  transformPoint,
  translation,
} from "./math3d";
import type { Mat4, Vec3 } from "./math3d";
import { Encounter, RESCUE_SIDE, SIDES, turnsBy } from "./race";
import type { Journey, RaceEvent, Side, Turn } from "./race";
import { createRenderer } from "./renderer";
import type { DrawItem, Light, Mesh, Renderer } from "./renderer";
import { describeOutcome } from "../ui/comparisonView";
import { ReplayController } from "../ui/replayController";
import type { ReplaySpeed } from "../ui/replayController";

// ---- World layout -------------------------------------------------------------
const TILE = 2.2;
// The hallways sit side by side behind one shared wall, so from the hall each fills
// its half of the view all the way to its door.
const LANE_X: Record<Side, number> = { left: -1.6, right: 1.6 };
const LEVER: Vec3 = [3.3, 0, 4.6];
const PEDESTAL_X = [-0.75, 0.75];
const PEDESTAL_Z = 6.0;
const CORRIDOR_W = 3;
const CORRIDOR_H = 3.2;
const tileZ = (i: number): number => -2 - i * TILE;
const doorZ = (len: number): number => tileZ(len) - TILE / 2 - 0.1;
const SPEEDS: ReplaySpeed[] = [10, 100, 1000];
/** Speed while a ghost makes its first big turn-back, so a first-time player can follow it. */
const SLOW: ReplaySpeed = 10;
/** Seconds between pulling the lever and the ghosts setting off. */
const START_DELAY = 1.1;
interface View {
  pos: Vec3;
  yaw: number;
  pitch: number;
}
const HALL_VIEW: View = { pos: [0, 1.8, 9.2], yaw: 0.04, pitch: -0.07 };
// The hallways have no ceiling: during a race the camera rises over the front wall
// and its signs and looks down at the far end, where the ghosts turn back and the
// last door is. The glide clears the wall top before it crosses the wall.
const RACE_VIEW: View = { pos: [0, 9.5, -1.5], yaw: 0, pitch: -0.45 };
const OVERHEAD_VIEW: View = { pos: [0, 15, 5], yaw: 0, pitch: -1.0 };
/** While swapping the last tile: over the hallways, looking at the stuck point. */
const CHOICE_VIEW: View = { pos: [0, 8.5, -6.5], yaw: 0, pitch: -0.62 };

const COLORS = {
  stone: [0.2, 0.17, 0.23] as Vec3,
  wall: [0.24, 0.19, 0.27] as Vec3,
  wood: [0.42, 0.27, 0.15] as Vec3,
  door: [0.26, 0.15, 0.08] as Vec3,
  warm: [1.0, 0.68, 0.32] as Vec3,
  iron: [0.3, 0.3, 0.34] as Vec3,
  knob: [0.85, 0.2, 0.22] as Vec3,
  eye: [0.04, 0.02, 0.07] as Vec3,
  red: [1.0, 0.3, 0.36] as Vec3,
  gold: [1.0, 0.84, 0.36] as Vec3,
  ghostIdle: [0.86, 0.86, 1.0] as Vec3,
  ghostForward: [0.78, 1.0, 0.84] as Vec3,
  ghostBack: [1.0, 0.42, 0.5] as Vec3,
  ghostTrapped: [0.42, 0.47, 0.66] as Vec3,
  ghostEscaped: [1.0, 0.86, 0.45] as Vec3,
};

// ---- DOM helpers ----------------------------------------------------------------
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className: string, text: string, action: string): HTMLButtonElement {
  const b = el("button", className, text);
  b.type = "button";
  b.dataset.action = action;
  return b;
}

const fmt = (n: number): string => n.toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`;

// ---- HUD ----------------------------------------------------------------------------
interface LaneHud {
  root: HTMLElement;
  state: HTMLElement;
  step: HTMLElement;
  advances: HTMLElement;
  backtracks: HTMLElement;
  turns: HTMLElement;
  bar: HTMLElement;
}

interface Hud {
  root: HTMLElement;
  lanes: Record<Side, LaneHud>;
  objective: HTMLElement;
  prompt: HTMLElement;
  callout: HTMLElement;
  choices: Record<Side, HTMLButtonElement>;
  tiles: Map<string, HTMLButtonElement>;
  pull: HTMLButtonElement;
  skip: HTMLButtonElement;
  speed: HTMLButtonElement;
  reveal: HTMLElement;
  detail: HTMLElement;
  next: HTMLButtonElement;
  other: HTMLButtonElement;
  restart: HTMLButtonElement;
  view: HTMLButtonElement;
}

function buildHud(enc: Encounter): Hud {
  const root = el("div", "hud");
  const top = el("header", "hud-top");
  const title = el("h1", "hud-title", "👻 Haunted Regex · The Last Door");
  const back = el("a", "hud-link", "← 2D view");
  back.href = "./index.html";
  const view = button("hud-btn", "Overhead view (V)", "view");
  const signpost = el("a", "hud-link", "Room 2 · The Signpost at the Fork →");
  signpost.href = "./signpost.html";
  top.append(title, back, signpost, view);

  const lanesEl = el("div", "hud-lanes");
  const lanes = {} as Record<Side, LaneHud>;
  for (const side of SIDES) {
    const l = enc.game.data.lanes[side];
    const card = el("section", "hud-lane");
    card.dataset.side = side;
    card.setAttribute("aria-label", `${l.title} status`);
    const head = el("div", "hud-lane-head");
    head.append(el("h2", "hud-lane-title", l.title), el("code", "hud-lane-pattern", l.pattern));
    const state = el("p", "hud-state");
    const step = el("p", "hud-step");
    const counts = el("p", "hud-counts");
    const advances = el("span", "hud-adv");
    const backtracks = el("span", "hud-back");
    const turns = el("span", "hud-turns");
    counts.append(advances, document.createTextNode("  "), backtracks, document.createTextNode("  "), turns);
    const progress = el("div", "hud-progress");
    const bar = el("div", "hud-progress-bar");
    progress.append(bar);
    card.append(head, state, step, counts, progress);
    lanesEl.append(card);
    lanes[side] = { root: card, state, step, advances, backtracks, turns, bar };
  }

  const callout = el("p", "hud-callout");
  callout.setAttribute("aria-live", "polite");

  const panel = el("section", "hud-panel");
  panel.setAttribute("aria-label", "Game controls");
  const objective = el("p", "hud-objective");
  const prompt = el("h2", "hud-prompt");
  const choiceRow = el("div", "hud-row");
  const choices = {} as Record<Side, HTMLButtonElement>;
  for (const [side, key] of [["left", "1"], ["right", "2"]] as const) {
    const b = button("hud-btn hud-choice", `${enc.game.data.lanes[side].title} (${key})`, `choose-${side}`);
    b.setAttribute("aria-pressed", "false");
    choices[side] = b;
    choiceRow.append(b);
  }
  const tiles = new Map<string, HTMLButtonElement>();
  enc.tiles.forEach((t, i) => {
    const b = button("hud-btn hud-tile", "", `tile-${t}`);
    b.dataset.tile = t;
    b.setAttribute("aria-pressed", "false");
    b.setAttribute("aria-label", `Swap in tile ${t} (key ${i + 1})`);
    b.append(el("span", "hud-tile-char", t), el("span", "hud-tile-key", `key ${i + 1}`));
    tiles.set(t, b);
    choiceRow.append(b);
  });
  const pull = button("hud-btn hud-primary", "⟳ Pull the lever (E)", "pull");
  choiceRow.append(pull);
  const reveal = el("p", "hud-reveal");
  reveal.setAttribute("aria-live", "polite");
  const detail = el("p", "hud-agree");
  const next = button("hud-btn hud-primary", "", "next");
  const other = button("hud-btn", "", "other");
  const skip = button("hud-btn", "⏭ Skip to the end (K)", "skip");
  const speed = button("hud-btn", "", "speed");
  const restart = button("hud-btn", "", "replay");
  const row2 = el("div", "hud-row");
  row2.append(next, other, skip, speed, restart);
  panel.append(objective, prompt, choiceRow, reveal, detail, row2);

  const help = el(
    "p",
    "hud-help",
    "Drag to look · WASD / arrows to move · 1 / 2 choose · E or Enter pulls the lever · K skip · F speed · V view · R start over",
  );
  root.append(top, lanesEl, callout, panel, help);
  return { root, lanes, objective, prompt, callout, choices, tiles, pull, skip, speed, reveal, detail, next, other, restart, view };
}

// ---- Scene -----------------------------------------------------------------------
interface Scene {
  meshes: { box: Mesh; sphere: Mesh; cylinder: Mesh };
  statics: DrawItem[];
  staticLights: Light[];
  text(lines: string[], opts?: { width?: number; height?: number; bg?: string; fg?: string }): WebGLTexture;
}

function buildScene(r: Renderer, len: number): Scene {
  const meshes = { box: r.mesh(box()), sphere: r.mesh(sphere()), cylinder: r.mesh(cylinder()) };
  const items: DrawItem[] = [];
  const add = (center: Vec3, size: Vec3, color: Vec3, emissive = 0, texture: WebGLTexture | null = null): void => {
    items.push({ mesh: meshes.box, model: place(center, size), color, emissive, texture });
  };
  const textures = new Map<string, WebGLTexture>();
  const text: Scene["text"] = (lines, opts = {}) => {
    const key = JSON.stringify([lines, opts]);
    let t = textures.get(key);
    if (!t) {
      t = r.textTexture(lines, opts);
      textures.set(key, t);
    }
    return t;
  };

  // Hall: floor, back and side walls, and a front wall with two doorways.
  add([0, -0.05, 5], [16, 0.1, 10], COLORS.stone);
  add([0, 2.25, 10], [16, 4.5, 0.2], COLORS.wall);
  for (const x of [-8, 8]) add([x, 2.25, 5], [0.2, 4.5, 10], COLORS.wall);
  for (const cx of [-5.55, 5.55]) add([cx, 2.25, 0], [4.9, 4.5, 0.3], COLORS.wall);
  add([0, 3.85, 0], [6.2, 1.3, 0.3], COLORS.wall); // lintel over both doorways
  for (const px of [-3.1, 0, 3.1]) add([px, CORRIDOR_H / 2, 0.08], [0.3, CORRIDOR_H, 0.4], COLORS.wood, 0.15);

  const lights: Light[] = [
    { pos: [-5, 3.6, 6], color: [2.2, 1.35, 0.6] },
    { pos: [5, 3.6, 6], color: [2.2, 1.35, 0.6] },
  ];

  const end = doorZ(len);
  for (const side of SIDES) {
    const x = LANE_X[side];
    const length = -end;
    add([x, CORRIDOR_H + 0.05, 0.08], [CORRIDOR_W + 0.2, 0.22, 0.4], COLORS.wood, 0.15);
    const sign = text([side === "left" ? "LEFT HALL" : "RIGHT HALL", side === "left" ? "(a+)+$" : "a+$"]);
    add([x, 3.9, 0.2], [2.7, 0.7, 0.04], [1, 1, 1], 0.75, sign);
    // Corridor shell and end wall.
    add([x, -0.1, end / 2], [CORRIDOR_W, 0.1, length], COLORS.stone);
    for (const dx of [-1.5, 1.5]) add([x + dx, CORRIDOR_H / 2, end / 2], [0.2, CORRIDOR_H, length], COLORS.wall);
    add([x, CORRIDOR_H / 2, end - 0.1], [CORRIDOR_W, CORRIDOR_H, 0.2], COLORS.wall);
    // The last door: a warm frame and a sign above it.
    for (const dx of [-0.78, 0.78]) add([x + dx, 1.2, end + 0.1], [0.2, 2.4, 0.2], COLORS.wood, 0.25);
    add([x, 2.45, end + 0.1], [1.76, 0.2, 0.2], COLORS.wood, 0.25);
    add([x, 2.9, end + 0.02], [1.6, 0.42, 0.04], [1, 1, 1], 0.8, text(["THE LAST DOOR"], { width: 512, height: 128 }));
    // Wall sconces every other tile.
    for (let i = 0; i <= len; i += 2) {
      const sx = i % 4 === 0 ? x - 1.38 : x + 1.38;
      add([sx, 2.35, tileZ(i)], [0.1, 0.32, 0.22], COLORS.warm, 1.0);
    }
    lights.push({ pos: [x, 2.6, tileZ(2)], color: [1.6, 0.95, 0.45] });
  }

  // Lever stand to the right of the doorways, clear of the view down the corridors.
  const [lx, , lz] = LEVER;
  add([lx, 0.5, lz], [0.9, 1.0, 0.6], COLORS.iron);
  add([lx, 1.02, lz], [0.3, 0.06, 0.5], COLORS.eye);
  add([lx, 0.55, lz + 0.32], [0.8, 0.42, 0.03], [1, 1, 1], 0.7, text(["PULL", "(E)"], { width: 256, height: 128 }));
  add([0, 3.8, 9.88], [3.6, 1.1, 0.04], [1, 1, 1], 0.7, text(["GET A GHOST", "THROUGH THE DOOR"], { width: 512, height: 160 }));

  return { meshes, statics: items, staticLights: lights, text };
}

// ---- Game -------------------------------------------------------------------------
interface GhostState {
  z: number;
  facing: number;
  door: number;
  finishedAt: number | null;
  turnSeenAt: number | null;
  turnDoneAt: number | null;
}

export type StartResult = "3d" | "fallback";

/** Mounts the game into the page. Returns "fallback" when WebGL is unavailable. */
export function startGame(doc: Document = document): StartResult {
  const canvas = doc.getElementById("scene") as HTMLCanvasElement | null;
  const hudHost = doc.getElementById("hud-host");
  const fallback = doc.getElementById("fallback");
  const renderer = canvas ? createRenderer(canvas) : null;
  if (!canvas || !hudHost || !renderer) {
    canvas?.setAttribute("hidden", "");
    fallback?.removeAttribute("hidden");
    doc.body.dataset.mode = "fallback";
    return "fallback";
  }
  doc.body.dataset.mode = "3d";

  const enc = new Encounter();
  const baseline = {
    left: enc.journey("left"),
    right: enc.journey("right"),
  };
  const len = enc.baseInput.length;
  const scene = buildScene(renderer, len);
  const hud = buildHud(enc);
  hudHost.append(hud.root);

  // Journeys for the current round, recomputed when the input changes.
  let journeys: Record<Side, Journey> = { ...baseline };
  const refreshJourneys = (): void => {
    journeys = { left: enc.journey("left"), right: enc.journey("right") };
  };

  // Camera, with an eased move toward a target view unless the player takes over.
  const cam: View = { pos: [...HALL_VIEW.pos] as Vec3, yaw: HALL_VIEW.yaw, pitch: HALL_VIEW.pitch };
  let camTarget: View | null = null;
  let overhead = false;
  const glideTo = (v: View): void => {
    if (overhead) return;
    camTarget = { pos: [...v.pos] as Vec3, yaw: v.yaw, pitch: v.pitch };
  };

  let speedIndex = 1;
  let leverAngle = -0.55;
  const freshGhost = (): GhostState => ({ z: tileZ(0), facing: Math.PI, door: 0, finishedAt: null, turnSeenAt: null, turnDoneAt: null });
  const ghosts: Record<Side, GhostState> = { left: freshGhost(), right: freshGhost() };
  const resetGhostMarks = (): void => {
    for (const side of SIDES) {
      const g = ghosts[side];
      g.finishedAt = null;
      g.turnSeenAt = null;
      g.turnDoneAt = null;
    }
  };

  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let t = 0;

  const tileName = (i: number, input = enc.input): string =>
    i >= input.length ? "the door" : `tile ${i + 1} '${input[i]}'`;

  // ---- Panel ---------------------------------------------------------------------
  const lastTileHint = (): string => {
    const b = baseline[RESCUE_SIDE];
    return b.blockedAt === null ? "" : tileName(b.blockedAt, enc.baseInput);
  };

  const syncPanel = (): void => {
    const { stage } = enc;
    const game = enc.game;
    const phase = game.phase;
    hud.root.dataset.phase = phase;
    hud.root.dataset.stage = stage;
    const rescue = stage === "rescue";

    hud.objective.hidden = !rescue;
    hud.objective.textContent = "Objective: get the LEFT ghost through the last door without turning back.";

    if (!rescue) {
      hud.prompt.textContent =
        phase === "predict"
          ? "Each ghost walks its hallway toward the last door. Which one finishes first?"
          : phase === "racing"
            ? "Watch the far end of each hallway…"
            : "Race over";
    } else {
      hud.prompt.textContent =
        phase === "predict"
          ? enc.tile === null
            ? `The faint ghosts show where they got stuck: right before the last tile '${enc.baseInput[len - 1]}'. Put a new character in the empty slot.`
            : `The last tile is now '${enc.tile}'. Pull the lever to send the ghosts in.`
          : phase === "racing"
            ? `Last tile: '${enc.tile}'. Does the left ghost turn back?`
            : journeys[RESCUE_SIDE].escaped
              ? "Rescued!"
              : "Still trapped";
    }

    for (const side of SIDES) {
      hud.choices[side].setAttribute("aria-pressed", String(game.guess === side));
      hud.choices[side].hidden = rescue || phase !== "predict";
    }
    for (const [tile, b] of hud.tiles) {
      b.hidden = !rescue || phase !== "predict";
      b.setAttribute("aria-pressed", String(enc.tile === tile));
      const tried = enc.tried.get(tile);
      b.dataset.tried = tried === undefined ? "" : tried ? "escaped" : "trapped";
      b.title = tried === undefined ? `Swap in '${tile}'` : tried ? `'${tile}' got the ghost out` : `'${tile}' kept the ghost trapped`;
    }
    hud.pull.hidden = phase !== "predict";
    hud.pull.disabled = !enc.canPull();
    hud.pull.textContent = !rescue
      ? game.guess
        ? `⟳ Pull the lever (E) · you picked ${game.guess}`
        : "⟳ Pull the lever (E) · pick a ghost first"
      : enc.tile
        ? `⟳ Pull the lever (E) · last tile '${enc.tile}'`
        : "⟳ Pull the lever (E) · pick a tile first";

    hud.skip.hidden = phase !== "racing";
    // Once one ghost has finished there is nothing new to learn from waiting: make
    // skipping the obvious next action.
    const oneDone = phase === "racing" && SIDES.some((side) => game.status(side).finished);
    hud.skip.classList.toggle("hud-primary", oneDone);
    hud.skip.textContent = oneDone ? "⏭ Skip to the result (K / Enter)" : "⏭ Skip to the end (K)";
    hud.speed.hidden = phase !== "racing";
    hud.speed.textContent = `Speed: ${fmt(SPEEDS[speedIndex])} steps/s (F)`;

    // Result text.
    let reveal = "";
    let correct: string = "";
    if (!rescue && game.firstFinished !== null) {
      const first = game.firstFinished;
      const who = first === "tie" ? "Both ghosts finished together" : `The ${first} ghost finished first`;
      const step = first === "tie" ? "" : ` (step ${fmt(game.data.lanes[first].length)})`;
      const verdict = game.guessCorrect() ? "Your guess was right!" : "Your guess was wrong.";
      reveal = `${who}${step}. ${verdict}`;
      correct = String(game.guessCorrect());
      if (phase === "racing" && first !== "tie") reveal += ` The ${first === "left" ? "right" : "left"} ghost is still turning back…`;
      if (phase === "done") {
        const trapped = SIDES.every((s) => !journeys[s].reachedDoor);
        if (trapped) reveal += ` But neither ghost got through its door: both are stuck in front of ${lastTileHint()}.`;
      }
    } else if (rescue && phase === "done") {
      const j = journeys[RESCUE_SIDE];
      const b = baseline[RESCUE_SIDE];
      if (j.escaped) {
        reveal =
          `✓ With '${enc.tile}' last, the left ghost walked straight through the door: ` +
          `${plural(j.steps, "step")}, never turning back. With '${enc.baseInput[len - 1]}' it took ` +
          `${fmt(b.steps)} steps and turned back ${fmt(b.turns.length)} times.`;
        correct = "true";
      } else {
        reveal =
          `✗ Still trapped in front of ${tileName(j.blockedAt ?? len)}. ` +
          `The left ghost turned back ${plural(j.turns.length, "time")} in ${fmt(j.steps)} steps.`;
        const b = baseline[RESCUE_SIDE];
        const orig = enc.baseInput[len - 1];
        if (j.steps === b.steps && j.turns.length === b.turns.length) {
          reveal += ` That is exactly what it did with '${orig}': '${enc.tile}' stopped it just like '${orig}' did.`;
        }
        correct = "false";
      }
    }
    hud.reveal.textContent = reveal;
    hud.reveal.dataset.correct = correct;
    hud.reveal.hidden = reveal === "";

    const l = game.data.lanes.left.run;
    const r = game.data.lanes.right.run;
    hud.detail.hidden = phase !== "done";
    hud.detail.dataset.agree = String(game.data.outcomesAgree);
    hud.detail.textContent =
      `Matcher on "${game.data.input}": left ${describeOutcome(l.outcome)}, right ${describeOutcome(r.outcome)} ` +
      `(${game.data.outcomesAgree ? "same result" : "different results"}). ` +
      `Backtracks ${fmt(l.backtrackCount)} vs ${fmt(r.backtrackCount)}.`;

    // Next / other / restart.
    const other = enc.otherTile();
    hud.next.hidden = phase !== "done";
    hud.other.hidden = true;
    if (phase === "done") {
      if (!rescue) {
        hud.next.textContent = "Rescue the left ghost → (Enter)";
      } else if (journeys[RESCUE_SIDE].escaped) {
        hud.next.textContent = "↺ Watch it again (Enter)";
        hud.other.hidden = other === null;
        hud.other.textContent = `Try '${other}' instead (T)`;
      } else {
        hud.next.textContent = other ? `Try the other character: '${other}' (Enter)` : "Try again (Enter)";
      }
      void lastTrapped;
    }
    hud.restart.hidden = phase !== "done";
    hud.restart.textContent = rescue ? "Start over (R)" : "↺ Replay the race (R)";
  };

  // ---- Replay drive ----------------------------------------------------------------
  /** Cursor range in which the first big turn-backs of this round play slowly. */
  let slowWindow: [number, number] | null = null;
  const computeSlowWindow = (): void => {
    const turns = SIDES.map((s) => journeys[s].firstBigTurn).filter((x): x is Turn => x !== null);
    slowWindow = turns.length
      ? [Math.max(0, Math.min(...turns.map((x) => x.peakIndex)) - 3), Math.max(...turns.map((x) => x.lowIndex)) + 4]
      : null;
  };

  let prevCursor = 0;
  /** Wall-clock time (ms) at which the pending race starts playing, or null. */
  let playAt: number | null = null;
  let clamping = false;
  const controller = new ReplayController({
    length: enc.game.data.length,
    speed: SPEEDS[speedIndex],
    onFrame: (cursor) => {
      // A slow frame can jump many steps at once. Never jump over the slow section:
      // stop at its start, so the first big turn-back is always shown step by step.
      if (!clamping && slowWindow && prevCursor < slowWindow[0] && cursor > slowWindow[0]) {
        clamping = true;
        controller.seek(slowWindow[0]);
        controller.setSpeed(SLOW);
        controller.play();
        clamping = false;
        return;
      }
      prevCursor = cursor;
      handle(enc.game.advanceTo(cursor));
      const slow = slowWindow !== null && cursor >= slowWindow[0] && cursor <= slowWindow[1];
      const want = slow ? Math.min(SLOW, SPEEDS[speedIndex]) as ReplaySpeed : SPEEDS[speedIndex];
      if (controller.speed !== want) controller.setSpeed(want);
      updateHud();
    },
  });

  /** Where each ghost got stuck in the last finished round, shown while choosing. */
  let echoes: Record<Side, number | null> = { left: null, right: null };
  /** The last round's trapped journey of the rescue ghost, with its last tile. */
  let lastTrapped: { tile: string; steps: number; turns: number } | null = null;
  const handle = (events: RaceEvent[]): void => {
    if (events.some((e) => e.type === "race-done")) {
      enc.settle();
      for (const side of SIDES) echoes[side] = journeys[side].reachedDoor ? null : journeys[side].blockedAt;
      const j = journeys[RESCUE_SIDE];
      lastTrapped = j.reachedDoor ? null : { tile: enc.input[len - 1], steps: j.steps, turns: j.turns.length };
    }
    if (events.length > 0) syncPanel();
  };

  const startRound = (): void => {
    refreshJourneys();
    computeSlowWindow();
    resetGhostMarks();
    prevCursor = 0;
    controller.setLength(enc.game.data.length);
    controller.reset();
    controller.setSpeed(SPEEDS[speedIndex]);
    // Let the lever swing and the camera settle over the hallways before the ghosts
    // move, so the first turn-back happens while the player is looking at it.
    playAt = globalThis.performance.now() + (overhead ? 0 : START_DELAY * 1000);
    glideTo(RACE_VIEW);
    syncPanel();
    updateHud();
  };

  const toPredict = (): void => {
    playAt = null;
    controller.pause();
    refreshJourneys();
    resetGhostMarks();
    controller.setLength(enc.game.data.length);
    controller.reset();
    glideTo(enc.stage === "rescue" ? CHOICE_VIEW : HALL_VIEW);
    syncPanel();
    updateHud();
  };

  const choose = (side: Side): void => {
    if (enc.stage === "opening" && enc.game.predict(side)) syncPanel();
  };
  const chooseTile = (tile: string): void => {
    if (enc.stage !== "rescue") return;
    if (enc.game.phase === "done" ? enc.retry(tile) : enc.chooseTile(tile)) toPredict();
  };
  const pull = (): void => {
    if (enc.pull()) startRound();
  };
  const tryOther = (): void => {
    const other = enc.otherTile();
    if (other && enc.retry(other) && enc.pull()) startRound();
  };
  const next = (): void => {
    if (enc.game.phase !== "done") return;
    if (enc.stage === "opening") {
      if (enc.beginRescue()) toPredict();
    } else if (journeys[RESCUE_SIDE].escaped) {
      const tile = enc.tile;
      if (tile && enc.retry(tile) && enc.pull()) startRound();
    } else {
      tryOther();
    }
  };
  const restart = (): void => {
    if (enc.game.phase === "racing") return;
    enc.restart();
    echoes = { left: null, right: null };
    lastTrapped = null;
    toPredict();
  };
  const skip = (): void => {
    if (enc.game.phase !== "racing") return;
    slowWindow = null;
    playAt = null;
    controller.seek(enc.game.data.length - 1);
  };
  const cycleSpeed = (): void => {
    speedIndex = (speedIndex + 1) % SPEEDS.length;
    controller.setSpeed(SPEEDS[speedIndex]);
    syncPanel();
  };
  const toggleView = (): void => {
    overhead = !overhead;
    camTarget = null;
    const v = overhead ? OVERHEAD_VIEW : enc.game.phase === "racing" ? RACE_VIEW : HALL_VIEW;
    cam.pos = [...v.pos] as Vec3;
    cam.yaw = v.yaw;
    cam.pitch = v.pitch;
    hud.view.textContent = overhead ? "Hall view (V)" : "Overhead view (V)";
  };
  /** The lever, Enter, Space and E all do the obvious next thing. */
  const primary = (): void => {
    if (enc.game.phase === "predict") pull();
    else if (enc.game.phase === "done") next();
    else if (SIDES.some((side) => enc.game.status(side).finished)) skip();
  };

  for (const side of SIDES) hud.choices[side].addEventListener("click", () => choose(side));
  for (const [tile, b] of hud.tiles) b.addEventListener("click", () => chooseTile(tile));
  hud.pull.addEventListener("click", pull);
  hud.next.addEventListener("click", next);
  hud.other.addEventListener("click", tryOther);
  hud.restart.addEventListener("click", restart);
  hud.skip.addEventListener("click", skip);
  hud.speed.addEventListener("click", cycleSpeed);
  hud.view.addEventListener("click", toggleView);

  // Keyboard.
  const keys = new Set<string>();
  const onControl = (target: EventTarget | null): boolean =>
    target instanceof HTMLElement && (target.tagName === "BUTTON" || target.tagName === "A" || target.tagName === "INPUT");
  globalThis.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      keys.add(k);
      camTarget = null;
      if (k.startsWith("arrow")) e.preventDefault();
      return;
    }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === "1" || k === "2") {
      const i = Number(k) - 1;
      if (enc.stage === "opening") choose(SIDES[i]);
      else if (enc.tiles[i]) chooseTile(enc.tiles[i]);
    } else if (k === "e" || ((k === " " || k === "enter") && !onControl(e.target))) {
      e.preventDefault();
      primary();
    } else if (k === "t") {
      if (enc.stage === "rescue" && enc.game.phase === "done") tryOther();
    } else if (k === "k") skip();
    else if (k === "r") restart();
    else if (k === "f") cycleSpeed();
    else if (k === "v") toggleView();
  });
  globalThis.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  globalThis.addEventListener("blur", () => keys.clear());

  // Pointer: drag to look; a short click or tap picks a hallway, a tile, or the lever.
  let viewProj: Mat4 = new Float32Array(16);
  let drag: { id: number; x: number; y: number; moved: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Capture is a nicety for dragging outside the canvas; ignore if refused.
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.moved >= 8) camTarget = null;
    cam.yaw += dx * 0.005;
    cam.pitch = Math.max(-1.45, Math.min(1.2, cam.pitch - dy * 0.005));
  });
  const endDrag = (e: PointerEvent): void => {
    if (!drag || drag.id !== e.pointerId) return;
    const wasClick = drag.moved < 8;
    drag = null;
    if (wasClick) pick(e.clientX, e.clientY);
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", () => (drag = null));

  const pick = (clientX: number, clientY: number): void => {
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const inv = invert(viewProj);
    if (!inv) return;
    const near = transformPoint(inv, [nx, ny, -1]);
    const far = transformPoint(inv, [nx, ny, 1]);
    const dir = normalize([far[0] - near[0], far[1] - near[1], far[2] - near[2]]);
    const targets: { hit: () => void; min: Vec3; max: Vec3 }[] = [
      { hit: primary, min: [LEVER[0] - 0.7, 0, LEVER[2] - 0.6], max: [LEVER[0] + 0.7, 2.4, LEVER[2] + 0.6] },
    ];
    if (enc.stage === "opening") {
      for (const side of SIDES) {
        targets.push({
          hit: () => choose(side),
          min: [LANE_X[side] - 1.5, 0, doorZ(len)],
          max: [LANE_X[side] + 1.5, CORRIDOR_H, 0.4],
        });
      }
    } else {
      enc.tiles.forEach((tile, i) => {
        const x = PEDESTAL_X[i];
        targets.push({ hit: () => chooseTile(tile), min: [x - 0.45, 0, PEDESTAL_Z - 0.45], max: [x + 0.45, 1.3, PEDESTAL_Z + 0.45] });
      });
    }
    let best: { t: number; hit: () => void } | null = null;
    for (const tgt of targets) {
      const d = rayAabb(near, dir, tgt.min, tgt.max);
      if (d !== null && (!best || d < best.t)) best = { t: d, hit: tgt.hit };
    }
    best?.hit();
  };

  // ---- Per-frame state ---------------------------------------------------------------
  type LaneLook = "waiting" | "forward" | "backtracking" | "trapped" | "escaped";
  const look = (side: Side): LaneLook => {
    const s = enc.game.status(side);
    if (enc.game.phase === "predict") return "waiting";
    if (s.finished) return journeys[side].reachedDoor ? "escaped" : "trapped";
    return s.kind === "backtrack" ? "backtracking" : "forward";
  };

  const lastHud = new Map<HTMLElement, string>();
  const setText = (node: HTMLElement, text: string): void => {
    if (lastHud.get(node) !== text) {
      node.textContent = text;
      lastHud.set(node, text);
    }
  };

  /** The live caption for the first big turn-back, from real trace positions. */
  const turnCaption = (): string => {
    if (enc.game.phase !== "racing") return "";
    let caption = "";
    for (const side of [...SIDES].sort((a) => (a === RESCUE_SIDE ? 1 : -1))) {
      const turn = journeys[side].firstBigTurn;
      if (!turn) continue;
      const idx = enc.game.status(side).index;
      if (idx > turn.peakIndex && idx <= turn.lowIndex + 12) {
        const back = turn.peakPos - turn.lowPos;
        caption =
          `↩ The ${side} ghost stood in front of ${tileName(turn.peakPos)} and turned back ` +
          `${plural(back, "tile")}.`;
      } else if (slowWindow && idx >= slowWindow[0] && idx <= turn.peakIndex && caption === "") {
        caption = `Watch ${tileName(turn.peakPos)}…`;
      }
    }
    return caption;
  };

  const updateHud = (): void => {
    for (const side of SIDES) {
      const s = enc.game.status(side);
      const h = hud.lanes[side];
      const j = journeys[side];
      const state = look(side);
      h.root.dataset.state = state;
      setText(
        h.state,
        state === "waiting"
          ? "◦ Waiting in the hall"
          : state === "escaped"
            ? j.turns.length === 0
              ? "✓ Through the door"
              : "✓ Through the door (after turning back)"
            : state === "trapped"
              ? `✗ Trapped at ${tileName(j.blockedAt ?? len)}`
              : state === "backtracking"
                ? "← Turning back"
                : "→ Moving forward",
      );
      const where =
        state === "trapped"
          ? `stopped in front of ${tileName(j.blockedAt ?? len)}`
          : state === "escaped"
            ? "out through the door"
            : s.inputPos >= len
              ? "at the door"
              : `on tile ${s.inputPos + 1}`;
      setText(h.step, `Step ${fmt(s.step)} / ${fmt(s.length)} · ${where}`);
      setText(h.advances, `→ ${fmt(s.advances)} forward`);
      setText(h.backtracks, `← ${fmt(s.backtracks)} backtracks`);
      const turned = enc.game.phase === "predict" ? 0 : turnsBy(j.turns, s.index);
      setText(h.turns, `↩ ${plural(turned, "turn-back")}`);
      h.bar.style.width = `${s.length === 0 ? 100 : (s.step / s.length) * 100}%`;
    }
    const caption = turnCaption();
    setText(hud.callout, caption);
    hud.callout.hidden = caption === "";
  };

  // ---- Drawing -----------------------------------------------------------------------
  const box = (center: Vec3, size: Vec3, color: Vec3, emissive = 0, texture: WebGLTexture | null = null): DrawItem => ({
    mesh: scene.meshes.box,
    model: place(center, size),
    color,
    emissive,
    texture,
  });

  const tileTex = (label: string): WebGLTexture =>
    scene.text([label], { width: 128, height: 128, bg: "#211a29", fg: "#e8dcff" });

  /** Floor tiles for one lane: the real input, the swapped tile, the turn flash and trail. */
  const laneTiles = (side: Side, items: DrawItem[], lights: Light[]): void => {
    const x = LANE_X[side];
    const input = enc.input;
    const s = enc.game.status(side);
    const j = journeys[side];
    const g = ghosts[side];
    const state = look(side);
    const changed = enc.changedIndex;
    const pulse = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(t * 6);

    // The first big turn-back: flash the tile it turned at, trail how far it went back.
    let flashAt = -1;
    let trailFrom = -1;
    let trailTo = -1;
    let trailStrength = 0;
    const turn = j.firstBigTurn;
    if (turn && enc.game.phase !== "predict" && s.index > turn.peakIndex) {
      if (g.turnSeenAt === null) g.turnSeenAt = t;
      if (s.index > turn.lowIndex && g.turnDoneAt === null) g.turnDoneAt = t;
      const fade = g.turnDoneAt === null ? 1 : Math.max(0, 1 - (t - g.turnDoneAt) / 2.5);
      if (fade > 0) {
        let low = turn.peakPos;
        const until = Math.min(s.index, turn.lowIndex);
        for (let i = turn.peakIndex + 1; i <= until; i++) low = Math.min(low, enc.game.data.lanes[side].run.trace[i].inputPos);
        flashAt = turn.peakPos;
        trailFrom = low;
        trailTo = turn.peakPos - 1;
        trailStrength = fade;
      }
    }

    const choosing = enc.stage === "rescue" && enc.game.phase === "predict";
    for (let i = 0; i <= input.length; i++) {
      let label = i < input.length ? input[i] : "END";
      if (choosing && enc.tile === null && i === len - 1) label = "?";
      let color: Vec3 = [1, 1, 1];
      let emissive = 0.12;
      let height = 0.06;
      if (i === changed) {
        color = COLORS.gold;
        emissive = 0.6;
        height = 0.12;
      }
      if (choosing && enc.tile === null && i === len - 1) {
        color = COLORS.gold;
        emissive = 0.3 + 0.6 * pulse; // the empty slot waits for a tile
      }
      if (state === "trapped" && i === j.blockedAt) {
        color = COLORS.red;
        emissive = 0.45 + 0.45 * pulse;
      }
      if (i >= trailFrom && i <= trailTo && trailStrength > 0) {
        color = [1, 0.5, 0.56];
        emissive = 0.12 + 0.5 * trailStrength;
      }
      if (i === flashAt && trailStrength > 0) {
        color = COLORS.red;
        emissive = 0.3 + 0.9 * trailStrength * pulse;
        lights.push({ pos: [x, 0.8, tileZ(i)], color: [2.2 * trailStrength, 0.4 * trailStrength, 0.5 * trailStrength] });
      }
      items.push(box([x, -0.02 + height / 2 - 0.03, tileZ(i)], [2.5, height, TILE - 0.12], color, emissive, tileTex(label)));
    }
    if (changed !== null || (choosing && enc.tile === null)) {
      // A gold frame around the swapped tile, so the change is easy to find.
      const z = tileZ(changed ?? len - 1);
      for (const dz of [-1, 1]) items.push(box([x, 0.08, z + dz * (TILE / 2 - 0.06)], [2.6, 0.05, 0.08], COLORS.gold, 1));
      for (const dx of [-1, 1]) items.push(box([x + dx * 1.27, 0.08, z], [0.08, 0.05, TILE], COLORS.gold, 1));
    }
  };

  const laneDoor = (side: Side, items: DrawItem[], lights: Light[], dt: number): void => {
    const x = LANE_X[side];
    const z = doorZ(len);
    const g = ghosts[side];
    const state = look(side);
    const open = state === "escaped" ? 1 : 0;
    g.door += (open - g.door) * (1 - Math.exp(-dt * 3));
    const flicker = reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(t * 9 + (side === "left" ? 0 : 2));
    // Light behind the door, the door panel (slides up), and a lantern above it.
    items.push(box([x, 1.1, z + 0.06], [1.36, 2.2, 0.02], COLORS.warm, 0.25 + 1.4 * g.door));
    items.push(box([x, 1.1 + g.door * 2.3, z + 0.12], [1.36, 2.2, 0.08], COLORS.door, 0.08));
    if (state === "trapped") items.push(box([x, 1.15, z + 0.17], [0.32, 0.32, 0.03], COLORS.red, 0.9));
    items.push(box([x, 2.62, z + 0.25], [0.22, 0.22, 0.22], COLORS.warm, 1));
    const k = 0.9 * flicker + 3.2 * g.door;
    lights.push({ pos: [x, 2.0, z + 1.2], color: [k, k * 0.62, k * 0.28] });
  };

  const ghostItems = (side: Side, items: DrawItem[], lights: Light[]): void => {
    const s = enc.game.status(side);
    const g = ghosts[side];
    const j = journeys[side];
    const x = LANE_X[side];
    const state = look(side);
    if ((state === "trapped" || state === "escaped") && g.finishedAt === null) g.finishedAt = t;
    const color =
      state === "waiting"
        ? COLORS.ghostIdle
        : state === "escaped"
          ? COLORS.ghostEscaped
          : state === "trapped"
            ? COLORS.ghostTrapped
            : state === "backtracking"
              ? COLORS.ghostBack
              : COLORS.ghostForward;
    // An escaped ghost glides into the lit doorway and fades out through it.
    let scale = 1;
    if (state === "escaped" && g.finishedAt !== null) scale = Math.max(0, Math.min(1, 1 - (t - g.finishedAt - 0.9) / 0.8));
    if (scale <= 0.01) return;
    const bob = reducedMotion ? 0 : 0.1 * Math.sin(t * 2.4 + (side === "left" ? 0 : 1.7));
    const slump = state === "trapped" ? -0.22 : 0;
    const root = chain(translation(x, bob + slump, g.z), rotationY(g.facing), scaling(scale, scale * (state === "trapped" ? 0.86 : 1), scale));
    const part = (m: Mesh, center: Vec3, size: Vec3, c: Vec3, emissive: number): DrawItem => ({
      mesh: m,
      model: multiply(root, chain(translation(...center), scaling(...size))),
      color: c,
      emissive,
    });
    const glow = state === "escaped" ? 0.8 : state === "trapped" ? 0.25 : 0.5;
    items.push(
      part(scene.meshes.sphere, [0, 1.45, 0], [0.9, 0.9, 0.9], color, glow),
      part(scene.meshes.cylinder, [0, 0.95, 0], [0.9, 0.95, 0.9], color, glow),
      part(scene.meshes.box, [-0.17, 1.52, -0.41], [0.11, 0.17, 0.06], COLORS.eye, 0),
      part(scene.meshes.box, [0.17, 1.52, -0.41], [0.11, 0.17, 0.06], COLORS.eye, 0),
    );
    if (enc.stage === "opening" && enc.game.guess === side) {
      items.push(box([x, 0.02, 1.3], [2.4, 0.03, 1.0], COLORS.warm, 0.45));
    }
    if (enc.stage === "rescue" && side === RESCUE_SIDE && enc.game.phase !== "done") {
      // A marker over the ghost the objective is about.
      items.push(box([x, 2.45 + bob + slump, g.z], [0.22, 0.22, 0.22], COLORS.gold, 1));
    }
    const k = state === "escaped" ? 2.4 : state === "trapped" ? 0.8 : 1.6;
    lights.push({ pos: [x, 1.7 + bob, g.z], color: [color[0] * k, color[1] * k, color[2] * k] });
    void j;
    void s;
  };

  /** Faint ghosts where the last round got stuck, so the evidence stays in view. */
  const echoGhosts = (items: DrawItem[]): void => {
    if (!(enc.stage === "rescue" && enc.game.phase === "predict")) return;
    for (const side of SIDES) {
      const at = echoes[side];
      if (at === null) continue;
      // Stand one tile back from the stuck point, so the slot itself stays visible.
      const root = chain(translation(LANE_X[side], -0.2, tileZ(at) + TILE * 1.05), scaling(0.7, 0.62, 0.7));
      const part = (m: Mesh, center: Vec3, size: Vec3): DrawItem => ({
        mesh: m,
        model: multiply(root, chain(translation(...center), scaling(...size))),
        color: COLORS.ghostTrapped,
        emissive: 0.18,
      });
      items.push(part(scene.meshes.sphere, [0, 1.45, 0], [0.9, 0.9, 0.9]), part(scene.meshes.cylinder, [0, 0.95, 0], [0.9, 0.95, 0.9]));
    }
  };

  const pedestals = (items: DrawItem[]): void => {
    if (enc.stage !== "rescue") return;
    enc.tiles.forEach((tile, i) => {
      const x = PEDESTAL_X[i];
      const chosen = enc.tile === tile;
      const tried = enc.tried.get(tile);
      const lift = chosen ? 0.18 : 0;
      items.push(box([x, 0.35, PEDESTAL_Z], [0.8, 0.7, 0.8], COLORS.iron, 0.1));
      const face: Vec3 = chosen ? COLORS.gold : tried === false ? [0.75, 0.6, 0.7] : [1, 1, 1];
      items.push(box([x, 0.83 + lift, PEDESTAL_Z], [0.7, 0.26, 0.7], face, chosen ? 0.8 : 0.35, tileTex(tile)));
      items.push(box([x, 0.8 + lift, PEDESTAL_Z + 0.37], [0.62, 0.5, 0.03], face, chosen ? 0.8 : 0.45, tileTex(tile)));
    });
    items.push(box([0, 1.72, PEDESTAL_Z - 0.2], [1.9, 0.4, 0.04], [1, 1, 1], 0.7, scene.text(["SWAP THE LAST TILE"], { width: 512, height: 96 })));
  };

  let last = globalThis.performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    t += dt;
    if (playAt !== null && now >= playAt) {
      playAt = null;
      controller.play();
    }

    // Camera: player movement, or an eased glide toward the current target view.
    const fwd: Vec3 = [-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)];
    const right: Vec3 = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)];
    let mf = 0;
    let mr = 0;
    if (keys.has("w") || keys.has("arrowup")) mf += 1;
    if (keys.has("s") || keys.has("arrowdown")) mf -= 1;
    if (keys.has("d")) mr += 1;
    if (keys.has("a")) mr -= 1;
    if (keys.has("arrowleft")) cam.yaw += 1.9 * dt;
    if (keys.has("arrowright")) cam.yaw -= 1.9 * dt;
    const sp = 4.5 * dt;
    cam.pos[0] = Math.max(-7.6, Math.min(7.6, cam.pos[0] + (fwd[0] * mf + right[0] * mr) * sp));
    cam.pos[2] = Math.max(-23, Math.min(9.6, cam.pos[2] + (fwd[2] * mf + right[2] * mr) * sp));
    if (camTarget) {
      const e = 1 - Math.exp(-dt * 4);
      for (let k = 0; k < 3; k++) cam.pos[k] += (camTarget.pos[k] - cam.pos[k]) * e;
      cam.yaw += (camTarget.yaw - cam.yaw) * e;
      cam.pitch += (camTarget.pitch - cam.pitch) * e;
      if (Math.abs(camTarget.pos[2] - cam.pos[2]) < 0.01) camTarget = null;
    }

    // Ghosts glide toward their trace's input position, or their final spot.
    const follow = 1 - Math.exp(-dt * 14);
    for (const side of SIDES) {
      const s = enc.game.status(side);
      const g = ghosts[side];
      const state = look(side);
      const j = journeys[side];
      const target =
        state === "escaped"
          ? doorZ(len) - 0.2
          : state === "trapped"
            ? tileZ(j.blockedAt ?? len) + TILE * 0.62
            : tileZ(s.inputPos);
      g.z += (target - g.z) * (state === "escaped" ? 1 - Math.exp(-dt * 2.5) : follow);
      const facing = state === "waiting" || state === "backtracking" ? Math.PI : 0;
      g.facing += (facing - g.facing) * follow;
    }
    leverAngle += ((enc.game.phase === "predict" ? -0.55 : 0.55) - leverAngle) * (1 - Math.exp(-dt * 10));

    renderer.resize();
    const aspect = canvas.width / Math.max(1, canvas.height);
    const fov = aspect < 1 ? 1.5 : 0.95; // portrait screens need a wider view to see both halls
    const dir = direction(cam.yaw, cam.pitch);
    const view = lookAt(cam.pos, [cam.pos[0] + dir[0], cam.pos[1] + dir[1], cam.pos[2] + dir[2]]);
    viewProj = multiply(perspective(fov, aspect, 0.1, 90), view);

    const items: DrawItem[] = [...scene.statics];
    const lights: Light[] = [...scene.staticLights];
    items.push(
      {
        mesh: scene.meshes.box,
        model: chain(translation(LEVER[0], 1.0, LEVER[2]), rotationX(leverAngle), translation(0, 0.55, 0), scaling(0.12, 1.1, 0.12)),
        color: COLORS.iron,
        emissive: 0.1,
      },
      {
        mesh: scene.meshes.sphere,
        model: chain(translation(LEVER[0], 1.0, LEVER[2]), rotationX(leverAngle), translation(0, 1.15, 0), scaling(0.32, 0.32, 0.32)),
        color: COLORS.knob,
        emissive: enc.game.phase === "predict" && enc.canPull() ? 0.9 : 0.35,
      },
      box([0, 4.95, 0.2], [3.0, 0.7, 0.04], [1, 1, 1], 0.7, scene.text(["SAME INPUT", enc.input])),
    );
    for (const side of SIDES) {
      laneTiles(side, items, lights);
      laneDoor(side, items, lights, dt);
      ghostItems(side, items, lights);
    }
    pedestals(items);
    echoGhosts(items);
    renderer.draw(items, {
      viewProj,
      camPos: cam.pos,
      lights: lights.slice(0, 8),
      ambient: [0.1, 0.085, 0.13],
      fogColor: [0.03, 0.025, 0.05],
      fogNear: 14,
      fogFar: 60,
    });
    updateHud();
    globalThis.requestAnimationFrame(frame);
  };

  syncPanel();
  updateHud();
  globalThis.requestAnimationFrame(frame);
  return "3d";
}

if (typeof document !== "undefined" && document.getElementById("scene")) startGame(document);
