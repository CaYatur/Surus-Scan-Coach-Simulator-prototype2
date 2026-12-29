import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assistAllowed, CollisionAssist, findThreat, type EgoState, type Obstacle } from '../src/vehicle/assist';
import { clearGhosts, ghostCount, ghostKey, GhostRecorder, GhostReplay, loadGhost, saveGhost, type GhostRun } from '../src/game/ghost';

const ego = (o: Partial<EgoState> = {}): EgoState => ({ x: 0, z: 0, heading: 0, speed: 15, length: 4, width: 1.8, curvature: 0, grip: 1, ...o });
const car = (z: number, o: Partial<Obstacle> = {}): Obstacle => ({ x: 0, z, vx: 0, vz: 0, length: 4, width: 1.8, heading: 0, kind: 'vehicle', ...o });

describe('çarpışma önleme', () => {
  it('deney modunda kapalıdır', () => {
    expect(assistAllowed(true, false)).toBe(true);
    expect(assistAllowed(true, true)).toBe(false);
  });
  it('koridordaki engeli bulur, yan şeridi ve aynı hızdaki aracı yok sayar', () => {
    expect(findThreat(ego(), [car(34)])!.ttc).toBeCloseTo(2);
    expect(findThreat(ego(), [car(34, { x: 3.5 })])).toBeNull();
    expect(findThreat(ego(), [car(34, { vz: 15 })])).toBeNull();
    expect(findThreat(ego({ speed: 1 }), [car(6)])).toBeNull();
    expect(findThreat(ego(), [car(20, { kind: 'pedestrian', length: 0.6, width: 0.6, x: 1.4 })])!.kind).toBe('pedestrian');
  });
  it('virajda tahmini yolu izler', () => {
    expect(findThreat(ego({ curvature: 0.05 }), [car(20)])).toBeNull();
    expect(findThreat(ego({ curvature: 0.05 }), [car(20, { x: 10 })])).not.toBeNull();
  });
  it('önce uyarır, sonra frenleyip aracı durdurur', () => {
    const a = new CollisionAssist();
    const e = ego();
    const levels: string[] = [];
    for (let t = 0; t < 8; t += 0.02) {
      const r = a.update(0.02, t, e, [car(70)], { warn: true, brake: true });
      if (r.started) levels.push(r.started.level);
      e.speed = Math.max(0, e.speed - r.brake * 8 * 0.02);
      e.z += e.speed * 0.02;
    }
    expect(levels).toEqual(['warn', 'brake']);
    expect(e.speed).toBe(0);
    expect(e.z).toBeLessThan(66);
    expect(a.level).toBe('none');
  });
  it('yalnızca uyarı modunda fren yapmaz', () => {
    const a = new CollisionAssist();
    for (let i = 0; i < 20; i++) expect(a.update(0.02, i * 0.02, ego(), [car(12)], { warn: true, brake: false }).brake).toBe(0);
  });
});

const run = (v: number, score = 80, key = 'k'): GhostRun => {
  const r = new GhostRecorder();
  for (let t = 0; t <= 20; t += 0.5) r.push(t, 0, t * v, 0, true);
  return { key, at: score, duration: 20, score, data: r.data };
};

describe('hayalet araç', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
  });
  it('konumu ara değerle hesaplar', () => {
    const g = new GhostReplay(run(10));
    expect(g.pose(5.25).z).toBeCloseTo(52.5);
    expect(g.pose(30).done).toBe(true);
  });
  it('süre ve mesafe farkı', () => {
    const g = new GhostReplay(run(10));
    const d = g.delta(10, 0, 80)!;
    expect(d.time).toBeCloseTo(2);
    expect(d.dist).toBeCloseTo(-20);
    expect(g.delta(10, 100, 80)).toBeNull();
  });
  it('başlangıçta beklerken fark oluşmaz', () => {
    const data: number[] = [];
    for (let t = 0; t <= 10; t += 0.5) data.push(t, 0, Math.max(0, t - 5) * 10, 0);
    expect(new GhostReplay({ key: 'k', at: 0, duration: 10, score: 0, data }).delta(3, 0, 0)!.time).toBeCloseTo(0);
  });
  it('en iyi ve son sürüşü saklar', () => {
    expect(saveGhost(run(10, 90))).toBe(true);
    expect(saveGhost(run(12, 70))).toBe(false);
    expect(loadGhost('k', 'best')!.score).toBe(90);
    expect(loadGhost('k', 'last')!.score).toBe(70);
    for (let i = 0; i < 25; i++) saveGhost(run(10, i, `k${i}`));
    expect(ghostCount()).toBeLessThanOrEqual(16);
    clearGhosts();
    expect(loadGhost('k', 'best')).toBeNull();
  });
  it('anahtar başlangıç ve hedefe bağlıdır', () => {
    expect(ghostKey('city', 'a', 100, 100)).toBe(ghostKey('city', 'a', 101, 99));
    expect(ghostKey('city', 'a', 100, 100)).not.toBe(ghostKey('city', 'a', 100, 100, { x: 500, z: 0 }));
  });
});
