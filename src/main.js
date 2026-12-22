
import { VIEW_W, VIEW_H } from "./config.js";
import { game, newRun, startOrder } from "./state.js";
import { bindInput, buffer } from "./input.js";
import { loadSprites } from "./sprites.js";
import { update } from "./game.js";
import { render } from "./render.js";
import { drawHud } from "./hud.js";
import { startIntroCutscene, isIntroCutsceneActive, updateIntroCutscene, drawIntroCutscene } from "./introCutscene.js";
import {
  setupUi,
  setupTitleActions,
  showTitle,
  showMenu,
  showButton2Page,
  showButton3Page,
  showResult,
  showEndOfRun,
  showPause,
  showShopPage,
  showRunComplete,
} from "./ui.js";
import {
  prepareShop,
  buyShopItem,
  rerollShopCategory,
  salvageOwned,
  getSalvageableItems
} from "./shop.js";


// ==========================================
// MUSIC (Web Audio API - Crash-Proof Loop)
// ==========================================

const musicCtx = new (window.AudioContext || window.webkitAudioContext)();
let musicBuffer = null;
let musicSource = null;
let musicStarted = false;
let musicAllowed = false;
let musicGestureSeen = false;

// Fetch and decode the full WAV into memory once
async function loadMusic() {
  try {
    const response = await fetch("./ANDante_con_Boole.wav");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const arrayBuffer = await response.arrayBuffer();
    musicBuffer = await musicCtx.decodeAudioData(arrayBuffer);
    console.log("Music loaded and decoded into memory.");
    if (musicAllowed && musicGestureSeen) startMusic();
  } catch (error) {
    console.error("Could not load music:", error);
  }
}

loadMusic();

async function startMusic() {
  if (!musicAllowed || musicStarted || !musicBuffer) return;

  try {
    if (musicCtx.state === "suspended") {
      await musicCtx.resume();
    }

    musicSource = musicCtx.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true; // Loops seamlessly in memory without HTTP range requests

    const gainNode = musicCtx.createGain();
    gainNode.gain.value = 1; // Music volume

    musicSource.connect(gainNode);
    gainNode.connect(musicCtx.destination);
    musicSource.start(0);

    musicStarted = true;
    console.log("Music started successfully.");
  } catch (error) {
    console.error("Could not start music:", error);
  }
}

function handleMusicGesture() {
  if (!musicAllowed) return;
  musicGestureSeen = true;
  // Resume the context inside the actual gesture even when the WAV is still
  // decoding; loadMusic() will start it once the decoded buffer is ready.
  if (musicCtx.state === "suspended") musicCtx.resume();
  startMusic();
}

document.addEventListener("pointerdown", handleMusicGesture);
document.addEventListener("keydown", handleMusicGesture);
document.addEventListener("keyup", handleMusicGesture);

// ==========================================
// GAME SETUP
// ==========================================

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

function togglePause() {
  if (!game.running) return;

  game.paused = !game.paused;
  showPause(game.paused);
}

function openShopAfterResult() {
  if (game.runOver) {
    showEndOfRun(game.result || {});
    return;
  }
  const kind = game.order === 1 || game.order === 3 ? "lunch" : "dinner";

  game.phase = "shop";

  const shop = prepareShop(kind);
  showCurrentShop(shop);
}

function showCurrentShop(shop = game.shop) {
  showShopPage(shop, getSalvageableItems(), {
    buy: (category, id) => {
      buyShopItem(category, id);
      showCurrentShop(game.shop);
    },

    reroll: category => {
      rerollShopCategory(category);
      showCurrentShop(game.shop);
    },

    salvage: (category, id) => {
      salvageOwned(category, id);
      showCurrentShop(game.shop);
    },

    finish: async () => {
      if (game.order >= 4) {
        game.phase = "complete";
        showRunComplete();
      } else {
        await startOrder(game.order + 1);
        document.getElementById("overlay").style.display = "none";
      }
    },
  });
}

function finishRun() {
  showTitle();
}

bindInput(canvas);
document.getElementById("overlay").style.display = "none";

game.onEnd = result => {
  if (game.runOver) showEndOfRun(result);
  else showResult(result);
};

setupUi(newRun, togglePause, {
  continueAfterResult: openShopAfterResult,
  finishRun,

  titleActions: {
    start: () => showMenu(),
    button2: () => showButton2Page(),
    button3: () => showButton3Page(),
  },
});

setupTitleActions({
  start: () => showMenu(),
  button2: () => showButton2Page(),
  button3: () => showButton3Page(),
});

// The title/menu is intentionally hidden until the intro finishes.
// Music is gated until this callback so the menu track cannot leak into the cutscene.

// ==========================================
// MAIN GAME LOOP
// ==========================================

let lastFrame = 0;

function loop(now) {
  const dt = Math.min(0.033, (now - lastFrame) / 1000 || 0);

  lastFrame = now;

  if (buffer.pause) {
    buffer.pause = false;
    togglePause();
  }

  if (isIntroCutsceneActive()) updateIntroCutscene(dt);
  else update(dt);

  if (isIntroCutsceneActive()) {
    drawIntroCutscene(ctx);
  } else if (game.george) {
    render(ctx);
    drawHud(ctx);
  } else {
    ctx.fillStyle = "#2b2634";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  requestAnimationFrame(loop);
}

loadSprites().then(() => {
  startIntroCutscene(() => {
    musicAllowed = true;
    showTitle();
    // Attempt immediately at the transition; if autoplay policy blocks it,
    // the first menu/game gesture resumes the track through handleMusicGesture.
    startMusic();
  });
  requestAnimationFrame(loop);
});
