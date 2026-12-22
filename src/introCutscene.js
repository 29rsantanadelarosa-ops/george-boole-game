import { VIEW_W, VIEW_H } from "./config.js";
import { images } from "./sprites.js";
import { keys } from "./input.js";

// Total narration duration in seconds. Keep this aligned with cutscene1narration.mp3.
const CUTSCENE_DURATION = 226.704;

// Each entry controls one numbered illustration pair, in exact numeric order.
// To change how long an image stays on screen, adjust that scene's start/end values.
// Scene 15 deliberately uses the source filenames with underscores: cutscene-15_1/2.
export const INTRO_SCENE_CONFIG = [
  { start: 0.000, end: 11.932, frameA: "ui/cutscene-1-1", frameB: "ui/cutscene-1-2" },
  { start: 11.932, end: 23.864, frameA: "ui/cutscene-2-1", frameB: "ui/cutscene-2-2" },
  { start: 23.864, end: 35.795, frameA: "ui/cutscene-3-1", frameB: "ui/cutscene-3-2" },
  { start: 35.795, end: 47.727, frameA: "ui/cutscene-4-1", frameB: "ui/cutscene-4-2" },
  { start: 47.727, end: 59.659, frameA: "ui/cutscene-5-1", frameB: "ui/cutscene-5-2" },
  { start: 59.659, end: 71.591, frameA: "ui/cutscene-6-1", frameB: "ui/cutscene-6-2" },
  { start: 71.591, end: 83.523, frameA: "ui/cutscene-7-1", frameB: "ui/cutscene-7-2" },
  { start: 83.523, end: 95.454, frameA: "ui/cutscene-8-1", frameB: "ui/cutscene-8-2" },
  { start: 95.454, end: 107.386, frameA: "ui/cutscene-9-1", frameB: "ui/cutscene-9-2" },
  { start: 107.386, end: 119.318, frameA: "ui/cutscene-10-1", frameB: "ui/cutscene-10-2" },
  { start: 119.318, end: 131.250, frameA: "ui/cutscene-11-1", frameB: "ui/cutscene-11-2" },
  { start: 131.250, end: 143.181, frameA: "ui/cutscene-12-1", frameB: "ui/cutscene-12-2" },
  { start: 143.181, end: 155.113, frameA: "ui/cutscene-13-1", frameB: "ui/cutscene-13-2" },
  { start: 155.113, end: 167.045, frameA: "ui/cutscene-14-1", frameB: "ui/cutscene-14-2" },
  { start: 167.045, end: 178.977, frameA: "ui/cutscene-15_1", frameB: "ui/cutscene-15_2" },
  { start: 178.977, end: 190.909, frameA: "ui/cutscene-16-1", frameB: "ui/cutscene-16-2" },
  { start: 190.909, end: 202.840, frameA: "ui/cutscene-17-1", frameB: "ui/cutscene-17-2" },
  { start: 202.840, end: 214.772, frameA: "ui/cutscene-18-1", frameB: "ui/cutscene-18-2" },
  { start: 214.772, end: 226.704, frameA: "ui/cutscene-19-1", frameB: "ui/cutscene-19-2" },
];

const HOLD_TO_SKIP_SECONDS = 0.9;
const FRAME_INTERVAL_SECONDS = 0.19;
let active = false;
let completed = false;
let holdProgress = 0;
let narration = null;
let narrationEndedHandler = null;
let onComplete = null;
let narrationStarted = false;
let gestureHandler = null;

function removeGestureHandler() {
  if (!gestureHandler) return;
  document.removeEventListener("pointerdown", gestureHandler);
  document.removeEventListener("keydown", gestureHandler);
  gestureHandler = null;
}

function tryStartNarration() {
  if (!active || narrationStarted || !narration) return;
  try {
    narration.currentTime = 0;
    const playPromise = narration.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise.then(() => {
        if (!active) return;
        narrationStarted = true;
        removeGestureHandler();
      }).catch(error => {
        // A later real pointer/key gesture can retry if autoplay was blocked.
        narrationStarted = false;
        console.warn("Intro narration did not start; click or press a key to retry.", error);
      });
    } else {
      narrationStarted = true;
      removeGestureHandler();
    }
  } catch (error) {
    // The next user gesture will retry playback.
  }
}

