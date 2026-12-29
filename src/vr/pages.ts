import { settings, PRESET_KEYS, type Settings } from '../core/settings';
import { storage } from '../core/storage';
import { formatTime } from '../core/math';
import { experiment } from '../coach/experiment';
import { activeProfile, loadProfiles, selectProfile } from '../coach/profiles';
import { COMPONENTS, COMPONENT_META, type Component } from '../coach/types';
import { letterGrade } from '../coach/metrics';
import { MISSIONS, missionById } from '../missions/catalog';
import type { MissionDef } from '../missions/mission';
import { MAPS } from '../world/mapDefs';
import { PROVINCES, REGIONS, provinceByCode, regionalWeather, type Province, type RegionId } from '../world/provinces';
import { TIME_LABEL, WEATHER_LABEL, type TimeOfDay, type Weather } from '../world/environment';
import type { ReportData, Session, SessionConfig } from '../game/session';
import type { ReportActions } from '../ui/report';
import type { Action } from '../input/input';
import { iconNameFor } from '../ui/icons';
import { C, box, para, text, tone } from './canvas';
import { controlsTable } from './controls';
import { cleanText } from './feedback';
import type { Page, VrMenu, Widget } from './menu';
import { VR_PERF_LABEL, type VrPerf, type VrSettings } from './settings';
import { gamepadTable } from './device';

export interface PageHost {
  menu: VrMenu;
  vr: VrSettings;
  session(): Session | null;
  start(cfg: SessionConfig): void;
  resume(): void;
  finish(): void;
  restart(): void;
  quit(): void;
  board(id: string): void;
  act(a: Action): void;
  recenter(): void;
  exit(): void;
  changed(): void;
  bigMap(c: HTMLCanvasElement): ((x: number, y: number) => boolean) | null;
  clearTarget(): void;
  /** No XR controllers: a standard gamepad or gaze is used. */
  fallback?(): boolean;
}

const LAST_CFG = 'ssc-last-config';
const CAT: Record<string, string> = { calibration: 'Kalibrasyon', skill: 'Beceri', city: 'Şehir' };
const X = 56;
const FULL = 1168;
const HALF = 574;

const GRID_ICON: Record<string, string | undefined> = {
  free: 'car', missions: 'target', calib: 'compass', karne: 'clipboard-list', settings: 'settings', help: 'gamepad-2',
  recenter: 'eye', exit: 'x', resume: 'play', finish: 'flag', map: 'map', board: 'target', vehicle: 'wrench',
  restart: 'rotate-ccw', quit: 'house', none: 'globe',
};

const onOff = (v: boolean) => (v ? 'Açık' : 'Kapalı');
function cycle<T>(list: readonly T[], cur: T, d: number): T {
  const i = Math.max(0, list.indexOf(cur));
  return list[(i + (d || 1) + list.length) % list.length];
}
const nearest = (list: number[], v: number) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const step = (v: number, d: number, s: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v + (d || 1) * s)) * 100) / 100;
const signed = (v: number) => (v > 0 ? '+' : '') + v.toFixed(1);

function setGame(patch: Partial<Settings>) {
  const custom = (Object.keys(patch) as (keyof Settings)[]).some((k) => PRESET_KEYS.includes(k));
  settings.update(custom ? { ...patch, controlPreset: 'custom' } : patch);
}

function bars(g: CanvasRenderingContext2D, c: Record<Component, number>, x: number, y: number, w: number) {
  COMPONENTS.forEach((k, i) => {
    const yy = y + i * 62;
    const v = Math.round(c[k] ?? 0);
    text(g, COMPONENT_META[k].title, x, yy, 26, C.text);
    text(g, String(v), x + w, yy, 26, tone(v), 650, 'right');
    box(g, x, yy + 20, w, 10, C.line, 5);
    box(g, x, yy + 20, Math.max(10, (w * v) / 100), 10, tone(v), 5);
  });
}

export class VrPages {
  private cat = 'calibration';
  private pageNo = 0;
  private tab = 'vr';
  private reportTab = 'summary';
  private cfg: SessionConfig | null = null;
  private region: RegionId = 'marmara';
  constructor(private h: PageHost) {}

