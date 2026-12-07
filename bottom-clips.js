window.BottomClips = (function () {
  const BOTTOM_CLIPS_DIR = "./bottom-clips";
  const SPINS_PER_BOTTOM_CLIP = 40;

  const BOTTOM_CLIPS = [
    "screen0001.mp4",
    "screen0002.mp4",
    "screen0003.mp4",
    "screen0004.mp4",
    "screen0005.mp4",
    "screen0006.mp4",
    "screen0007.mp4",
    "screen0008.mp4",
    "screen0009.mp4",
    "screen0010.mp4",
    "screen0011.mp4",
    "screen0012.mp4",
    "screen0013.mp4",
    "screen0014.mp4",
    "screen0015.mp4",
    "screen0016.mp4",
    "screen0017.mp4",
    "screen0018.mp4",
    "screen0019.mp4",
    "screen0020.mp4"
  ];

  function getBottomClipSrc(index = 0) {
    if (!Array.isArray(BOTTOM_CLIPS) || BOTTOM_CLIPS.length === 0) {
      return `${BOTTOM_CLIPS_DIR}/screen0001.mp4`;
    }
    const safeIdx = ((Number(index) || 0) % BOTTOM_CLIPS.length + BOTTOM_CLIPS.length) % BOTTOM_CLIPS.length;
    return `${BOTTOM_CLIPS_DIR}/${BOTTOM_CLIPS[safeIdx]}`;
  }

  return {
    BOTTOM_CLIPS_DIR,
    BOTTOM_CLIPS,
    SPINS_PER_BOTTOM_CLIP,
    getBottomClipSrc
  };
})();
