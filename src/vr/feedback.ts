import type { CoachEvent } from '../coach/types';

export type ToastKind = 'info' | 'good' | 'warn' | 'bad';
export type Pulse = { intensity: number; ms: number };

/** Remove emoji and pictographs from text that comes from the desktop UI. */
export function cleanText(s: string): string {
  return s
    .replace(/<small>/g, ' · ')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[✓✔]/g, 'evet')
    .replace(/[✗✘✖]/g, 'hayır')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Haptic response to a coach event. The control condition gets none. */
export function hapticFor(e: Pick<CoachEvent, 'kind' | 'severity'>, quiet: boolean, hints: boolean): Pulse | null {
  if (quiet) return null;
  if (e.kind === 'hard_crash' || e.kind === 'collision_pedestrian') return { intensity: 1, ms: 450 };
  if (e.kind === 'collision_vehicle' || e.kind === 'collision_static') return { intensity: 0.85, ms: 280 };
  if (e.kind === 'aeb' || e.kind === 'fcw') return { intensity: 0.7, ms: 220 };
  if (!hints) return null;
  if (e.severity === 'critical') return { intensity: 0.8, ms: 260 };
  if (e.severity === 'major') return { intensity: 0.6, ms: 180 };
  if (e.severity === 'minor') return { intensity: 0.3, ms: 90 };
  return null;
}

export const GLANCE_LABEL: Record<string, string> = {
  mirrorL: 'Sol ayna',
  mirrorR: 'Sağ ayna',
  mirrorRear: 'Dikiz aynası',
  shoulderL: 'Sol omuz',
  shoulderR: 'Sağ omuz',
  generic: 'Kontrol',
};

export type FeedbackView = { score: number | null; glance: string | null; need: string | null; alert: string | null };
export type NeedHint = { label: string; done: boolean };

/** Everything on the VR HUD that counts as coaching feedback passes through here. */
export function feedbackView(quiet: boolean, score: number | null, glance: string, need: NeedHint | null = null, alert: string | null = null): FeedbackView {
  if (quiet) return { score: null, glance: null, need: null, alert: null };
  return { score, glance: GLANCE_LABEL[glance] ?? null, need: need && !need.done ? cleanText(need.label) + ': aynaya bak' : null, alert: alert ? cleanText(alert) : null };
}

/** Following gap and info chips shown on the VR HUD. */
export function guidanceView<G, C>(quiet: boolean, gap: G | null, chips: C[]): { gap: G | null; chips: C[] } {
  return quiet ? { gap: null, chips: [] } : { gap, chips };
}

/** Comfort vignette strength 0..1 from turning and acceleration. */
export function vignetteTarget(level: number, yawRate: number, accel: number, speed: number): number {
  if (level <= 0 || Math.abs(speed) < 0.5) return 0;
  const turn = clamp01((Math.abs(yawRate) - 0.08) / 0.6);
  const acc = clamp01((Math.abs(accel) - 1.5) / 5) * 0.7;
  const v = Math.max(turn, acc);
  return clamp01(v * (level >= 2 ? 1.25 : 0.7) + (level >= 2 ? 0.15 : 0));
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export type MirrorKey = 'left' | 'right' | 'rear';

/** Picks at most one mirror per frame; the mirror being looked at gets priority. */
export class MirrorScheduler {
  private frame = 0;
  private rr = 0;
  constructor(public gap = 3) {}
  next(glance: string): MirrorKey | null {
    const f = this.frame++;
    const keys: MirrorKey[] = ['left', 'rear', 'right'];
    if (f < 3) return keys[f];
    const focus: MirrorKey | null = glance === 'mirrorL' ? 'left' : glance === 'mirrorR' ? 'right' : glance === 'mirrorRear' ? 'rear' : null;
    if (focus) {
      const g = Math.max(1, this.gap - 1);
      if (f % g !== 0) return null;
      return this.rr++ % 4 === 3 ? keys[(this.rr >> 2) % 3] : focus;
    }
    if (f % this.gap !== 0) return null;
    return keys[this.rr++ % 3];
  }
}
