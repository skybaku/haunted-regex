// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import shell from "../../signpost.html?raw";

vi.mock("../../src/signpost/scene", () => ({ drawScene: vi.fn() }));

const element = (id: string) => document.getElementById(id)!;
const button = (id: string) => element(id) as HTMLButtonElement;
const queue = () => [...document.querySelectorAll<HTMLElement>("#queue .ticket")];
const codes = () => queue().map(ticket => ticket.querySelector("strong")?.textContent);
let pendingFrame: FrameRequestCallback | undefined;
let time = 0;

function tick() {
  const frame = pendingFrame;
  if (!frame) throw new Error("No animation frame scheduled");
  pendingFrame = undefined;
  time += 100;
  frame(time);
}

beforeEach(async () => {
  vi.resetModules();
  const template = document.createElement("template");
  template.innerHTML = shell;
  document.body.replaceChildren(template.content.querySelector("main")!);
  time = performance.now();
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    pendingFrame = frame;
    return 1;
  });
  await import("../../src/signpost/main");
});

afterEach(() => {
  vi.unstubAllGlobals();
  pendingFrame = undefined;
  document.body.replaceChildren();
});

describe("signpost dispatch desk", () => {
  it("animates the whole queue, recording turns and arrivals before the score screen", () => {
    expect(codes()).toEqual(["ABC", "AC", "ABC"]);
    button("release").click();
    expect(queue().map(ticket => ticket.dataset.state)).toEqual(["active", "waiting", "waiting"]);
    expect(button("flip").disabled).toBe(true);
    expect(button("release").disabled).toBe(true);
    button("flip").click();
    expect(element("first").textContent).toBe("A → AB");

    const observed = new Set<string>();
    for (let frames = 0; element("result").hidden && frames < 400; frames++) {
      observed.add(`${element("escaped").textContent}/${element("turns").textContent}`);
      tick();
    }
    expect(observed).toEqual(new Set(["0/0", "0/1", "1/1", "2/1", "2/2", "3/2"]));
    expect(element("result").hidden).toBe(false);
    expect(element("result").dataset.won).toBe("false");
    expect(queue().every(ticket => ticket.dataset.state === "clear")).toBe(true);
    expect(button("next").hidden).toBe(true);
    expect(button("skip").hidden).toBe(true);

    button("again").click();
    expect(element("result").hidden).toBe(true);
    expect(codes()).toEqual(["ABC", "AC", "ABC"]);
    expect(queue().every(ticket => ticket.dataset.state === "waiting")).toBe(true);
    expect(element("turns").textContent).toBe("0");
    expect(element("escaped").textContent).toBe("0");
    expect(button("flip").disabled).toBe(false);
  });

  it("fast-forwards a batch, keeps the sign for the next queue, and restarts after winning both", () => {
    button("flip").click();
    button("release").click();
    expect(button("skip").hidden).toBe(false);
    button("skip").click();
    expect(element("result").dataset.won).toBe("true");
    expect(element("escaped").textContent).toBe("3");
    expect(element("turns").textContent).toBe("1");
    expect(button("next").hidden).toBe(false);
    button("next").click();
    expect(codes()).toEqual(["AC", "ABC", "AC"]);
    expect(element("first").textContent).toBe("AB → A");
    expect(element("result").hidden).toBe(true);

    button("flip").click();
    button("release").click();
    button("skip").click();
    expect(element("result").dataset.won).toBe("true");
    expect(element("turns").textContent).toBe("1");
    expect(button("next").textContent).toBe("Play Again");
    button("next").click();
    expect(codes()).toEqual(["ABC", "AC", "ABC"]);
    expect(element("first").textContent).toBe("A → AB");
    expect(element("result").hidden).toBe(true);
    expect(button("release").disabled).toBe(false);
  });
});
