import { approach, clamp, wrapAngle } from '../core/math';
import type { Action } from '../input/input';
import type { TransmissionMode } from '../core/settings';
import type { SteerMode } from './settings';

/** One Touch controller, already read from the xr-standard gamepad. */
export type PadState = {
  trigger: number;
  grip: number;
  stickX: number;
  stickY: number;
  stickPress: boolean;
  /** A on the right hand, X on the left. */
  primary: boolean;
  /** B on the right hand, Y on the left. */
  secondary: boolean;
};

export const EMPTY_PAD: PadState = { trigger: 0, grip: 0, stickX: 0, stickY: 0, stickPress: false, primary: false, secondary: false };

type GamepadLike = { buttons: ArrayLike<{ pressed: boolean; value: number } | undefined>; axes: ArrayLike<number> };

/** xr-standard layout: 0 trigger, 1 squeeze, 3 thumbstick, 4 A/X, 5 B/Y; axes 2 and 3. */
export function readPad(g: GamepadLike | null | undefined): PadState {
  if (!g) return EMPTY_PAD;
  const v = (i: number) => g.buttons[i]?.value ?? (g.buttons[i]?.pressed ? 1 : 0);
  const p = (i: number) => !!g.buttons[i]?.pressed;
  return { trigger: v(0), grip: v(1), stickX: g.axes[2] ?? 0, stickY: g.axes[3] ?? 0, stickPress: p(3), primary: p(4), secondary: p(5) };
}

export function shapeAxis(v: number, deadzone = 0.1, gamma = 1.4): number {
  const a = Math.abs(v);
  if (a <= deadzone) return 0;
  return Math.sign(v) * Math.pow(Math.min(1, (a - deadzone) / (1 - deadzone - 0.05)), gamma);
}

const pedal = (v: number) => (v < 0.04 ? 0 : clamp((v - 0.04) / 0.92, 0, 1));

export type DriveContext = {
  steerMode: SteerMode;
  transmission: TransmissionMode;
  gearMode: string;
  speed: number;
  /** Steering from the grabbed wheel, used in grab mode. */
  wheelSteer?: number;
};

export type VrDrive = {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: number;
  clutch: number;
  horn: boolean;
  actions: Action[];
  recenter: boolean;
  active: boolean;
};

type Flick = 'none' | 'left' | 'right' | 'up' | 'down';

export function flickDir(x: number, y: number, on = 0.65): Flick {
  if (Math.max(Math.abs(x), Math.abs(y)) < on) return 'none';
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
}

/** Maps the two controllers to driving controls and edge-triggered actions. */
export class VrDriveMapper {
  private prevL: PadState = EMPTY_PAD;
  private prevR: PadState = EMPTY_PAD;
  private flickHeld = false;
  private steer = 0;
  /** Triggers held when a menu closed are ignored until released. */
  private blockL = false;
  private blockR = false;
  /** Reverse chosen explicitly in the automatic gearbox. */
  reverseLatch = false;

  /** Swallow whatever is held right now (after closing a menu). */
  sync(l: PadState, r: PadState) {
    this.prevL = l;
    this.prevR = r;
    this.flickHeld = flickDir(r.stickX, r.stickY, 0.35) !== 'none';
    this.blockL = l.trigger > 0.1;
    this.blockR = r.trigger > 0.1;
  }

  reset() {
    this.steer = 0;
    this.reverseLatch = false;
  }

