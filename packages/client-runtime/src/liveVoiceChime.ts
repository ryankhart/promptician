// Both the browser and the Android WebView can preload the same local PCM clip.
export function liveVoiceReadyChime() {
  const rate = 16000;
  const samples = rate * 0.28;
  const bytes = new Uint8Array(44 + 2 * samples);
  const wav = new DataView(bytes.buffer);
  const label = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
  };
  label(0, "RIFF");
  wav.setUint32(4, bytes.length - 8, true);
  label(8, "WAVEfmt ");
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  label(36, "data");
  wav.setUint32(40, bytes.length - 44, true);

  function bell(t: number, hz: number) {
    if (t <= 0) return 0;
    const envelope = (1 - Math.exp(-t * 260)) * Math.exp(-t * 26);
    return Math.sin(2 * Math.PI * hz * t) * envelope;
  }
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    const tone = bell(t, 659.25) + 0.85 * bell(t - 0.075, 880);
    wav.setInt16(44 + 2 * i, 6800 * tone * Math.min(1, (samples - i) / 160), true);
  }
  return bytes;
}
