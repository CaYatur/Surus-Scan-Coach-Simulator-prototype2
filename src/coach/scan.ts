import type { GlanceTarget } from '../input/input';

export type GlanceKind = Exclude<GlanceTarget, 'none'>;

export type GlanceRecord = { kind: GlanceKind; start: number; end: number };

// ——————————————————————————— need-based scanning ———————————————————————————

/** Situations in which a mirror check is expected. */
export type NeedKind = 'start' | 'brake' | 'lane' | 'turn' | 'overtake' | 'merge' | 'junction';
export const NEED_KINDS: NeedKind[] = ['start', 'brake', 'lane', 'turn', 'overtake', 'merge', 'junction'];
export const NEED_LABEL: Record<NeedKind, string> = {
  start: 'Kalkış',
  brake: 'Yavaşlama',
  lane: 'Şerit değişimi',
  turn: 'Dönüş',
  overtake: 'Sollama',
  merge: 'Trafiğe katılma',
  junction: 'Kavşak yaklaşımı',
};
/** Seconds before each occasion in which the check counts. */
export const NEED_WINDOW: Record<NeedKind, number> = { start: 10, brake: 6, lane: 6, turn: 7, overtake: 6, merge: 8, junction: 8 };

export type NeedStats = {
  total: number;
  ok: number;
  byKind: Record<NeedKind, { total: number; ok: number }>;
  /** Unjustified glances beyond the allowance. */
  excess: number;
  /** Mirror glances held too long while driving. */
  long: number;
};

export function emptyNeeds(): NeedStats {
  const byKind = {} as NeedStats['byKind'];
  for (const k of NEED_KINDS) byKind[k] = { total: 0, ok: 0 };
  return { total: 0, ok: 0, byKind, excess: 0, long: 0 };
}

/** A mirror glance longer than this (s) takes the eyes off the road. */
export const LONG_GLANCE = 2.5;
/** Unjustified glances allowed per EXCESS_WINDOW seconds. */
export const EXCESS_ALLOWANCE = 6;
export const EXCESS_WINDOW = 60;
/** Loose periodic reminder (s) — only a gentle nudge, not scored. */
export const LOOSE_REMINDER = 90;

/** Head tracking: returning to the same target within this time (s) continues one glance. */
export const GLANCE_MERGE = 0.5;
/** Head tracking: blips shorter than this (s) never count as unnecessary looks. */
export const GLANCE_MIN = 0.2;

export const isMirror = (k: GlanceKind) => k !== 'shoulderL' && k !== 'shoulderR';

/** Share of occasions with the right check, or null when there were none. */
export function needRate(n: NeedStats): number | null {
  return n.total ? n.ok / n.total : null;
}

/** Discipline score: 100 unless glances were excessive or too long. */
export function scanDiscipline(n: NeedStats): number {
  return Math.max(0, 100 - n.excess * 6 - n.long * 12);
}

/** "Kalkış 1/2 · Yavaşlama 0/1" */
export function needBreakdown(n: NeedStats, kinds: NeedKind[] = NEED_KINDS): string {
  return kinds
    .filter((k) => n.byKind[k].total > 0)
    .map((k) => `${NEED_LABEL[k]} ${n.byKind[k].ok}/${n.byKind[k].total}`)
    .join(' · ');
}

/**
 * Records completed glances (mirror / shoulder checks) with timestamps.
 * A glance counts once the head has reached the target (see CameraRig.reached).
 * In legacy mode a single "generic" glance satisfies any mirror requirement.
 */
export class ScanTracker {
  readonly glances: GlanceRecord[] = [];
  private current: GlanceRecord | null = null;
  private lastAny = -999;
  /** Free-look / webcam head yaw beyond this counts as a side scan (junction scanning). */
  private lastSideLook = { left: -999, right: -999 };
  movingTime = 0;
  /** Longest interval without any mirror check while moving (s). */
  maxGap = 0;
  private gapStart = 0;

  /** Need-based scanning bookkeeping. */
  needs: NeedStats = emptyNeeds();
  /** Start times of mirror glances made while moving that no occasion has claimed yet. */
  private loose: { start: number; needed: boolean; g?: GlanceRecord }[] = [];
  private longFlagged = false;
  private needUntil = -999;

