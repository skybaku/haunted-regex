// 3D helpers used by the WebGL view.

import { describe, expect, it } from "vitest";
import { STRIDE, box, cylinder, sphere } from "../../src/game/geometry";
import { chain, invert, lookAt, multiply, perspective, rayAabb, rotationY, transformPoint, translation } from "../../src/game/math3d";

const close = (a: ArrayLike<number>, b: ArrayLike<number>) =>
  Array.from(a).forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));

describe("math3d", () => {
  it("invert gives the identity when multiplied back", () => {
    const m = multiply(perspective(1, 1.5, 0.1, 50), chain(lookAt([1, 2, 3], [0, 0, -5]), translation(2, -1, 4), rotationY(0.7)));
    const inv = invert(m)!;
    close(multiply(m, inv), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it("lookAt puts the target straight ahead (on -z in view space)", () => {
    const p = transformPoint(lookAt([0, 1.7, 9], [0, 1.7, 0]), [0, 1.7, 0]);
    close(p, [0, 0, -9]);
  });

  it("rayAabb hits a box ahead and misses one behind", () => {
    expect(rayAabb([0, 1, 10], [0, 0, -1], [-1, 0, 4], [1, 2, 6])).toBeCloseTo(4);
    expect(rayAabb([0, 1, 10], [0, 0, -1], [-1, 0, 12], [1, 2, 14])).toBeNull();
    expect(rayAabb([0, 1, 10], [0, 0, -1], [3, 0, 4], [5, 2, 6])).toBeNull();
  });
});

describe("geometry", () => {
  it.each([
    ["box", box()],
    ["sphere", sphere()],
    ["cylinder", cylinder()],
  ])("%s is whole triangles within the unit size", (_n, data) => {
    expect(data.length % (STRIDE * 3)).toBe(0);
    for (let i = 0; i < data.length; i += STRIDE) {
      for (let k = 0; k < 3; k++) expect(Math.abs(data[i + k])).toBeLessThanOrEqual(0.5 + 1e-6);
      expect(Math.hypot(data[i + 3], data[i + 4], data[i + 5])).toBeCloseTo(1, 5);
    }
  });
});
