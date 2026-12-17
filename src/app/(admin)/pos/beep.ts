let audio: AudioContext | null = null;

/** A short high tone for a good scan, a low one for a problem. */
export function beep(good: boolean) {
  try {
    audio ??= new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = good ? 1250 : 260;
    volume.gain.setValueAtTime(0.08, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (good ? 0.12 : 0.3));
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.3);
  } catch {
    // No sound card. The flash of the line is enough.
  }
}
