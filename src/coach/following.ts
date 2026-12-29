/**
 * Following-distance rule (Karayolları Trafik Yönetmeliği): the gap in metres must be at
 * least half of the speed in km/h (80 km/h → 40 m), and never less than one vehicle length.
 * On a wet road the required gap is increased by 50 %.
 */
export const WET_FACTOR = 1.5;
/** Below this share of the required gap the following is "very close". */
export const CRITICAL_RATIO = 0.5;
/** Minimum speed (km/h) at which following is evaluated. */
export const FOLLOW_MIN_KMH = 10;
/** How far ahead the lead-vehicle search must reach (covers 160 km/h on a wet road). */
export const LEAD_SEARCH_M = 160;

/** Required bumper-to-bumper gap in metres. */
export function requiredGap(kmh: number, carLength: number, wet: boolean): number {
  const base = Math.max(Math.max(0, carLength), Math.abs(kmh) / 2);
  return wet ? base * WET_FACTOR : base;
}

/** Gaps beyond this are not treated as following. Grows with speed so fast driving is covered. */
export function followRange(required: number): number {
  return Math.max(60, required * 2);
}

export type FollowState = 'good' | 'warn' | 'bad';

export function followState(gap: number, required: number): FollowState {
  const r = gap / Math.max(0.1, required);
  return r < CRITICAL_RATIO ? 'bad' : r < 1 ? 'warn' : 'good';
}

export const fmtGap = (m: number) => (m < 10 ? m.toFixed(1) : m.toFixed(0));

/** "12 m / gerekli 25 m" */
export function gapText(gap: number, required: number): string {
  return `${fmtGap(Math.max(0, gap))} m / gerekli ${fmtGap(required)} m`;
}

export type FollowStats = {
  /** Time (s) spent below the required gap / below half of it. */
  below: number;
  critical: number;
  /** Closest moment (lowest gap / required ratio) and the required gap at that moment. */
  minGap: number;
  minRequired: number;
  minRatio: number;
  /** Time-weighted sums for averages. */
  gapSum: number;
  reqSum: number;
};

export const emptyFollow = (): FollowStats => ({ below: 0, critical: 0, minGap: 0, minRequired: 0, minRatio: Infinity, gapSum: 0, reqSum: 0 });
