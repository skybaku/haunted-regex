// Unit shapes as interleaved vertex data: position (3), normal (3), uv (2).
// Pure TypeScript: no DOM. Shapes are centered on the origin with size 1.

export const STRIDE = 8;

type V3 = [number, number, number];

/** Unit cube from -0.5 to 0.5 on each axis; every face has uv 0..1 (v = 1 at the top). */
export function box(): Float32Array {
  const faces: [V3, V3, V3][] = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ];
  const out: number[] = [];
  for (const [n, u, v] of faces) {
    const corner = (su: number, sv: number): number[] => [
      n[0] * 0.5 + u[0] * su * 0.5 + v[0] * sv * 0.5,
      n[1] * 0.5 + u[1] * su * 0.5 + v[1] * sv * 0.5,
      n[2] * 0.5 + u[2] * su * 0.5 + v[2] * sv * 0.5,
      ...n,
      (su + 1) / 2,
      (sv + 1) / 2,
    ];
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
      out.push(...corner(su, sv));
    }
  }
  return new Float32Array(out);
}

/** Sphere of diameter 1. */
export function sphere(segments = 18, rings = 12): Float32Array {
  const out: number[] = [];
  const vert = (ring: number, seg: number): number[] => {
    const theta = (ring / rings) * Math.PI;
    const phi = (seg / segments) * Math.PI * 2;
    const x = Math.sin(theta) * Math.cos(phi);
    const y = Math.cos(theta);
    const z = Math.sin(theta) * Math.sin(phi);
    return [x * 0.5, y * 0.5, z * 0.5, x, y, z, seg / segments, 1 - ring / rings];
  };
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = vert(r, s), b = vert(r + 1, s), c = vert(r + 1, s + 1), d = vert(r, s + 1);
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return new Float32Array(out);
}

/** Cylinder of diameter 1 and height 1 (y from -0.5 to 0.5), with caps. */
export function cylinder(segments = 18): Float32Array {
  const out: number[] = [];
  for (let s = 0; s < segments; s++) {
    const a0 = (s / segments) * Math.PI * 2;
    const a1 = ((s + 1) / segments) * Math.PI * 2;
    const [x0, z0, x1, z1] = [Math.cos(a0), Math.sin(a0), Math.cos(a1), Math.sin(a1)];
    const side = (x: number, z: number, y: number, u: number): number[] => [x * 0.5, y, z * 0.5, x, 0, z, u, y + 0.5];
    const u0 = s / segments, u1 = (s + 1) / segments;
    out.push(...side(x0, z0, -0.5, u0), ...side(x1, z1, -0.5, u1), ...side(x1, z1, 0.5, u1));
    out.push(...side(x0, z0, -0.5, u0), ...side(x1, z1, 0.5, u1), ...side(x0, z0, 0.5, u0));
    for (const y of [0.5, -0.5]) {
      const ny = Math.sign(y);
      out.push(0, y, 0, 0, ny, 0, 0.5, 0.5, x0 * 0.5, y, z0 * 0.5, 0, ny, 0, 0, 0, x1 * 0.5, y, z1 * 0.5, 0, ny, 0, 1, 0);
    }
  }
  return new Float32Array(out);
}
