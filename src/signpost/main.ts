import { BATCHES, TURN_LIMIT, otherDoor, routeTicket, type Door, type Ticket } from "./puzzle";
import { drawScene, type NodeId, type SceneState } from "./scene";

interface Beat {
  from: NodeId;
  to: NodeId;
  phase: SceneState["phase"];
  ms: number;
  message: string;
  stub: string;
}

function journey(ticket: Ticket, first: Door): Beat[] {
  const route = routeTicket(ticket, first);
  const beats: Beat[] = [];
  let at: NodeId = "start";
  let stub: string = ticket;
  const add = (to: NodeId, phase: Beat["phase"], ms: number, message: string) => {
    beats.push({ from: at, to, phase, ms, message, stub });
    at = to;
  };
  add("junction", "walk", 650, `Ticket ${ticket} departs, trying ${first} gate first.`);
  for (const door of route.doors) {
    add(door, "walk", 650, `Ticket ${ticket} approaching ${door} gate.`);
    if (!ticket.startsWith(door)) {
      add(door, "bounce", 850, `${door} gate needs prefix ${door}, but this ticket is ${ticket}.`);
      add("junction", "walk", 600, "Keeping the original ticket, returning to the fork to try the other gate.");
      continue;
    }
    const rest = ticket.slice(door.length);
    stub = rest;
    add("exit", "walk", 750, `${door} gate removes ${door}, leaving ${rest} on the ticket.`);
    if (rest !== "C") {
      add("exit", "bounce", 950, `Exit only accepts C, but this ticket shows ${rest}. The ghost must backtrack!`);
      stub = ticket;
      add(door, "walk", 400, "Wrong path. Retrieving the original ticket.");
      add("junction", "walk", 550, "Back at the fork, trying the other gate.");
    } else if (route.escaped) {
      add("exit", "clear", 600, `Only C remains. Exit granted!`);
    }
  }
  return beats;
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing signpost element: ${id}`);
  return element as T;
};
const board = byId<HTMLCanvasElement>("board");
const flip = byId<HTMLButtonElement>("flip");
const release = byId<HTMLButtonElement>("release");
const skip = byId<HTMLButtonElement>("skip");
const next = byId<HTMLButtonElement>("next");
const again = byId<HTMLButtonElement>("again");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let batch = 0;
let first: Door = "A";
let mode: "ready" | "running" | "result" = "ready";
let ghost = 0;
let escaped = 0;
let turns = 0;
let beats: Beat[] = [];
let beatIndex = 0;
let started = 0;
let lastDraw = -Infinity;
let receipts: HTMLElement[] = [];
const tickets = (): readonly Ticket[] => BATCHES[batch];

function stamp(index: number, state: "waiting" | "active" | "clear", label: string) {
  const receipt = receipts[index];
  receipt.dataset.state = state;
  receipt.querySelector(".ticket-status")!.textContent = label;
}

function counters() {
  byId("turns").textContent = String(turns);
  byId("escaped").textContent = String(escaped);
}

function updateSign() {
  byId("first").textContent = `${first} → ${otherDoor(first)}`;
  board.setAttribute("aria-label", `Fork in the road. Try ${first} gate first, then ${otherDoor(first)} gate, then exit C.`);
  lastDraw = -Infinity;
}

function prepare() {
  mode = "ready";
  ghost = 0;
  escaped = 0;
  turns = 0;
  beats = [];
  byId("batch").textContent = `Round ${batch + 1} / ${BATCHES.length}`;
  const queue = byId("queue");
  queue.replaceChildren();
  receipts = tickets().map((ticket, i) => {
    const stub = document.createElement("div");
    stub.className = "ticket";
    const number = document.createElement("span");
    number.className = "ticket-number";
    number.textContent = `0${i + 1}`;
    const code = document.createElement("strong");
    code.textContent = ticket;
    const status = document.createElement("span");
    status.className = "ticket-status";
    status.textContent = "Waiting";
    stub.dataset.state = "waiting";
    stub.append(number, code, status);
    queue.append(stub);
    return stub;
  });
  byId("result").hidden = true;
  byId("status").textContent = batch === 0 ? "Three ghosts await your guidance. Check their tickets." : "A new batch arrives. The sign still points the previous direction.";
  flip.disabled = release.disabled = false;
  skip.hidden = true;
  counters();
  updateSign();
}

function enterBeat(time: number) {
  const beat = beats[beatIndex];
  started = time;
  byId("status").textContent = beat.message;
  if (beat.phase === "bounce") turns++;
  if (beat.phase === "clear") {
    escaped++;
    const count = routeTicket(tickets()[ghost], first).turns;
    stamp(ghost, "clear", count ? `${count} backtrack${count > 1 ? "s" : ""}` : "Direct");
  }
  counters();
}

function startGhost(time: number) {
  beats = journey(tickets()[ghost], first);
  beatIndex = 0;
  stamp(ghost, "active", "In transit");
  enterBeat(time);
}

function finish() {
  mode = "result";
  ghost = tickets().length - 1;
  const routes = tickets().map(ticket => routeTicket(ticket, first));
  turns = routes.reduce((n, route) => n + route.turns, 0);
  escaped = routes.filter(route => route.escaped).length;
  routes.forEach((route, i) => stamp(i, "clear", route.turns ? `${route.turns} backtrack${route.turns > 1 ? "s" : ""}` : "Direct"));
  counters();
  const won = escaped === tickets().length && turns <= TURN_LIMIT;
  const lastBatch = batch === BATCHES.length - 1;
  const result = byId("result");
  result.dataset.won = String(won);
  result.hidden = false;
  byId("result-title").textContent = won ? (lastBatch ? "Both rounds cleared!" : "Round 1 cleared!") : "All ghosts escaped, but you can do better.";
  byId("result-detail").textContent = `Total: ${turns} backtrack${turns !== 1 ? "s" : ""}.` + (won ? " Goal achieved: at most 1 backtrack." : " See which tickets took the long way, then try again.");
  byId("status").textContent = `Round complete. ${escaped} ghosts out, ${turns} backtrack${turns !== 1 ? "s" : ""}.`;
  skip.hidden = true;
  next.hidden = !won;
  next.textContent = lastBatch ? "Play Again" : "Next Round";
  (won ? next : again).focus({ preventScroll: true });
  lastDraw = -Infinity;
}

flip.addEventListener("click", () => {
  if (mode !== "ready") return;
  first = otherDoor(first);
  updateSign();
  byId("status").textContent = `Sign flipped. This batch will try ${first} gate first.`;
});
release.addEventListener("click", () => {
  if (mode !== "ready") return;
  mode = "running";
  flip.disabled = release.disabled = true;
  skip.hidden = false;
  startGhost(performance.now());
});
skip.addEventListener("click", () => { if (mode === "running") finish(); });
again.addEventListener("click", () => {
  prepare();
  flip.focus({ preventScroll: true });
});
next.addEventListener("click", () => {
  if (mode !== "result" || next.hidden) return;
  batch = (batch + 1) % BATCHES.length;
  if (batch === 0) first = "A";
  prepare();
  flip.focus({ preventScroll: true });
});

function frame(time: number) {
  if (mode === "running" && time - started >= beats[beatIndex].ms) {
    beatIndex++;
    if (beatIndex < beats.length) enterBeat(time);
    else if (ghost + 1 < tickets().length) {
      ghost++;
      startGhost(time);
    } else finish();
  }
  if (time - lastDraw >= 1000 / 30) {
    const beat = mode === "running" ? beats[beatIndex] : null;
    const rest = mode === "ready" ? "start" : "exit";
    drawScene(board, {
      first, from: beat?.from ?? rest, to: beat?.to ?? rest,
      progress: beat && !reducedMotion.matches ? Math.min(1, Math.max(0, (time - started) / beat.ms)) : 1,
      phase: beat?.phase ?? (mode === "ready" ? "idle" : "done"),
      ticket: beat?.stub ?? tickets()[ghost], ghostIndex: ghost,
    }, reducedMotion.matches ? 0 : time);
    lastDraw = time;
  }
  requestAnimationFrame(frame);
}

prepare();
requestAnimationFrame(frame);
