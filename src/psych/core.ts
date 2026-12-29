import { clamp, mean, randInt, shuffle, type Rng } from '../core/math';
import { storage } from '../core/storage';

/**
 * Educational practice inspired by the skill areas of driver psychotechnical screening.
 * All tasks and targets here are original practice material — no vendor content, no clinical norms.
 */
export const DISCLAIMER = 'Bu bölüm eğitim amaçlı alıştırmadır. Resmî bir psikoteknik değerlendirme değildir ve psikolojik teşhis yerine geçmez. Hedefler klinik norm değil, alıştırma hedefidir.';

export type TestId = 'sustained' | 'selective' | 'memory' | 'continuity' | 'reasoning' | 'coordination' | 'collision' | 'reactionHand' | 'reactionFoot' | 'peripheral' | 'estimation' | 'attitude' | 'patience';

export type TestDef = { id: TestId; title: string; icon: string; desc: string; how: string; target: string; seconds: number; /** In-sim mission id. */ mission?: string };

export const TESTS: TestDef[] = [
  { id: 'sustained', title: 'Sürekli dikkat', icon: '👁️', desc: 'Uzun süre aynı akışı izleyip seyrek hedefi yakalama', how: 'Rakamlar tek tek akar. Yalnızca 7 gördüğünüzde Boşluk tuşuna basın (veya dokunun).', target: 'Hatalı ve kaçırılan yanıt az, tepki 600 ms altında', seconds: 45 },
  { id: 'selective', title: 'Seçici dikkat', icon: '🎯', desc: 'Çeldiriciler arasından doğru hedefi seçme', how: 'Yalnızca MAVİ ÜÇGEN gördüğünüzde Boşluk tuşuna basın. Diğer renk ve şekilleri yok sayın.', target: 'Yanlış alarm ve kaçırma az', seconds: 40 },
  { id: 'memory', title: 'Görsel algı ve bellek', icon: '🧩', desc: 'Kısa süre gösterilen deseni hatırlama', how: 'Yanan kareleri aklınızda tutun. Söndükten sonra aynı kareleri seçin.', target: 'Karelerin %80\'ini doğru hatırlamak', seconds: 45 },
  { id: 'continuity', title: 'Görsel süreklilik', icon: '〰️', desc: 'Karışık çizgileri gözle takip etme', how: 'İşaretli başlangıçtan çıkan çizgiyi gözünüzle izleyin ve bittiği numarayı seçin (1–5 tuşları).', target: '6 sorudan 5 doğru', seconds: 50 },
  { id: 'reasoning', title: 'Muhakeme', icon: '💡', desc: 'Örüntüyü bulup devamını seçme', how: 'Dizideki kuralı bulun ve sıradaki öğeyi seçin (1–4 tuşları).', target: '8 sorudan 6 doğru', seconds: 60 },
  { id: 'coordination', title: 'Koordinasyon', icon: '🕹️', desc: 'El ve ayak kontrolünü aynı anda sürdürme', how: '← → ile aracı yolun ortasında tutun. Aynı anda sağdaki çubuğu Boşluk tuşunu basılı tutarak yeşil bölgede tutun. Dokunmatikte ekranın sol/sağ yarısı ve çubuk kullanılır.', target: 'Sürenin %70\'inde iki görevi birden başarmak', seconds: 35 },
  { id: 'collision', title: 'Çarpışma tahmini', icon: '💥', desc: 'Kesişen araçların çarpışıp çarpışmayacağını kestirme', how: 'İki aracı izleyin. Durduklarında aynı hızla devam etseler kavşakta çarpışırlar mı? E = Evet, H = Hayır.', target: '8 denemeden 6 doğru', seconds: 50 },
  { id: 'reactionHand', title: 'Tepki hızı (el)', icon: '✋', desc: 'Işık yanınca elle hızlı tepki', how: 'Ekran yeşile dönünce hemen Boşluk tuşuna basın veya dokunun. Erken basmayın.', target: 'Ortalama 350 ms', seconds: 25 },
  { id: 'reactionFoot', title: 'Tepki hızı (ayak / fren)', icon: '🦶', desc: 'Sürüş sırasında ani uyarıya frenle tepki', how: 'Simülatörde üç kez "DUR!" uyarısı çıkar. Uyarıyı görünce hemen frene basın.', target: 'Ortalama 0,9 sn', seconds: 120, mission: 'psy-brake' },
  { id: 'peripheral', title: 'Çevresel görüş', icon: '👀', desc: 'Merkeze bakarken kenardaki uyaranı fark etme', how: 'Gözünüzü ortadaki noktadan ayırmayın. Kenarda bir ışık yanınca o yönün ok tuşuna basın (veya o kenara dokunun).', target: 'Ortalama 600 ms, kaçırma yok', seconds: 35 },
  { id: 'estimation', title: 'Hız ve mesafe tahmini', icon: '📏', desc: 'Gizlenen aracın varış anını ve mesafeyi kestirme', how: 'İlk bölümde araç tünele girer; bayrağa ulaştığı anda Boşluk\'a basın. İkinci bölümde yoldaki aralıkları sayarak mesafeyi tahmin edin.', target: 'Zamanlamada 0,4 sn, mesafede %15 hata', seconds: 55 },
  { id: 'attitude', title: 'Trafik tutumu', icon: '🤝', desc: 'Günlük trafik durumlarında tercih edilen davranış', how: 'Her durumda gerçekte yapacağınız davranışı seçin. Bu bir öz değerlendirme alıştırmasıdır.', target: 'Güvenli ve saygılı tercihlerin çoğunlukta olması', seconds: 60 },
  { id: 'patience', title: 'Sabır ve stres', icon: '🧘', desc: 'Yavaş araç, önüne kırma ve uzun kırmızı ışıkta sakin kalma', how: 'Simülatörde düz ilerleyin ve şeridinizde kalın. Korna, yakın takip, sert manevra ve kırmızıda öne kayma ölçülür.', target: 'Korna yok, mesafe korunur, kırmızıda yerinde beklenir', seconds: 150, mission: 'psy-patience' },
];
export const testById = (id: string) => TESTS.find((t) => t.id === id);
export const QUICK_BATTERY: TestId[] = ['reactionHand', 'selective', 'memory', 'collision', 'peripheral'];

