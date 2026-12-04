// Replay control set (play, pause, step back, step forward, reset, speed) bound to
// one ReplayController. Used by a single CorridorView and by the ComparisonView,
// where one control set drives two corridors (Requirements 5.5, 7.3).

import { REPLAY_SPEEDS } from "./replayController";
import type { ReplayController, ReplaySpeed } from "./replayController";

export interface ReplayControls {
  element: HTMLElement;
  /** Updates button states; call from the controller's onPlayStateChange. */
  sync(playing: boolean): void;
}

export function createReplayControls(controller: ReplayController, length: number): ReplayControls {
  const controls = document.createElement("div");
  controls.className = "replay-controls";

  const button = (action: string, label: string, title: string): HTMLButtonElement => {
    const b = document.createElement("button");
    b.className = "replay-btn";
    b.type = "button";
    b.textContent = label;
    b.dataset.action = action;
    b.title = title;
    controls.append(b);
    return b;
  };
  const playBtn = button("play", "▶ Play", "Play");
  const pauseBtn = button("pause", "⏸ Pause", "Pause");
  const backBtn = button("step-back", "◀ Step back", "Step back");
  const fwdBtn = button("step-forward", "Step forward ▶", "Step forward");
  const resetBtn = button("reset", "⏮ Reset", "Reset to step 1");

  const speedLabel = document.createElement("label");
  speedLabel.className = "replay-speed-label";
  speedLabel.textContent = "Speed ";
  const speed = document.createElement("select");
  speed.className = "replay-speed";
  speed.dataset.action = "speed";
  for (const s of REPLAY_SPEEDS) {
    const opt = document.createElement("option");
    opt.value = String(s);
    opt.textContent = `${s} steps/s`;
    speed.append(opt);
  }
  speed.value = String(controller.speed);
  speedLabel.append(speed);
  controls.append(speedLabel);

  playBtn.addEventListener("click", () => {
    // Replaying from the end starts over.
    if (length > 0 && controller.cursor >= length - 1) controller.reset();
    controller.play();
  });
  pauseBtn.addEventListener("click", () => controller.pause());
  backBtn.addEventListener("click", () => controller.stepBack());
  fwdBtn.addEventListener("click", () => controller.stepForward());
  resetBtn.addEventListener("click", () => controller.reset());
  speed.addEventListener("change", () => controller.setSpeed(Number(speed.value) as ReplaySpeed));

  for (const b of [backBtn, fwdBtn, resetBtn]) b.disabled = length === 0;
  const sync = (playing: boolean): void => {
    playBtn.disabled = playing || length === 0;
    pauseBtn.disabled = !playing;
  };
  sync(controller.isPlaying);
  return { element: controls, sync };
}
