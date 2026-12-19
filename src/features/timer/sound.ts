// AudioContext must be unlocked from a user gesture in many browsers.
let audio: AudioContext | undefined;
export async function enableAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") await audio.resume();
  } catch {
    /* Visual completion messages remain available. */
  }
}
export function chime() {
  try {
    if (!audio || audio.state !== "running") return;
    const start = audio.currentTime;
    for (const [offset, hz] of [
      [0, 659],
      [0.16, 880],
    ]) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0, start + offset);
      gain.gain.linearRampToValueAtTime(0.09, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.55);
      tone.connect(gain).connect(audio.destination);
      tone.start(start + offset);
      tone.stop(start + offset + 0.56);
    }
  } catch {
    /* Audio output failure must never invalidate a saved session. */
  }
}
