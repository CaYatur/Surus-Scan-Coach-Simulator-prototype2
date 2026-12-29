import type { LineDef, MapDef } from './mapDefs';
import type { Weather } from './environment';

/** Turkey's seven geographic regions. */
export type RegionId = 'marmara' | 'ege' | 'akdeniz' | 'ic' | 'karadeniz' | 'dogu' | 'guneydogu';
type RGB = [number, number, number];

export type RegionTheme = {
  id: RegionId;
  name: string;
  desc: string;
  /** Relative likelihood of each weather. */
  weather: Record<Weather, number>;
  temp: number;
  /** Ground colour the grass texture is shifted to, and how strongly. */
  ground: string;
  groundMix: number;
  field: string;
  leaf: RGB;
  /** Share of broadleaf trees shown as conifers. */
  conifer: number;
  treeScale: number;
  mountain: RGB;
  mountainH: number;
  facade: string;
  roof: string;
  streets: string[];
};

export const REGIONS: Record<RegionId, RegionTheme> = {
  marmara: { id: 'marmara', name: 'Marmara', desc: 'Ilıman geçiş iklimi, alçak yeşil tepeler', weather: { clear: 4, cloudy: 3, rain: 2, fog: 1 }, temp: 18, ground: '#5a7a38', groundMix: 0.2, field: '#f0ecd8', leaf: [1, 1, 1], conifer: 0.1, treeScale: 1, mountain: [0.34, 0.44, 0.36], mountainH: 0.7, facade: '#f2f0ec', roof: '#f0d8cc', streets: ['Sahil', 'Bağdat', 'Liman', 'Kordon'] },
  ege: { id: 'ege', name: 'Ege', desc: 'Güneşli, zeytinlik yamaçlar ve beyaz evler', weather: { clear: 7, cloudy: 2, rain: 1, fog: 0.2 }, temp: 24, ground: '#8f8a50', groundMix: 0.55, field: '#ffe8c0', leaf: [1.25, 1.0, 1.5], conifer: 0.15, treeScale: 0.9, mountain: [0.5, 0.48, 0.36], mountainH: 1, facade: '#ffffff', roof: '#ffd2b0', streets: ['Zeytinlik', 'Bağlar', 'Kordon', 'Efe'] },
  akdeniz: { id: 'akdeniz', name: 'Akdeniz', desc: 'Sıcak ve açık hava, Toros dağları', weather: { clear: 8, cloudy: 1.5, rain: 1, fog: 0.1 }, temp: 27, ground: '#9a8a58', groundMix: 0.5, field: '#ffe2b8', leaf: [1.05, 1.1, 0.85], conifer: 0.35, treeScale: 1.05, mountain: [0.52, 0.5, 0.46], mountainH: 1.6, facade: '#fff6e6', roof: '#ffdcc0', streets: ['Toros', 'Portakal', 'Sahil', 'Yayla'] },
  ic: { id: 'ic', name: 'İç Anadolu', desc: 'Karasal iklim, bozkır ve geniş ovalar', weather: { clear: 6, cloudy: 2.5, rain: 1, fog: 0.7 }, temp: 17, ground: '#b09a62', groundMix: 0.8, field: '#ffe0a0', leaf: [1.3, 1.0, 0.9], conifer: 0.2, treeScale: 0.9, mountain: [0.58, 0.5, 0.38], mountainH: 0.6, facade: '#f5e6d0', roof: '#e8c8b0', streets: ['Bozkır', 'Buğday', 'Ova', 'Selçuklu'] },
  karadeniz: { id: 'karadeniz', name: 'Karadeniz', desc: 'Yağışlı ve sisli, gür ormanlar ve dik dağlar', weather: { clear: 2, cloudy: 3.5, rain: 3.5, fog: 1.5 }, temp: 16, ground: '#2f6a2a', groundMix: 0.5, field: '#b8e0a0', leaf: [0.7, 1.0, 0.8], conifer: 0.55, treeScale: 1.2, mountain: [0.22, 0.4, 0.24], mountainH: 1.6, facade: '#f0dcc8', roof: '#d8a898', streets: ['Fındık', 'Yayla', 'Çınaraltı', 'Orman'] },
  dogu: { id: 'dogu', name: 'Doğu Anadolu', desc: 'Sert karasal iklim, yüksek ve sarp dağlar', weather: { clear: 4, cloudy: 3, rain: 1.5, fog: 1.5 }, temp: 9, ground: '#8a8a62', groundMix: 0.6, field: '#e8e4d0', leaf: [0.95, 0.95, 1.0], conifer: 0.6, treeScale: 1, mountain: [0.45, 0.44, 0.44], mountainH: 1.8, facade: '#d8d0c8', roof: '#b8b8c0', streets: ['Yayla', 'Dağ', 'Çayır', 'Pınar'] },
  guneydogu: { id: 'guneydogu', name: 'Güneydoğu Anadolu', desc: 'Sıcak ve kurak, bal rengi taş yapılar', weather: { clear: 8, cloudy: 1.5, rain: 0.7, fog: 0.2 }, temp: 28, ground: '#c0a070', groundMix: 0.9, field: '#ffd8a0', leaf: [1.35, 1.0, 0.95], conifer: 0.05, treeScale: 0.85, mountain: [0.66, 0.54, 0.4], mountainH: 0.5, facade: '#f0d2a0', roof: '#f0d8b0', streets: ['Fıstıklık', 'Kervan', 'Taşhan', 'Bereket'] },
};