  update(dt: number, l: PadState, r: PadState, ctx: DriveContext): VrDrive {
    const pl = this.prevL;
    const pr = this.prevR;
    this.prevL = l;
    this.prevR = r;
    if (l.trigger < 0.1) this.blockL = false;
    if (r.trigger < 0.1) this.blockR = false;
    const gas = this.blockR ? 0 : pedal(r.trigger);
    const stop = this.blockL ? 0 : pedal(l.trigger);
    const actions: Action[] = [];
    const manual = ctx.transmission === 'manual';
    const grab = ctx.steerMode === 'grab';

    if (l.primary && !pl.primary) actions.push('lights');
    if (l.secondary && !pl.secondary) actions.push('pause');
    if (r.stickPress && !pr.stickPress) actions.push('hazard');
    const recenter = l.stickPress && !pl.stickPress;
    if (!grab && r.grip > 0.6 && pr.grip <= 0.6) actions.push('cruise');

    const dir = flickDir(r.stickX, r.stickY);
    if (this.flickHeld) {
      if (flickDir(r.stickX, r.stickY, 0.35) === 'none') this.flickHeld = false;
    } else if (dir !== 'none') {
      this.flickHeld = true;
      if (dir === 'left') actions.push('signalL');
      else if (dir === 'right') actions.push('signalR');
      else if (manual) actions.push(dir === 'up' ? 'gearUp' : 'gearDown');
      else {
        actions.push(dir === 'up' ? 'gearD' : 'gearR');
        if (ctx.transmission === 'auto' && Math.abs(ctx.speed) <= 1.5) this.reverseLatch = dir === 'down';
      }
    }

    let steer: number;
    if (grab) steer = clamp(ctx.wheelSteer ?? 0, -1, 1);
    else {
      const target = -shapeAxis(l.stickX);
      this.steer = approach(this.steer, target, (target === 0 ? 5 : 3.5) * dt);
      steer = this.steer;
    }

    let throttle = gas;
    let brake = stop;
    let handbrake = r.primary ? 1 : 0;
    if (ctx.transmission !== 'auto') this.reverseLatch = false;
    if (this.reverseLatch && (ctx.gearMode === 'R' || actions.includes('gearR'))) {
      // The automatic gearbox reverses on the brake input. Keep the right trigger as gas.
      throttle = brake;
      brake = gas;
      if (Math.abs(ctx.speed) < 0.6 && throttle > 0) {
        // Holding "throttle" at standstill would shift back to D
        if (throttle > 0.25) handbrake = 1;
        throttle = Math.min(throttle, 0.25);
      }
    } else if (this.reverseLatch) this.reverseLatch = false;

    let clutch = 0;
    if (manual) clutch = grab ? clamp((l.stickY - 0.2) / 0.7, 0, 1) : pedal(l.grip);

    const active = gas > 0 || stop > 0 || Math.abs(steer) > 0.02 || r.primary || r.secondary || actions.length > 0 || clutch > 0;
    return { throttle, brake, steer, handbrake, clutch, horn: r.secondary, actions, recenter, active };
  }
}

export type HandGrab = { held: boolean; /** Hand position in the wheel frame (+X = driver's left, +Y = up). */ x: number; y: number; z: number };

/** Virtual steering wheel held with one or two hands. Output: +1 = full left. */
export class GrabWheel {
  angle = 0;
  private last: (number | null)[] = [null, null];
  readonly holding = [false, false];
  constructor(
    public lock = (150 * Math.PI) / 180,
    public rim = 0.186
  ) {}

  reset() {
    this.angle = 0;
    this.release();
  }

  release() {
    this.last = [null, null];
    this.holding[0] = this.holding[1] = false;
  }

  get steer() {
    return clamp(this.angle / this.lock, -1, 1);
  }

  update(dt: number, hands: [HandGrab, HandGrab], speed = 0): number {
    let sum = 0;
    let n = 0;
    hands.forEach((h, i) => {
      const rad = Math.hypot(h.x, h.y);
      if (!h.held) {
        this.holding[i] = false;
        this.last[i] = null;
        return;
      }
      if (!this.holding[i]) {
        if (Math.abs(rad - this.rim) > 0.16 || Math.abs(h.z) > 0.25) return;
        this.holding[i] = true;
        this.last[i] = Math.atan2(h.y, h.x);
        return;
      }
      if (rad < 0.04) return;
      const a = Math.atan2(h.y, h.x);
      // In the wheel frame a growing angle is clockwise for the driver, i.e. a right turn
      sum -= wrapAngle(a - (this.last[i] ?? a));
      n++;
      this.last[i] = a;
    });
    if (n) this.angle = clamp(this.angle + sum / n, -this.lock, this.lock);
    else if (!this.holding[0] && !this.holding[1] && Math.abs(speed) > 1) this.angle = approach(this.angle, 0, Math.min(3, 0.4 + Math.abs(speed) * 0.15) * dt);
    return this.steer;
  }
}

export type MenuNav = { move: -1 | 0 | 1; adjust: -1 | 0 | 1; select: boolean; back: boolean; click: [boolean, boolean] };

/** Button navigation for in-world menus. */
export class VrMenuMapper {
  private prevL: PadState = EMPTY_PAD;
  private prevR: PadState = EMPTY_PAD;
  private dir: Flick = 'none';
  private repeat = 0;

