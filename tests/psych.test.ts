import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mulberry32 } from '../src/core/math';
import { missionById, MISSIONS } from '../src/missions/catalog';
import { stressLane } from '../src/missions/practice';
import { ATTITUDE, band, clearHistory, latest, lineMap, loadHistory, makeCrossing, makePuzzle, memoryPattern, newSession, overall, QUICK_BATTERY, saveSession, scale, scoreEstimation, scoreFoot, scoreGoNoGo, scoreReaction, scoreStress, testById, TESTS, toCsv, toJson, trialSeq } from '../src/psych/core';
import { hasTask } from '../src/psych/tasks';
import { finishDrive } from '../src/psych/ui';
import { city, drive, newMonitor } from './helpers';

const calm = { honks: 0, tailgate: 0, harsh: 0, creep: 0, ranRed: false, collisions: 0, overtook: 0 };

describe('psikoteknik alıştırma', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
  });
  it('her testin bir uygulaması var', () => {
    for (const t of TESTS) expect(t.mission ? !!missionById(t.mission)?.practice : hasTask(t.id), t.id).toBe(true);
    for (const id of QUICK_BATTERY) expect(testById(id)).toBeTruthy();
    expect(MISSIONS.some((m) => m.practice)).toBe(false);
    expect(stressLane(city())).not.toBeNull();
  });
  it('puanlama', () => {
    expect(scale(300, 250, 600)).toBe(86);
    expect(scale(900, 250, 600)).toBe(0);
    expect(scoreGoNoGo('sustained', { hits: 10, misses: 0, falseAlarms: 0, rejects: 30, rts: [400] }).score).toBe(100);
    expect(scoreGoNoGo('sustained', { hits: 10, misses: 0, falseAlarms: 30, rejects: 0, rts: [400] }).score).toBe(20);
    expect(scoreReaction('reactionHand', [], 0, 250, 600).score).toBe(0);
    expect(scoreFoot([0.6, 0.6, 0.6]).score).toBe(100);
    expect(scoreEstimation([0.1], [0]).score).toBe(100);
    expect(band(70)).toBe('Hedefte');
  });
  it('sabırsız davranış puanı düşürür', () => {
    expect(scoreStress(calm).score).toBe(100);
    for (const p of [{ honks: 2 }, { tailgate: 5 }, { harsh: 2 }, { creep: 3 }, { ranRed: true }]) expect(scoreStress({ ...calm, ...p }).score).toBeLessThan(100);
  });
  it('korna basışları sayılır', () => {
    const mon = newMonitor();
    drive(mon, 3, (t) => ({ horn: (t > 0.5 && t < 1) || (t > 2 && t < 2.5) }));
    expect(mon.stats.honks).toBe(2);
  });
  it('üreteçler geçerli', () => {
    const rng = mulberry32(5);
    expect(trialSeq(rng, 40, 0.25).filter(Boolean)).toHaveLength(10);
    expect(new Set(memoryPattern(rng, 16, 6)).size).toBe(6);
    for (let i = 0; i < 100; i++) {
      const p = makePuzzle(rng, i);
      expect(new Set(p.options).size).toBe(4);
      expect(p.options).toContain(p.answer);
      expect(lineMap(rng, 5).every((v, k) => v !== k)).toBe(true);
      const c = makeCrossing(rng, i % 2 === 0);
      expect(c.collide).toBe(i % 2 === 0);
      expect(c.dB).toBeLessThan(340);
      expect(c.dA).toBeLessThan(540);
    }
    for (const a of ATTITUDE) expect(a.a.some((o) => o[1] === 2)).toBe(true);
  });
  it('geçmiş ve dışa aktarma', () => {
    const a = { ...newSession('p1', 'single'), results: [{ id: 'memory' as const, score: 60, detail: 'a, "b"' }] };
    const b = { ...newSession('p1', 'quick'), results: [{ id: 'memory' as const, score: 80, detail: 'x' }, { id: 'reasoning' as const, score: 60, detail: 'y' }] };
    saveSession(a);
    saveSession(b);
    saveSession(b);
    saveSession({ ...newSession('p2', 'single') });
    const h = loadHistory('p1');
    expect(h).toHaveLength(2);
    expect(overall(b.results)).toBe(70);
    expect(latest(h).get('memory')!.score).toBe(80);
    expect(toCsv(h).split('\n')).toHaveLength(4);
    expect(JSON.parse(toJson(h)).uyari).toContain('teşhis');
    clearHistory('p1');
    expect(loadHistory()).toHaveLength(1);
    finishDrive(true, [1]);
  });
});