  private go(fn: () => Page) {
    this.h.menu.show(fn);
  }

  private backBtn(fn: () => void): Widget {
    return { id: 'back', x: 1024, y: 40, w: 200, h: 60, label: 'Geri', kind: 'tab', press: fn };
  }

  private lastCfg(): SessionConfig {
    return storage.get<SessionConfig>(LAST_CFG, { mapId: 'city', mode: 'free', time: 'noon', weather: 'clear', traffic: 1, peds: 1 });
  }

  private startMission(id: string) {
    const m = missionById(id);
    if (!m) return;
    const base = this.lastCfg();
    this.h.start({ mapId: m.map, mode: 'mission', missionId: id, time: m.conditions?.time ?? 'noon', weather: m.conditions?.weather ?? 'clear', traffic: m.conditions?.traffic ?? base.traffic, peds: m.conditions?.peds ?? 1 });
  }

  private grid(items: Omit<Widget, 'x' | 'y' | 'w' | 'h'>[], top = 180, h = 110): Widget[] {
    return items.map((it, i) => ({ icon: GRID_ICON[it.id], ...it, x: X + (i % 2) * (HALF + 20), y: top + Math.floor(i / 2) * (h + 18), w: HALF, h }));
  }

  private rows(items: Omit<Widget, 'x' | 'y' | 'w' | 'h'>[], top = 170, h = 70): Widget[] {
    return items.map((it, i) => ({ ...it, x: X, y: top + i * (h + 10), w: FULL, h }));
  }

  private tabs(list: [string, string][], cur: string, pick: (k: string) => void, y = 160): Widget[] {
    const w = (FULL - (list.length - 1) * 12) / list.length;
    return list.map(([k, label], i) => ({ id: 'tab-' + k, x: X + i * (w + 12), y, w, h: 60, label, kind: 'tab', active: k === cur, press: () => pick(k) }));
  }

  // ——————————————— main ———————————————

  main() {
    this.go(() => {
      const p = activeProfile();
      const hidden = experiment.feedbackHidden;
      const items: Omit<Widget, 'x' | 'y' | 'w' | 'h'>[] = [
        { id: 'free', label: 'Serbest sürüş', sub: 'Harita, saat ve hava seçip yola çık', kind: 'primary', press: () => this.free() },
        { id: 'missions', label: 'Görevler', sub: 'Kalibrasyon, beceri ve şehir görevleri', press: () => this.missions() },
        { id: 'calib', label: p?.baseline.ready && !hidden ? 'Kalibrasyonu yenile' : 'Kalibrasyon programı', sub: 'Önerilen ilk adım, yaklaşık 7 dakika', press: () => this.startMission('calibration') },
      ];
      if (!hidden) items.push({ id: 'karne', label: 'Sürücü karnesi', sub: p ? `${p.karne.sessions} oturum, ${p.badges.length} rozet` : 'Profil gerektirir', press: () => this.karne() });
      items.push(
        { id: 'settings', label: 'Ayarlar', sub: 'Konfor, kontrol ve ses', press: () => this.settings(() => this.main()) },
        { id: 'help', label: 'Kontroller', sub: 'Kumanda tuşları', press: () => this.help(() => this.main()) },
        { id: 'recenter', label: 'Görüşü ortala', sub: 'Karşıya bakarken seç', press: () => this.h.recenter() },
        { id: 'exit', label: "VR'dan çık", sub: 'Tarayıcıya dön', kind: 'ghost', press: () => this.h.exit() }
      );
      const subtitle = experiment.active ? `Deney modu, katılımcı ${experiment.get().participant}` : p ? `${cleanText(p.name)}, karne ${p.karne.overall} (${letterGrade(p.karne.overall)})` : 'Misafir sürücü';
      const widgets = this.grid(items, 190, 120);
      const profiles = loadProfiles();
      if (!experiment.active && profiles.length) {
        widgets.push({ id: 'profile', x: 824, y: 40, w: 400, h: 60, kind: 'tab', label: 'Profil değiştir', press: () => selectProfile(cycle<(string | null)>([null, ...profiles.map((q) => q.id)], p?.id ?? null, 1)) });
      }
      return { id: 'main', title: 'Sürüş Koçu', subtitle, widgets };
    });
  }

