import type { GlanceTarget } from '../input/input';

/** Angles in radians, car frame: yaw > 0 is left, pitch > 0 is up (same convention as CameraRig). */
export type Angles = { yaw: number; pitch: number };
export type MirrorLayout = { left: Angles; right: Angles; rear: Angles };
type V3 = { x: number; y: number; z: number };

const DEG = Math.PI / 180;

export function aimAngles(from: V3, to: V3): Angles {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

export function mirrorLayout(eye: V3, left: V3, right: V3, rear: V3): MirrorLayout {
  return { left: aimAngles(eye, left), right: aimAngles(eye, right), rear: aimAngles(eye, rear) };
}

/**
 * Classify a head direction. People cover part of a glance with their eyes, so a mirror
 * counts from roughly half of its real angle. Thresholds scale with the cockpit geometry.
 */
export function classifyHead(layout: MirrorLayout, yaw: number, pitch: number, sensitivity = 1, current: GlanceTarget = 'none'): GlanceTarget {
  const sl = (g: GlanceTarget) => (g === current ? 3 * DEG : 0);
  const k = 1 / Math.min(1.5, Math.max(0.7, sensitivity));
  const L = Math.abs(layout.left.yaw);
  const R = Math.abs(layout.right.yaw);
  const rear = Math.abs(layout.rear.yaw);

  const shoulderL = Math.max(72 * DEG * k, L + 22 * DEG) - sl('shoulderL');
  const shoulderR = Math.max(82 * DEG * k, R + 22 * DEG) - sl('shoulderR');
  if (yaw >= shoulderL) return 'shoulderL';
  if (yaw <= -shoulderR) return 'shoulderR';
  // Looking down at the console or the lower HUD is not a mirror check
  if (pitch < -16 * DEG - (current !== 'none' ? 3 * DEG : 0)) return 'none';

  if (yaw >= Math.max(10 * DEG, L * 0.55 * k) - sl('mirrorL')) return 'mirrorL';

  const right = -yaw;
  const mid = (layout.rear.pitch + layout.right.pitch) / 2;
  const rearIn = Math.max(10 * DEG, rear * 0.5 * k) - sl('mirrorRear');
  const rearOut = R + 12 * DEG + sl('mirrorRear');
  const lookingUp = pitch >= mid - sl('mirrorRear') + sl('mirrorR');
  if (lookingUp && right >= rearIn && right <= rearOut) return 'mirrorRear';
  if (!lookingUp && right >= Math.max(14 * DEG, R * 0.6 * k) - sl('mirrorR')) return 'mirrorR';
  return 'none';
}

/** Stateful detector: dwell time filters sweeps through a zone, hysteresis stops flicker. */
export class HeadCheck {
  glance: GlanceTarget = 'none';
  private candidate: GlanceTarget = 'none';
  private held = 0;
  constructor(
    public layout: MirrorLayout,
    public dwell = 0.15
  ) {}

  reset() {
    this.glance = 'none';
    this.candidate = 'none';
    this.held = 0;
  }

  update(dt: number, yaw: number, pitch: number, sensitivity = 1): GlanceTarget {
    const raw = classifyHead(this.layout, yaw, pitch, sensitivity, this.glance);
    if (raw !== this.candidate) {
      this.candidate = raw;
      this.held = 0;
    } else this.held += dt;
    if (raw === this.glance) return this.glance;
    if (raw === 'none') this.glance = 'none';
    else if (this.held >= this.dwell) this.glance = raw;
    else this.glance = 'none';
    return this.glance;
  }
}
