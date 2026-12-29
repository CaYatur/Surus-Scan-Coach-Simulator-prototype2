/** Forward collision warning (FCW) and automatic emergency braking (AEB). */

export type EgoState = { x: number; z: number; heading: number; speed: number; length: number; width: number; /** Path curvature 1/m, + = left. */ curvature: number; grip: number };
export type Obstacle = { x: number; z: number; vx: number; vz: number; length: number; width: number; heading: number; kind: 'vehicle' | 'pedestrian' };
export type Threat = { kind: Obstacle['kind']; gap: number; closing: number; ttc: number; decel: number; /** Oncoming vehicle: needs a longer confirmation before braking. */ oncoming?: boolean };
export type AssistLevel = 'none' | 'warn' | 'brake';
export type AssistLog = { t: number; level: 'warn' | 'brake'; target: Obstacle['kind']; kmh: number; gap: number; ttc: number };

export const ASSIST_MIN_KMH = 8;
export const FCW_TTC = 2.6;
export const AEB_TTC = 1.2;
/** Confirmation time (s) before braking for oncoming traffic, so a short wobble is ignored. */
const ONCOMING_CONFIRM = 0.3;

/** Assists are never active in an experiment session. */
export function assistAllowed(enabled: boolean, inExperiment: boolean): boolean {
  return enabled && !inExperiment;
}

/** Automatic braking is also off in missions that measure the driver's own braking. */
export function aebAllowed(enabled: boolean, inExperiment: boolean, mission?: { ownBraking?: boolean } | null): boolean {
  return assistAllowed(enabled, inExperiment) && !mission?.ownBraking;
}

/** Most urgent obstacle inside the predicted driving corridor. */
export function findThreat(ego: EgoState, obstacles: readonly Obstacle[]): Threat | null {
  const v = ego.speed;
  if (v * 3.6 < ASSIST_MIN_KMH) return null;
  const fx = Math.sin(ego.heading);
  const fz = Math.cos(ego.heading);
  const range = Math.min(90, Math.max(20, v * 3.2));
  const k = Math.max(-0.12, Math.min(0.12, ego.curvature));
  let best: Threat | null = null;
  for (const o of obstacles) {
    const dx = o.x - ego.x;
    const dz = o.z - ego.z;
    const along = dx * fx + dz * fz;
    if (along <= 0 || along > range + o.length) continue;
    // left offset from the predicted arc
    const left = dx * fz - dz * fx - (k * along * along) / 2;
    const c = Math.abs(Math.cos(o.heading - ego.heading));
    const s = Math.abs(Math.sin(o.heading - ego.heading));
    const halfL = (o.length * c + o.width * s) / 2;
    const halfW = (o.width * c + o.length * s) / 2;
    const gap = Math.max(0, along - ego.length / 2 - halfL);
    const closing = v - (o.vx * fx + o.vz * fz);
    if (closing < 1) continue;
    const ttc = gap / closing;
    const corridor = ego.width / 2 + halfW + (o.kind === 'pedestrian' ? 0.5 : -0.15);
    const vLeft = o.vx * fz - o.vz * fx;
    const future = left + vLeft * Math.min(ttc, 2);
    const inside = Math.abs(left) < corridor;
    // crossing traffic counts only when it will be in the corridor on arrival
    const crossing = Math.abs(vLeft) > 0.8;
    const oncoming = o.kind === 'vehicle' && o.vx * fx + o.vz * fz < -2 && c > 0.9;
    if (oncoming) {
      // Judge oncoming traffic in its own frame, at the meeting point. Projecting our heading all
      // the way to the other car made a few degrees of wobble look like a head-on collision.
      const ox = Math.sin(o.heading);
      const oz = Math.cos(o.heading);
      const d = v * ttc;
      const bend = (k * d * d) / 2;
      const mx = dx - (fx * d + fz * bend);
      const mz = dz - (fz * d - fx * bend);
      if (Math.abs(mx * oz - mz * ox) >= (ego.width + o.width) / 2 - 0.3) continue;
    } else if (crossing ? Math.abs(future) > corridor + (o.kind === 'pedestrian' ? 0.4 : 0) : !inside) continue;
    const decel = (closing * closing) / (2 * Math.max(0.5, gap - 1));
    if (!best || ttc < best.ttc) best = { kind: o.kind, gap, closing, ttc, decel, oncoming };
  }
  return best;
}

export class CollisionAssist {
  level: AssistLevel = 'none';
  threat: Threat | null = null;
  private confirm = 0;
  private hold = 0;
  private clear = 0;
  private warnCool = 0;
  private active = 0;

  reset() {
    this.level = 'none';
    this.threat = null;
    this.confirm = this.hold = this.clear = this.warnCool = this.active = 0;
  }

  /** Returns the brake command (0 = none) and a newly started intervention, if any. */
  update(dt: number, t: number, ego: EgoState, obstacles: readonly Obstacle[], opts: { warn: boolean; brake: boolean }): { brake: number; started: AssistLog | null } {
    this.warnCool -= dt;
    const th = (this.threat = findThreat(ego, obstacles));
    const log = (level: 'warn' | 'brake'): AssistLog => ({ t, level, target: th!.kind, kmh: Math.round(ego.speed * 3.6), gap: Math.round(th!.gap * 10) / 10, ttc: Math.round(th!.ttc * 100) / 100 });
    const avail = 8 * Math.max(0.5, Math.min(1, ego.grip));
    const wetK = 8 / avail;

    if (this.level === 'brake') {
      this.active += dt;
      if (!opts.brake) {
        this.level = 'none';
        return { brake: 0, started: null };
      }
      if (ego.speed < 0.5) {
        this.hold += dt;
        if (this.hold > 1.2) this.release();
        // below 0.5 so the automatic gearbox does not shift into reverse
        return { brake: this.level === 'brake' ? 0.45 : 0, started: null };
      }
      this.clear = th && th.ttc < 2.5 ? 0 : this.clear + dt;
      if (this.clear > 0.5 || this.active > 6) {
        this.release();
        return { brake: 0, started: null };
      }
      return { brake: 1, started: null };
    }

    const needBrake = opts.brake && !!th && th.ttc < AEB_TTC * wetK && (th.decel > avail * 0.55 || th.ttc < 0.6);
    this.confirm = needBrake ? this.confirm + dt : 0;
    if (needBrake && this.confirm >= (th!.oncoming ? ONCOMING_CONFIRM : 0.08)) {
      this.level = 'brake';
      this.hold = this.clear = this.active = 0;
      this.warnCool = 4;
      return { brake: 1, started: log('brake') };
    }
    const needWarn = (opts.warn || opts.brake) && !!th && th.ttc < FCW_TTC * Math.min(1.3, wetK) && th.decel > 2.5;
    if (needWarn) {
      const fresh = this.level !== 'warn' && this.warnCool <= 0;
      this.level = 'warn';
      if (fresh) {
        this.warnCool = 5;
        return { brake: 0, started: log('warn') };
      }
      return { brake: 0, started: null };
    }
    this.level = 'none';
    return { brake: 0, started: null };
  }

  private release() {
    this.level = 'none';
    this.confirm = 0;
    this.warnCool = 2;
  }
}
