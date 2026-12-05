// Alag clip mapping file: 0 se 36 tak har number ki clip ka path yahan rahega.
// Jab tak roulette-clips/0.mp4 ... 36.mp4 upload nahi hoti, fallback clip chalegi.

export const ROULETTE_CLIPS_DIR = "./roulette-clips";
export const ROULETTE_FALLBACK_CLIP = "./roulette-clips/screen-20261204-232112~2.mp4";

export const ROULETTE_NUMBER_CLIPS = {
  0: `${ROULETTE_CLIPS_DIR}/0.mp4`,
  1: `${ROULETTE_CLIPS_DIR}/1.mp4`,
  2: `${ROULETTE_CLIPS_DIR}/2.mp4`,
  3: `${ROULETTE_CLIPS_DIR}/3.mp4`,
  4: `${ROULETTE_CLIPS_DIR}/4.mp4`,
  5: `${ROULETTE_CLIPS_DIR}/5.mp4`,
  6: `${ROULETTE_CLIPS_DIR}/6.mp4`,
  7: `${ROULETTE_CLIPS_DIR}/7.mp4`,
  8: `${ROULETTE_CLIPS_DIR}/8.mp4`,
  9: `${ROULETTE_CLIPS_DIR}/9.mp4`,
  10: `${ROULETTE_CLIPS_DIR}/10.mp4`,
  11: `${ROULETTE_CLIPS_DIR}/11.mp4`,
  12: `${ROULETTE_CLIPS_DIR}/12.mp4`,
  13: `${ROULETTE_CLIPS_DIR}/13.mp4`,
  14: `${ROULETTE_CLIPS_DIR}/14.mp4`,
  15: `${ROULETTE_CLIPS_DIR}/15.mp4`,
  16: `${ROULETTE_CLIPS_DIR}/16.mp4`,
  17: `${ROULETTE_CLIPS_DIR}/17.mp4`,
  18: `${ROULETTE_CLIPS_DIR}/18.mp4`,
  19: `${ROULETTE_CLIPS_DIR}/19.mp4`,
  20: `${ROULETTE_CLIPS_DIR}/20.mp4`,
  21: `${ROULETTE_CLIPS_DIR}/21.mp4`,
  22: `${ROULETTE_CLIPS_DIR}/22.mp4`,
  23: `${ROULETTE_CLIPS_DIR}/23.mp4`,
  24: `${ROULETTE_CLIPS_DIR}/24.mp4`,
  25: `${ROULETTE_CLIPS_DIR}/25.mp4`,
  26: `${ROULETTE_CLIPS_DIR}/26.mp4`,
  27: `${ROULETTE_CLIPS_DIR}/27.mp4`,
  28: `${ROULETTE_CLIPS_DIR}/28.mp4`,
  29: `${ROULETTE_CLIPS_DIR}/29.mp4`,
  30: `${ROULETTE_CLIPS_DIR}/30.mp4`,
  31: `${ROULETTE_CLIPS_DIR}/31.mp4`,
  32: `${ROULETTE_CLIPS_DIR}/32.mp4`,
  33: `${ROULETTE_CLIPS_DIR}/33.mp4`,
  34: `${ROULETTE_CLIPS_DIR}/34.mp4`,
  35: `${ROULETTE_CLIPS_DIR}/35.mp4`,
  36: `${ROULETTE_CLIPS_DIR}/36.mp4`
};

export function getRouletteClipSrc(num) {
  const n = Number(num);
  if (Number.isInteger(n) && n >= 0 && n <= 36) {
    return ROULETTE_NUMBER_CLIPS[n] || ROULETTE_FALLBACK_CLIP;
  }
  return ROULETTE_FALLBACK_CLIP;
}