/** Score that reaches the practice target. */
export const TARGET = 70;
export const band = (s: number) => (s >= 85 ? 'Hedefin üzerinde' : s >= TARGET ? 'Hedefte' : s >= 50 ? 'Hedefe yakın' : 'Daha çok alıştırma');

export type TestResult = { id: TestId; score: number; detail: string };
export type PsychSession = { id: string; at: number; owner: string; kind: 'full' | 'quick' | 'single'; results: TestResult[]; done: boolean };

/** Linear map: value at `good` → 100, at `bad` → 0. */
export const scale = (v: number, good: number, bad: number) => Math.round(clamp(((v - bad) / (good - bad)) * 100, 0, 100));
const ms = (v: number) => `${Math.round(v)} ms`;

// ——————————————————————————— scoring ———————————————————————————

export type GoNoGo = { hits: number; misses: number; falseAlarms: number; rejects: number; rts: number[] };

export function scoreGoNoGo(id: TestId, g: GoNoGo): TestResult {
  const hit = g.hits / Math.max(1, g.hits + g.misses);
  const rej = g.rejects / Math.max(1, g.rejects + g.falseAlarms);
  const acc = Math.max(0, hit + rej - 1);
  const rt = g.rts.length ? mean(g.rts) : 0;
  const speed = g.rts.length ? scale(rt, 400, 1000) : 0;
  return { id, score: Math.round(acc * 80 + speed * 0.2), detail: `${g.hits} isabet · ${g.misses} kaçırma · ${g.falseAlarms} yanlış alarm${rt ? ` · ort. ${ms(rt)}` : ''}` };
}

export function scoreAccuracy(id: TestId, correct: number, total: number, extra = ''): TestResult {
  return { id, score: Math.round((correct / Math.max(1, total)) * 100), detail: `${correct}/${total} doğru${extra ? ` · ${extra}` : ''}` };
}

export function scoreReaction(id: TestId, rts: number[], early: number, good: number, bad: number, misses = 0, earlyLabel = 'erken'): TestResult {
  if (!rts.length) return { id, score: 0, detail: 'Ölçülebilir tepki yok' };
  const avg = mean(rts);
  return { id, score: Math.max(0, scale(avg, good, bad) - early * 8 - misses * 10), detail: `ort. ${ms(avg)} · en iyi ${ms(Math.min(...rts))}${early ? ` · ${early} ${earlyLabel}` : ''}${misses ? ` · ${misses} kaçırma` : ''}` };
}

export const scoreFoot = (secs: number[]) => scoreReaction('reactionFoot', secs.map((s) => s * 1000), 0, 600, 1600, Math.max(0, 3 - secs.length));

export type StressStats = { honks: number; tailgate: number; harsh: number; creep: number; ranRed: boolean; collisions: number; overtook: number };

