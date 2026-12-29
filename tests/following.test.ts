import { describe, expect, it } from 'vitest';
import { followRange, followState, gapText, LEAD_SEARCH_M, requiredGap } from '../src/coach/following';
import { computeSession } from '../src/coach/metrics';
import { captureSessionDetail } from '../src/coach/sessionRecord';
import { summaryRow } from '../src/coach/experiment';
import { drive, kinds, newMonitor } from './helpers';

describe('takip mesafesi (hızın yarısı, metre)', () => {
  it('gereken mesafe = km/h ÷ 2', () => {
    expect(requiredGap(50, 4.2, false)).toBe(25);
    expect(requiredGap(80, 4.2, false)).toBe(40);
  });
  it('en az bir araç boyu', () => {
    expect(requiredGap(6, 4.6, false)).toBe(4.6);
    expect(requiredGap(0, 3.9, false)).toBe(3.9);
  });
  it('ıslak zemin mesafeyi artırır', () => {
    expect(requiredGap(60, 4, true)).toBe(45);
  });
  it('değerlendirme aralığı yüksek hızda 60 m sınırını aşar', () => {
    const req = requiredGap(140, 4, true);
    expect(req).toBeGreaterThan(60);
    expect(followRange(req)).toBeGreaterThan(req);
    expect(LEAD_SEARCH_M).toBeGreaterThan(requiredGap(160, 4, true));
  });
  it('durum ve metin', () => {
    expect(followState(30, 25)).toBe('good');
    expect(followState(20, 25)).toBe('warn');
    expect(followState(10, 25)).toBe('bad');
    expect(gapText(20, 25)).toBe('20 m / gerekli 25 m');
  });
  it('uyarı metre ve gereken metreyi söyler', () => {
    const mon = newMonitor();
    drive(mon, 4, () => ({ lead: { gap: 20, relSpeed: 0 } }));
    const ev = mon.events.find((e) => e.kind === 'tailgating')!;
    expect(ev.message).toContain('20 m / gerekli 25 m');
    expect(ev.value).toBe(20);
    expect(mon.stats.follow.below).toBeCloseTo(4, 1);
  });
  it('yeterli mesafede uyarı yok; aynı mesafe ıslak zeminde yetersiz', () => {
    const dry = newMonitor();
    drive(dry, 4, () => ({ lead: { gap: 30, relSpeed: 0 } }));
    expect(kinds(dry)).not.toContain('tailgating');
    const wet = newMonitor();
    drive(wet, 4, () => ({ lead: { gap: 30, relSpeed: 0 }, wet: true }));
    expect(kinds(wet)).toContain('tailgating');
  });
  it('60 m ötesindeki mesafe yüksek hızda değerlendirilir', () => {
    const mon = newMonitor();
    drive(mon, 4, () => ({ kmh: 130, wet: true, lead: { gap: 70, relSpeed: 0 } }));
    expect(mon.stats.follow.minRequired).toBeCloseTo(97.5);
    expect(kinds(mon)).toContain('tailgating');
  });
  it('metrik, kayıt ve dışa aktarım metre kullanır', () => {
    const mon = newMonitor();
    drive(mon, 6, () => ({ lead: { gap: 20, relSpeed: 0 } }));
    const result = computeSession({ samples: [], stats: mon.stats, events: mon.events, durationSec: 60, objectives: null, mirrorRate: 0, maxMirrorGap: 0, shoulderChecks: 0, signalLeads: [], baseline: null, wet: false, night: false });
    const sub = result.subs.find((s) => s.id === 'headway')!;
    expect(sub.value).toContain('20 m / gerekli 25 m');
    const d = captureSessionDetail({ result, stats: mon.stats, scan: { rate: 0, maxGap: 0, shoulder: 0 }, events: [], samples: [] });
    expect(d.tiles.find((t) => t.label === 'Takip mesafesi')!.sub).toContain('25 m');
    const row = summaryRow({ meta: { participant: 'P1', condition: 'kontrol', mission: 'x', seed: 1, map: 'city', startedAt: '' }, stats: mon.stats, maxMirrorGap: 0, durationSec: 6, overall: 50, missionSuccess: null });
    expect(row.min_gap_m).toBe(20);
    expect(row.min_gap_required_m).toBe(25);
  });
});
