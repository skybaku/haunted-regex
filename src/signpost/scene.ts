// The board is drawn in a fixed pixel grid. The stationary scenery is painted once.
import type { Door } from "./puzzle";
export type NodeId = "start" | "junction" | Door | "exit";
export interface SceneState {
  first: Door;
  from: NodeId;
  to: NodeId;
  progress: number;
  phase: "idle" | "walk" | "bounce" | "clear" | "done";
  ticket: string;
  ghostIndex: number;
}
type Ink = CanvasRenderingContext2D;
type Point = readonly [number, number];
const W = 760;
const H = 340;
const places: Record<NodeId, Point> = {
  start: [88, 217], junction: [216, 217], A: [411, 156], AB: [430, 276], exit: [674, 213],
};
const upper: Point[] = [places.junction, [244, 217], [325, 156], places.A];
const lower: Point[] = [places.junction, [247, 217], [325, 276], places.AB];
const upperOut: Point[] = [places.A, [483, 156], [564, 213], places.exit];
const lowerOut: Point[] = [places.AB, [483, 276], [566, 213], places.exit];
const mint = "#8be2c4";
const iris = "#c3a4f3";
const amber = "#f3ca85";
const night = "#17172c";

function rect(c: Ink, x: number, y: number, w: number, h: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), w, h);
}
function poly(c: Ink, points: readonly Point[], color: string): void {
  c.fillStyle = color;
  c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.closePath();
  c.fill();
}
function stroke(c: Ink, points: readonly Point[], width: number, color: string): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.stroke();
}
function randomSource(seed: number): () => number {
  let value = seed;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
function spark(c: Ink, x: number, y: number, color: string, size = 2): void {
  rect(c, x - size, y, size * 3, size, color);
  rect(c, x, y - size, size, size * 3, color);
}
function halo(c: Ink, x: number, y: number, rad: number, color: string): void {
  const g = c.createRadialGradient(x, y, 0, x, y, rad);
  g.addColorStop(0, color);
  g.addColorStop(1, "transparent");
  c.fillStyle = g;
  c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
}
function sky(c: Ink, rand: () => number): void {
  const gradient = c.createLinearGradient(0, 0, 0, 174);
  gradient.addColorStop(0, "#151629");
  gradient.addColorStop(.53, "#46405b");
  gradient.addColorStop(.82, "#875974");
  gradient.addColorStop(1, "#b7757f");
  c.fillStyle = gradient;
  c.fillRect(0, 0, W, 185);
  for (let i = 0; i < 138; i++) {
    const x = rand() * W, y = rand() * 127;
    if (i % 15 === 0) spark(c, x, y, "#c9b8b8");
    else rect(c, x, y, 2, 2, i % 5 === 0 ? "#eccebc" : "#81728b");
  }
  halo(c, 142, 58, 68, "#f6b88c38");
  // A stepped silhouette keeps the full moon in the same pixel grid as the trees.
  for (let dy = -31; dy <= 31; dy += 2) {
    const dx = Math.floor(Math.sqrt(32 * 32 - dy * dy) / 2) * 2;
    rect(c, 142 - dx, 58 + dy, dx * 2, 2, dy > 15 ? "#d79790" : dy > -6 ? "#eab19e" : "#f7ccb0");
  }
  for (const [x, y, w, h] of [[123, 46, 10, 4], [127, 42, 6, 4], [153, 65, 9, 4], [149, 70, 6, 3], [135, 79, 8, 2]]) {
    rect(c, x, y, w, h, "#d7938d");
  }
  for (const [x, y, w] of [[11, 68, 72], [83, 76, 91], [175, 74, 47], [262, 38, 90], [353, 39, 34], [529, 53, 109], [665, 81, 68]]) {
    rect(c, x, y, w, 2, "#a17a88");
    rect(c, x + 10, y - 2, w * .6, 2, "#786178");
  }
  // Distant escarpments, then two layers of firs.
  for (let layer = 0; layer < 2; layer++) {
    const base = 122 + layer * 16;
    const ridge: Point[] = [[0, 178], [0, base]];
    for (let x = 0; x <= W + 20; x += 20) {
      ridge.push([x, base - 11 * Math.sin(x / 47 + layer) - 11 * Math.sin(x / 72) - rand() * 10]);
    }
    ridge.push([W, 178]);
    poly(c, ridge, layer ? "#54475e" : "#73566e");
  }
  // A tiny bell tower anchors the silhouette on the far horizon.
  const tower = "#51445c";
  rect(c, 563, 76, 17, 54, tower);
  poly(c, [[559,77],[571,52],[584,77]], tower);
  rect(c, 570, 48, 2, 8, tower);
  rect(c, 568, 88, 3, 8, "#c59085");
  rect(c, 574, 88, 3, 8, "#c59085");
  for (let x = -12; x < W + 22; x += 8 + rand() * 8) {
    pine(c, x, 155 + rand() * 12, 23 + rand() * 32, "#39394e");
  }
  for (let x = -18; x < W + 30; x += 12 + rand() * 12) {
    const edge = x < 75 || x > 709;
    pine(c, x, 166 + rand() * 12, (edge ? 54 : 28) + rand() * 29, "#2a2c42", "#37384d");
  }
}
function pine(c: Ink, x: number, base: number, height: number, color: string, light?: string): void {
  const top = base - height;
  rect(c, x - 2, top + 6, 4, height - 3, color);
  for (let n = 0; n < 4; n++) {
    const y = top + height * .15 * n;
    const w = height * (.115 + n * .034);
    const bottom = y + height * (.27 + n * .025);
    poly(c, [[x, y],[x + w, bottom],[x + w * .43, bottom - 1],[x + w * .5, bottom + 2],[x - w, bottom]], color);
    if (light) poly(c, [[x, y + 3],[x - w + 2, bottom - 2],[x - w * .55, bottom - 2]], light);
  }
}
function lamp(c: Ink, x: number, y: number, tall: number): void {
  rect(c, x - 2, y - tall, 4, tall, "#171829");
  rect(c, x - 4, y - 2, 8, 3, "#36354a");
  const h = y - tall;
  halo(c, x, h - 7, 22, "#f4aa6c48");
  rect(c, x - 6, h - 14, 12, 13, "#202032");
  rect(c, x - 4, h - 12, 8, 9, "#d88b67");
  rect(c, x - 2, h - 11, 4, 6, "#ffe0a1");
  poly(c, [[x - 8, h - 14],[x, h - 21],[x + 8, h - 14]], "#252234");
  rect(c, x - 3, h - 17, 6, 2, "#655068");
}
function terrain(c: Ink, rand: () => number): void {
  const gradient = c.createLinearGradient(0, 143, 0, H);
  gradient.addColorStop(0, "#33364b");
  gradient.addColorStop(.50, "#262c3f");
  gradient.addColorStop(1, "#202436");
  c.fillStyle = gradient;
  c.fillRect(0, 165, W, H - 165);
  poly(c, [[0,158],[78,162],[119,168],[190,159],[286,147],[360,142],[473,145],[539,153],[610,162],[693,146],[760,138],[760,170],[0,177]], "#32364a");
  for (let i = 0; i < 1050; i++) {
    const x = rand() * W, y = 158 + rand() * 182;
    rect(c, x, y, 1 + (i % 4) * 2, 2, ["#393b50","#31374b","#414051","#242838"][i % 4]);
  }
  // Low wrought-iron rail at the back, framed by masonry pilasters.
  for (const [x, width, y] of [[0, 285, 159], [490, 101, 148], [694, 66, 150]]) {
    stroke(c, [[x,y - 12],[x + width,y - 12]], 2, "#272a3c");
    stroke(c, [[x,y - 6],[x + width,y - 6]], 2, "#272a3c");
    for (let a = x; a < x + width; a += 10) {
      rect(c, a, y - 16, 2, 17, "#25293a");
      poly(c, [[a - 2,y - 15],[a + 1,y - 20],[a + 4,y - 15]], "#303246");
    }
  }
}
function road(c: Ink, points: readonly Point[], color: string, rand: () => number): void {
  stroke(c, points, 29, "#1b1f31");
  stroke(c, points, 25, "#5b5368");
  stroke(c, points, 21, "#323447");
  stroke(c, points, 16, color);
  for (let k = 1; k < points.length; k++) {
    const [x, y] = points[k - 1], [a, b] = points[k];
    const length = Math.hypot(a - x, b - y);
    const nx = (y - b) / length, ny = (a - x) / length;
    for (let d = 13; d < length - 3; d += 11 + rand() * 8) {
      const t = d / length, off = rand() * 12 - 6;
      rect(c, x + (a - x) * t + off * nx, y + (b - y) * t + off * ny, 3 + rand() * 6, 2, "#696378");
    }
  }
}
const glyphs: Record<string, string[]> = {
  A: ["01110","11011","11011","11111","11011","11011","11011"],
  B: ["11110","11011","11011","11110","11011","11011","11110"],
  C: ["01111","11000","11000","11000","11000","11000","01111"],
};
function letters(c: Ink, label: string, center: number, y: number, px: number, color: string): void {
  let left = Math.round(center - (label.length * 6 - 1) * px / 2);
  for (const ch of label) {
    const rows = glyphs[ch];
    rows?.forEach((row, r) => [...row].forEach((bit, i) => {
      if (bit === "1") rect(c, left + i * px, y + r * px, px, px, color);
    }));
    left += 6 * px;
  }
}
function gate(c: Ink, node: Door | "exit", label: string, color: string): void {
  const [x, y] = places[node];
  const top = y - (node === "exit" ? 92 : 76);
  const edge = node === "AB" ? "#806e98" : node === "exit" ? "#a18581" : "#6c8f91";
  halo(c, x, y - 29, 60, node === "AB" ? "#aa78ec39" : node === "A" ? "#6cd8b62f" : "#eec27931");
  // Layered pointed arch, solid piers, dark interior. Floor aligns with the paths.
  const arch = (half: number, base: number, peak: number, shoulder: number, fill: string) => {
    poly(c, [[x - half,base],[x - half,shoulder + 5],[x - half + 7,shoulder - 7],
      [x,peak],[x + half - 7,shoulder - 7],[x + half,shoulder + 5],[x + half,base]], fill);
  };
  arch(37, y + 1, top - 2, top + 18, "#181c2d");
  arch(34, y - 2, top + 1, top + 18, edge);
  arch(29, y - 2, top + 7, top + 22, "#3f4356");
  arch(23, y, top + 14, top + 24, color);
  arch(20, y, top + 18, top + 26, "#1a2330");
  arch(16, y, top + 23, top + 29, "#23283b");
  for (const s of [-1, 1]) {
    const left = s < 0 ? x - 37 : x + 24;
    for (let row = 0; row < 4; row++) {
      const base = y - 7 - 10 * row;
      rect(c, left, base - 7, 13, 7, row % 2 ? "#585a70" : "#636378");
      rect(c, left, base - 7, 13, 2, edge);
      rect(c, left + (row % 2 ? 3 : 8), base - 5, 2, 4, "#424657");
    }
    rect(c, left - 2, y - 5, 17, 7, "#55586a");
    rect(c, left - 2, y - 5, 17, 2, edge);
  }
  for (const s of [-1, 1]) {
    stroke(c, [[x + 17*s,top + 9],[x + 13*s,top + 16]], 2, "#303244");
    stroke(c, [[x + 28*s,top + 17],[x + 23*s,top + 23]], 2, "#343548");
  }
  // A plaque suspended inside the arch keeps every game token readable on mobile.
  const plate = label.length === 2 ? 38 : 24;
  rect(c, x - plate/2 - 2, top + 27, plate + 4, 23, "#171d2d");
  rect(c, x - plate/2, top + 28, plate, 2, edge);
  rect(c, x - plate/2, top + 48, plate, 2, edge);
  letters(c, label, x, top + 32, 2, color);
  rect(c, x - 22, y, 44, 3, color);
  rect(c, x - 27, y + 4, 54, 3, "#59586b");
  spark(c, x - 1, top + 4, color);
  if (node === "exit") {
    // The exit has a taller roof and a warm glass beacon.
    rect(c, x - 3, top - 12, 6, 9, amber);
    poly(c, [[x - 7,top - 12],[x,top - 20],[x + 7,top - 12]], "#645264");
    halo(c, x, top - 8, 18, "#f4bd8245");
  }
}
function foliage(c: Ink, rand: () => number): void {
  for (const [x,y] of [[24,246],[55,177],[122,240],[185,250],[226,271],[278,154],[315,195],[356,229],[484,201],[487,301],[544,242],[587,163],[624,265],[690,283],[725,197],[733,325]]) {
    for (let i = 0; i < 6; i++) {
      const at = x + rand() * 11, height = 3 + rand() * 8;
      poly(c, [[at - 3,y],[at - 4 + rand()*6,y - height],[at + 2,y]], i % 2 ? "#656577" : "#4d5965");
    }
  }
  for (const [x,y] of [[132,236],[154,238],[313,192],[543,249],[495,281],[611,245],[69,246]]) {
    rect(c,x,y - 3,2,4,"#a69e8f");
    rect(c,x - 3,y - 5,8,3,"#b47f80");
    rect(c,x - 1,y - 6,4,2,"#df9d89");
  }
  for (const [x,y,h] of [[-2,336,54],[26,337,26],[750,342,49],[718,346,28]]) {
    pine(c,x,y,h,"#181d2d","#2b3143");
  }
}
function scenery(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const image = canvas.ownerDocument.createElement("canvas");
  image.width = W / 2; image.height = H / 2;
  const c = image.getContext("2d");
  if (!c) return image;
  c.scale(.5, .5);
  const rand = randomSource(2941);
  sky(c, rand);
  terrain(c, rand);
  road(c, [[-10,217],places.junction], "#4d4b60", rand);
  road(c, upper, "#4a505d", rand);
  road(c, upperOut, "#4a505d", rand);
  road(c, lower, "#51485e", rand);
  road(c, lowerOut, "#51485e", rand);
  // Lanterns dotted along the fork and the outer gates.
  for (const [x,y,h] of [[53,196,22],[300,149,20],[478,144,23],[352,260,17],[498,287,25],[632,207,20],[718,211,26]]) lamp(c,x,y,h);
  gate(c,"A","A",mint);
  gate(c,"exit","C",amber);
  gate(c,"AB","AB",iris);
  foliage(c,rand);
  return image;
}

function sign(c: Ink, first: Door): void {
  const x = 208, y = 197;
  rect(c, x - 4,y - 38,8,38,"#201d2b");
  rect(c, x - 2,y - 36,3,36,"#a58b80");
  const up = first === "A";
  const color = up ? mint : iris;
  // The physical arrow tilts toward the selected route as the player flips it.
  c.save();
  c.translate(x,y - 31);
  c.rotate(up ? -.28 : .28);
  poly(c,[[-20,-8],[12,-8],[22,0],[12,8],[-20,8]],"#1d2231");
  poly(c,[[-18,-6],[11,-6],[18,0],[11,6],[-18,6]],color);
  rect(c,-14,-2,16,4,"#3f4356");
  poly(c,[[1,-5],[9,0],[1,5]],"#3f4356");
  c.restore();
}
function pointsBetween(from: NodeId, to: NodeId, first: Door): readonly Point[] {
  if (from === to) return [places[from], places[to]];
  if (from === "start") return to === "junction" ? [places.start, places.junction]
    : [places.start, ...pointsBetween("junction", to, first)];
  if (to === "start") return [...pointsBetween(to, from, first)].reverse();
  if (from === "junction") {
    if (to === "A") return upper;
    if (to === "AB") return lower;
    return [...(first === "A" ? upper : lower), ...(first === "A" ? upperOut : lowerOut).slice(1)];
  }
  if (to === "junction") return [...pointsBetween(to,from,first)].reverse();
  if (to === "exit") return from === "A" ? upperOut : lowerOut;
  if (from === "exit") return [...pointsBetween(to,from,first)].reverse();
  return [...pointsBetween(from,"junction",first), ...pointsBetween("junction",to,first).slice(1)];
}
function position(points: readonly Point[], fraction: number): Point {
  const lengths = points.slice(1).map(([x,y],i) => Math.hypot(x - points[i][0], y - points[i][1]));
  let left = Math.max(0,Math.min(1,fraction)) * lengths.reduce((a,b) => a + b,0);
  for (let i = 0; i < lengths.length; i++) {
    const distance = lengths[i];
    const [x,y] = points[i];
    if (distance && left <= distance) {
      return [x + (points[i+1][0]-x)*left/distance,y + (points[i+1][1]-y)*left/distance];
    }
    left -= distance;
  }
  return points[points.length-1];
}
// One little sheet per passenger, each with a different scarf.
const sheet = [
  "    oooooo    ","  ooeeeeeeoo  "," oeeeeeeeeeeo "," oeeeewwweeeo ",
  "oeeeeeeeeeeeeo","oeeeeeeeeeeeeo","oeeeeeeeeeeeeo","oeeeeeeeeeeeeo",
  "oeeeeeeeeeeeeo","oeeeeeeeeeeeeo"," oeeeeeeeeeeeo"," oeooeeooeeoeo"," oo  oo  oo oo",
];
function ghost(c: Ink, x: number, floor: number, state: SceneState, t: number, face: number): void {
  const scarf = [mint, iris, amber][Math.max(0,state.ghostIndex) % 3];
  const y = Math.round(floor - 36 + Math.sin(t / 260) * 2);
  const left = Math.round(x - 14);
  c.fillStyle = "#15182695";
  c.beginPath(); c.ellipse(x,floor + 2,15,4,0,0,Math.PI*2); c.fill();
  halo(c,x,y + 13,30,"#c2e8dc24");
  for (let row = 0; row < sheet.length; row++) {
    for (let col = 0; col < sheet[row].length; col++) {
      const p = sheet[row][col];
      if (p === " ") continue;
      rect(c,left + col*2,y + row*2,2,2,p === "o" ? "#8894b1" : p === "w" ? "#fff6e6" : (col < 4 ? "#bfc6d5" : "#e6e7dc"));
    }
  }
  const eye = left + (face >= 0 ? 16 : 6);
  rect(c,eye,y + 10,3,5,night); rect(c,eye + 7,y + 10,3,5,night);
  rect(c,eye + 3,y + 16,3,2,state.phase === "bounce" ? "#895864" : "#9c8292");
  rect(c,left + 1,y + 17,8,3,scarf); rect(c,left - 2,y + 19,5,4,scarf);
  if (state.ticket && state.phase !== "done") {
    const width = state.ticket.length * 6 + 10;
    rect(c,x - width / 2 - 2,y - 19,width + 4,14,"#1c1d2e");
    rect(c,x - width / 2,y - 18,width,12,"#edd4a6");
    letters(c,state.ticket,x,y - 16,1,"#463644");
  }
  if (state.phase === "clear") {
    spark(c,x - 20,y + 5,amber);
    spark(c,x + 18,y - 2,mint);
  }
}
const backdrops = new WeakMap<HTMLCanvasElement,HTMLCanvasElement>();
export function drawScene(canvas: HTMLCanvasElement, state: SceneState, timeMs: number): void {
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const c = canvas.getContext("2d");
  if (!c) return;
  let back = backdrops.get(canvas);
  if (!back) { back = scenery(canvas); backdrops.set(canvas,back); }
  c.imageSmoothingEnabled = false;
  c.drawImage(back,0,0,W,H);
  sign(c,state.first);
  const route = pointsBetween(state.from,state.to,state.first);
  const progress = Math.max(0,Math.min(1,state.progress));
  const [x,y] = position(route,progress);
  const [beforeX] = position(route,Math.max(0,progress - .08));
  const [afterX] = position(route,Math.min(1,progress + .08));
  if (state.from !== state.to && (state.phase === "walk" || state.phase === "bounce")) {
    for (let i = 1; i <= 4; i++) {
      if (progress <= i * .055) continue;
      const [px,py] = position(route,progress - i * .055);
      rect(c,px - 2,py + (i % 2 ? 2 : -2),4,2,afterX < beforeX ? "#e59b99" : "#a5c7b4");
    }
  }
  ghost(c,x,y,state,timeMs,afterX - beforeX);
}