export function scoreStress(s: StressStats): TestResult {
  const pen = Math.min(30, s.honks * 10) + Math.min(30, s.tailgate * 3) + Math.min(24, s.harsh * 8) + Math.min(20, Math.max(0, s.creep - 0.5) * 6) + (s.ranRed ? 40 : 0) + s.collisions * 30 + s.overtook * 15;
  return { id: 'patience', score: Math.round(clamp(100 - pen, 0, 100)), detail: `${s.honks} korna · ${s.tailgate.toFixed(0)} sn yakın takip · ${s.harsh} sert manevra · ${s.creep.toFixed(1)} m öne kayma${s.ranRed ? ' · kırmızı ihlali' : ''}${s.overtook ? ' · şeritten çıkma' : ''}${s.collisions ? ' · çarpışma' : ''}` };
}

export function scoreEstimation(timeErr: number[], distErr: number[]): TestResult {
  const t = mean(timeErr);
  const d = mean(distErr);
  return { id: 'estimation', score: Math.round((scale(t, 0.15, 1.2) + scale(d, 0.05, 0.45)) / 2), detail: `zamanlama hatası ${t.toFixed(2)} sn · mesafe hatası %${(Math.round(d * 100))}` };
}

// ——————————————————————————— generators ———————————————————————————

/** Trial sequence with an exact share of targets and no more than two in a row. */
export function trialSeq(rng: Rng, n: number, share: number): boolean[] {
  const k = Math.round(n * share);
  for (let tries = 0; tries < 200; tries++) {
    const s = shuffle(rng, Array.from({ length: n }, (_, i) => i < k));
    if (!s[0] && !s.some((v, i) => v && s[i - 1] && s[i - 2])) return s;
  }
  return Array.from({ length: n }, (_, i) => i % Math.round(1 / share) === 1);
}

export const memoryPattern = (rng: Rng, cells: number, k: number) => shuffle(rng, Array.from({ length: cells }, (_, i) => i)).slice(0, k);

/** Permutation where no line ends opposite its start. */
export function lineMap(rng: Rng, n: number): number[] {
  for (;;) {
    const m = shuffle(rng, Array.from({ length: n }, (_, i) => i));
    if (m.every((v, i) => v !== i)) return m;
  }
}

export type Puzzle = { seq: string[]; options: string[]; answer: string };

export function makePuzzle(rng: Rng, level: number): Puzzle {
  let items: string[];
  const kind = level % 4;
  if (kind === 0) {
    const a = randInt(rng, 2, 20), d = randInt(rng, 3, 9);
    items = [0, 1, 2, 3, 4].map((i) => String(a + d * i));
  } else if (kind === 1) {
    const arrows = ['↑', '→', '↓', '←'];
    const a = randInt(rng, 0, 3), d = rng() < 0.5 ? 1 : 3;
    const seq = [0, 1, 2, 3].map((i) => arrows[(a + d * i) % 4]);
    return { seq, options: arrows, answer: arrows[(a + d * 4) % 4] };
  } else if (kind === 2) {
    let v = randInt(rng, 1, 9);
    const d = randInt(rng, 1, 3);
    items = [0, 1, 2, 3, 4].map((i) => String((v += i ? d + i : 0)));
  } else {
    const a = randInt(rng, 5, 15), u = randInt(rng, 5, 9), w = randInt(rng, 1, 4);
    items = [a, a + u, a + u - w, a + 2 * u - w, a + 2 * u - 2 * w].map(String);
  }
  const ans = +items[4];
  const opts = new Set([ans]);
  for (const o of shuffle(rng, [-3, -2, -1, 1, 2, 3, 4])) if (opts.size < 4 && ans + o >= 0) opts.add(ans + o);
  return { seq: items.slice(0, 4), options: shuffle(rng, [...opts].map(String)), answer: items[4] };
}

/** Two vehicles approaching a crossing. Distances in px, speeds in px/s. */
export type Crossing = { dA: number; vA: number; dB: number; vB: number; collide: boolean };
export const COLLIDE_WINDOW = 0.35;
export function makeCrossing(rng: Rng, collide: boolean): Crossing {
  const tA = 3.4 + rng() * 0.5;
  const vA = 90 + rng() * 40;
  const vB = 55 + rng() * 15;
  const off = collide ? (rng() - 0.5) * 0.2 : (rng() < 0.5 ? -1 : 1) * (0.8 + rng() * 0.3);
  return { dA: tA * vA, vA, dB: (tA + off) * vB, vB, collide: willCollide(tA * vA, vA, (tA + off) * vB, vB) };
}
export const willCollide = (dA: number, vA: number, dB: number, vB: number) => Math.abs(dA / vA - dB / vB) < COLLIDE_WINDOW;