export type Province = { code: number; plate: string; name: string; region: RegionId; lat: number; lon: number; places: [string, string] };

const R: Record<string, RegionId> = { M: 'marmara', E: 'ege', A: 'akdeniz', I: 'ic', K: 'karadeniz', D: 'dogu', G: 'guneydogu' };
// name | region | approx. latitude | longitude | two local place names — in plate-code order
const RAW = `Adana|A|37.0|35.3|Seyhan|Ceyhan
Adıyaman|G|37.76|38.28|Kahta|Besni
Afyonkarahisar|E|38.76|30.54|Sandıklı|Dinar
Ağrı|D|39.72|43.05|Doğubayazıt|Patnos
Amasya|K|40.65|35.83|Merzifon|Suluova
Ankara|I|39.93|32.86|Çankaya|Polatlı
Antalya|A|36.89|30.71|Alanya|Manavgat
Artvin|K|41.18|41.82|Hopa|Arhavi
Aydın|E|37.85|27.84|Kuşadası|Nazilli
Balıkesir|M|39.65|27.88|Bandırma|Edremit
Bilecik|M|40.14|29.98|Bozüyük|Söğüt
Bingöl|D|38.88|40.5|Solhan|Genç
Bitlis|D|38.4|42.11|Tatvan|Ahlat
Bolu|K|40.74|31.61|Gerede|Mudurnu
Burdur|A|37.72|30.29|Bucak|Gölhisar
Bursa|M|40.19|29.06|Nilüfer|İnegöl
Çanakkale|M|40.15|26.41|Gelibolu|Biga
Çankırı|I|40.6|33.62|Çerkeş|Ilgaz
Çorum|K|40.55|34.95|Sungurlu|Osmancık
Denizli|E|37.78|29.09|Pamukkale|Acıpayam
Diyarbakır|G|37.91|40.23|Sur|Ergani
Edirne|M|41.68|26.56|Keşan|Uzunköprü
Elazığ|D|38.68|39.22|Harput|Kovancılar
Erzincan|D|39.75|39.49|Tercan|Kemaliye
Erzurum|D|39.9|41.27|Palandöken|Oltu
Eskişehir|I|39.78|30.52|Odunpazarı|Sivrihisar
Gaziantep|G|37.07|37.38|Şahinbey|Nizip
Giresun|K|40.91|38.39|Bulancak|Görele
Gümüşhane|K|40.46|39.48|Kelkit|Torul
Hakkari|D|37.57|43.74|Yüksekova|Şemdinli
Hatay|A|36.2|36.16|Antakya|İskenderun
Isparta|A|37.76|30.55|Eğirdir|Yalvaç
Mersin|A|36.8|34.63|Tarsus|Silifke
İstanbul|M|41.01|28.98|Kadıköy|Üsküdar
İzmir|E|38.42|27.14|Karşıyaka|Bornova
Kars|D|40.6|43.1|Sarıkamış|Kağızman
Kastamonu|K|41.38|33.78|Tosya|İnebolu
Kayseri|I|38.72|35.49|Talas|Develi
Kırklareli|M|41.73|27.22|Lüleburgaz|Babaeski
Kırşehir|I|39.15|34.16|Kaman|Mucur
Kocaeli|M|40.77|29.92|İzmit|Gebze
Konya|I|37.87|32.48|Selçuklu|Akşehir
Kütahya|E|39.42|29.98|Tavşanlı|Simav
Malatya|D|38.35|38.31|Battalgazi|Darende
Manisa|E|38.61|27.43|Akhisar|Turgutlu
Kahramanmaraş|A|37.58|36.93|Elbistan|Afşin
Mardin|G|37.31|40.74|Midyat|Kızıltepe
Muğla|E|37.22|28.36|Bodrum|Fethiye
Muş|D|38.74|41.49|Bulanık|Malazgirt
Nevşehir|I|38.62|34.71|Ürgüp|Avanos
Niğde|I|37.97|34.68|Bor|Ulukışla
Ordu|K|40.98|37.88|Ünye|Fatsa
Rize|K|41.02|40.52|Çayeli|Ardeşen
Sakarya|M|40.78|30.4|Adapazarı|Hendek
Samsun|K|41.29|36.33|Atakum|Bafra
Siirt|G|37.93|41.94|Kurtalan|Baykan
Sinop|K|42.03|35.15|Boyabat|Gerze
Sivas|I|39.75|37.02|Şarkışla|Divriği
Tekirdağ|M|40.98|27.51|Çorlu|Çerkezköy
Tokat|K|40.31|36.55|Turhal|Niksar
Trabzon|K|41.0|39.72|Akçaabat|Sürmene
Tunceli|D|39.11|39.55|Ovacık|Pertek
Şanlıurfa|G|37.16|38.79|Siverek|Harran
Uşak|E|38.68|29.41|Banaz|Eşme
Van|D|38.5|43.38|Erciş|Edremit
Yozgat|I|39.82|34.81|Sorgun|Akdağmadeni
Zonguldak|K|41.45|31.79|Ereğli|Çaycuma
Aksaray|I|38.37|34.03|Ortaköy|Güzelyurt
Bayburt|K|40.26|40.23|Aydıntepe|Demirözü
Karaman|I|37.18|33.22|Ermenek|Ayrancı
Kırıkkale|I|39.85|33.51|Keskin|Yahşihan
Batman|G|37.88|41.13|Kozluk|Hasankeyf
Şırnak|G|37.52|42.46|Cizre|Silopi
Bartın|K|41.63|32.34|Amasra|Ulus
Ardahan|D|41.11|42.7|Göle|Posof
Iğdır|D|39.92|44.04|Tuzluca|Aralık
Yalova|M|40.65|29.27|Çınarcık|Altınova
Karabük|K|41.2|32.62|Safranbolu|Eskipazar
Kilis|G|36.72|37.12|Musabeyli|Elbeyli
Osmaniye|A|37.07|36.25|Kadirli|Düziçi
Düzce|K|40.84|31.16|Akçakoca|Kaynaşlı`;

