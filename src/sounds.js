// ==========================================
// ZERO-LATENCY WEB AUDIO SFX MODULE
// ==========================================

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

// L- Add your sound file paths here
const soundPaths = {
    impact: "assets/sfx/impact.mp3",
    meow1: "assets/sfx/1meow.mp3",
    meow2: "assets/sfx/2meow.mp3",
    meow3: "assets/sfx/3meow.mp3",
    meow4: "assets/sfx/4meow.mp3",
};

// Keeps exported `sounds` object intact so nothing external breaks
export const sounds = {};
const activeSources = {};

// Fetch and decode all audio files into memory immediately on load
async function loadSounds() {
    for (const [name, path] of Object.entries(soundPaths)) {
        try {
            const response = await fetch(path);
            const arrayBuffer = await response.arrayBuffer();
            sounds[name] = await audioCtx.decodeAudioData(arrayBuffer);
        } catch (err) {
            console.error(`Failed to load sound "${name}":`, err);
        }
    }
}

loadSounds();

export function playSound(name, volume = 1) {
    const buffer = sounds[name];
    if (!buffer) return;

    // Unlock audio context on first user interaction if suspended
    if (audioCtx.state === "suspended") {
        audioCtx.resume();
    }

    // Create a lightweight, instant-play node for this trigger
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;

    const gainNode = audioCtx.createGain();
    gainNode.gain.value = volume;

    source.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    // Track active instances so stopSound() still works
    if (!activeSources[name]) activeSources[name] = [];
    activeSources[name].push(source);

    source.onended = () => {
        activeSources[name] = activeSources[name].filter((s) => s !== source);
    };

    source.start(0);
}

export function stopSound(name) {
    const sources = activeSources[name];
    if (!sources) return;

    sources.forEach((source) => {
        try {
            source.stop();
        } catch (_) {}
    });
    activeSources[name] = [];
}


// Tiny rising-pitch score ticks are synthesized through the existing Web Audio
// context, avoiding additional files or dependencies for the scoring tally.
export function playScoreTick(frequency = 520) {
    try {
        if (audioCtx.state === "suspended") audioCtx.resume();
        const oscillator = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        oscillator.type = "triangle";
        oscillator.frequency.setValueAtTime(Math.max(180, Math.min(1400, frequency)), audioCtx.currentTime);
        gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.035, audioCtx.currentTime + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.055);
        oscillator.connect(gain);
        gain.connect(audioCtx.destination);
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + 0.06);
    } catch (error) {
        // Scoring animation must remain usable if audio is unavailable.
    }
}
