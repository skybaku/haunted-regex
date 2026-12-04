// Minimal WebGL 1 renderer: unlit-plus-point-light shading, fog, and optional
// canvas-generated textures for signs. No external libraries or downloaded art.

import { STRIDE } from "./geometry";
import { normalMatrix } from "./math3d";
import type { Mat4, Vec3 } from "./math3d";

export const MAX_LIGHTS = 8;

export interface Mesh {
  buffer: WebGLBuffer;
  count: number;
}

export interface DrawItem {
  mesh: Mesh;
  model: Mat4;
  color: Vec3;
  /** 0 = lit only by the scene lights; 1 = glows at full base color. */
  emissive?: number;
  texture?: WebGLTexture | null;
}

export interface Light {
  pos: Vec3;
  color: Vec3;
}

export interface Frame {
  viewProj: Mat4;
  camPos: Vec3;
  lights: Light[];
  ambient: Vec3;
  fogColor: Vec3;
  fogNear: number;
  fogFar: number;
}

const VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;
uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMat;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = uNormalMat * aNormal;
  vUv = aUv;
  gl_Position = uViewProj * w;
}`;

const FRAG = `
precision mediump float;
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform vec3 uColor;
uniform float uEmissive;
uniform float uUseTex;
uniform sampler2D uTex;
uniform vec3 uAmbient;
uniform vec3 uLightPos[MAX_LIGHTS];
uniform vec3 uLightColor[MAX_LIGHTS];
uniform int uLightCount;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform vec2 uFog;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
void main() {
  vec3 base = uColor;
  if (uUseTex > 0.5) base *= texture2D(uTex, vUv).rgb;
  vec3 n = normalize(vNormal);
  vec3 toCam = uCamPos - vWorld;
  if (dot(n, toCam) < 0.0) n = -n; // two-sided lighting
  vec3 lit = uAmbient;
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightCount) break;
    vec3 d = uLightPos[i] - vWorld;
    float dist = length(d);
    float diff = max(dot(n, d / dist), 0.0) * 0.8 + 0.2;
    float att = 1.0 / (1.0 + 0.22 * dist + 0.05 * dist * dist);
    lit += uLightColor[i] * diff * att;
  }
  vec3 col = base * lit + base * uEmissive;
  float f = clamp((length(toCam) - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
  gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
}`;

export interface Renderer {
  gl: WebGLRenderingContext;
  mesh(data: Float32Array): Mesh;
  /** A sign texture: text drawn on a canvas, uploaded once. */
  textTexture(lines: string[], options?: { fg?: string; bg?: string; width?: number; height?: number }): WebGLTexture;
  resize(): void;
  draw(items: DrawItem[], frame: Frame): void;
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("createShader failed");
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? "shader compile failed");
  return sh;
}

/** Returns null when WebGL is unavailable, so the caller can fall back to 2D. */
export function createRenderer(canvas: HTMLCanvasElement): Renderer | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl", { antialias: true }) as WebGLRenderingContext | null;
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const g = gl;

  let program: WebGLProgram;
  try {
    const p = g.createProgram();
    if (!p) return null;
    g.attachShader(p, compile(g, g.VERTEX_SHADER, VERT));
    g.attachShader(p, compile(g, g.FRAGMENT_SHADER, FRAG));
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) return null;
    program = p;
  } catch {
    return null;
  }
  g.useProgram(program);

  const attr = (name: string) => g.getAttribLocation(program, name);
  const uni = (name: string) => g.getUniformLocation(program, name);
  const aPos = attr("aPos");
  const aNormal = attr("aNormal");
  const aUv = attr("aUv");
  const u = {
    model: uni("uModel"),
    viewProj: uni("uViewProj"),
    normalMat: uni("uNormalMat"),
    color: uni("uColor"),
    emissive: uni("uEmissive"),
    useTex: uni("uUseTex"),
    tex: uni("uTex"),
    ambient: uni("uAmbient"),
    lightPos: uni("uLightPos"),
    lightColor: uni("uLightColor"),
    lightCount: uni("uLightCount"),
    camPos: uni("uCamPos"),
    fogColor: uni("uFogColor"),
    fog: uni("uFog"),
  };

  g.enable(g.DEPTH_TEST);
  g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);

  const mesh = (data: Float32Array): Mesh => {
    const buffer = g.createBuffer();
    if (!buffer) throw new Error("createBuffer failed");
    g.bindBuffer(g.ARRAY_BUFFER, buffer);
    g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW);
    return { buffer, count: data.length / STRIDE };
  };

  const textTexture: Renderer["textTexture"] = (lines, options = {}) => {
    const c = document.createElement("canvas");
    c.width = options.width ?? 512;
    c.height = options.height ?? 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = options.bg ?? "#2a1a10";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = "rgba(255,190,110,0.6)";
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, c.width - 12, c.height - 12);
      ctx.fillStyle = options.fg ?? "#ffd9a0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const size = Math.floor((c.height * 0.62) / lines.length);
      ctx.font = `bold ${size}px ui-monospace, Menlo, Consolas, monospace`;
      lines.forEach((line, i) => ctx.fillText(line, c.width / 2, (c.height / (lines.length + 1)) * (i + 1)));
    }
    const tex = g.createTexture();
    if (!tex) throw new Error("createTexture failed");
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    return tex;
  };

  const resize = (): void => {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    g.viewport(0, 0, w, h);
  };

  const lightPos = new Float32Array(MAX_LIGHTS * 3);
  const lightColor = new Float32Array(MAX_LIGHTS * 3);

  const draw = (items: DrawItem[], frame: Frame): void => {
    const [fr, fg, fb] = frame.fogColor;
    g.clearColor(fr, fg, fb, 1);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.uniformMatrix4fv(u.viewProj, false, frame.viewProj);
    g.uniform3fv(u.camPos, frame.camPos);
    g.uniform3fv(u.ambient, frame.ambient);
    g.uniform3fv(u.fogColor, frame.fogColor);
    g.uniform2f(u.fog, frame.fogNear, frame.fogFar);
    const n = Math.min(MAX_LIGHTS, frame.lights.length);
    lightPos.fill(0);
    lightColor.fill(0);
    for (let i = 0; i < n; i++) {
      lightPos.set(frame.lights[i].pos, i * 3);
      lightColor.set(frame.lights[i].color, i * 3);
    }
    g.uniform3fv(u.lightPos, lightPos);
    g.uniform3fv(u.lightColor, lightColor);
    g.uniform1i(u.lightCount, n);
    g.uniform1i(u.tex, 0);
    g.activeTexture(g.TEXTURE0);

    let bound: WebGLBuffer | null = null;
    for (const it of items) {
      if (bound !== it.mesh.buffer) {
        g.bindBuffer(g.ARRAY_BUFFER, it.mesh.buffer);
        const bytes = STRIDE * 4;
        g.enableVertexAttribArray(aPos);
        g.vertexAttribPointer(aPos, 3, g.FLOAT, false, bytes, 0);
        if (aNormal >= 0) {
          g.enableVertexAttribArray(aNormal);
          g.vertexAttribPointer(aNormal, 3, g.FLOAT, false, bytes, 12);
        }
        if (aUv >= 0) {
          g.enableVertexAttribArray(aUv);
          g.vertexAttribPointer(aUv, 2, g.FLOAT, false, bytes, 24);
        }
        bound = it.mesh.buffer;
      }
      g.uniformMatrix4fv(u.model, false, it.model);
      g.uniformMatrix3fv(u.normalMat, false, normalMatrix(it.model));
      g.uniform3fv(u.color, it.color);
      g.uniform1f(u.emissive, it.emissive ?? 0);
      if (it.texture) {
        g.bindTexture(g.TEXTURE_2D, it.texture);
        g.uniform1f(u.useTex, 1);
      } else {
        g.uniform1f(u.useTex, 0);
      }
      g.drawArrays(g.TRIANGLES, 0, it.mesh.count);
    }
  };

  return { gl: g, mesh, textTexture, resize, draw };
}
