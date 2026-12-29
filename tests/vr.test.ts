import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EMPTY_PAD, GrabWheel, VrDriveMapper, VrMenuMapper, readPad, shapeAxis, vrPrompt, type DriveContext, type HandGrab, type PadState } from '../src/vr/controls';
import { HeadCheck, classifyHead, mirrorLayout } from '../src/vr/headCheck';
import { MirrorScheduler, cleanText, feedbackView, hapticFor, vignetteTarget } from '../src/vr/feedback';
import { hitTest, stepFocus, type Widget } from '../src/vr/menu';
import { VR_LAYER_INTERIOR, pitchOf, placeRig, recenterTransform, remapCarLayers, yawOf } from '../src/vr/rig';
import { vrPerfProfile } from '../src/vr/settings';
import { qualityProfile } from '../src/core/settings';

const pad = (p: Partial<PadState> = {}): PadState => ({ ...EMPTY_PAD, ...p });
const ctx = (c: Partial<DriveContext> = {}): DriveContext => ({ steerMode: 'stick', transmission: 'auto', gearMode: 'D', speed: 0, ...c });
const D = Math.PI / 180;

describe('VR kumanda eşlemesi', () => {
  it('xr-standard düzenini okur', () => {
    const buttons = Array.from({ length: 7 }, (_, i) => ({ pressed: i === 4 || i === 0, value: i === 0 ? 0.8 : i === 1 ? 0.3 : 0 }));
    const p = readPad({ buttons, axes: [0, 0, 0.5, -0.25] });
    expect(p).toMatchObject({ trigger: 0.8, grip: 0.3, stickX: 0.5, stickY: -0.25, primary: true, secondary: false });
    expect(readPad(null)).toBe(EMPTY_PAD);
  });

  it('ölü bölge ve uç değerler', () => {
    expect(shapeAxis(0.05)).toBe(0);
    expect(shapeAxis(1)).toBeCloseTo(1);
    expect(shapeAxis(-1)).toBeCloseTo(-1);
  });

  it('gaz, fren, direksiyon, el freni ve korna', () => {
    const m = new VrDriveMapper();
    let o = m.update(0.05, pad({ trigger: 0.5, stickX: -1 }), pad({ trigger: 1, primary: true, secondary: true }), ctx());
    expect(o.throttle).toBe(1);
    expect(o.brake).toBeCloseTo(0.5);
    expect(o.handbrake).toBe(1);
    expect(o.horn).toBe(true);
    for (let i = 0; i < 20; i++) o = m.update(0.05, pad({ stickX: -1 }), pad(), ctx());
    expect(o.steer).toBe(1); // sola pozitif
  });

  it('tuşlar yalnızca basıldığı karede eylem üretir', () => {
    const m = new VrDriveMapper();
    const l = pad({ primary: true, secondary: true, stickPress: true });
    const r = pad({ stickPress: true, grip: 1 });
    const a = m.update(0.02, l, r, ctx());
    expect(a.actions.sort()).toEqual(['cruise', 'hazard', 'lights', 'pause']);
    expect(a.recenter).toBe(true);
    const b = m.update(0.02, l, r, ctx());
    expect(b.actions).toEqual([]);
    expect(b.recenter).toBe(false);
  });

  it('sağ çubuk sinyal ve vites', () => {
    const flick = (x: number, y: number, c = ctx({ transmission: 'selector' })) => new VrDriveMapper().update(0.02, pad(), pad({ stickX: x, stickY: y }), c).actions;
    expect(flick(-1, 0)).toEqual(['signalL']);
    expect(flick(1, 0)).toEqual(['signalR']);
    expect(flick(0, -1)).toEqual(['gearD']);
    expect(flick(0, 1)).toEqual(['gearR']);
    expect(flick(0, -1, ctx({ transmission: 'manual' }))).toEqual(['gearUp']);
    expect(flick(0, 1, ctx({ transmission: 'manual' }))).toEqual(['gearDown']);
    const m = new VrDriveMapper();
    m.update(0.02, pad(), pad({ stickX: 1 }), ctx());
    expect(m.update(0.02, pad(), pad({ stickX: 1 }), ctx()).actions).toEqual([]);
  });

  it('otomatikte seçilen geri viteste sağ tetik gaz olarak kalır', () => {
    const m = new VrDriveMapper();
    expect(m.update(0.02, pad(), pad({ stickY: 1 }), ctx()).actions).toEqual(['gearR']);
    const o = m.update(0.02, pad(), pad({ trigger: 1 }), ctx({ gearMode: 'R', speed: -2 }));
    expect(o.brake).toBe(1);
    expect(o.throttle).toBe(0);
    const held = m.update(0.02, pad({ trigger: 1 }), pad(), ctx({ gearMode: 'R', speed: 0 }));
    expect(held.throttle).toBeLessThanOrEqual(0.3);
    expect(held.handbrake).toBe(1);
    m.update(0.02, pad(), pad({ stickY: -1 }), ctx({ gearMode: 'R' }));
    expect(m.update(0.02, pad(), pad({ trigger: 1 }), ctx()).throttle).toBe(1);
  });

  it('menüden kalan tetik basışı yok sayılır', () => {
    const m = new VrDriveMapper();
    m.sync(pad({ secondary: true }), pad({ trigger: 1 }));
    const o = m.update(0.02, pad({ secondary: true }), pad({ trigger: 1 }), ctx());
    expect(o.throttle).toBe(0);
    expect(o.actions).toEqual([]);
    m.update(0.02, pad(), pad(), ctx());
    expect(m.update(0.02, pad(), pad({ trigger: 1 }), ctx()).throttle).toBe(1);
  });

  it('debriyaj ve tutma modu', () => {
    const man = ctx({ transmission: 'manual' });
    expect(new VrDriveMapper().update(0.02, pad({ grip: 1 }), pad(), man).clutch).toBe(1);
    const o = new VrDriveMapper().update(0.02, pad({ stickY: 1 }), pad({ grip: 1 }), { ...man, steerMode: 'grab', wheelSteer: 0.4 });
    expect(o.clutch).toBe(1);
    expect(o.steer).toBe(0.4);
    expect(o.actions).toEqual([]);
  });

  it('ipuçları VR tuşlarını gösterir', () => {
    expect(vrPrompt('throttle', 'stick', false)).toBe('sağ tetik');
    expect(vrPrompt('bilinmeyen', 'stick', false)).toBeNull();
  });
});

