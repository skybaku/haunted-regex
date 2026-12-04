// ReplayController: a single cursor into a Trace, driven by requestAnimationFrame.
// Requirements 5.5, 7.2, 7.3.
//
// The controller knows only a trace length, not the trace itself. Consumers that
// show several traces from one controller (Comparison_View) clamp the cursor to
// their own trace length.

/** Playback speeds in Step_Events per second (Requirement 7.2). */
export const REPLAY_SPEEDS = [1, 10, 100, 1000] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export type RafFn = (callback: (time: number) => void) => number;
export type CancelRafFn = (handle: number) => void;
export type ClockFn = () => number; // milliseconds

export interface ReplayControllerOptions {
  /** Number of Step_Events in the trace. Cursor is clamped to [0, length - 1]. */
  length: number;
  /** Called once per frame in which the cursor changed, and after step/reset. */
  onFrame: (cursor: number) => void;
  /** Called when playback starts or stops, including the auto-pause at the end. */
  onPlayStateChange?: (playing: boolean) => void;
  /** Initial speed. Default 10. */
  speed?: ReplaySpeed;
  /** Injectable for tests. Defaults to globalThis.requestAnimationFrame. */
  requestAnimationFrame?: RafFn;
  /** Injectable for tests. Defaults to globalThis.cancelAnimationFrame. */
  cancelAnimationFrame?: CancelRafFn;
  /** Injectable for tests. Defaults to performance.now(). */
  now?: ClockFn;
}

export class ReplayController {
  private length: number;
  private cursorIndex = 0;
  private currentSpeed: ReplaySpeed;
  private playing = false;
  private rafHandle: number | null = null;
  private lastTime = 0;
  /** Fractional steps carried over between frames. */
  private carry = 0;

  private readonly onFrame: (cursor: number) => void;
  private readonly onPlayStateChange?: (playing: boolean) => void;
  private readonly raf: RafFn;
  private readonly cancelRaf: CancelRafFn;
  private readonly now: ClockFn;

  constructor(options: ReplayControllerOptions) {
    this.length = Math.max(0, Math.floor(options.length));
    this.onFrame = options.onFrame;
    this.onPlayStateChange = options.onPlayStateChange;
    this.currentSpeed = options.speed ?? 10;
    // Resolve browser globals lazily, so importing this module in Node is safe.
    this.raf =
      options.requestAnimationFrame ??
      ((cb) => globalThis.requestAnimationFrame(cb));
    this.cancelRaf =
      options.cancelAnimationFrame ??
      ((h) => globalThis.cancelAnimationFrame(h));
    this.now = options.now ?? (() => globalThis.performance.now());
  }

  get cursor(): number {
    return this.cursorIndex;
  }

  get speed(): ReplaySpeed {
    return this.currentSpeed;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get traceLength(): number {
    return this.length;
  }

  private get lastIndex(): number {
    return Math.max(0, this.length - 1);
  }

  private atEnd(): boolean {
    return this.cursorIndex >= this.lastIndex;
  }

  /** Change the trace length (e.g. a new run). Clamps the cursor; does not emit. */
  setLength(length: number): void {
    this.length = Math.max(0, Math.floor(length));
    if (this.cursorIndex > this.lastIndex) this.cursorIndex = this.lastIndex;
    if (this.playing && this.atEnd()) this.stop();
  }

  setSpeed(speed: ReplaySpeed): void {
    this.currentSpeed = speed;
  }

  /** Start playback. No-op if already playing or already on the last step. */
  play(): void {
    if (this.playing || this.atEnd()) return;
    this.playing = true;
    this.carry = 0;
    this.lastTime = this.now();
    this.rafHandle = this.raf(this.tick);
    this.onPlayStateChange?.(true);
  }

  pause(): void {
    if (!this.playing) return;
    this.stop();
  }

  /** Move one step forward. Pauses playback. */
  stepForward(): void {
    this.pause();
    this.moveTo(this.cursorIndex + 1);
  }

  /** Move one step back. Pauses playback. */
  stepBack(): void {
    this.pause();
    this.moveTo(this.cursorIndex - 1);
  }

  /** Jump to a step index (clamped). Pauses playback. Emits once if the cursor moves. */
  seek(index: number): void {
    this.pause();
    this.moveTo(Math.floor(index));
  }

  /** Pause and return to Step_Event 1 (index 0). Always emits onFrame(0). */
  reset(): void {
    this.pause();
    this.cursorIndex = 0;
    this.carry = 0;
    this.onFrame(0);
  }

  /** Cancel any pending frame. */
  dispose(): void {
    this.pause();
  }

  private moveTo(index: number): void {
    const clamped = Math.min(this.lastIndex, Math.max(0, index));
    if (clamped === this.cursorIndex) return;
    this.cursorIndex = clamped;
    this.onFrame(clamped);
  }

  private stop(): void {
    if (this.rafHandle !== null) this.cancelRaf(this.rafHandle);
    this.rafHandle = null;
    this.playing = false;
    this.carry = 0;
    this.onPlayStateChange?.(false);
  }

  private readonly tick = (): void => {
    this.rafHandle = null;
    if (!this.playing) return;

    const t = this.now();
    const deltaSeconds = Math.max(0, (t - this.lastTime) / 1000);
    this.lastTime = t;

    // Accumulate fractional steps so slow speeds (e.g. 1/s at 60 fps) still advance.
    this.carry += this.currentSpeed * deltaSeconds;
    const steps = Math.floor(this.carry);
    this.carry -= steps;

    if (steps > 0) this.moveTo(this.cursorIndex + steps);

    if (this.atEnd()) {
      this.stop();
    } else {
      this.rafHandle = this.raf(this.tick);
    }
  };
}
