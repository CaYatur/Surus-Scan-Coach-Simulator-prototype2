import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/math';
import { computeSession } from '../src/coach/metrics';
import { priorityApproaches } from '../src/missions/catalog';
import { findRoute } from '../src/missions/routing';
import type { AICar } from '../src/traffic/aiTraffic';
import { EXTRA_SIGNS } from '../src/world/extraSigns';
import type { Lane } from '../src/world/roadNetwork';
import { hasPriority, oncomingConflict, priorityConflict, roleOf, ruleLimit, turnBetween } from '../src/world/roadRules';
import { makeQuiz, SIGN_INFO } from '../src/world/signInfo';
import { city, driveLegs, kinds, newMonitor, type Leg } from './helpers';

const net = city();
const car = (lane: Lane, rem: number, v = 12, id = 1) => {
  const p = { x: 0, z: 0, h: 0 };
  lane.path.sample(lane.path.length - rem, p);
  return { id, lane, conn: null, next: null, s: lane.path.length - rem, v, x: p.x, z: p.z, heading: p.h, length: 4.4, width: 1.8, type: 'sedan', signal: 'none' } as unknown as AICar;
};
const mainLane = (side: Lane) => (['N', 'E', 'S', 'W'] as const).filter((d) => hasPriority(side.endNode, d)).map((d) => net.incomingLanes(side.endNode, d)[0]).find(Boolean)!;
const laneOf = (r: { edge: Lane['edge']; dir: 1 | -1 }) => (r.dir === 1 ? r.edge.lanesFwd : r.edge.lanesBwd)[0];

describe('anayol / tali yol', () => {
  it('rol sınıflandırması ve ışıksız öncelikli kavşaklar', () => {
    expect(roleOf(3)).toBe('anayol');
    expect(roleOf(1)).toBe('tali');
    expect(roleOf(2, 'anayol')).toBe('anayol');
    const joins = net.nodes.filter((n) => n.priority && Object.values(n.arms).some((e) => e!.cls === 'avenue'));
    expect(joins.length).toBeGreaterThan(5);
    for (const n of net.nodes.filter((n) => n.priority)) {
      expect(n.signalized).toBe(false);
      for (const d of ['N', 'E', 'S', 'W'] as const) if (n.arms[d]) expect(n.control[d] === 'none').toBe(hasPriority(n, d));
    }
    expect(net.rules.spots.some((s) => s.kind === 'priority')).toBe(true);
  });

  it('yaklaşan öncelikli araç çakışma sayılır', () => {
    const { lane } = priorityApproaches(net)[0];
    const m = mainLane(lane);
    expect(priorityConflict(lane.endNode, lane.arm, [car(m, 20)])).not.toBeNull();
    expect(priorityConflict(lane.endNode, lane.arm, [car(m, 60, 5)])).toBeNull();
    expect(oncomingConflict(lane.endNode, lane.arm, [])).toBeNull();
  });

  it('tali yoldan önüne çıkmak ihlal, bekleyip geçmek olumlu', () => {
    const { lane, out } = priorityApproaches(net)[0];
    const m = mainLane(lane);
    const legs: Leg[] = [{ path: lane.path, from: lane.stopS - 40 }, { path: out.path }, { path: out.to.path, to: 20 }];
    const bad = newMonitor();
    driveLegs(bad, legs, () => ({ cars: [car(m, 25)] }));
    expect(kinds(bad)).toContain('yield_fail');
    expect(bad.stats.priority.failed).toBe(1);
    const good = newMonitor();
    let held = 0;
    driveLegs(good, legs, (d) => (d > 34 && held++ < 40 ? { kmh: 0, cars: [car(m, 25)] } : {}));
    expect(kinds(good)).toContain('yield_ok');
    expect(good.stats.priority).toEqual({ total: 1, yielded: 1, failed: 0 });
  });
});

describe('trafik levhaları', () => {
  it('yeni levhaların açıklaması var ve quiz dört seçenekli', () => {
    for (const k of EXTRA_SIGNS) expect(SIGN_INFO.some((s) => s.kind === k), k).toBe(true);
    const q = makeQuiz(mulberry32(3), 10);
    expect(q).toHaveLength(10);
    for (const x of q) {
      expect(new Set(x.options).size).toBe(4);
      expect(x.options).toContain(x.sign);
    }
  });

  it('yasak dönüşler grafik ve rotadan çıkarılır', () => {
    const rules = net.rules.turns.filter((t) => !t.banned.includes('U'));
    expect(rules.length).toBeGreaterThan(3);
    for (const r of rules) for (const l of net.incomingLanes(r.node, r.arm)) for (const c of l.outs) expect(r.banned).not.toContain(c.turn);
  });

  it('yasak dönüş ihlal olarak puanlanır', () => {
    const r = net.rules.turns.find((t) => t.banned.includes('L'))!;
    const lane = net.incomingLanes(r.node, r.arm)[0];
    const out = (['N', 'E', 'S', 'W'] as const).filter((d) => d !== r.arm).map((d) => net.outgoingLanes(r.node, d)[0]).find((o) => o && turnBetween(lane.heading, o.heading) === 'L')!;
    const a = { x: 0, z: 0, h: 0 };
    const b = { x: 0, z: 0, h: 0 };
    lane.path.sample(lane.path.length, a);
    out.path.sample(0, b);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const link = { length: len, sample: (s: number, o: { x: number; z: number; h: number }) => { o.x = a.x + ((b.x - a.x) * s) / len; o.z = a.z + ((b.z - a.z) * s) / len; o.h = s < len / 2 ? a.h : b.h; } };
    const mon = newMonitor();
    driveLegs(mon, [{ path: lane.path, from: lane.path.length - 30 }, { path: link }, { path: out.path, to: 20 }], () => ({}));
    expect(kinds(mon)).toContain('turn_banned');
    const res = computeSession({ samples: [], stats: mon.stats, events: mon.events, durationSec: 60, objectives: null, mirrorRate: 0, maxMirrorGap: 10, shoulderChecks: 0, signalLeads: [], baseline: null, wet: false, night: false });
    expect(res.subs.find((s) => s.id === 'sign_rules')!.score).toBe(65);
  });

  it('duraklama yasağı ve yol çalışması hız sınırı', () => {
    const r = net.rules.rules.find((r) => r.kind === 'noStopping')!;
    const mon = newMonitor();
    driveLegs(mon, [{ path: laneOf(r).path, from: r.s0 + 10 }], () => ({ kmh: 0 }), 10);
    expect(kinds(mon)).toContain('park_banned');
    const w = net.rules.rules.find((r) => r.kind === 'roadWorks')!;
    expect(ruleLimit(net.rules, w.edge, w.dir, w.s0 + 5)).toBe(w.limit);
    expect(ruleLimit(net.rules, w.edge, w.dir, w.s0 - 5)).toBe(Infinity);
  });

  it('görev güzergâhı kurulabilir', () => {
    const all = priorityApproaches(net);
    expect(all.length).toBeGreaterThan(3);
    const lm = net.map.landmarks.find((l) => l.id === 'meydan')!;
    expect(findRoute(net, all[0].out.to, 30, lm.x, lm.z, 'x')).not.toBeNull();
  });
});