  loading(msg: string) {
    this.go(() => ({ id: 'loading', title: msg, subtitle: 'Lütfen bekle.', widgets: [] }));
  }

  free() {
    this.cfg = { ...this.lastCfg(), mode: 'free' };
    const back = () => this.main();
    const dens = [0, 0.5, 1, 1.5, 2];
    const densL = (v: number) => ['Yok', 'Az', 'Normal', 'Yoğun', 'Çok yoğun'][dens.indexOf(nearest(dens, v))];
    this.go(() => {
      const c = this.cfg!;
      const s = settings.get();
      const cars = { hatch: 'Hatchback', sedan: 'Sedan', suv: 'SUV' } as const;
      const prov = experiment.active ? null : provinceByCode(s.province);
      const provRow = experiment.active ? [] : [{ id: 'prov', label: 'İl: ' + (prov ? prov.plate + ' ' + prov.name : 'Genel şehir'), press: () => this.provinces() }];
      return {
        id: 'free',
        title: 'Serbest sürüş',
        subtitle: cleanText(MAPS[c.mapId].subtitle),
        back,
        widgets: [
          ...this.rows([
            { id: 'map', label: 'Harita', value: cleanText(MAPS[c.mapId].name), press: (d) => (c.mapId = cycle(['city', 'training'] as const, c.mapId, d)) },
            { id: 'time', label: 'Saat', value: cleanText(TIME_LABEL[c.time]), press: (d) => (c.time = cycle(Object.keys(TIME_LABEL) as TimeOfDay[], c.time, d)) },
            { id: 'weather', label: 'Hava', value: cleanText(WEATHER_LABEL[c.weather]), press: (d) => (c.weather = cycle(Object.keys(WEATHER_LABEL) as Weather[], c.weather, d)) },
            { id: 'traffic', label: 'Trafik yoğunluğu', value: densL(c.traffic), press: (d) => (c.traffic = cycle(dens, nearest(dens, c.traffic), d)) },
            { id: 'peds', label: 'Yaya yoğunluğu', value: densL(c.peds), press: (d) => (c.peds = cycle(dens, nearest(dens, c.peds), d)) },
            { id: 'car', label: 'Araç', value: cars[s.playerCar], press: (d) => settings.update({ playerCar: cycle(['hatch', 'sedan', 'suv'] as const, s.playerCar, d) }) },
            ...provRow,
          ], 166, 70),
          { id: 'start', x: X, y: 740, w: FULL, h: 84, label: 'Sürüşe başla', kind: 'primary', press: () => { storage.set(LAST_CFG, c); this.h.start({ ...c }); } },
          this.backBtn(back),
        ],
      };
    });
  }

  private pickProvince(p: Province | null) {
    settings.update({ province: p?.code ?? 0 });
    if (p && this.cfg) this.cfg.weather = regionalWeather(REGIONS[p.region], Math.random());
    if (this.cfg) storage.set(LAST_CFG, this.cfg);
    this.free();
  }

  private provinces() {
    const back = () => this.free();
    this.go(() => ({
      id: 'regions',
      title: 'İl seçimi',
      subtitle: 'Önce bir bölge seç',
      back,
      widgets: [
        ...this.grid([
          ...(Object.keys(REGIONS) as RegionId[]).map((k) => ({ id: 'r-' + k, label: REGIONS[k].name, press: () => { this.region = k; this.provinceList(); } })),
          { id: 'none', label: 'Genel şehir', kind: 'ghost' as const, press: () => this.pickProvince(null) },
        ], 180, 110),
        this.backBtn(back),
      ],
    }));
  }

  private provinceList() {
    const back = () => this.provinces();
    this.go(() => {
      const cur = settings.get().province;
      const list = PROVINCES.filter((p) => p.region === this.region).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      return {
        id: 'provinces',
        title: REGIONS[this.region].name,
        back,
        widgets: [...list.map((p, i): Widget => ({ id: 'p' + p.code, x: X + (i % 4) * 295, y: 150 + Math.floor(i / 4) * 110, w: 283, h: 96, kind: 'tab', active: p.code === cur, label: p.plate + ' ' + p.name, press: () => this.pickProvince(p) })), this.backBtn(back)],
      };
    });
  }