  sync(l: PadState, r: PadState) {
    this.prevL = l;
    this.prevR = r;
    this.dir = this.dirOf(l, r);
    this.repeat = 0.5;
  }

  private dirOf(l: PadState, r: PadState): Flick {
    const d = flickDir(l.stickX, l.stickY, 0.6);
    return d !== 'none' ? d : flickDir(r.stickX, r.stickY, 0.6);
  }

  update(dt: number, l: PadState, r: PadState): MenuNav {
    const out: MenuNav = { move: 0, adjust: 0, select: false, back: false, click: [false, false] };
    const d = this.dirOf(l, r);
    let fire = false;
    if (d !== this.dir) {
      this.dir = d;
      this.repeat = 0.4;
      fire = d !== 'none';
    } else if (d !== 'none') {
      this.repeat -= dt;
      if (this.repeat <= 0) {
        this.repeat = 0.14;
        fire = true;
      }
    }
    if (fire) {
      if (d === 'up') out.move = -1;
      if (d === 'down') out.move = 1;
      if (d === 'left') out.adjust = -1;
      if (d === 'right') out.adjust = 1;
    }
    out.select = (r.primary && !this.prevR.primary) || (l.primary && !this.prevL.primary);
    out.back = (r.secondary && !this.prevR.secondary) || (l.secondary && !this.prevL.secondary);
    out.click = [l.trigger > 0.6 && this.prevL.trigger <= 0.6, r.trigger > 0.6 && this.prevR.trigger <= 0.6];
    this.prevL = l;
    this.prevR = r;
    return out;
  }
}

/** Labels used inside mission hints and toasts while in VR. */
export function vrPrompt(action: string, mode: SteerMode, manual: boolean): string | null {
  const grab = mode === 'grab';
  switch (action) {
    case 'throttle': return 'sağ tetik';
    case 'brake': return 'sol tetik';
    case 'steerLeft':
    case 'steerRight': return grab ? 'direksiyonu tut' : 'sol çubuk';
    case 'handbrake': return 'A';
    case 'horn': return 'B';
    case 'lights': return 'X';
    case 'pause': return 'Y';
    case 'signalL': return 'sağ çubuk sola';
    case 'signalR': return 'sağ çubuk sağa';
    case 'gearUp':
    case 'gearD': return 'sağ çubuk yukarı';
    case 'gearDown':
    case 'gearR': return 'sağ çubuk aşağı';
    case 'hazard': return 'sağ çubuğa bas';
    case 'recenter': return 'sol çubuğa bas';
    case 'clutch': return manual ? (grab ? 'sol çubuk aşağı' : 'sol kavrama') : null;
    case 'cruise': return grab ? 'Y menüsü' : 'sağ kavrama';
    case 'mirrorL': return 'sol aynaya bak';
    case 'mirrorR': return 'sağ aynaya bak';
    case 'mirrorRear': return 'dikiz aynasına bak';
    case 'shoulder': return 'omzunun üzerinden bak';
    case 'reset':
    case 'map':
    case 'missions':
    case 'help':
    case 'wipers':
    case 'gearN':
    case 'gearP': return 'Y menüsü';
    default: return null;
  }
}

export function controlsTable(mode: SteerMode, manual: boolean): [string, string][] {
  const grab = mode === 'grab';
  const rows: [string, string][] = [
    ['Direksiyon', grab ? 'Kavrama tuşuyla direksiyonu tut ve çevir' : 'Sol çubuk sola / sağa'],
    ['Gaz', 'Sağ tetik'],
    ['Fren', 'Sol tetik'],
    ['Sinyal', 'Sağ çubuk sola / sağa'],
    [manual ? 'Vites' : 'İleri (D) / Geri (R)', 'Sağ çubuk yukarı / aşağı'],
    ['El freni', 'A (basılı tut)'],
    ['Korna', 'B (basılı tut)'],
    ['Farlar', 'X'],
    ['Dörtlü', 'Sağ çubuğa bas'],
    ['Duraklat', 'Y'],
    ['Görüşü ortala', 'Sol çubuğa bas'],
    ['Ayna ve omuz kontrolü', 'Başını çevirerek bak'],
  ];
  if (manual) rows.splice(5, 0, ['Debriyaj', grab ? 'Sol çubuk aşağı' : 'Sol kavrama']);
  if (!grab) rows.splice(9, 0, ['Hız sabitleyici', 'Sağ kavrama']);
  return rows;
}
