import { describe, expect, it } from 'vitest';
import { EXCESS_ALLOWANCE, ScanTracker } from '../src/coach/scan';
import { aebAllowed } from '../src/vehicle/assist';
import { missionById } from '../src/missions/catalog';
import { radarLabel, radarLabelLines, radarSvg } from '../src/ui/charts';

function run(debounce: boolean, n: number, on: number, off: number) {
  const s = new ScanTracker();
  let t = 0;
  const hold = (g: 'mirrorL' | 'none', d: number) => {
    for (const end = t + d; t < end - 1e-9; t += 0.05) s.update(t, 0.05, g, 0, true, debounce);
  };
  for (let i = 0; i < n; i++) {
    hold('mirrorL', on);
    hold('none', off);
  }
  return { s, t };
}

describe('release fixes', () => {
  it('merges jittering head-tracked glances', () => {
    const { s, t } = run(true, 12, 0.3, 0.2);
    expect(s.count()).toBe(1);
    expect(s.checked(['mirrorL'], t, 1)).toBe(true);
    expect(s.excess(t + 11)).toBe(false);
  });
  it('ignores tiny blips for excess but still credits them', () => {
    const { s, t } = run(true, EXCESS_ALLOWANCE + 3, 0.1, 1);
    expect(s.checked(['mirrorL'], t, 2)).toBe(true);
    expect(s.excess(t + 11)).toBe(false);
  });
  it('keeps deliberate glances and keyboard input unchanged', () => {
    const a = run(true, EXCESS_ALLOWANCE + 3, 0.5, 1.5);
    expect(a.s.excess(a.t + 11)).toBe(true);
    expect(run(false, 5, 0.3, 0.2).s.count()).toBe(5);
  });
  it('disables AEB in reaction missions only', () => {
    for (const id of ['rush-hour', 'reaction-series', 'calibration', 'school-zone']) expect(aebAllowed(true, false, missionById(id))).toBe(false);
    expect(aebAllowed(true, false, missionById('city-tour'))).toBe(true);
    expect(aebAllowed(true, false, null)).toBe(true);
    expect(aebAllowed(true, true, null)).toBe(false);
  });
  it('places radar labels outside the chart', () => {
    expect(radarLabelLines('Trafik kurallarına uyum')).toEqual(['Trafik', 'kurallarına uyum']);
    expect(radarLabelLines('Görev & güzergâh')).toEqual(['Görev &', 'güzergâh']);
    expect(radarLabel((18 * Math.PI) / -180, 100, 0, 2)).toMatchObject({ anchor: 'start', x: 112 });
    const svg = radarSvg({ guvenlik: 100, kural: 100, tarama: 100, puruzsuzluk: 100, gorev: 100 });
    expect(svg.indexOf('<text')).toBeGreaterThan(svg.indexOf('class="rp"'));
  });
});
