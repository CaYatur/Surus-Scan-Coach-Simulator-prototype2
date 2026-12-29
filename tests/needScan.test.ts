import { describe, expect, it } from 'vitest';
import { emptyNeeds, needRate, ScanTracker, scanDiscipline } from '../src/coach/scan';
import { computeSession } from '../src/coach/metrics';
import { emptyStats } from '../src/coach/monitor';
import { drive, kinds, newMonitor } from './helpers';

describe('gerektiğinde ayna kontrolü', () => {
  it('kalkış öncesi kontrol sayılır', () => {
    const ok = newMonitor();
    drive(ok, 5, (t) => ({ kmh: t < 3 ? 0 : 20, reached: t > 1 && t < 1.6 ? 'mirrorRear' : 'none' }));
    expect(ok.stats.needs.byKind.start).toEqual({ total: 1, ok: 1 });
    const miss = newMonitor();
    drive(miss, 5, (t) => ({ kmh: t < 3 ? 0 : 20 }));
    expect(miss.stats.needs.byKind.start).toEqual({ total: 1, ok: 0 });
    expect(kinds(miss)).toContain('no_mirror_need');
  });
  it('yavaşlama öncesi kontrol sayılır', () => {
    const mon = newMonitor();
    drive(mon, 5, (t) => ({ reached: t > 1 && t < 1.5 ? 'mirrorRear' : 'none', brake: t > 3 ? 0.4 : 0 }));
    expect(mon.stats.needs.byKind.brake).toEqual({ total: 1, ok: 1 });
  });
  it('tepki testindeki acil fren yavaşlama durumu sayılmaz', () => {
    const mon = newMonitor();
    drive(mon, 1, () => ({}));
    mon.startReaction('test');
    drive(mon, 2, () => ({ brake: 1 }), { t0: 1, s0: 60 });
    expect(mon.stats.needs.byKind.brake.total).toBe(0);
  });
  it('öndeki aracı geçmek için sola geçiş sollama sayılır', () => {
    const mon = newMonitor();
    drive(mon, 12, (t) => ({ lat: t < 6 ? 0 : 1, lead: t < 6 ? { gap: 25, relSpeed: 2 } : null, reached: t > 4 && t < 4.6 ? 'mirrorL' : 'none' }));
    expect(mon.stats.needs.byKind.overtake).toEqual({ total: 1, ok: 1 });
  });
  it('uzun ayna bakışı cezalandırılır', () => {
    const mon = newMonitor();
    drive(mon, 5, (t) => ({ reached: t > 1 && t < 4.5 ? 'mirrorL' : 'none' }));
    expect(mon.stats.needs.long).toBe(1);
    expect(kinds(mon)).toContain('mirror_long');
  });
  it('gerekçesiz sık bakış cezalandırılır, gerekçeli olan cezalandırılmaz', () => {
    const run = (justify: boolean) => {
      const tr = new ScanTracker();
      for (let i = 1; i <= 500; i++) {
        const t = i / 10;
        const on = t < 30 && i % 25 < 4;
        if (justify && on) tr.justify(t);
        tr.update(t, 0.1, on ? 'mirrorRear' : 'none', 0, true);
        tr.excess(t);
      }
      return tr.needs.excess;
    };
    expect(run(false)).toBeGreaterThan(0);
    expect(run(true)).toBe(0);
  });
  it('eski 30 sn hatırlatması artık yok', () => {
    const mon = newMonitor();
    drive(mon, 35, () => ({ kmh: 30 }));
    expect(kinds(mon)).not.toContain('mirror_neglect');
  });
  it('puan bakış sıklığına değil doğru kontrol oranına bağlıdır', () => {
    const score = (ok: number, rate: number) => {
      const st = emptyStats();
      st.distance = 2000;
      st.movingTime = 200;
      st.needs.total = 4;
      st.needs.ok = ok;
      st.needs.byKind.start = { total: 4, ok };
      return computeSession({ samples: [], stats: st, events: [], durationSec: 240, objectives: null, mirrorRate: rate, maxMirrorGap: 80, shoulderChecks: 0, signalLeads: [], baseline: null, wet: false, night: false }).subs.find((s) => s.id === 'mirror_need')!.score;
    };
    expect(score(3, 0)).toBe(75);
    expect(score(3, 12)).toBe(75);
    expect(needRate(emptyNeeds())).toBeNull();
    expect(scanDiscipline({ ...emptyNeeds(), excess: 2, long: 1 })).toBe(76);
  });
});
