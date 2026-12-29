import { describe, expect, it } from 'vitest';
import { GLYPH_ICON, ICONS } from '../src/ui/iconSet';
import { icon, iconNameFor, stripGlyphs } from '../src/ui/icons';
import { MISSIONS } from '../src/missions/catalog';
import { BADGES } from '../src/coach/profiles';

describe('icon set', () => {
  it('maps every glyph to an existing icon', () => {
    for (const name of Object.values(GLYPH_ICON)) expect(ICONS[name], name).toBeTruthy();
  });
  it('covers mission and badge icons', () => {
    for (const g of [...MISSIONS.map((m) => m.icon), ...Object.values(BADGES).map((b) => b.icon)]) expect(iconNameFor(g), g).not.toBe('circle-dot');
  });
  it('renders svg and strips glyphs from plain text', () => {
    expect(icon('car')).toContain('<svg');
    expect(stripGlyphs('🚗 Serbest sürüş')).toBe('Serbest sürüş');
    expect(stripGlyphs('Ayna → Sinyal')).toBe('Ayna → Sinyal');
  });
});
