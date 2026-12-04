// @vitest-environment happy-dom
// Without WebGL the 3D page must fall back to a link to the 2D view.

import { describe, expect, it } from "vitest";
import { startGame } from "../../src/game/main";

describe("3D page fallback", () => {
  it("shows the 2D link and hides the canvas when WebGL is unavailable", () => {
    document.body.innerHTML = `
      <canvas id="scene"></canvas><div id="hud-host"></div>
      <div id="fallback" hidden><a href="./index.html">Open the 2D comparison</a></div>`;
    const canvas = document.getElementById("scene") as HTMLCanvasElement;
    canvas.getContext = (() => null) as typeof canvas.getContext;
    expect(startGame(document)).toBe("fallback");
    expect(document.getElementById("fallback")!.hidden).toBe(false);
    expect(canvas.hasAttribute("hidden")).toBe(true);
    expect(document.querySelector<HTMLAnchorElement>("#fallback a")!.getAttribute("href")).toBe("./index.html");
    expect(document.body.dataset.mode).toBe("fallback");
  });
});
