import { settings } from '../core/settings';
import { WEATHER_LABEL, type Weather } from '../world/environment';
import { neighbours, plateText, provinceByCode, PROVINCES, REGIONS, type Province, type RegionId } from '../world/provinces';
import { el, esc } from './dom';

export const plateHtml = (p: Province) => `<span class="plate"><i>TR</i>${plateText(p)}</span>`;

const fold = (s: string) => s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

/** Searchable list of the 81 provinces with a preview of the regional theme. */
export function provincePicker(onPick: (p: Province | null) => void): HTMLElement {
  let region: RegionId | '' = '';
  const search = el('input', { type: 'search', class: 'prov-search', placeholder: 'İl adı veya plaka kodu ara…' });
  const tabs = el('div', { class: 'seg prov-tabs' });
  const info = el('div', { class: 'card prov-info' });
  const grid = el('div', { class: 'prov-grid' });
  const choose = (p: Province | null) => {
    settings.update({ province: p?.code ?? 0 });
    onPick(p);
    draw();
  };
  const draw = () => {
    const cur = provinceByCode(settings.get().province);
    tabs.replaceChildren(
      ...([['', 'Tümü'], ...Object.values(REGIONS).map((r) => [r.id, r.name])] as [RegionId | '', string][]).map(([id, name]) => {
        const b = el('button', { class: region === id ? 'active' : '', text: name });
        b.onclick = () => {
          region = id;
          draw();
        };
        return b;
      })
    );
    const reset = el('button', { class: 'btn ghost', text: 'Seçimi kaldır' });
    reset.onclick = () => choose(null);
    if (cur) {
      const t = REGIONS[cur.region];
      const total = Object.values(t.weather).reduce((a, b) => a + b, 0);
      const w = (Object.entries(t.weather) as [Weather, number][]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${WEATHER_LABEL[k]} %${(Math.round((v / total) * 100))}`).join(' · ');
      const nb = Object.values(neighbours(cur)).map((n) => `${esc(n.name)} ~${n.km} km`).join(' · ');
      info.innerHTML = `<div class="prov-head">${plateHtml(cur)}<div><h3>${esc(cur.name)}</h3><span class="muted">${t.name} Bölgesi — ${t.desc}</span></div></div>
        <p><b>Hava eğilimi:</b> ${w}</p><p><b>Yön levhaları:</b> ${nb}</p><p><b>Yerel adlar:</b> ${esc(cur.places.join(', '))} Caddesi, ${esc(cur.name)} Üniversitesi, ${esc(cur.name)} Devlet Hastanesi</p>
        <p class="muted small">Yol ağı aynı kurgusal şehirdir; seçim adları, levhaları, plakayı ve bölgesel görünümü değiştirir. Değişiklik bir sonraki sürüşte uygulanır.</p>`;
      info.append(reset);
    } else info.innerHTML = '<h3>Genel şehir</h3><p class="muted">Bir il seçin. Yol ağı aynı kurgusal şehir olarak kalır; yer adları, yön levhaları, araç plakası ve bölgesel görünüm (hava eğilimi, arazi, bitki örtüsü, bina renkleri) değişir.</p>';
    const q = fold(search.value.trim());
    grid.replaceChildren(
      ...PROVINCES.filter((p) => (!region || p.region === region) && (!q || fold(p.name).includes(q) || p.plate.includes(q))).map((p) => {
        const b = el('button', { class: `prov-item ${cur === p ? 'sel' : ''}`, html: `<b>${p.plate}</b><span>${esc(p.name)}<small>${REGIONS[p.region].name}</small></span><i style="background:${REGIONS[p.region].ground}"></i>` });
        b.onclick = () => choose(p);
        return b;
      })
    );
    if (!grid.childElementCount) grid.append(el('p', { class: 'muted', text: 'Eşleşen il bulunamadı.' }));
  };
  search.oninput = draw;
  draw();
  return el('div', { class: 'prov-picker' }, [info, search, tabs, grid]);
}