  private missionList(list: MissionDef[], top: number, pick: (m: MissionDef) => void): Widget[] {
    const per = 6;
    const pages = Math.max(1, Math.ceil(list.length / per));
    this.pageNo = Math.min(this.pageNo, pages - 1);
    const p = experiment.feedbackHidden ? null : activeProfile();
    const out = this.grid(
      list.slice(this.pageNo * per, this.pageNo * per + per).map((m) => {
        const best = p?.missionBest[m.id];
        return { id: 'm-' + m.id, icon: iconNameFor(m.icon), label: cleanText(m.title), sub: `${m.minutes} dk, zorluk ${m.difficulty}/3${best ? `, en iyi ${best.score}` : ', ' + cleanText(m.subtitle)}`, press: () => pick(m) };
      }),
      top,
      120
    );
    if (pages > 1) {
      out.push({ id: 'prev', x: X, y: 760, w: 300, h: 64, kind: 'tab', label: 'Önceki', press: () => (this.pageNo = (this.pageNo + pages - 1) % pages) });
      out.push({ id: 'next', x: X + FULL - 300, y: 760, w: 300, h: 64, kind: 'tab', label: `Sonraki (${this.pageNo + 1}/${pages})`, press: () => (this.pageNo = (this.pageNo + 1) % pages) });
    }
    return out;
  }

  missions() {
    const back = () => this.main();
    this.go(() => {
      const cats = [...new Set(MISSIONS.map((m) => m.category as string))];
      if (!cats.includes(this.cat)) this.cat = cats[0];
      const list = this.missionList(MISSIONS.filter((m) => m.category === this.cat), 250, (m) => this.detail(m));
      return {
        id: 'missions',
        title: 'Görevler',
        subtitle: 'Ayrıntılarını görmek için bir görev seç',
        back,
        focus: list[0]?.id,
        widgets: [...this.tabs(cats.map((k) => [k, CAT[k] ?? k]), this.cat, (k) => { this.cat = k; this.pageNo = 0; }), ...list, this.backBtn(back)],
      };
    });
  }

  private detail(m: MissionDef) {
    const back = () => this.missions();
    this.go(() => ({
      id: 'detail',
      title: cleanText(m.title),
      subtitle: cleanText(m.subtitle),
      back,
      draw: (g) => {
        let y = 190 + para(g, cleanText(m.description), X, 190, 32, FULL, C.text, 7);
        y += 30;
        const cond = [m.conditions?.time ? TIME_LABEL[m.conditions.time] : '', m.conditions?.weather ? WEATHER_LABEL[m.conditions.weather] : ''].filter(Boolean).join(', ');
        text(g, cleanText(`${MAPS[m.map].name}, yaklaşık ${m.minutes} dk, zorluk ${m.difficulty}/3${cond ? ', ' + cond : ''}`), X, y, 27, C.dim, 500, 'left', FULL);
        para(g, 'Beceriler: ' + cleanText(m.skills.join(', ')), X, y + 36, 27, FULL, C.dim, 3);
      },
      widgets: [{ id: 'start', x: X, y: 740, w: FULL, h: 84, label: 'Göreve başla', kind: 'primary', press: () => this.startMission(m.id) }, this.backBtn(back)],
    }));
  }

  karne() {
    if (experiment.feedbackHidden) return this.main();
    const back = () => this.main();
    this.go(() => {
      const p = activeProfile();
      return {
        id: 'karne',
        title: 'Sürücü karnesi',
        subtitle: p ? `${cleanText(p.name)}, ${p.karne.sessions} oturum, ${p.totals.km.toFixed(1)} km` : 'Profil yok',
        back,
        draw: (g) => {
          if (!p) {
            para(g, 'Karne için bir profil gerekir. Profili VR dışında, tarayıcıdaki ana menüden oluşturabilirsin.', X, 200, 32, FULL, C.text);
            return;
          }
          text(g, String(p.karne.overall), X, 240, 110, tone(p.karne.overall), 700);
          text(g, 'Not ' + letterGrade(p.karne.overall), X + 220, 260, 36, C.dim, 600);
          bars(g, p.karne.components, X, 360, HALF);
          text(g, 'Son oturumlar', 680, 200, 30, C.text, 650);
          p.sessions.slice(0, 8).forEach((s, i) => {
            text(g, cleanText(s.missionTitle ?? 'Serbest sürüş'), 680, 260 + i * 60, 26, C.dim, 500, 'left', 440);
            text(g, String(s.overall), X + FULL, 260 + i * 60, 28, tone(s.overall), 650, 'right');
          });
        },
        widgets: [this.backBtn(back)],
      };
    });
  }