describe('tutulan direksiyon', () => {
  const at = (a: number, held = true, r = 0.186): HandGrab => ({ held, x: Math.cos(a) * r, y: Math.sin(a) * r, z: 0 });
  const off = at(0, false);

  it('saat yönünün tersi sola çevirir', () => {
    const w = new GrabWheel(Math.PI);
    w.update(0.02, [at(0), off]);
    expect(w.update(0.02, [at(-Math.PI / 2), off])).toBeCloseTo(0.5);
  });

  it('iki el ortalanır ve açı sınırı aşılmaz', () => {
    const w = new GrabWheel(1);
    w.update(0.02, [at(0), at(Math.PI)]);
    w.update(0.02, [at(0.5), at(Math.PI + 0.5)]);
    expect(w.angle).toBeCloseTo(-0.5);
    w.update(0.02, [at(1.5), at(Math.PI + 1.5)]);
    expect(w.steer).toBe(-1);
  });

  it('uzaktan tutulmaz, bırakılınca hareket halinde toplanır', () => {
    const w = new GrabWheel(2);
    w.update(0.02, [at(0, true, 0.6), off]);
    expect(w.holding[0]).toBe(false);
    w.angle = 1;
    w.update(0.5, [off, off], 10);
    expect(w.angle).toBeLessThan(1);
  });
});

describe('VR menü gezinmesi', () => {
  it('çubuk, onay, geri ve tıklama', () => {
    const m = new VrMenuMapper();
    expect(m.update(0.02, pad({ stickY: 1 }), pad()).move).toBe(1);
    expect(m.update(0.02, pad({ stickY: 1 }), pad()).move).toBe(0);
    expect(m.update(0.5, pad({ stickY: 1 }), pad()).move).toBe(1);
    const o = m.update(0.02, pad({ trigger: 1 }), pad({ primary: true, secondary: true }));
    expect(o).toMatchObject({ select: true, back: true, click: [true, false] });
  });

  it('isabet ve odak', () => {
    const w = (id: string, x: number, kind?: Widget['kind']): Widget => ({ id, x, y: 0, w: 10, h: 10, label: id, kind, press: () => undefined });
    const list = [w('a', 0), w('map', 20, 'area'), w('b', 40)];
    expect(hitTest(list, 45, 5)?.id).toBe('b');
    expect(hitTest(list, 15, 5)).toBeNull();
    expect(stepFocus(list, 'a', 1)).toBe('b');
    expect(stepFocus(list, 'a', -1)).toBe('b');
  });
});

describe('baş hareketiyle kontrol', () => {
  const layout = mirrorLayout({ x: 0.36, y: 1.11, z: -0.385 }, { x: 0.98, y: 0.99, z: 0.725 }, { x: -0.98, y: 0.99, z: 0.725 }, { x: 0, y: 1.22, z: 0.055 });
  const c = (yaw: number, pitch = 0) => classifyHead(layout, yaw * D, pitch * D);

  it('bölgeleri ayırır', () => {
    expect(c(0)).toBe('none');
    expect(c(8)).toBe('none');
    expect(c(25, -5)).toBe('mirrorL');
    expect(c(85)).toBe('shoulderL');
    expect(c(-35, 10)).toBe('mirrorRear');
    expect(c(-45, -5)).toBe('mirrorR');
    expect(c(-95)).toBe('shoulderR');
    expect(c(25, -60)).toBe('none');
  });

  it('kısa geçişleri saymaz, bakışı kaydeder', () => {
    const h = new HeadCheck(layout);
    expect(h.update(0.05, 25 * D, 0)).toBe('none');
    expect(h.update(0.05, 0, 0)).toBe('none');
    for (let i = 0; i < 8; i++) h.update(0.05, 25 * D, 0);
    expect(h.glance).toBe('mirrorL');
    expect(h.update(0.05, 0, 0)).toBe('none');
  });

  it('sınırda titremez', () => {
    const edge = layout.left.yaw * 0.55;
    expect(classifyHead(layout, edge - D, 0)).toBe('none');
    expect(classifyHead(layout, edge - D, 0, 1, 'mirrorL')).toBe('mirrorL');
  });
});

