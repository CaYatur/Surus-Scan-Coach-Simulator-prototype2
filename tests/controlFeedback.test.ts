import { describe, expect, it } from 'vitest';
import { feedbackOnly } from '../src/coach/experiment';
import { guidanceView } from '../src/vr/feedback';
import { MissionRunner, type MissionDef, type MissionHost } from '../src/missions/mission';
import { missionById } from '../src/missions/catalog';

function host(quiet: boolean) {
  const toasts: string[] = [];
  const h = { quiet, toasts, toast: (t: string) => toasts.push(t), say() {}, nav: { clear() {} }, clearMarker() {}, monitor: { stats: { needs: { excess: 1, long: 0 } } } };
  return h as unknown as MissionHost & { toasts: string[] };
}

describe('control condition feedback', () => {
  it('gates the following gap', () => {
    expect(feedbackOnly(true, 12)).toBeNull();
    expect(feedbackOnly(false, 12)).toBe(12);
    const chips = [{ text: 'Anayol', tone: '' }];
    expect(guidanceView(true, { gap: 10, need: 20 }, chips)).toEqual({ gap: null, chips: [] });
    expect(guidanceView(false, { gap: 10, need: 20 }, chips).chips).toBe(chips);
  });

  it('hides coaching hints and constraints but still scores them', () => {
    const con = missionById('msm-workshop')!.constraints!(host(false)).find((c) => c.coaching)!;
    const def = { steps: () => [{ title: 'A', hint: 'aynaya bak', quietHint: 'sür', update: () => null }], constraints: () => [con] } as unknown as MissionDef;
    const q = host(true);
    const r = new MissionRunner(def, q);
    r.update(0.1);
    expect(r.hint).toBe('sür');
    expect(r.objectives()).toHaveLength(1);
    expect(q.toasts.join()).not.toContain('Koşul');
    expect(r.counts().failed).toBe(1);
    const n = new MissionRunner(def, host(false));
    n.update(0.1);
    expect(n.hint).toBe('aynaya bak');
    expect(n.objectives()).toHaveLength(2);
  });
});