function finishIntro() {
  if (!active || completed) return;
  active = false;
  completed = true;
  removeGestureHandler();
  if (narration) {
    narration.pause();
    narration.currentTime = 0;
    if (narrationEndedHandler) narration.removeEventListener("ended", narrationEndedHandler);
  }
  narration = null;
  narrationEndedHandler = null;
  narrationStarted = false;
  onComplete?.();
}

export function startIntroCutscene(callback) {
  removeGestureHandler();
  if (narration) {
    narration.pause();
    if (narrationEndedHandler) narration.removeEventListener("ended", narrationEndedHandler);
  }
  active = true;
  completed = false;
  holdProgress = 0;
  onComplete = callback;
  narrationStarted = false;
  // Resolve from this module so the audio path remains correct even when the
  // game is hosted from a nested URL or a GitHub Pages project subdirectory.
  const narrationUrl = new URL("../assets/sfx/cutscene1narration.mp3", import.meta.url);
  narration = new Audio(narrationUrl.href);
  narration.preload = "auto";
  narration.volume = 1;
  narration.addEventListener("error", () => {
    console.error("Intro narration failed to load:", narration?.currentSrc || narrationUrl.href, narration?.error);
  });
  narrationEndedHandler = finishIntro;
  narration.addEventListener("ended", narrationEndedHandler, { once: true });

  gestureHandler = event => {
    if (event.type === "keydown" && event.key === "Enter") event.preventDefault();
    tryStartNarration();
  };
  document.addEventListener("pointerdown", gestureHandler);
  document.addEventListener("keydown", gestureHandler);
  tryStartNarration();
}

export function isIntroCutsceneActive() {
  return active;
}

function cutsceneTimelineTime() {
  return narrationStarted && narration && Number.isFinite(narration.currentTime)
    ? narration.currentTime
    : 0;
}

export function updateIntroCutscene(dt) {
  if (!active) return;
  if (keys.enter) holdProgress = Math.min(HOLD_TO_SKIP_SECONDS, holdProgress + dt);
  else holdProgress = 0;

  if (holdProgress >= HOLD_TO_SKIP_SECONDS) {
    finishIntro();
    return;
  }

  // The audio clock is authoritative. Never advance the images while playback is blocked.
  if (narrationStarted && narration && narration.ended) finishIntro();
}

export function drawIntroCutscene(ctx) {
  if (!active) return;

  ctx.save();
  ctx.fillStyle = "#17131a";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const scroll = images["ui/cutscene-scroll"];
  if (scroll) {
    const scale = VIEW_W / scroll.width;
    const h = scroll.height * scale;
    ctx.drawImage(scroll, 0, -Math.max(90, (h - VIEW_H) * 0.24), VIEW_W, h);
  }

  const timelineTime = cutsceneTimelineTime();
  const scene = INTRO_SCENE_CONFIG.find(entry => timelineTime >= entry.start && timelineTime < entry.end)
    || INTRO_SCENE_CONFIG[INTRO_SCENE_CONFIG.length - 1];
  const frameKey = Math.floor(timelineTime / FRAME_INTERVAL_SECONDS) % 2 === 0 ? scene.frameA : scene.frameB;
  const frame = images[frameKey];
  if (frame) {
    // Fixed placement: paired images alternate without camera movement, parallax, or zoom.
    ctx.drawImage(frame, 24, 20, VIEW_W - 48, (VIEW_W - 48) * frame.height / frame.width);
  }

  const barW = 168;
  const barH = 9;
  const x = (VIEW_W - barW) / 2;
  const y = VIEW_H - 28;
  ctx.fillStyle = "rgba(20,14,8,0.75)";
  ctx.fillRect(x - 8, y - 19, barW + 16, 34);
  ctx.font = "bold 12px Trebuchet MS";
  ctx.textAlign = "center";
  ctx.fillStyle = "#2a2115";
  ctx.fillText(narrationStarted ? "HOLD ENTER TO SKIP" : "CLICK TO START · HOLD ENTER TO SKIP", VIEW_W / 2, y - 7);
  ctx.fillStyle = "#53472d";
  ctx.fillRect(x, y, barW, barH);
  ctx.fillStyle = "#fff3b1";
  ctx.fillRect(x, y, barW * (holdProgress / HOLD_TO_SKIP_SECONDS), barH);
  ctx.restore();
}