describe('VR geri bildirim ve konfor', () => {
  it('kontrol grubunda geri bildirim yok', () => {
    expect(hapticFor({ kind: 'red_light', severity: 'critical' }, true, true)).toBeNull();
    expect(hapticFor({ kind: 'collision_vehicle', severity: 'major' }, true, true)).toBeNull();
    expect(feedbackView(true, 80, 'mirrorL', { label: 'Kalkış', done: false }, 'FREN!')).toEqual({ score: null, glance: null, need: null, alert: null });
  });

  it('normal modda titreşim ve puan', () => {
    expect(hapticFor({ kind: 'collision_vehicle', severity: 'major' }, false, false)?.intensity).toBeGreaterThan(0.5);
    expect(hapticFor({ kind: 'speeding', severity: 'minor' }, false, true)).not.toBeNull();
    expect(hapticFor({ kind: 'speeding', severity: 'minor' }, false, false)).toBeNull();
    expect(feedbackView(false, 80, 'mirrorL', { label: 'Kalkış', done: false })).toEqual({ score: 80, glance: 'Sol ayna', need: 'Kalkış: aynaya bak', alert: null });
  });

  it('emojileri temizler', () => {
    expect(cleanText('🚗 Serbest sürüş')).toBe('Serbest sürüş');
    expect(cleanText('⚠ Okul bölgesi — 30 km/h')).toBe('Okul bölgesi — 30 km/h');
    expect(cleanText('ayna ✓')).toBe('ayna evet');
  });

  it('karartma', () => {
    expect(vignetteTarget(0, 1, 5, 10)).toBe(0);
    expect(vignetteTarget(1, 0, 0, 10)).toBe(0);
    expect(vignetteTarget(2, 0.4, 0, 10)).toBeGreaterThan(vignetteTarget(1, 0.4, 0, 10));
  });

  it('Quest profili daha hafif', () => {
    const q = vrPerfProfile('quest').quality;
    const low = qualityProfile('low');
    expect(q.trafficCount).toBeLessThan(low.trafficCount);
    expect(q.drawDistance).toBeLessThan(low.drawDistance);
    expect(q.shadows).toBe(false);
    const s = new MirrorScheduler(3);
    const seq = Array.from({ length: 33 }, () => s.next('none')).slice(3);
    expect(seq.filter(Boolean).length).toBe(10);
  });
});

describe('VR oturma düzeneği', () => {
  const e = (pitch: number, yaw: number, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));

  it('ortalama başı merkeze ve ileri alır', () => {
    const pos = new THREE.Vector3(0.3, 1.2, -0.4);
    const q = e(0, 1.1);
    const o = new THREE.Object3D();
    recenterTransform(pos, q, o);
    o.updateMatrixWorld();
    expect(pos.clone().applyMatrix4(o.matrixWorld).length()).toBeCloseTo(0);
    expect(yawOf(o.quaternion.clone().multiply(q))).toBeCloseTo(0);
    expect(pitchOf(e(0.2, 0.5))).toBeCloseTo(0.2);
  });

  it('araç yönüne bakar, ufuk kilidi eğimi yok sayar', () => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    root.position.set(10, 0, 5);
    root.rotation.y = 0.7;
    body.rotation.x = 0.05;
    root.updateMatrixWorld(true);
    const rig = new THREE.Group();
    placeRig(rig, root, body, new THREE.Vector3(0, 1, 0), true);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.quaternion);
    expect(f.x).toBeCloseTo(Math.sin(0.7));
    expect(f.y).toBeCloseTo(0);
    placeRig(rig, root, body, new THREE.Vector3(0, 1, 0), false);
    expect(Math.abs(pitchOf(rig.quaternion))).toBeCloseTo(0.05);
  });

  it('katmanlar göz katmanlarından taşınır ve geri alınır', () => {
    const o = new THREE.Object3D();
    o.layers.set(2);
    remapCarLayers(o, true);
    expect(o.layers.mask).toBe(1 << VR_LAYER_INTERIOR);
    remapCarLayers(o, false);
    expect(o.layers.mask).toBe(1 << 2);
  });
});
