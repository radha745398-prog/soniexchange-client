// coral-clips.js
// Center spin clips config for Coral Roulette (40 slots).
// Upload videos into ./coral-clip/ as they arrive.

const ROULETTE_CLIPS_DIR = "./coral-clip";
const ROULETTE_FALLBACK_CLIP = "./coral-clip/screen-20261204-232112~2.mp4";

const ROULETTE_CLIPS_40 = [
  "clip.01.mp4", // 1
  "clip.2.mp4",  // 2
  "clip03.mp4",  // 3
  "clip04.mp4",  // 4
  "clip05.mp4",  // 5
  "clip06.mp4",  // 6
  "clip07.mp4",  // 7
  "clip08.mp4",  // 8
  "clip09.mp4",  // 9
  "clip10.mp4",  // 10
  "clip11.mp4",  // 11
  "clip12.mp4",  // 12
  "clip13.mp4",  // 13
  "clip14.mp4",  // 14
  "clip15.mp4",  // 15
  "clip16.mp4",  // 16
  "clip17.mp4",  // 17
  "clip18.mp4",  // 18
  "clip19.mp4",  // 19
  "clip20.mp4",  // 20
  "clip21.mp4",  // 21
  "clip22.mp4",  // 22
  "clip23.mp4",  // 23
  "clip24.mp4",  // 24
  "clip25.mp4",  // 25
  "clip26.mp4",  // 26
  "clip27.mp4",  // 27
  "clip28.mp4",  // 28
  "clip29.mp4",  // 29
  "clip30.mp4",  // 30
  "clip31.mp4",  // 31
  "clip32.mp4",  // 32
  "clip33.mp4",  // 33
  "clip34.mp4",  // 34
  "clip35.mp4",  // 35
  "clip36.mp4",  // 36
  "clip37.mp4",  // 37
  "clip38.mp4",  // 38
  "clip39.mp4",  // 39
  "clip40.mp4"   // 40
];

// Winning number (0..36) ko 40 clips mein se ek clip se map karta hai
const ROULETTE_NUMBER_CLIPS = {};
for (let n = 0; n <= 36; n++) {
  const file = ROULETTE_CLIPS_40[n % ROULETTE_CLIPS_40.length];
  ROULETTE_NUMBER_CLIPS[n] = `${ROULETTE_CLIPS_DIR}/${file}`;
}

function getRouletteClipSrc(num, spinSlotIndex = null) {
  if (typeof spinSlotIndex === "number" && Number.isFinite(spinSlotIndex)) {
    const idx = ((Math.floor(spinSlotIndex) % ROULETTE_CLIPS_40.length) + ROULETTE_CLIPS_40.length) % ROULETTE_CLIPS_40.length;
    return `${ROULETTE_CLIPS_DIR}/${ROULETTE_CLIPS_40[idx]}`;
  }
  const n = Number(num);
  if (Number.isInteger(n) && n >= 0 && n <= 36 && ROULETTE_NUMBER_CLIPS[n]) {
    return ROULETTE_NUMBER_CLIPS[n];
  }
  return ROULETTE_FALLBACK_CLIP;
}

// 24/7 epoch tie-breaker helper for least-exposure selection
function pickLeastExposedNumber(exposureByNumber = {}, roundSeed = 0) {
  let bestNum = 0;
  let minExposure = Infinity;
  const seed = Math.abs(Math.trunc(Number(roundSeed) || 0));

  for (let n = 0; n <= 36; n++) {
    const raw = exposureByNumber[n] ?? exposureByNumber[String(n)] ?? 0;
    const exp = Number.isFinite(Number(raw)) ? Number(raw) : 0;
    if (exp < minExposure) {
      minExposure = exp;
      bestNum = n;
    } else if (exp === minExposure) {
      const a = (n * 37 + seed) % 97;
      const b = (bestNum * 37 + seed) % 97;
      if (a < b) bestNum = n;
    }
  }
  return bestNum;
}

const CoralClipsApi = {
  ROULETTE_CLIPS_DIR,
  ROULETTE_FALLBACK_CLIP,
  ROULETTE_CLIPS_40,
  ROULETTE_NUMBER_CLIPS,
  getRouletteClipSrc,
  pickLeastExposedNumber
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = CoralClipsApi;
}

if (typeof window !== "undefined") {
  window.CoralClips = CoralClipsApi;
  window.RouletteClips = CoralClipsApi;
}