  // ——————————————— settings & help ———————————————

  settings(back: () => void) {
    this.go(() => {
      const v = this.h.vr;
      const s = settings.get();
      const set = (patch: Partial<VrSettings>) => {
        Object.assign(v, patch);
        this.h.changed();
      };
      type Row = Omit<Widget, 'x' | 'y' | 'w' | 'h'>;
      let rows: Row[];
      if (this.tab === 'vr') {
        const sens = [0.85, 1, 1.2];
        rows = [
          { id: 'steer', label: 'Direksiyon kontrolü', value: v.steerMode === 'grab' ? 'Direksiyonu tut' : 'Sol çubuk', press: () => set({ steerMode: v.steerMode === 'grab' ? 'stick' : 'grab' }) },
          { id: 'lock', label: 'Tutulan direksiyon açısı', value: `${v.wheelLockDeg * 2} derece`, press: (d) => set({ wheelLockDeg: cycle([90, 150, 270], nearest([90, 150, 270], v.wheelLockDeg), d) }) },
          { id: 'vig', label: 'Konfor karartması', value: ['Kapalı', 'Hafif', 'Güçlü'][v.vignette], press: (d) => set({ vignette: cycle([0, 1, 2] as const, v.vignette, d) }) },
          { id: 'horizon', label: 'Ufuk kilidi', value: onOff(v.horizonLock), press: () => set({ horizonLock: !v.horizonLock }) },
          { id: 'haptics', label: 'Titreşim', value: onOff(v.haptics), press: () => set({ haptics: !v.haptics }) },
          { id: 'sens', label: 'Baş kontrolü hassasiyeti', value: ['Düşük', 'Normal', 'Yüksek'][sens.indexOf(nearest(sens, v.headSensitivity))], press: (d) => set({ headSensitivity: cycle(sens, nearest(sens, v.headSensitivity), d) }) },
          { id: 'perf', label: 'Performans profili', value: VR_PERF_LABEL[v.perf], press: (d) => set({ perf: cycle<VrPerf>(['phone', 'quest', 'balanced'], v.perf, d) }) },
        ];
      } else if (this.tab === 'drive') {
        const tr = { auto: 'Otomatik', selector: 'Vites seçici', manual: 'Manuel' } as const;
        rows = [
          { id: 'tr', label: 'Şanzıman', value: tr[s.transmission], press: (d) => setGame({ transmission: cycle(['auto', 'selector', 'manual'] as const, s.transmission, d) }) },
          { id: 'clutch', label: 'Debriyaj yardımı', value: onOff(s.clutchAssist), press: () => setGame({ clutchAssist: !s.clutchAssist }) },
          { id: 'abs', label: 'ABS', value: onOff(s.abs), press: () => setGame({ abs: !s.abs }) },
          { id: 'sig', label: 'Otomatik sinyal kapatma', value: onOff(s.autoSignalCancel), press: () => setGame({ autoSignalCancel: !s.autoSignalCancel }) },
          { id: 'lights', label: 'Otomatik far', value: onOff(s.autoLights), press: () => setGame({ autoLights: !s.autoLights }) },
          { id: 'sh', label: 'Koltuk yüksekliği', value: signed(s.seatHeight), press: (d) => settings.update({ seatHeight: step(s.seatHeight, d, 0.2, -1, 1) }) },
          { id: 'sf', label: 'Koltuk ileri / geri', value: signed(s.seatForward), press: (d) => settings.update({ seatForward: step(s.seatForward, d, 0.2, -1, 1) }) },
        ];
      } else if (this.tab === 'assist' && !experiment.active) {
        rows = [
          { id: 'fcw', label: 'Ön çarpışma uyarısı', value: onOff(s.collisionWarning), press: () => settings.update({ collisionWarning: !s.collisionWarning }) },
          { id: 'aeb', label: 'Otomatik acil fren', value: onOff(s.autoBrake), press: () => settings.update({ autoBrake: !s.autoBrake }) },
          { id: 'ghost', label: 'Hayalet araç', value: onOff(s.ghostCar), press: () => settings.update({ ghostCar: !s.ghostCar }) },
          { id: 'gsrc', label: 'Hayalet kaynağı', value: s.ghostSource === 'best' ? 'En iyi sürüş' : 'Önceki sürüş', press: () => settings.update({ ghostSource: s.ghostSource === 'best' ? 'last' : 'best' }) },
        ];
      } else {
        const vol = [0, 0.25, 0.5, 0.7, 1];
        rows = [
          { id: 'vol', label: 'Genel ses', value: `%${(s.masterVolume * 100).toFixed(0)}`, press: (d) => settings.update({ masterVolume: cycle(vol, nearest(vol, s.masterVolume), d) }) },
          { id: 'nav', label: 'Sesli navigasyon', value: onOff(s.voiceNav), press: () => settings.update({ voiceNav: !s.voiceNav }) },
          { id: 'guide', label: 'Yol rehber çizgisi', value: onOff(s.routeGuideLine), press: () => settings.update({ routeGuideLine: !s.routeGuideLine }) },
          { id: 'hud', label: 'Kokpit göstergesi', value: onOff(v.hud), press: () => set({ hud: !v.hud }) },
        ];
        if (this.h.fallback?.()) rows.push({ id: 'gaze', label: 'Bakarak seçme', value: onOff(v.gaze), press: () => set({ gaze: !v.gaze }) });
        if (!experiment.active) {
          rows.push(
            { id: 'hints', label: 'Canlı koçluk uyarıları', value: onOff(s.liveCoachHints), press: () => settings.update({ liveCoachHints: !s.liveCoachHints }) },
            { id: 'voice', label: 'Sesli koçluk', value: onOff(s.voiceCoach), press: () => settings.update({ voiceCoach: !s.voiceCoach }) },
            { id: 'surprise', label: 'Sürpriz olaylar', value: onOff(s.surpriseEvents), press: () => settings.update({ surpriseEvents: !s.surpriseEvents }) }
          );
        }
      }
      return {
        id: 'settings',
        title: 'Ayarlar',
        subtitle: this.tab === 'vr' ? 'Performans profilindeki çözünürlük değişimi VR yeniden açılınca uygulanır' : ' ',
        back,
        focus: rows[0].id,
        widgets: [...this.tabs([['vr', 'VR ve konfor'], ['drive', 'Sürüş'], ['other', 'Ses ve gösterge'], ...(experiment.active ? [] : [['assist', 'Asistanlar'] as [string, string]])], this.tab, (k) => (this.tab = k)), ...this.rows(rows, rows.length > 7 ? 236 : 244, rows.length > 7 ? 64 : 72), this.backBtn(back)],
      };
    });
  }

