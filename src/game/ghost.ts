import { angleDiff } from '../core/math';
import { storage } from '../core/storage';

/** Recorded trajectory: flat [t, x, z, heading] samples. */
export type GhostRun = { key: string; at: number; duration: number; score: number; data: number[] };
type Slot = { best: GhostRun; last: GhostRun };
export type GhostSource = 'best' | 'last';
export type GhostPose = { x: number; z: number; heading: number; done: boolean };

const KEY = 'ssc-ghosts-v1';
const MAX_SLOTS = 16;
export const GHOST_STEP = 0.5;
const MAX_SAMPLES = 2400;
const r1 = (v: number) => Math.round(v * 10) / 10;

export class GhostRecorder {
  data: number[] = [];
  private next = 0;
  reset() {
    this.data = [];
    this.next = 0;
  }
  push(t: number, x: number, z: number, h: number, force = false) {
    if (!force && t < this.next) return;
    if (this.data.length / 4 >= MAX_SAMPLES) return;
    this.next = t + GHOST_STEP;
    this.data.push(Math.round(t * 100) / 100, r1(x), r1(z), Math.round(h * 100) / 100);
  }
}

/** Same mission (or free-drive route) from roughly the same start point. */
export function ghostKey(map: string, id: string, x: number, z: number, dest?: { x: number; z: number }) {
  const g = (v: number) => Math.round(v / 60);
  return `${map}|${id}|${g(x)},${g(z)}${dest ? `|${g(dest.x)},${g(dest.z)}` : ''}`;
}

/** Better run: higher score first, then shorter time. */
export function isBetter(a: GhostRun, b: GhostRun) {
  return a.score !== b.score ? a.score > b.score : a.duration < b.duration;
}

const load = () => {
  const d = storage.get<Record<string, Slot>>(KEY, {});
  return d && typeof d === 'object' ? d : {};
};

export function loadGhost(key: string, src: GhostSource): GhostRun | null {
  const g = load()[key]?.[src];
  return g && Array.isArray(g.data) && g.data.length >= 8 ? g : null;
}

/** Stores the run; returns true when it is the new best. */
export function saveGhost(run: GhostRun): boolean {
  if (run.data.length < 20) return false;
  const all = load();
  const prev = all[run.key];
  const best = !prev || isBetter(run, prev.best);
  all[run.key] = { best: best ? run : prev.best, last: run };
  const keys = Object.keys(all).sort((a, b) => all[b].last.at - all[a].last.at);
  for (const k of keys.slice(MAX_SLOTS)) delete all[k];
  storage.set(KEY, all);
  return best;
}

export const clearGhosts = () => storage.remove(KEY);
export const ghostCount = () => Object.keys(load()).length;

export class GhostReplay {
  private cum: number[] = [0];
  private idx = 0;
  private near = 0;
  readonly run: GhostRun;
  constructor(run: GhostRun) {
    this.run = run;
    const d = run.data;
    for (let i = 4; i < d.length; i += 4) this.cum.push(this.cum[this.cum.length - 1] + Math.hypot(d[i + 1] - d[i - 3], d[i + 2] - d[i - 2]));
  }
  get count() {
    return this.run.data.length / 4;
  }

  pose(t: number): GhostPose {
    const d = this.run.data;
    const n = this.count;
    if (t < d[this.idx * 4]) this.idx = 0;
    while (this.idx < n - 1 && d[(this.idx + 1) * 4] <= t) this.idx++;
    const i = this.idx * 4;
    if (this.idx >= n - 1) return { x: d[i + 1], z: d[i + 2], heading: d[i + 3], done: true };
    const k = Math.max(0, Math.min(1, (t - d[i]) / Math.max(1e-3, d[i + 4] - d[i])));
    return { x: d[i + 1] + (d[i + 5] - d[i + 1]) * k, z: d[i + 2] + (d[i + 6] - d[i + 2]) * k, heading: d[i + 3] + angleDiff(d[i + 7], d[i + 3]) * k, done: false };
  }

  /**
   * Compare the player with the ghost. time > 0 = player behind (racing convention); dist > 0 = player ahead.
   * Returns null while the player is off the recorded path.
   */
  delta(t: number, x: number, z: number): { time: number; dist: number } | null {
    const d = this.run.data;
    const n = this.count;
    const search = (a: number, b: number) => {
      let bi = -1;
      let bd = Infinity;
      let bk = 0;
      for (let i = Math.max(0, a); i < Math.min(n - 1, b); i++) {
        const ax = d[i * 4 + 1], az = d[i * 4 + 2];
        const sx = d[i * 4 + 5] - ax, sz = d[i * 4 + 6] - az;
        const l2 = sx * sx + sz * sz;
        const k = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / l2)) : 0;
        const dist = Math.hypot(x - ax - sx * k, z - az - sz * k);
        if (dist < bd - 0.01) {
          bd = dist;
          bi = i;
          bk = k;
        }
      }
      return { i: bi, d: bd, k: bk };
    };
    let m = search(this.near - 10, this.near + 60);
    if (m.d > 25) m = search(0, n);
    if (m.i < 0 || m.d > 25) return null;
    this.near = m.i;
    const i = m.i * 4;
    let tp = d[i] + (d[i + 4] - d[i]) * m.k;
    // while both wait at the same spot there is no gap yet
    if (m.k === 0) {
      let j = m.i;
      while (j < n - 1 && this.cum[j + 1] - this.cum[m.i] < 0.5 && d[(j + 1) * 4] <= t) j++;
      tp = Math.max(tp, Math.min(t, d[j * 4]));
      if (j < n - 1 && this.cum[j + 1] - this.cum[m.i] < 0.5) tp = Math.max(tp, t);
    }
    const sp = this.cum[m.i] + (this.cum[m.i + 1] - this.cum[m.i]) * m.k;
    this.pose(t);
    const g = this.idx;
    const kg = g < n - 1 ? Math.max(0, Math.min(1, (t - d[g * 4]) / Math.max(1e-3, d[g * 4 + 4] - d[g * 4]))) : 0;
    const sg = this.cum[g] + (g < n - 1 ? (this.cum[g + 1] - this.cum[g]) * kg : 0);
    return { time: t - tp, dist: sp - sg };
  }
}

export function fmtDelta(time: number) {
  const a = Math.abs(time).toFixed(1);
  return time < 0 ? `−${a} sn` : `+${a} sn`;
}
