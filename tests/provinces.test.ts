import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/world/mapDefs';
import { destFor, localizeBoard, localizeMap, neighbours, plateText, provinceByCode, PROVINCES, regionalWeather, REGIONS } from '../src/world/provinces';
import { RoadNetwork } from '../src/world/roadNetwork';

describe('il seçimi', () => {
  it('81 il plaka sırasıyla', () => {
    expect(PROVINCES).toHaveLength(81);
    expect(new Set(PROVINCES.map((p) => p.name)).size).toBe(81);
    for (const [c, n] of [[1, 'Adana'], [6, 'Ankara'], [34, 'İstanbul'], [35, 'İzmir'], [67, 'Zonguldak'], [68, 'Aksaray'], [81, 'Düzce']] as const) expect(provinceByCode(c)!.name).toBe(n);
    expect(provinceByCode(0)).toBeNull();
    expect(plateText(provinceByCode(6)!)).toMatch(/^06 /);
    for (const r of Object.keys(REGIONS)) expect(PROVINCES.some((p) => p.region === r)).toBe(true);
  });
  it('her ilin en az bir komşu yönü var', () => {
    for (const p of PROVINCES) expect(Object.keys(neighbours(p)).length, p.name).toBeGreaterThan(0);
    const l = localizeMap(MAPS.city, 6).locale!;
    expect(destFor(l, Math.PI)!.name).toBe('Çankırı');
  });
  it('harita yerelleşir, özgün harita ve geometri değişmez', () => {
    expect(localizeMap(MAPS.city, 0)).toBe(MAPS.city);
    const m = localizeMap(MAPS.city, 34);
    expect(m.town!.name).toBe('İSTANBUL');
    expect(MAPS.city.town!.name).toBe('MERKEZ');
    expect(m.ns.some((l) => l.name === 'Kadıköy Caddesi')).toBe(true);
    expect(localizeBoard('ÜNİVERSİTE', m.locale)).toBe('İSTANBUL ÜNİVERSİTESİ');
    const a = new RoadNetwork(MAPS.city);
    const b = new RoadNetwork(m);
    expect(b.lanes.length).toBe(a.lanes.length);
    expect(b.rules.spots.length).toBe(a.rules.spots.length);
  });
  it('bölgesel hava eğilimi', () => {
    const rain = (id: 'karadeniz' | 'guneydogu') => Array.from({ length: 200 }, (_, i) => regionalWeather(REGIONS[id], i / 200)).filter((w) => w === 'rain').length;
    expect(rain('karadeniz')).toBeGreaterThan(rain('guneydogu'));
  });
});
