import { describe, expect, it } from 'vitest';
import { missionById } from '../src/missions/catalog';
import type { MissionHost, StepCtx } from '../src/missions/mission';
import { stressScorable } from '../src/missions/practice';
import type { StressStats } from '../src/psych/core';
import { CollisionAssist, findThreat, type EgoState, type Obstacle } from '../src/vehicle/assist';
import { MAPS } from '../src/world/mapDefs';
import { localizeMap, PROVINCES } from '../src/world/provinces';
import { RoadNetwork } from '../src/world/roadNetwork';

const ego = (o: Partial<EgoState> = {}): EgoState => ({ x: 0, z: 0, heading: 0, speed: 14, length: 4, width: 1.8, curvature: 0, grip: 1, ...o });
const oncoming = (x: number, z: number): Obstacle => ({ x, z, vx: 0, vz: -14, length: 4, width: 1.8, heading: Math.PI, kind: 'vehicle' });

describe('inceleme düzeltmeleri', () => {
  it('karşı şeritteki araç küçük sapmada çarpışma sayılmaz', () => {
    expect(findThreat(ego({ heading: 0.08 }), [oncoming(3.4, 32)])).toBeNull();
    expect(findThreat(ego(), [oncoming(3.4, 32)])).toBeNull();
  });

  it('kafa kafaya gelen araç için fren yapar', () => {
    expect(findThreat(ego(), [oncoming(0, 30)])?.oncoming).toBe(true);
    const a = new CollisionAssist();
    let brake = 0;
    for (let i = 0; i < 25; i++) brake = Math.max(brake, a.update(0.02, i * 0.02, ego(), [oncoming(0, 30)], { warn: true, brake: true }).brake);
    expect(brake).toBe(1);
  });

  it('yarım kalan sabır senaryosu puanlanmaz', () => {
    const s: StressStats = { honks: 0, tailgate: 0, harsh: 0, creep: 0, ranRed: false, collisions: 0, overtook: 0 };
    expect(stressScorable(false, s)).toBe(false);
    expect(stressScorable(true, s)).toBe(true);
    expect(stressScorable(false, { ...s, collisions: 1 })).toBe(true);
    expect(stressScorable(true, null)).toBe(false);
  });

  it('fren tepkisi alıştırmasında ışıklar yeşil tutulur', () => {
    const net = new RoadNetwork(MAPS.training);
    const set: string[] = [];
    const h = { net, signals: { override: (_n: unknown, _d: string, st: string) => set.push(st) } } as unknown as MissionHost;
    const c = { t: 0, data: {} } as StepCtx;
    missionById('psy-brake')!.steps(h)[0].start!(h, c);
    expect(set.length).toBeGreaterThan(0);
    expect(set.every((s) => s === 'green')).toBe(true);
    expect(c.data.phase).toBe(0);
  });

  it('hiçbir ilde aynı cadde adı iki kez kullanılmaz', () => {
    for (const p of PROVINCES) {
      const m = localizeMap(MAPS.city, p.code);
      const names = [...m.ns, ...m.ew].map((l) => l.name).filter((n) => n.endsWith('Caddesi'));
      expect(new Set(names).size, p.name).toBe(names.length);
    }
  });
});