  help(back: () => void) {
    this.go(() => {
      const manual = settings.get().transmission === 'manual';
      const rows = this.h.fallback?.() ? gamepadTable(manual) : controlsTable(this.h.vr.steerMode, manual);
      return {
        id: 'help',
        title: 'Kontroller',
        subtitle: 'Harita, görev panosu ve aracı yola alma duraklatma menüsündedir',
        back,
        draw: (g) => {
          const lh = Math.min(50, 660 / rows.length);
          rows.forEach(([a, b], i) => {
            const y = 180 + i * lh;
            if (i % 2 === 0) box(g, X, y - lh / 2, FULL, lh, C.panel, 8);
            text(g, a, X + 24, y, 26, C.text, 600);
            text(g, b, 520, y, 26, C.accent, 500, 'left', 680);
          });
        },
        widgets: [this.backBtn(back)],
      };
    });
  }

  // ——————————————— in drive ———————————————

  pause() {
    const again = () => this.pause();
    this.go(() => {
      const s = this.h.session();
      return {
        id: 'pause',
        title: 'Duraklatıldı',
        subtitle: s ? cleanText(s.runner ? s.runner.def.title : s.bundle.map.name) : '',
        back: () => this.h.resume(),
        widgets: this.grid(
          [
            { id: 'resume', label: 'Devam et', kind: 'primary', press: () => this.h.resume() },
            { id: 'finish', label: s?.quiet ? 'Oturumu bitir' : 'Bitir ve raporu gör', press: () => this.h.finish() },
            { id: 'map', label: 'Harita', press: () => this.map() },
            { id: 'board', label: 'Görev panosu', press: () => this.board() },
            { id: 'vehicle', label: 'Araç işlemleri', press: () => this.vehicle() },
            { id: 'recenter', label: 'Görüşü ortala', press: () => this.h.recenter() },
            { id: 'settings', label: 'Ayarlar', press: () => this.settings(again) },
            { id: 'help', label: 'Kontroller', press: () => this.help(again) },
            { id: 'restart', label: 'Yeniden başlat', press: () => this.h.restart() },
            { id: 'quit', label: 'Ana menü', kind: 'ghost', press: () => this.h.quit() },
          ],
          170,
          112
        ),
      };
    });
  }