export const PROVINCES: Province[] = RAW.split('\n').map((line, i) => {
  const [name, r, lat, lon, a, b] = line.split('|');
  return { code: i + 1, plate: String(i + 1).padStart(2, '0'), name, region: R[r], lat: +lat, lon: +lon, places: [a, b] };
});

export const provinceByCode = (code: number): Province | null => PROVINCES[code - 1] ?? null;
export const upper = (s: string) => s.toLocaleUpperCase('tr-TR');

export type Bearing = 'N' | 'E' | 'S' | 'W';
export type Neighbour = { name: string; km: number };

/** Nearest province in each compass direction (approximate road distance). */
export function neighbours(p: Province): Partial<Record<Bearing, Neighbour>> {
  const out: Partial<Record<Bearing, Neighbour>> = {};
  for (const o of PROVINCES) {
    if (o === p) continue;
    const dy = (o.lat - p.lat) * 111;
    const dx = (o.lon - p.lon) * 111 * Math.cos((p.lat * Math.PI) / 180);
    const b: Bearing = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 'N' : 'S') : dx > 0 ? 'E' : 'W';
    const km = Math.max(10, Math.round((Math.hypot(dx, dy) * 1.25) / 5) * 5);
    if (km < 450 && (!out[b] || km < out[b]!.km)) out[b] = { name: o.name, km };
  }
  return out;
}

