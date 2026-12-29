import { EMPTY_PAD, controlsTable, vrPrompt, type PadState } from './controls';

export type VrDeviceInfo = { ua: string; mobile?: boolean; touchPoints?: number; coarse?: boolean };

const HEADSET = /OculusBrowser|\bQuest\b|\bPico\b|PicoBrowser|Wolvic|Mobile VR|\bVR Safari|\bVIVE\b|\bIWER\b|\bAndroid XR\b|\bXREAL\b/i;
const HANDHELD = /Android|iPhone|iPod|iPad|Mobile|Opera Mini|\bSilk\b|Kindle/i;

/** Phone or tablet used in a Cardboard-style viewer. Only picks defaults; never blocks VR entry. */
export function isPhoneViewer({ ua, mobile = false, touchPoints = 0, coarse = false }: VrDeviceInfo): boolean {
  if (HEADSET.test(ua)) return false;
  if (mobile || HANDHELD.test(ua)) return true;
  if (/Macintosh/.test(ua) && touchPoints > 1) return true; // iPadOS
  return /X11; Linux/.test(ua) && touchPoints > 0 && coarse; // Android in desktop-site mode
}

export function currentVrDevice(): VrDeviceInfo {
  if (typeof navigator === 'undefined') return { ua: '' };
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  return { ua: nav.userAgent ?? '', mobile: !!nav.userAgentData?.mobile, touchPoints: nav.maxTouchPoints ?? 0, coarse: globalThis.matchMedia?.('(pointer: coarse)').matches ?? false };
}

/** Any browser that supports immersive-vr may enter, whatever the platform. */
export async function vrSupported(xr: Pick<XRSystem, 'isSessionSupported'> | null | undefined): Promise<boolean> {
  if (!xr?.isSessionSupported) return false;
  try {
    return await xr.isSessionSupported('immersive-vr');
  } catch {
    return false;
  }
}

export const VR_UNSUPPORTED = 'Bu tarayıcı veya cihaz WebXR VR desteği sunmuyor. Oculus Quest gibi bir gözlüğün tarayıcısı, VR gözlüğü bağlı bir bilgisayar ya da WebXR destekli Android Chrome gerekir. Site HTTPS üzerinden açılmalıdır.';
export const VR_PHONE_NOTE = 'Telefonu VR gözlüğüne takarak kullanabilirsiniz. Sürmek için Bluetooth oyun kumandası gerekir; kumandayı VR içindeyken de bağlayabilirsiniz. Menülerde kumandayla, ekrana dokunarak ya da bir öğeye bir süre bakarak seçim yapılır.';

export type StdPad = { id?: string; index?: number; connected?: boolean; mapping?: string; buttons: ArrayLike<{ pressed: boolean; value: number } | undefined>; axes: ArrayLike<number> };

export function findGamepad(list: ArrayLike<StdPad | null> | null | undefined): StdPad | null {
  const all = Array.from(list ?? []).filter((p): p is StdPad => !!p && p.connected !== false && p.mapping !== 'xr-standard');
  return all.find((p) => p.mapping === 'standard') ?? all[0] ?? null;
}

/** Tracks hot-plugging of a standard gamepad. */
export class GamepadWatch {
  private key: string | null = null;
  /** Returns 'connected' / 'disconnected' on a change. */
  update(p: StdPad | null): 'connected' | 'disconnected' | null {
    const k = p ? `${p.index ?? 0}|${p.id ?? ''}` : null;
    if (k === this.key) return null;
    this.key = k;
    return k ? 'connected' : 'disconnected';
  }
  reset(p: StdPad | null = null) {
    this.key = p ? `${p.index ?? 0}|${p.id ?? ''}` : null;
  }
}

/** Maps a standard gamepad onto the two VR controller states, so both share one control scheme. */
export function gamepadToVr(g: StdPad | null, menu: boolean): [PadState, PadState] {
  if (!g) return [EMPTY_PAD, EMPTY_PAD];
  const p = (i: number) => !!g.buttons[i]?.pressed;
  const v = (i: number) => g.buttons[i]?.value || (p(i) ? 1 : 0);
  const dx = (p(15) ? 1 : 0) - (p(14) ? 1 : 0);
  const dy = (p(13) ? 1 : 0) - (p(12) ? 1 : 0);
  const ax = (i: number) => g.axes[i] ?? 0;
  if (menu) {
    return [
      { ...EMPTY_PAD, stickX: dx || ax(0), stickY: dy || ax(1), secondary: p(9) },
      { ...EMPTY_PAD, stickX: ax(2), stickY: ax(3), primary: p(0), secondary: p(1) },
    ];
  }
  const sx = (p(5) ? 1 : 0) - (p(4) ? 1 : 0);
  return [
    { trigger: v(6), grip: dy > 0 ? 1 : 0, stickX: ax(0) || dx, stickY: ax(1), stickPress: p(10) || p(8), primary: p(2), secondary: p(9) || p(3) },
    { trigger: v(7), grip: dy < 0 ? 1 : 0, stickX: sx || ax(2), stickY: ax(3), stickPress: p(11), primary: p(0), secondary: p(1) },
  ];
}

const relabel = (s: string) =>
  s.replace(/[Ss]ağ çubuk sola \/ sağa/, 'LB / RB veya sağ çubuk')
    .replace('sağ çubuk sola', 'LB').replace('sağ çubuk sağa', 'RB')
    .replace(/[Ss]ol kavrama/, 'Yön tuşu aşağı').replace(/[Ss]ağ kavrama/, 'Yön tuşu yukarı')
    .replace('Y menüsü', 'Start menüsü');

export function gamepadPrompt(a: string, manual: boolean): string | null {
  if (a === 'pause') return 'Start';
  const s = vrPrompt(a, 'stick', manual);
  return s && relabel(s);
}

export function gamepadTable(manual: boolean): [string, string][] {
  return controlsTable('stick', manual).map(([a, b]) => [a, a === 'Duraklat' ? 'Start veya Y' : relabel(b)]);
}

/** Selects a target after looking at it steadily. Fires once until the gaze leaves it. */
export class GazeDwell {
  id: string | null = null;
  t = 0;
  private spent = false;
  constructor(public time = 1.6) {}
  get progress() {
    return this.id && !this.spent ? Math.min(1, this.t / this.time) : 0;
  }
  /** Whatever is under the gaze next must be left first. */
  hold(id: string | null) {
    this.id = id;
    this.t = 0;
    this.spent = true;
  }
  update(dt: number, id: string | null, enabled = true): boolean {
    if (id !== this.id) {
      this.id = id;
      this.t = 0;
      this.spent = false;
    }
    if (!id || this.spent || !enabled) {
      this.t = 0;
      return false;
    }
    this.t += dt;
    if (this.t < this.time) return false;
    this.spent = true;
    return true;
  }
}
