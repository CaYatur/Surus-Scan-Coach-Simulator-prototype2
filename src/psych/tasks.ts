import { clamp, mulberry32, pick, randInt, shuffle, type Rng } from '../core/math';
import { el } from '../ui/dom';
import { ATTITUDE, lineMap, makeCrossing, makePuzzle, memoryPattern, scale, scoreAccuracy, scoreEstimation, scoreGoNoGo, scoreReaction, trialSeq, type GoNoGo, type TestId, type TestResult } from './core';

/** Cancellable runtime for one 2D task. */
export class TaskRun {
  readonly stage = el('div', { class: 'psy-stage' });
  readonly status = el('div', { class: 'psy-status muted' });
  readonly rng: Rng = mulberry32((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  held = new Set<string>();
  private dead = false;
  private timers = new Set<number>();
  private onKey: ((code: string) => void) | null = null;
  private raf = 0;
  private kd = (e: KeyboardEvent) => {
    if (e.code === 'Escape' || e.code === 'Tab') return;
    e.preventDefault();
    if (e.repeat) return;
    this.held.add(e.code);
    this.onKey?.(e.code);
  };
  private ku = (e: KeyboardEvent) => {
    this.held.delete(e.code);
    if (e.code === 'Space' || e.code === 'Enter') e.preventDefault();
  };

  constructor() {
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
  }

  dispose() {
    this.dead = true;
    for (const t of this.timers) clearTimeout(t);
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
  }

  wait(ms: number) {
    return new Promise<void>((res) => {
      const t = window.setTimeout(() => {
        this.timers.delete(t);
        if (!this.dead) res();
      }, ms);
      this.timers.add(t);
    });
  }

  listen(fn: ((code: string) => void) | null) {
    this.onKey = fn;
  }
  press(code: string) {
    this.onKey?.(code);
  }

  /** Wait for one of the codes; resolves with the reaction time or null on timeout. */
  input(codes: string[], timeout = 0): Promise<{ code: string; ms: number } | null> {
    const t0 = performance.now();
    return new Promise((res) => {
      let t = 0;
      const end = (v: { code: string; ms: number } | null) => {
        clearTimeout(t);
        this.timers.delete(t);
        this.onKey = null;
        if (!this.dead) res(v);
      };
      this.onKey = (code) => codes.includes(code) && end({ code, ms: performance.now() - t0 });
      if (timeout) {
        t = window.setTimeout(() => end(null), timeout);
        this.timers.add(t);
      }
    });
  }

  /** Run a per-frame callback until it returns false. */
  loop(fn: (dt: number, t: number) => boolean) {
    return new Promise<void>((res) => {
      const t0 = performance.now();
      let last = t0;
      const step = (now: number) => {
        if (this.dead) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (fn(dt, (now - t0) / 1000)) this.raf = requestAnimationFrame(step);
        else res();
      };
      this.raf = requestAnimationFrame(step);
    });
  }

  show(...n: (Node | string)[]) {
    this.stage.className = 'psy-stage';
    this.stage.onpointerdown = null;
    this.stage.replaceChildren(...n);
  }
  big(text: string, cls = '') {
    this.show(el('div', { class: `psy-big ${cls}`, text }));
  }
  tap(code = 'Space') {
    this.stage.onpointerdown = () => this.press(code);
  }
  canvas() {
    const c = el('canvas', { width: 800, height: 440, class: 'psy-canvas' });
    this.show(c);
    return { c, g: c.getContext('2d')! };
  }
  /** Buttons mapped to keys; returns the chosen index or -1 on timeout. */
  async choose(labels: string[], codes = labels.map((_, i) => `Digit${i + 1}`), timeout = 0) {
    const row = el('div', { class: 'psy-choices' }, labels.map((l, i) => {
      const b = el('button', { class: 'btn', text: l, tabindex: -1 });
      b.onclick = () => this.press(codes[i]);
      return b;
    }));
    this.stage.append(row);
    const r = await this.input(codes, timeout);
    return r ? codes.indexOf(r.code) : -1;
  }
}

const clear = (g: CanvasRenderingContext2D, c = '#10161f') => {
  g.fillStyle = c;
  g.fillRect(0, 0, 800, 440);
};
function carShape(g: CanvasRenderingContext2D, x: number, y: number, rot: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(-20, -11, 40, 22, 6);
  g.fill();
  g.fillStyle = 'rgba(0,0,0,.45)';
  g.fillRect(2, -8, 8, 16);
  g.restore();
}

async function goNoGo(r: TaskRun, id: TestId, seq: boolean[], gap: number, draw: (target: boolean) => HTMLElement): Promise<TestResult> {
  const g: GoNoGo = { hits: 0, misses: 0, falseAlarms: 0, rejects: 0, rts: [] };
  for (let i = 0; i < seq.length; i++) {
    r.status.textContent = `${i + 1} / ${seq.length}`;
    r.show(draw(seq[i]));
    r.tap();
    const t0 = performance.now();
    const a = await r.input(['Space'], gap * 0.85);
    if (seq[i]) {
      if (a) {
        g.hits++;
        g.rts.push(a.ms);
      } else g.misses++;
    } else if (a) g.falseAlarms++;
    else g.rejects++;
    r.show();
    await r.wait(Math.max(120, gap - (performance.now() - t0)));
  }
  return scoreGoNoGo(id, g);
}

const shape = (kind: string, color: string) => {
  const pts: Record<string, string> = { tri: '<polygon points="60,10 112,105 8,105"/>', sq: '<rect x="15" y="15" width="90" height="90"/>', circ: '<circle cx="60" cy="60" r="50"/>' };
  return el('div', { class: 'psy-shape', html: `<svg viewBox="0 0 120 120" width="150" height="150" fill="${color}">${pts[kind]}</svg>` });
};

const TASKS: Partial<Record<TestId, (r: TaskRun) => Promise<TestResult>>> = {
  sustained: (r) => goNoGo(r, 'sustained', trialSeq(r.rng, 40, 0.25), 1100, (t) => el('div', { class: 'psy-big', text: t ? '7' : pick(r.rng, ['1', '2', '3', '4', '5', '6', '8', '9']) })),

  selective: (r) =>
    goNoGo(r, 'selective', trialSeq(r.rng, 36, 0.3), 1050, (t) => {
      if (t) return shape('tri', '#3b8cff');
      const [k, c] = pick(r.rng, [['tri', '#f0544f'], ['tri', '#f5b942'], ['sq', '#3b8cff'], ['circ', '#3b8cff'], ['sq', '#4cd07d'], ['circ', '#f0544f']]);
      return shape(k, c);
    }),

  async memory(r) {
    let got = 0;
    let all = 0;
    for (const [i, k] of [3, 4, 5, 6, 7].entries()) {
      r.status.textContent = `Tur ${i + 1} / 5 · ${k} kare`;
      const pat = memoryPattern(r.rng, 16, k);
      const cells = Array.from({ length: 16 }, (_, j) => el('button', { class: `psy-cell ${pat.includes(j) ? 'on' : ''}`, tabindex: -1 }));
      r.show(el('div', { class: 'psy-grid' }, cells));
      await r.wait(1200 + k * 250);
      cells.forEach((c) => c.classList.remove('on'));
      await r.wait(400);
      const chosen: number[] = [];
      cells.forEach((c, j) => (c.onclick = () => r.press(`c${j}`)));
      while (chosen.length < k) {
        const a = await r.input(cells.map((_, j) => `c${j}`).filter((_, j) => !chosen.includes(j)));
        const j = +a!.code.slice(1);
        chosen.push(j);
        cells[j].classList.add('pick');
      }
      got += chosen.filter((j) => pat.includes(j)).length;
      all += k;
      cells.forEach((c, j) => {
        c.onclick = null;
        if (pat.includes(j)) c.classList.add('on');
      });
      await r.wait(900);
    }
    return { id: 'memory', score: scale(got / all, 1, 0.3), detail: `${got}/${all} kare doğru hatırlandı` };
  },

  async continuity(r) {
    let ok = 0;
    for (let i = 0; i < 6; i++) {
      r.status.textContent = `Soru ${i + 1} / 6`;
      const { g } = r.canvas();
      clear(g);
      const n = 5;
      const map = lineMap(r.rng, n);
      const start = randInt(r.rng, 0, n - 1);
      const Y = (k: number) => 60 + k * 80;
      g.lineWidth = 3;
      g.font = 'bold 24px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      map.forEach((end, k) => {
        const segs = 3 + Math.floor(i / 2);
        let x = 90;
        let y = Y(k);
        g.strokeStyle = '#cfd8e3';
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 1; s <= segs; s++) {
          const nx = 90 + (620 * s) / segs;
          const ny = s === segs ? Y(end) : 50 + r.rng() * 340;
          g.bezierCurveTo(x + (nx - x) / 2, y, x + (nx - x) / 2, ny, nx, ny);
          x = nx;
          y = ny;
        }
        g.stroke();
        g.fillStyle = k === start ? '#f5b942' : '#55606e';
        g.fillText(k === start ? '▶' : '•', 65, Y(k));
        g.fillStyle = '#e8eef5';
        g.fillText(String(k + 1), 740, Y(k));
      });
      if ((await r.choose(['1', '2', '3', '4', '5'], undefined, 20000)) === map[start]) ok++;
    }
    return scoreAccuracy('continuity', ok, 6);
  },

  async reasoning(r) {
    let ok = 0;
    for (let i = 0; i < 8; i++) {
      r.status.textContent = `Soru ${i + 1} / 8`;
      const p = makePuzzle(r.rng, i);
      r.show(el('div', { class: 'psy-seq', text: `${p.seq.join('   ')}   ?` }));
      const a = await r.choose(p.options.map((o, k) => `${k + 1}) ${o}`), undefined, 20000);
      if (p.options[a] === p.answer) ok++;
    }
    return scoreAccuracy('reasoning', ok, 8);
  },

  async coordination(r) {
    const { c, g } = r.canvas();
    const DUR = 30;
    let x = 340;
    let lvl = 0.5;
    let both = 0;
    let road = 0;
    let gauge = 0;
    let total = 0;
    const touches = new Map<number, string>();
    c.onpointerdown = (e) => {
      const b = c.getBoundingClientRect();
      const px = ((e.clientX - b.left) / b.width) * 800;
      const code = px > 680 ? 'Space' : px < 340 ? 'ArrowLeft' : 'ArrowRight';
      touches.set(e.pointerId, code);
      r.held.add(code);
      c.setPointerCapture(e.pointerId);
    };
    c.onpointerup = c.onpointercancel = (e) => {
      r.held.delete(touches.get(e.pointerId) ?? '');
      touches.delete(e.pointerId);
    };
    const ph = r.rng() * 6;
    const mid = (t: number) => 340 + Math.sin(t * 0.7 + ph) * 150 + Math.sin(t * 1.6) * 50;
    await r.loop((dt, t) => {
      r.status.textContent = `${Math.max(0, Math.ceil(DUR - t))} sn`;
      const dir = (r.held.has('ArrowRight') ? 1 : 0) - (r.held.has('ArrowLeft') ? 1 : 0);
      x = clamp(x + dir * 260 * dt, 30, 650);
      lvl = clamp(lvl + (r.held.has('Space') ? 0.45 : -0.35) * dt, 0, 1);
      const onRoad = Math.abs(x - mid(t)) < 45;
      const inZone = lvl > 0.4 && lvl < 0.7;
      if (t > 2) {
        total += dt;
        if (onRoad) road += dt;
        if (inZone) gauge += dt;
        if (onRoad && inZone) both += dt;
      }
      clear(g, '#1d2a22');
      g.fillStyle = '#3a4048';
      g.beginPath();
      for (let y = 0; y <= 440; y += 10) g.lineTo(mid(t + (360 - y) / 160) - 60, y);
      for (let y = 440; y >= 0; y -= 10) g.lineTo(mid(t + (360 - y) / 160) + 60, y);
      g.fill();
      carShape(g, x, 360, -Math.PI / 2, onRoad ? '#35a7ff' : '#f0544f');
      g.fillStyle = '#10161f';
      g.fillRect(680, 0, 120, 440);
      g.fillStyle = '#2a323d';
      g.fillRect(720, 60, 40, 320);
      g.fillStyle = inZone ? '#4cd07d' : '#f5b942';
      g.fillRect(720, 380 - lvl * 320, 40, lvl * 320);
      g.strokeStyle = '#4cd07d';
      g.lineWidth = 3;
      g.strokeRect(714, 380 - 0.7 * 320, 52, 0.3 * 320);
      return t < DUR;
    });
    const pc = (v: number) => Math.round((v / Math.max(0.1, total)) * 100);
    return { id: 'coordination', score: scale(both / Math.max(0.1, total), 0.95, 0.1), detail: `yolda %${(pc(road))} · çubuk %${(pc(gauge))} · ikisi birden %${(pc(both))}` };
  },

  async collision(r) {
    let ok = 0;
    const seq = shuffle(r.rng, [true, true, true, true, false, false, false, false]);
    for (const [i, want] of seq.entries()) {
      r.status.textContent = `Deneme ${i + 1} / 8`;
      const k = makeCrossing(r.rng, want);
      const { g } = r.canvas();
      const cx = 560;
      const cy = 90;
      await r.loop((_dt, t) => {
        const tt = Math.min(t, 1.6);
        clear(g, '#1d2a22');
        g.fillStyle = '#3a4048';
        g.fillRect(0, cy - 24, 800, 48);
        g.fillRect(cx - 24, 0, 48, 440);
        carShape(g, cx - k.dA + k.vA * tt, cy, 0, '#35a7ff');
        carShape(g, cx, cy + k.dB - k.vB * tt, -Math.PI / 2, '#f5b942');
        return t < 1.6;
      });
      g.fillStyle = '#fff';
      g.font = 'bold 22px sans-serif';
      g.fillText('Çarpışırlar mı?', 30, 410);
      const a = await r.choose(['Evet (E)', 'Hayır (H)'], ['KeyE', 'KeyH'], 10000);
      if (a === (k.collide ? 0 : 1)) ok++;
    }
    return scoreAccuracy('collision', ok, 8);
  },

  async reactionHand(r) {
    const rts: number[] = [];
    let early = 0;
    for (let i = 0; i < 6; ) {
      r.status.textContent = `Deneme ${i + 1} / 6`;
      r.big('Bekleyin…');
      r.stage.classList.add('red');
      r.tap();
      if (await r.input(['Space'], 1200 + r.rng() * 2500)) {
        early++;
        r.big('Erken bastınız');
        if (early > 8) break;
        await r.wait(1200);
        continue;
      }
      r.big('ŞİMDİ!');
      r.stage.classList.add('green');
      r.tap();
      const a = await r.input(['Space'], 2000);
      if (a) rts.push(a.ms);
      r.big(a ? `${Math.round(a.ms)} ms` : 'Tepki yok');
      await r.wait(900);
      i++;
    }
    return scoreReaction('reactionHand', rts, early, 250, 600, rts.length ? 6 - rts.length : 0);
  },

  async peripheral(r) {
    const dirs: [string, number, number][] = [['ArrowLeft', 4, 50], ['ArrowRight', 96, 50], ['ArrowUp', 50, 8], ['ArrowDown', 50, 92]];
    const rts: number[] = [];
    let miss = 0;
    let wrong = 0;
    for (let i = 0; i < 12; i++) {
      r.status.textContent = `${i + 1} / 12`;
      r.show(el('div', { class: 'psy-fix', text: '+' }));
      r.stage.onpointerdown = (e) => {
        const b = r.stage.getBoundingClientRect();
        const dx = (e.clientX - b.left) / b.width - 0.5;
        const dy = (e.clientY - b.top) / b.height - 0.5;
        r.press(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'ArrowLeft' : 'ArrowRight') : dy < 0 ? 'ArrowUp' : 'ArrowDown');
      };
      await r.wait(800 + r.rng() * 1400);
      const [code, x, y] = pick(r.rng, dirs);
      const dot = el('div', { class: 'psy-dot', style: `left:${x}%;top:${y}%` });
      r.stage.append(dot);
      const a = await r.input(dirs.map((d) => d[0]), 1500);
      dot.remove();
      if (!a) miss++;
      else if (a.code !== code) wrong++;
      else rts.push(a.ms);
    }
    return scoreReaction('peripheral', rts, wrong, 400, 1100, miss, 'yanlış yön');
  },

  async estimation(r) {
    const te: number[] = [];
    const de: number[] = [];
    for (let i = 0; i < 4; i++) {
      r.status.textContent = `Varış tahmini ${i + 1} / 4`;
      const { g } = r.canvas();
      const v = 110 + r.rng() * 90;
      const arrive = (720 - 40) / v;
      let pressed = -1;
      r.tap();
      r.listen((c) => {
        if (c === 'Space' && pressed < 0) pressed = (performance.now() - t0) / 1000;
      });
      const t0 = performance.now();
      await r.loop((_dt, t) => {
        clear(g, '#1d2a22');
        g.fillStyle = '#3a4048';
        g.fillRect(0, 190, 800, 60);
        carShape(g, 40 + v * t, 220, 0, '#35a7ff');
        g.fillStyle = '#5b4636';
        g.fillRect(340, 170, 460, 100);
        g.fillStyle = '#f5f5f5';
        g.fillRect(718, 120, 4, 150);
        g.fillStyle = '#f0544f';
        g.fillRect(722, 120, 36, 22);
        if (pressed >= 0 && pressed < 300 / v) pressed = -1;
        return pressed < 0 && t < arrive + 2.5;
      });
      r.listen(null);
      te.push(pressed < 0 ? 2.5 : Math.abs(pressed - arrive));
      await r.wait(400);
    }
    for (let i = 0; i < 4; i++) {
      r.status.textContent = `Mesafe tahmini ${i + 1} / 4 · Her kesik çizgi aralığı 10 m`;
      const { g } = r.canvas();
      const d = randInt(r.rng, 4, 16) * 5;
      // simple perspective view: 1 unit = 1 m, eye height 1.3 m
      const P = (x: number, z: number): [number, number] => [400 + (x * 600) / z, 170 + (1.3 * 600) / z];
      clear(g, '#8fb6d8');
      g.fillStyle = '#557a3c';
      g.fillRect(0, 170, 800, 270);
      const quad = (x0: number, x1: number, z0: number, z1: number, c: string) => {
        g.fillStyle = c;
        g.beginPath();
        for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) g.lineTo(...P(x, z));
        g.fill();
      };
      quad(-3.5, 3.5, 2.5, 400, '#4a4f57');
      for (let z = 0; z < 200; z += 10) quad(-1.85, -1.65, Math.max(2.5, z), z + 4, '#eee');
      const [cx, cy] = P(0, d);
      const w = (1.8 * 600) / d;
      const h = (1.4 * 600) / d;
      g.fillStyle = '#c62828';
      g.fillRect(cx - w / 2, cy - h, w, h);
      g.fillStyle = '#223';
      g.fillRect(cx - w * 0.38, cy - h * 0.9, w * 0.76, h * 0.3);
      await r.wait(3500);
      g.fillStyle = 'rgba(16,22,31,.92)';
      g.fillRect(0, 0, 800, 440);
      const opts = [d, ...shuffle(r.rng, [-15, -10, 10, 15, 20, 25].map((o) => d + o).filter((o) => o >= 10)).slice(0, 3)].sort((a, b) => a - b);
      g.fillStyle = '#fff';
      g.font = 'bold 26px sans-serif';
      g.textAlign = 'center';
      g.fillText('Araç kaç metre uzaktaydı?', 400, 220);
      const a = await r.choose(opts.map((o) => `${o} m`), undefined, 12000);
      de.push(a < 0 ? 0.6 : Math.abs(opts[a] - d) / d);
    }
    return scoreEstimation(te, de);
  },

  async attitude(r) {
    let sum = 0;
    for (const [i, it] of ATTITUDE.entries()) {
      r.status.textContent = `Durum ${i + 1} / ${ATTITUDE.length}`;
      const opts = shuffle(r.rng, [...it.a]);
      r.show(el('div', { class: 'psy-q', text: it.q }));
      const a = await r.choose(opts.map((o) => o[0]));
      sum += opts[a][1];
    }
    return { id: 'attitude', score: Math.round((sum / (ATTITUDE.length * 2)) * 100), detail: `Öz bildirim: ${sum}/${ATTITUDE.length * 2} puan` };
  },
};

export const hasTask = (id: TestId) => !!TASKS[id];
export const runTask = (id: TestId, r: TaskRun) => TASKS[id]!(r);
