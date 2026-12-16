import { useApp } from "./store";

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

export type SoundKind = "pop" | "chime" | "tick" | "celebrate";

/**
 * Optional WebAudio-synthesized UI sounds (zero audio files, off by default).
 */
export function playSound(kind: SoundKind): void {
  const { sounds, reduceMotion } = useApp.getState().settings;
  if (!sounds || reduceMotion) return;
  const ac = getCtx();
  if (!ac) return;

  const now = ac.currentTime;
  const tone = (freq: number, dur: number, startOffset = 0, type: OscillatorType = "sine", gainVal = 0.06) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + startOffset + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + dur + 0.02);
  };

  if (kind === "tick") tone(640, 0.04, 0, "triangle", 0.03);
  else if (kind === "pop") tone(480, 0.08, 0, "sine", 0.05);
  else if (kind === "chime") {
    tone(523.25, 0.14, 0, "sine", 0.05);
    tone(659.25, 0.18, 0.08, "sine", 0.05);
  } else if (kind === "celebrate") {
    tone(523.25, 0.12, 0, "sine", 0.05);
    tone(659.25, 0.12, 0.07, "sine", 0.05);
    tone(783.99, 0.22, 0.14, "sine", 0.06);
  }
}