/** Original everyday situations; option scores 2 = safe and considerate, 0 = risky. */
export const ATTITUDE: { q: string; a: [string, number][] }[] = [
  { q: 'Önünüzdeki araç yeşil ışıkta birkaç saniye geç kalkıyor.', a: [['Biraz bekler, gerekirse hafifçe uyarırım.', 2], ['Uzun uzun korna çalarım.', 0], ['Hemen yanından geçip önüne kırarım.', 0], ['Birkaç kez kısa korna çalarım.', 1]] },
  { q: 'Önemli bir randevuya 10 dakika geç kaldınız.', a: [['Uygun bir yerde durup haber verir, normal hızda giderim.', 2], ['Sınırı biraz aşarım.', 1], ['Sarı ışıklardan geçerek zaman kazanırım.', 0], ['Giderken mesaj yazarım.', 0]] },
  { q: 'Yoğun trafikte yan şeritten biri önünüze geçmek için sinyal veriyor.', a: [['Yavaşlayıp yer açarım.', 2], ['Hızımı korurum, kendisi yer bulsun.', 1], ['Aralığı kapatırım.', 0], ['Korna çalarım.', 0]] },
  { q: 'Uzun bir yolculukta gözleriniz ağırlaşıyor.', a: [['İlk uygun yerde durup dinlenirim.', 2], ['Camı açıp müziği yükseltirim.', 1], ['Az kaldı diyerek devam ederim.', 0], ['Daha hızlı gidip yolu kısaltırım.', 0]] },
  { q: 'Arkadan gelen araç selektör yaparak sizi sıkıştırıyor.', a: [['Uygun yerde sağa geçip yol veririm.', 2], ['Hızımı değiştirmeden devam ederim.', 1], ['Ders olsun diye ani fren yaparım.', 0], ['Ben de hızlanıp yarışırım.', 0]] },
  { q: 'Yağmurlu havada otoyolda ilerliyorsunuz.', a: [['Hızımı düşürür, takip mesafesini artırırım.', 2], ['Yalnızca biraz yavaşlarım.', 1], ['Herkes gibi aynı hızda giderim.', 0], ['Öndeki aracın izinden yakın takip ederim.', 0]] },
  { q: 'Yaya geçidine yaklaşan yaşlı birini gördünüz.', a: [['Önceden yavaşlar, durup beklerim.', 2], ['Yola adım atarsa dururum.', 1], ['O gelmeden hızlanıp geçerim.', 0], ['Korna çalıp beklemesini isterim.', 0]] },
  { q: 'Bir sürücü hatalı manevrayla sizi korkuttu.', a: [['Derin nefes alır, mesafeyi açıp yoluma devam ederim.', 2], ['Kendi kendime söylenirim.', 1], ['Yanına gidip bağırırım.', 0], ['Peşine takılıp hesap sorarım.', 0]] },
];

// ——————————————————————————— history ———————————————————————————

const KEY = 'ssc-psych-v1';

export function loadHistory(owner?: string): PsychSession[] {
  const all = storage.get<PsychSession[]>(KEY, []);
  const list = Array.isArray(all) ? all.filter((s) => s && Array.isArray(s.results)) : [];
  return owner === undefined ? list : list.filter((s) => s.owner === owner);
}

export function saveSession(s: PsychSession) {
  storage.set(KEY, [s, ...loadHistory().filter((o) => o.id !== s.id)].slice(0, 60));
}

export function clearHistory(owner: string) {
  storage.set(KEY, loadHistory().filter((s) => s.owner !== owner));
}

export const newSession = (owner: string, kind: PsychSession['kind']): PsychSession => ({ id: Math.random().toString(36).slice(2, 10), at: Date.now(), owner, kind, results: [], done: false });

export const overall = (r: TestResult[]) => (r.length ? Math.round(mean(r.map((x) => x.score))) : 0);

/** Latest result per test (history is newest first). */
export function latest(history: PsychSession[]): Map<TestId, TestResult> {
  const m = new Map<TestId, TestResult>();
  for (const s of history) for (const r of s.results) if (!m.has(r.id)) m.set(r.id, r);
  return m;
}

export function toCsv(history: PsychSession[]): string {
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = ['oturum,tarih,tur,test,test_adi,puan,alistirma_hedefi,durum,ayrinti'];
  for (const s of history) for (const r of s.results) rows.push([s.id, new Date(s.at).toISOString(), s.kind, r.id, testById(r.id)?.title ?? r.id, r.score, TARGET, band(r.score), r.detail].map(q).join(','));
  return rows.join('\n');
}

export const toJson = (history: PsychSession[]) => JSON.stringify({ uyari: DISCLAIMER, alistirmaHedefi: TARGET, oturumlar: history }, null, 2);
