import { activeProfileId } from '../coach/profiles';
import { practiceRun } from '../missions/practice';
import { barRows, lineChart, scoreRing } from '../ui/charts';
import { download, el, esc, fmtDate, scoreColor } from '../ui/dom';
import { band, clearHistory, DISCLAIMER, latest, loadHistory, newSession, overall, QUICK_BATTERY, saveSession, scoreFoot, scoreStress, TARGET, testById, TESTS, toCsv, toJson, type PsychSession, type TestId, type TestResult } from './core';
import { runTask, TaskRun } from './tasks';

const owner = () => activeProfileId() ?? 'misafir';
const KIND = { full: 'Tam batarya', quick: 'Kısa batarya', single: 'Tek test' };

/** Battery in progress; survives the trip into the simulator. */
let flow: { s: PsychSession; queue: TestId[]; driving: TestId | null } | null = null;
let view: PsychSession | null = null;
let notice = '';

export const practiceActive = () => !!flow?.driving;

/** Called when a practice drive ends. */
export function finishDrive(success: boolean, reactions: number[]) {
  if (!flow?.driving) return;
  const id = flow.driving;
  flow.driving = null;
  let r: TestResult | null = null;
  if (id === 'reactionFoot' && reactions.length) r = scoreFoot(reactions);
  if (id === 'patience' && practiceRun.stress && (success || practiceRun.phases >= 2 || practiceRun.stress.collisions)) r = scoreStress(practiceRun.stress);
  if (r) record(r);
  else notice = 'Sürüş tamamlanmadığı için sonuç kaydedilmedi.';
}

export function abortDrive() {
  if (flow) flow.driving = null;
}

function record(r: TestResult) {
  if (!flow) return;
  flow.s.results.push(r);
  saveSession(flow.s);
}

const btn = (text: string, cls: string, fn: () => void) => {
  const b = el('button', { class: `btn ${cls}`, text });
  b.onclick = fn;
  return b;
};
const disclaimer = () => el('div', { class: 'psy-note', html: `<b>ℹ️ Eğitim amaçlı alıştırma.</b> ${esc(DISCLAIMER.replace('Bu bölüm eğitim amaçlı alıştırmadır. ', ''))}` });

function exportRow(list: PsychSession[]) {
  const day = new Date().toISOString().slice(0, 10);
  return [
    btn('CSV indir', 'ghost', () => download(`surus-alistirma-${day}.csv`, '\ufeff' + toCsv(list), 'text/csv;charset=utf-8')),
    btn('JSON indir', 'ghost', () => download(`surus-alistirma-${day}.json`, toJson(list), 'application/json')),
  ];
}