  reset() {
    this.needs = emptyNeeds();
    this.loose = [];
    this.longFlagged = false;
    this.needUntil = -999;
    this.glances.length = 0;
    this.current = null;
    this.lastAny = -999;
    this.lastSideLook = { left: -999, right: -999 };
    this.movingTime = 0;
    this.maxGap = 0;
    this.gapStart = 0;
  }

  update(t: number, dt: number, reached: GlanceTarget, headYaw: number, moving: boolean, debounce = false) {
    if (reached !== 'none') {
      if (!this.current || this.current.kind !== reached) {
        // The glance itself is recorded at once, so a required check is never missed.
        const prev = this.glances[this.glances.length - 1];
        if (debounce && prev && prev.kind === reached && t - prev.end <= GLANCE_MERGE) this.current = prev;
        else {
          this.current = { kind: reached, start: t, end: t };
          this.glances.push(this.current);
          this.longFlagged = false;
          if (moving && isMirror(reached)) this.loose.push({ start: t, needed: t <= this.needUntil, g: debounce ? this.current : undefined });
        }
      }
      this.current.end = t;
      this.lastAny = t;
      if (moving) this.gapStart = t;
    } else this.current = null;
    if (headYaw > 0.45) this.lastSideLook.left = t;
    if (headYaw < -0.45) this.lastSideLook.right = t;
    if (reached === 'mirrorL' || reached === 'shoulderL') this.lastSideLook.left = t;
    if (reached === 'mirrorR' || reached === 'shoulderR') this.lastSideLook.right = t;
    if (moving) {
      this.movingTime += dt;
      this.maxGap = Math.max(this.maxGap, t - this.gapStart);
    } else this.gapStart = t;
  }

  /** Was any of the given glance kinds made within `sec` before time t? (legacy "generic" counts too) */
  checked(kinds: GlanceKind[], t: number, sec: number): boolean {
    for (let i = this.glances.length - 1; i >= 0; i--) {
      const g = this.glances[i];
      if (t - g.end > sec) break;
      if (kinds.includes(g.kind) || g.kind === 'generic') return true;
    }
    return false;
  }

  sideLooked(side: 'left' | 'right', t: number, sec: number) {
    return t - this.lastSideLook[side] <= sec || this.checked(side === 'left' ? ['mirrorL', 'shoulderL'] : ['mirrorR', 'shoulderR'], t, sec);
  }

  secondsSinceAny(t: number) {
    return t - this.lastAny;
  }

  count(kind?: GlanceKind) {
    return kind ? this.glances.filter((g) => g.kind === kind).length : this.glances.length;
  }

  /** Mark the glances around an occasion as justified (they are never "excessive"). */
  justify(t: number, before = 10, after = 4) {
    this.needUntil = Math.max(this.needUntil, t + after);
    for (const g of this.loose) if (t - g.start <= before) g.needed = true;
  }

  /** Record one occasion that called for a mirror check. */
  occasion(kind: NeedKind, ok: boolean, t: number) {
    this.needs.total++;
    if (ok) this.needs.ok++;
    const k = this.needs.byKind[kind];
    k.total++;
    if (ok) k.ok++;
    this.justify(t);
  }

  /**
   * Settle glances older than the justification window. Returns true once when too many
   * unjustified glances pile up inside one minute.
   */
  excess(t: number): boolean {
    this.loose = this.loose.filter((g) => !g.needed && t - g.start <= EXCESS_WINDOW + 10);
    const settled = this.loose.filter((g) => t - g.start > 10 && (!g.g || g.g.end - g.g.start >= GLANCE_MIN));
    if (settled.length <= EXCESS_ALLOWANCE) return false;
    this.needs.excess += settled.length - EXCESS_ALLOWANCE;
    this.loose = this.loose.filter((g) => t - g.start <= 10);
    return true;
  }

  /** True once per mirror glance held longer than LONG_GLANCE while driving. */
  longGlance(t: number, driving: boolean): boolean {
    const g = this.current;
    if (!g || this.longFlagged || !driving || !isMirror(g.kind) || t - g.start <= LONG_GLANCE) return false;
    this.longFlagged = true;
    this.needs.long++;
    return true;
  }

  /** Mirror checks per minute of moving time (kept for exports and the style fingerprint). */
  rate(): number {
    return this.movingTime > 5 ? (this.glances.filter((g) => g.kind !== 'shoulderL' && g.kind !== 'shoulderR').length / this.movingTime) * 60 : 0;
  }
}