/** Draw a weather from the regional tendency (r in [0, 1)). */
export function regionalWeather(t: RegionTheme, r: number): Weather {
  const list = Object.entries(t.weather) as [Weather, number][];
  let x = r * list.reduce((s, [, w]) => s + w, 0);
  for (const [w, v] of list) if ((x -= v) < 0) return w;
  return 'clear';
}

export const plateText = (p: Province) => `${p.plate} SSC ${String(100 + ((p.code * 37) % 900))}`;

export type Locale = { province: Province; theme: RegionTheme; dest: Partial<Record<Bearing, Neighbour>> };

/** Destination shown for a travel heading. */
export function destFor(l: Locale, heading: number): Neighbour | null {
  const x = Math.sin(heading);
  const z = Math.cos(heading);
  const b: Bearing = Math.abs(z) > Math.abs(x) ? (z < 0 ? 'N' : 'S') : x > 0 ? 'E' : 'W';
  return l.dest[b] ?? null;
}

/** Localised copy of a map. Roads named in mission texts keep their names. */
export function localizeMap(map: MapDef, code: number): MapDef {
  const p = provinceByCode(code);
  if (!p) return map;
  const t = REGIONS[p.region];
  const locale: Locale = { province: p, theme: t, dest: neighbours(p) };
  if (map.id !== 'city') return { ...map, locale };
  const [a, b] = p.places;
  // A regional street name must not repeat one of the province's own places (Konya: Selçuklu)
  const [s1, s2, s3, s4] = t.streets.map((s) => (p.places.includes(s) ? 'Çiçek' : s));
  const roads: Record<string, string> = {
    'Cumhuriyet Caddesi': `${a} Caddesi`,
    'Zafer Caddesi': `${b} Caddesi`,
    'Lale Caddesi': `${s1} Caddesi`,
    'Karanfil Caddesi': `${s2} Caddesi`,
    'Ihlamur Caddesi': `${s3} Caddesi`,
    'Barış Caddesi': `${s4} Caddesi`,
    'Kuşak Yolu Batı': `${p.name} Kuşak Yolu Batı`,
    'Kuşak Yolu Doğu': `${p.name} Kuşak Yolu Doğu`,
    'Kuşak Yolu Kuzey': `${p.name} Kuşak Yolu Kuzey`,
    'Kuşak Yolu Güney': `${p.name} Kuşak Yolu Güney`,
  };
  const marks: Record<string, string> = { meydan: `${p.name} Belediye Meydanı`, park: `${p.name} Kent Parkı`, hastane: `${p.name} Devlet Hastanesi`, kampus: `${p.name} Üniversitesi`, sanayi: `${p.name} Sanayi Sitesi`, lojistik: `${p.name} Lojistik Merkezi`, cami: `${p.name} Merkez Camii` };
  const line = (l: LineDef): LineDef => (roads[l.name] ? { ...l, name: roads[l.name] } : l);
  return {
    ...map,
    name: p.name,
    ns: map.ns.map(line),
    ew: map.ew.map(line),
    town: map.town && { ...map.town, name: upper(p.name) },
    landmarks: map.landmarks.map((l) => (marks[l.id] ? { ...l, name: marks[l.id] } : l)),
    locale,
  };
}

/** Text of a building sign in the chosen province. */
export function localizeBoard(text: string, l?: Locale): string {
  if (!l) return text;
  const n = upper(l.province.name);
  if (text === 'ÜNİVERSİTE') return `${n} ÜNİVERSİTESİ`;
  if (text === 'BELEDİYE BAŞKANLIĞI') return `${n} BELEDİYESİ`;
  return ['DEVLET HASTANESİ', 'LOJİSTİK MERKEZİ'].includes(text) ? `${n} ${text}` : text;
}
