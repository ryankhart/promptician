let cached: readonly { path: string; opacity: number }[] | undefined;

export function voiceWave() {
  if (cached) return cached;
  cached = Array.from({ length: 36 }, (_, index) => {
    const t = index / 35;
    let path = "";
    for (let point = 0; point <= 140; point++) {
      const x = point / 140;
      const envelope = Math.sin(Math.PI * x) ** 2.3;
      const offset =
        Math.sin(13 * x - 2 + t * 3.8) * 45 +
        Math.sin(24 * x + t * 4) * 15 +
        Math.cos(18 * x - 1 - t * 3) * 17 +
        (t - 0.5) * 52;
      path += (point ? "L" : "M") + point * 5 + " " + (91 + envelope * offset).toFixed(1);
    }
    return { path, opacity: 0.31 + 0.6 * Math.cos(t * Math.PI) ** 6 };
  });
  return cached;
}
