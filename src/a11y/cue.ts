/*
 * The activity cue: a short generated beep (WebAudio), used when "Activity cue" is Sound or Both.
 * The client's sound engine (audio/engine.ts) plays what games ask for, per world, with their categories and
 * priorities; it has no "client UI sound" channel, so this is a tiny separate generator. It plays only while
 * Accessibility mode is on, never while the client's sound is muted, and at the volume of the cue slider.
 */
import { useSettings } from '../state/stores';
import { useA11y } from './store';

type Ctor = typeof AudioContext;
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  const C = w.AudioContext ?? w.webkitAudioContext;
  if (!C) return null;
  try {
    ctx = new C();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Play the cue; returns false when it could not (the caller then speaks instead). */
export function playCue(): boolean {
  const a = useA11y.getState();
  if (!a.enabled || a.cueVolume <= 0 || useSettings.getState().settings.soundMuted) return false;
  const c = context();
  if (!c) return false;
  try {
    if (c.state === 'suspended') void c.resume().catch(() => undefined);
    const t = c.currentTime;
    const g = c.createGain();
    const peak = 0.25 * (a.cueVolume / 100);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    g.connect(c.destination);
    for (const [f, at] of [[660, 0], [880, 0.09]] as const) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(g);
      o.start(t + at);
      o.stop(t + at + 0.09);
    }
    return true;
  } catch {
    return false;
  }
}