/** The practice area. `drive` launches an in-sim scenario. */
export function psychScreen(drive: (mission: string) => void): { root: HTMLElement; dispose: () => void;  } {
  const root = el('div', { class: 'psy' });
  let run: TaskRun | null = null;
  const stop = () => {
    run?.dispose();
    run = null;
  };
  const page = (...n: (HTMLElement | null)[]) => {
    stop();
    root.replaceChildren(disclaimer(), ...n.filter((x): x is HTMLElement => !!x));
    root.closest('.scr-body')?.scrollTo(0, 0);
  };

  const begin = (kind: PsychSession['kind'], ids: TestId[]) => {
    flow = { s: newSession(owner(), kind), queue: [...ids], driving: null };
    next();
  };
  const finish = () => {
    if (!flow) return;
    const s = flow.s;
    flow = null;
    if (s.results.length) {
      s.done = true;
      saveSession(s);
      view = s;
      results(s);
    } else home();
  };

  const home = () => {
    view = null;
    const hist = loadHistory(owner());
    const last = latest(hist);
    const grid = el('div', { class: 'psy-tests' }, TESTS.map((t) => {
      const r = last.get(t.id);
      const b = el('button', { class: 'psy-test', 'data-test': t.id, html: `<span class="pt-i">${t.icon}</span><span class="pt-b"><b>${esc(t.title)}</b><small>${esc(t.desc)}</small><em>${t.mission ? '🚗 Simülatörde' : '🖥️ Ekranda'} · ~${Math.max(1, Math.round(t.seconds / 60))} dk</em></span>${r ? `<span class="pt-s" style="color:${scoreColor(r.score)}">${r.score}</span>` : ''}` });
      b.onclick = () => begin('single', [t.id]);
      return b;
    }));
    const msg = notice ? el('p', { class: 'warn-text', text: notice }) : null;
    notice = '';
    const trend = [...hist].reverse().map((s, i) => ({ x: i + 1, y: overall(s.results) }));
    page(
      msg,
      el('div', { class: 'card row-between' }, [
        el('div', { html: `<h3>Sürüş becerileri alıştırması</h3><p class="muted">Dikkat, algı, tepki ve sakin sürüş üzerine kısa alıştırmalar. Alıştırma hedefi: ${TARGET} puan.</p>` }),
        el('div', { class: 'psy-row' }, [btn('Kısa batarya (5 test, ~4 dk)', '', () => begin('quick', QUICK_BATTERY)), btn(`Tam batarya (${TESTS.length} test)`, 'primary', () => begin('full', TESTS.map((t) => t.id)))]),
      ]),
      grid,
      hist.length
        ? el('div', { class: 'card' }, [
            el('div', { class: 'row-between' }, [el('h3', { text: 'Geçmiş' }), el('div', { class: 'psy-row' }, [...exportRow(hist), btn('Geçmişi sil', 'ghost', () => {
              if (confirm('Bu profilin alıştırma geçmişi silinsin mi?')) {
                clearHistory(owner());
                home();
              }
            })])]),
            trend.length > 1 ? el('div', { html: lineChart([{ values: trend, color: '#35a7ff', label: 'Oturum ortalaması', fill: true }], { yMin: 0, yMax: 100, h: 160 }) }) : null,
            el('div', { class: 'psy-hist' }, hist.slice(0, 12).map((s) => {
              const name = s.kind === 'single' ? (testById(s.results[0]?.id)?.title ?? 'Tek test') : `${KIND[s.kind]} · ${s.results.length} test`;
              const b = el('button', { class: 'btn ghost', html: `<span>${fmtDate(s.at)}</span><span>${esc(name)}</span><b style="color:${scoreColor(overall(s.results))}">${overall(s.results)}</b>` });
              b.onclick = () => results((view = s));
              return b;
            })),
          ])
        : null
    );
  };

  const next = () => {
    if (!flow) return home();
    const id = flow.queue[0];
    if (!id) return finish();
    const t = testById(id)!;
    const prev = flow.s.results[flow.s.results.length - 1];
    const msg = notice;
    notice = '';
    const multi = flow.s.kind !== 'single';
    const go = btn(t.mission ? 'Sürüşe başla ▶' : 'Başla', 'primary big', () => {
      flow!.queue.shift();
      if (t.mission) {
        flow!.driving = id;
        drive(t.mission);
        return;
      }
      const r = new TaskRun();
      page(el('div', { class: 'card psy-run' }, [el('div', { class: 'row-between' }, [el('h3', { text: `${t.icon} ${t.title}` }), r.status, btn('Bırak', 'ghost', () => finish())]), r.stage]));
      run = r;
      void (async () => {
        for (const n of ['3', '2', '1']) {
          r.big(n);
          await r.wait(600);
        }
        record(await runTask(id, r));
        next();
      })();
    });
    page(
      msg ? el('p', { class: 'warn-text', text: msg }) : null,
      prev && multi ? el('div', { class: 'card', html: `✓ ${esc(testById(prev.id)!.title)}: <b style="color:${scoreColor(prev.score)}">${prev.score}</b> <span class="muted">${esc(prev.detail)}</span>` }) : null,
      el('div', { class: 'card psy-intro' }, [
        el('div', { html: `<div class="psy-icon">${t.icon}</div><h2>${esc(t.title)}</h2><p>${esc(t.how)}</p><p class="muted small">Alıştırma hedefi: ${esc(t.target)}</p>` }),
        el('div', { class: 'psy-row' }, [
          btn(multi ? 'Bataryayı bitir' : 'Vazgeç', 'ghost', finish),
          multi ? btn('Bu testi atla', '', () => {
            flow!.queue.shift();
            next();
          }) : null,
          go,
        ]),
      ])
    );
    go.focus();
  };

  const results = (s: PsychSession) => {
    const tot = overall(s.results);
    const hist = loadHistory(owner());
    const older = hist.filter((o) => o.at < s.at);
    const before = latest(older);
    const reached = s.results.filter((r) => r.score >= TARGET).length;
    const weak = [...s.results].filter((r) => r.score < TARGET).sort((a, b) => a.score - b.score).slice(0, 3);
    page(
      el('div', { class: 'card psy-sum', html: `${scoreRing(tot, 140, 'ortalama')}<div><h2>${band(tot)}</h2><p>${KIND[s.kind]} · ${fmtDate(s.at)}</p><p>${s.results.length} testin ${reached} tanesinde alıştırma hedefine (${TARGET}) ulaşıldı.</p>${weak.length ? `<p class="muted">Tekrar çalışılabilecek alanlar: ${weak.map((w) => esc(testById(w.id)?.title ?? '')).join(', ')}</p>` : ''}</div>` }),
      el('div', { class: 'card', html: `<h3>Test sonuçları</h3>${barRows(s.results.map((r) => {
        const b = before.get(r.id);
        const d = b ? r.score - b.score : null;
        return { label: testById(r.id)?.title ?? r.id, value: r.score, sub: `${r.detail} — ${band(r.score)}${d != null ? ` (${d >= 0 ? '+' : ''}${d})` : ''}` };
      }))}<p class="muted small">Puanlar yalnızca bu alıştırmadaki performansınızı özetler; başka kişilerle veya klinik normlarla karşılaştırma yapılmaz.</p>` }),
      el('div', { class: 'psy-row end' }, [...exportRow([s]), btn('Tekrarla', '', () => begin(s.kind, s.results.map((r) => r.id))), btn('Alıştırma alanına dön', 'primary', home)])
    );
  };

  if (flow) {
    flow.driving = null;
    next();
  } else if (view) results(view);
  else home();
  return { root, dispose: stop };
}

export function leavePsych() {
  if (flow && !flow.driving) {
    if (flow.s.results.length) saveSession({ ...flow.s, done: true });
    flow = null;
  }
  view = null;
}