  private vehicle() {
    const back = () => this.pause();
    const tr = settings.get().transmission;
    const items: [Action, string][] = [['reset', 'Aracı en yakın şeride al'], ['cruise', 'Hız sabitleyici'], ['wipers', 'Silecek'], ['hazard', 'Dörtlü']];
    if (tr !== 'auto') items.push(['gearN', 'Boş vites (N)']);
    if (tr === 'selector') items.push(['gearP', 'Park (P)']);
    this.go(() => ({ id: 'vehicle', title: 'Araç işlemleri', back, widgets: [...this.grid(items.map(([a, label]) => ({ id: a, label, press: () => this.h.act(a) }))), this.backBtn(back)] }));
  }

  board() {
    const back = () => this.pause();
    this.pageNo = 0;
    this.go(() => {
      const s = this.h.session();
      const list = MISSIONS.filter((m) => m.board && m.map === s?.bundle.map.id);
      return {
        id: 'board',
        title: 'Görev panosu',
        subtitle: s?.runner ? 'Yeni görev seçersen mevcut görev raporsuz sonlanır' : 'Görev bulunduğun yerden başlar',
        back,
        draw: (g) => {
          if (!list.length) para(g, 'Bu haritada panodan başlatılabilen görev yok.', X, 200, 30, FULL);
        },
        widgets: [...this.missionList(list, 180, (m) => this.h.board(m.id)), this.backBtn(back)],
      };
    });
  }

  map() {
    const cv = document.createElement('canvas');
    cv.width = 900;
    cv.height = 680;
    let pick = this.h.bigMap(cv);
    const back = () => this.pause();
    this.go(() => ({
      id: 'map',
      title: 'Harita',
      back,
      focus: 'back',
      draw: (g) => {
        g.drawImage(cv, X, 150);
        para(g, 'Hedef koymak için haritayı gösterip tetiğe bas.', 980, 170, 25, 244, C.dim, 5);
      },
      widgets: [
        {
          id: 'area', x: X, y: 150, w: 900, h: 680, label: '', kind: 'area',
          press: (_d, at) => {
            if (!at || !pick) return;
            if (pick(at.x, at.y)) pick = this.h.bigMap(cv);
            else this.h.resume();
          },
        },
        { id: 'clear', x: 980, y: 400, w: 244, h: 70, kind: 'tab', label: 'Hedefi kaldır', press: () => { this.h.clearTarget(); pick = this.h.bigMap(cv); } },
        this.backBtn(back),
      ],
    }));
  }

  // ——————————————— report ———————————————

