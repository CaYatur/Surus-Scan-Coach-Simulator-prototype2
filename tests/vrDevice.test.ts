import { describe, expect, it } from 'vitest';
import { GamepadWatch, GazeDwell, findGamepad, gamepadPrompt, gamepadTable, gamepadToVr, isPhoneViewer, vrSupported, type StdPad } from '../src/vr/device';
import { VrDriveMapper, VrMenuMapper } from '../src/vr/controls';
import { DEFAULT_VR_SETTINGS, VR_OPTIONS, vrPerfProfile } from '../src/vr/settings';

const K = 'AppleWebKit/537.36 (KHTML, like Gecko)';
const pad = (down: number[] = [], axes = [0, 0, 0, 0]): StdPad => ({ id: 'pad', index: 0, connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) });

describe('VR availability', () => {
  it('depends only on immersive-vr support', async () => {
    expect(await vrSupported({ isSessionSupported: async () => true })).toBe(true);
    expect(await vrSupported({ isSessionSupported: async () => false })).toBe(false);
    expect(await vrSupported({ isSessionSupported: async () => Promise.reject(new Error('x')) })).toBe(false);
    expect(await vrSupported(undefined)).toBe(false);
  });
  it('tells phone viewers from headsets and desktops', () => {
    expect(isPhoneViewer({ ua: `Mozilla/5.0 (Linux; Android 10; K) ${K} Chrome/130.0 Mobile Safari/537.36`, mobile: true })).toBe(true);
    expect(isPhoneViewer({ ua: `Mozilla/5.0 (Linux; Android 10; Quest 2) ${K} OculusBrowser/33.0 Mobile VR Safari/537.36`, mobile: true })).toBe(false);
    expect(isPhoneViewer({ ua: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${K} Chrome/130.0`, touchPoints: 10 })).toBe(false);
  });
  it('has a cheaper phone profile and exposes every setting', () => {
    const a = vrPerfProfile('phone');
    const b = vrPerfProfile('quest');
    expect(a.framebufferScale).toBeLessThan(b.framebufferScale);
    expect(a.quality.trafficCount).toBeLessThan(b.quality.trafficCount);
    expect(VR_OPTIONS.map((o) => o.key).sort()).toEqual(Object.keys(DEFAULT_VR_SETTINGS).sort());
    for (const o of VR_OPTIONS) expect(o.options.map((x) => x[0])).toContain(DEFAULT_VR_SETTINGS[o.key]);
  });
});

describe('VR without XR controllers', () => {
  it('drives with a standard gamepad', () => {
    const m = new VrDriveMapper();
    const ctx = { steerMode: 'stick' as const, transmission: 'auto' as const, gearMode: 'D', speed: 5 };
    const d = m.update(0.1, ...gamepadToVr(pad([7, 4, 9], [1, 0, 0, 0]), false), ctx);
    expect(d.throttle).toBe(1);
    expect(d.steer).toBeLessThan(0);
    expect(d.actions).toEqual(expect.arrayContaining(['signalL', 'pause']));
  });
  it('navigates menus with a gamepad', () => {
    const n = new VrMenuMapper();
    expect(n.update(0.1, ...gamepadToVr(pad([13]), true)).move).toBe(1);
    expect(n.update(0.1, ...gamepadToVr(pad([0]), true)).select).toBe(true);
    expect(n.update(0.1, ...gamepadToVr(pad([1]), true)).back).toBe(true);
  });
  it('reports hot-plugging once', () => {
    const w = new GamepadWatch();
    expect(findGamepad([null, { ...pad(), connected: false }])).toBeNull();
    expect(w.update(null)).toBeNull();
    expect(w.update(findGamepad([null, pad()]))).toBe('connected');
    expect(w.update(pad())).toBeNull();
    expect(w.update(null)).toBe('disconnected');
    expect(w.update(pad())).toBe('connected');
  });
  it('selects by gaze once', () => {
    const g = new GazeDwell(1);
    expect(g.update(0.6, 'a')).toBe(false);
    expect(g.update(0.6, 'a')).toBe(true);
    expect(g.update(5, 'a')).toBe(false);
    expect(g.update(5, 'b', false)).toBe(false);
    g.update(0.1, null);
    expect(g.update(1.1, 'a')).toBe(true);
  });
  it('uses gamepad labels', () => {
    expect(gamepadPrompt('signalL', false)).toBe('LB');
    expect(gamepadTable(true).map((r) => r[1]).join()).not.toContain('kavrama');
  });
});