  report(d: ReportData, a: ReportActions, quiet: boolean) {
    this.reportTab = 'summary';
    const r = d.result;
    const m = d.mission;
    const acts: [string, string, () => void][] = [];
    if (a.onContinue) acts.push(['cont', 'Sürüşe devam et', a.onContinue]);
    if (a.onRetry) acts.push(['retry', m ? 'Görevi tekrarla' : 'Yeniden başlat', a.onRetry]);
    acts.push(['menu', 'Ana menü', a.onMenu]);
    const bw = (FULL - (acts.length - 1) * 16) / acts.length;
    const buttons: Widget[] = acts.map(([id, label, fn], i) => ({ id, label, x: X + i * (bw + 16), y: 756, w: bw, h: 76, kind: i === 0 ? 'primary' : undefined, press: fn }));

    if (quiet) {
      this.go(() => ({
        id: 'done',
        title: 'Oturum tamamlandı',
        subtitle: `Katılımcı ${d.meta.participant}, ${m ? cleanText(m.def.title) : 'Serbest sürüş'}, ${Math.round(r.durationSec / 60)} dk`,
        draw: (g) => para(g, 'Teşekkürler! Lütfen araştırmacının yönergesini bekleyin.', X, 260, 36, FULL, C.text),
        widgets: buttons,
      }));
      return;
    }

    this.go(() => {
      const tabs: [string, string][] = [['summary', 'Özet'], ['events', 'Olaylar']];
      if (m) tabs.push(['mission', 'Görev']);
      const title = m ? (m.success ? 'Görev tamamlandı' : 'Görev başarısız') : 'Sürüş raporu';
      return {
        id: 'report',
        title,
        subtitle: cleanText(`${m ? m.def.title : d.mapName}, ${d.conditions}`),
        draw: (g) => {
          if (this.reportTab === 'summary') {
            text(g, String(r.overall), X, 320, 110, tone(r.overall), 700);
            text(g, `Not ${r.grade}`, X + 230, 300, 36, C.text, 650);
            text(g, `Risk: ${r.risk}`, X + 230, 346, 27, C.dim);
            bars(g, r.components, X, 420, HALF);
            const rx = 680;
            const rw = 544;
            text(g, `${formatTime(r.durationSec)}   ${r.distanceKm.toFixed(1)} km   ort. ${Math.round(r.avgKmh)} km/sa`, rx, 270, 26, C.dim, 500, 'left', rw);
            let y = 320;
            text(g, 'Güçlü yönler', rx, y, 28, C.good, 650);
            y += 26;
            for (const t of (r.strengths.length ? r.strengths : ['Henüz öne çıkan bir yön yok.']).slice(0, 2)) y += para(g, cleanText(t), rx, y, 24, rw, C.text, 2) + 6;
            y += 26;
            text(g, 'Geliştirilecekler', rx, y, 28, C.warn, 650);
            y += 26;
            for (const t of (r.tips.length ? r.tips : ['Bu sürüş için öneri yok.']).slice(0, 2)) y += para(g, cleanText(t), rx, y, 24, rw, C.text, 2) + 6;
          } else if (this.reportTab === 'events') {
            const rank: Record<string, number> = { critical: 0, major: 1, minor: 2, positive: 3 };
            const ev = d.events.filter((e) => e.severity in rank).sort((p, q) => rank[p.severity] - rank[q.severity]).slice(0, 8);
            if (!ev.length) text(g, 'Kayda değer bir olay yok.', X, 290, 28, C.dim);
            ev.forEach((e, i) => {
              const y = 270 + i * 58;
              box(g, X, y - 16, 8, 32, e.severity === 'positive' ? C.good : e.severity === 'minor' ? C.warn : C.bad, 4);
              text(g, cleanText(e.message), X + 28, y, 26, C.text, 500, 'left', FULL - 28);
            });
          } else if (m) {
            text(g, m.success ? `Yıldız: ${m.stars}/3` : cleanText(m.failReason || 'Görev tamamlanamadı'), X, 270, 30, m.success ? C.good : C.bad, 650, 'left', FULL);
            const lines = [...m.objectives.map((o) => [(o.status === 'done' ? 'Tamam: ' : o.status === 'failed' ? 'Olmadı: ' : '') + o.title, o.status === 'done' ? C.good : o.status === 'failed' ? C.bad : C.dim]), ...m.lines.map((l) => [l, C.text])];
            lines.slice(0, 9).forEach(([l, col], i) => text(g, cleanText(l), X, 330 + i * 46, 25, col, 500, 'left', FULL));
          }
        },
        widgets: [...this.tabs(tabs, this.reportTab, (k) => (this.reportTab = k)), ...buttons],
      };
    });
  }
}
