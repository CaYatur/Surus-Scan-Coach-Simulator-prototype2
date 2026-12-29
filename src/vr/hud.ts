import * as THREE from 'three';
import { formatDistance } from '../core/math';
import type { Hud } from '../ui/hud';
import type { NavInstruction } from '../missions/navigator';
import { C, CanvasPanel, box, para, text, tone } from './canvas';
import { fmtGap, followState } from '../coach/following';
import { cleanText, feedbackView, guidanceView, type NeedHint, type ToastKind } from './feedback';

export type Cluster = Parameters<Hud['setCluster']>[0];

/** Listens to what the session sends to the DOM HUD, without changing it. */
export class HudTap {
  cluster: Cluster | null = null;
  stimulus: string | null = null;
  meter: { label: string; v: number } | null = null;
  score: number | null = null;
  alert: string | null = null;
  need: NeedHint | null = null;
  gap: { gap: number; need: number } | null = null;
  chips = new Map<string, { text: string; tone: string }>();
  toasts: { text: string; kind: ToastKind; until: number }[] = [];
  private undo: (() => void)[] = [];

  constructor(hud: Hud) {
    const tap = <K extends 'toast' | 'stimulus' | 'meter' | 'setCluster' | 'setScores' | 'alert' | 'setScan' | 'setHeadway' | 'setChip' | 'clearChips'>(k: K, fn: (...a: Parameters<Hud[K]>) => void) => {
      const orig = hud[k] as (...a: Parameters<Hud[K]>) => void;
      (hud as unknown as Record<string, unknown>)[k] = (...a: Parameters<Hud[K]>) => {
        fn(...a);
        return orig.apply(hud, a);
      };
      this.undo.push(() => delete (hud as unknown as Record<string, unknown>)[k]);
    };
    tap('toast', (t, kind = 'info', ms = 3200) => this.push(t, kind, ms));
    tap('stimulus', (t) => (this.stimulus = t));
    tap('meter', (label, v = 0) => (this.meter = label ? { label: cleanText(label), v } : null));
    tap('setCluster', (c) => (this.cluster = c));
    tap('alert', (t) => (this.alert = t));
    tap('setScan', (s) => (this.need = s.need ?? null));
    tap('setHeadway', (gap, need) => (this.gap = gap == null || need == null ? null : { gap, need }));
    tap('setChip', (id, html, tn = '') => {
      if (html == null) this.chips.delete(id);
      else this.chips.set(id, { text: cleanText(html), tone: tn });
    });
    tap('clearChips', () => this.chips.clear());
    tap('setScores', (_c, overall, show) => (this.score = show ? overall : null));
  }

  push(t: string, kind: ToastKind = 'info', ms = 3200) {
    const s = cleanText(t);
    if (!s) return;
    this.toasts = [...this.toasts.filter((q) => q.text !== s), { text: s, kind, until: performance.now() + Math.max(ms, 2600) }].slice(-2);
  }

  clear() {
    this.cluster = null;
    this.stimulus = null;
    this.meter = null;
    this.score = null;
    this.alert = null;
    this.need = null;
    this.gap = null;
    this.chips.clear();
    this.toasts = [];
  }

  dispose() {
    this.undo.forEach((u) => u());
    this.undo = [];
  }
}

export type HudState = {
  cluster: Cluster | null;
  nav: NavInstruction | null;
  mission: { title: string; objective: string; hint: string; timer: string } | null;
  meter: { label: string; v: number } | null;
  stimulus: string | null;
  toasts: { text: string; kind: ToastKind }[];
  quiet: boolean;
  score: number | null;
  glance: string;
  show: boolean;
  alert?: string | null;
  need?: NeedHint | null;
  gap?: { gap: number; need: number } | null;
  chips?: { text: string; tone: string }[];
};

function arrow(g: CanvasRenderingContext2D, a: string, x: number, y: number, s: number, color: string) {
  g.save();
  g.translate(x, y);
  g.scale(s / 48, s / 48);
  g.translate(-24, -24);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 4.5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const path = (pts: number[]) => {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke();
  };
  if (a === 'L') { path([32, 42, 32, 18, 8, 18]); path([17, 8, 7, 18, 17, 28]); }
  else if (a === 'R') { path([16, 42, 16, 18, 40, 18]); path([31, 8, 41, 18, 31, 28]); }
  else if (a === 'U') { path([14, 42, 14, 12, 32, 12, 32, 34]); path([23, 27, 32, 37, 41, 27]); }
  else if (a === 'S') { path([24, 42, 24, 8]); path([13, 19, 24, 8, 35, 19]); }
  else { g.beginPath(); g.arc(24, 24, 12, 0, Math.PI * 2); g.fill(); }
  g.restore();
}

function signal(g: CanvasRenderingContext2D, x: number, y: number, dir: number, on: boolean, armed: boolean) {
  g.fillStyle = on ? C.good : armed ? '#2f5a3e' : C.line;
  g.beginPath();
  g.moveTo(x + dir * 22, y);
  g.lineTo(x - dir * 14, y - 20);
  g.lineTo(x - dir * 14, y + 20);
  g.closePath();
  g.fill();
}

const BG = 'rgba(17,19,21,0.88)';
const KIND: Record<ToastKind, string> = { info: C.accent, good: C.good, warn: C.warn, bad: C.bad };

/** Cockpit-fixed panels: speed strip, navigation and mission card, warnings. */
export class VrHud {
  readonly group = new THREE.Group();
  private speed = new CanvasPanel(768, 160, 0.46, true);
  private side = new CanvasPanel(640, 720, 0.46, true);
  private tag = new CanvasPanel(560, 56, 0.34, true);
  private alert = new CanvasPanel(1024, 300, 0.9, true);
  private keys = ['', '', '', ''];

  constructor() {
    // Rig frame: origin at the eye, -Z forward, +X right
    this.speed.mesh.position.set(0, -0.17, -1.25);
    this.tag.mesh.position.set(0, -0.1, -1.25);
    this.side.mesh.position.set(0.58, -0.44, -1.15);
    this.alert.mesh.position.set(0, 0.2, -1.5);
    for (const p of [this.speed, this.side, this.alert, this.tag]) {
      p.mesh.lookAt(0, 0, 0);
      p.mesh.renderOrder = 900;
      this.group.add(p.mesh);
    }
  }

  private redraw(i: number, p: CanvasPanel, data: unknown, draw: (g: CanvasRenderingContext2D) => void) {
    p.mesh.visible = data != null;
    if (data == null) return;
    const k = JSON.stringify(data);
    if (k === this.keys[i]) return;
    this.keys[i] = k;
    p.clear();
    draw(p.g);
    p.commit();
  }

  update(s: HudState) {
    const fb = feedbackView(s.quiet, s.score, s.glance, s.need ?? null, s.alert ?? null);
    const guide = guidanceView(s.quiet, s.gap ?? null, s.chips ?? []);
    const c = s.cluster;
    const sp = s.show && c ? { kmh: Math.round(c.kmh), lim: c.limit, gear: c.gear, l: c.sigL, r: c.sigR, b: c.blink, li: c.lights, hb: c.handbrake, cr: c.cruise ?? null, off: !!c.engineOff, score: fb.score, gap: guide.gap ? [fmtGap(Math.max(0, guide.gap.gap)) + '/' + fmtGap(guide.gap.need) + ' m', followState(guide.gap.gap, guide.gap.need)] as const : null } : null;
    this.redraw(0, this.speed, sp, (g) => {
      const d = sp!;
      box(g, 0, 0, 768, 160, BG, 10);
      signal(g, 50, 80, -1, d.l && d.b, d.l);
      signal(g, 718, 80, 1, d.r && d.b, d.r);
      text(g, String(d.kmh), 250, 72, 92, d.kmh > d.lim + 3 ? C.bad : C.text, 600, 'right');
      text(g, 'km/sa', 250, 132, 26, C.dim, 500, 'right');
      g.beginPath(); g.arc(330, 80, 48, 0, Math.PI * 2); g.fillStyle = '#f4f4f4'; g.fill();
      g.lineWidth = 10; g.strokeStyle = '#d23b32'; g.stroke();
      text(g, String(d.lim), 330, 82, 40, '#111', 700, 'center');
      text(g, d.gear, 410, 62, 52, C.accent, 600);
      const tags = [d.off ? 'Motor durdu' : '', d.hb ? 'El freni' : '', d.li ? 'Far' : '', d.cr ? `Sabit ${d.cr}` : ''].filter(Boolean).join('  ');
      if (d.gap && !d.off && !d.hb) text(g, 'Takip ' + d.gap[0], 410, 126, 26, C[d.gap[1]], 600, 'left', 270);
      else text(g, tags, 410, 126, 26, d.off || d.hb ? C.bad : C.dim, 600, 'left', 270);
      if (d.score != null) {
        text(g, String(d.score), 670, 58, 48, tone(d.score), 600, 'right');
        text(g, 'puan', 670, 96, 22, C.dim, 500, 'right');
      }
    });

    const n = s.nav;
    const chips = guide.chips;
    const side = s.show && (n || s.mission || s.meter || chips.length) ? {
      ch: chips.slice(0, 2),
      n: n ? { a: n.arrow, d: n.dist > 0 ? formatDistance(n.dist) : '', t: cleanText(n.text), l: n.lanes ? { ok: n.lanes.ok, cur: n.lanes.current, h: cleanText(n.lanes.hint) } : null } : null,
      m: s.mission,
      me: s.meter ? { l: s.meter.label, v: Math.round(s.meter.v) } : null,
    } : null;
    this.redraw(1, this.side, side, (g) => {
      let y = 0;
      if (side!.n) {
        const nv = side!.n;
        const h = nv.l ? 230 : 150;
        box(g, 0, y, 640, h, BG, 10);
        arrow(g, nv.a, 76, y + 75, 96, C.accent);
        text(g, nv.d, 150, y + 42, 44, C.text, 600);
        para(g, nv.t, 150, y + 70, 28, 470, C.text, 2);
        if (nv.l) {
          const cnt = nv.l.ok.length;
          for (let k = 0; k < cnt; k++) {
            const idx = cnt - 1 - k;
            box(g, 30 + k * 56, y + 165, 46, 40, nv.l.ok[idx] ? C.accentBg : C.line, 8, idx === nv.l.cur ? C.text : undefined);
          }
          text(g, nv.l.h, 44 + cnt * 56, y + 185, 24, C.dim, 500, 'left', 580 - cnt * 56);
        }
        y += h + 12;
      }
      if (side!.me) {
        box(g, 0, y, 640, 84, BG, 10);
        text(g, side!.me.l, 28, y + 30, 28, C.text, 600);
        text(g, String(side!.me.v), 612, y + 30, 28, tone(side!.me.v), 600, 'right');
        box(g, 28, y + 56, 584, 10, C.line, 5);
        box(g, 28, y + 56, Math.max(10, 5.84 * Math.min(100, side!.me.v)), 10, tone(side!.me.v), 5);
        y += 96;
      }
      for (const ch of side!.ch) {
        box(g, 0, y, 640, 84, BG, 10);
        box(g, 14, y + 16, 8, 52, ch.tone === 'warn' ? C.warn : ch.tone === 'bad' ? C.bad : ch.tone === 'good' ? C.good : C.accent, 4);
        para(g, ch.text, 38, y + 8, 25, 584, C.text, 2);
        y += 94;
      }
      if (side!.m) {
        const m = side!.m;
        const h = Math.min(720 - y, 300);
        box(g, 0, y, 640, h, BG, 10);
        text(g, m.title, 28, y + 36, 26, C.dim, 600, 'left', 420);
        text(g, m.timer, 612, y + 36, 26, C.dim, 600, 'right');
        const used = para(g, m.objective, 28, y + 62, 32, 584, C.text, 2, 600);
        const left = Math.floor((h - 74 - used) / 35);
        if (m.hint && left > 0) para(g, m.hint, 28, y + 70 + used, 26, 584, C.dim, left);
      }
    });

    const tag = fb.glance ?? fb.need;
    this.redraw(3, this.tag, tag ? [tag, !!fb.glance] : null, (g) => {
      box(g, 0, 0, 560, 56, BG, 10);
      text(g, tag!, 280, 29, 30, fb.glance ? C.good : C.warn, 600, 'center', 520);
    });
    const al = s.stimulus || fb.alert || s.toasts.length ? { fcw: fb.alert, st: s.stimulus ? cleanText(s.stimulus) : null, t: s.toasts.map((t) => [t.text, t.kind] as const) } : null;
    this.redraw(2, this.alert, al, (g) => {
      if (al!.st) {
        box(g, 212, 40, 600, 200, 'rgba(170,40,36,0.95)', 12);
        text(g, al!.st, 512, 142, 110, '#fff', 700, 'center', 560);
        return;
      }
      if (al!.fcw) {
        box(g, 62, 150, 900, 130, 'rgba(170,40,36,0.95)', 12);
        text(g, al!.fcw, 512, 216, 60, '#fff', 700, 'center', 850);
        return;
      }
      let y = 300 - al!.t.length * 104;
      for (const [t, k] of al!.t) {
        box(g, 40, y, 944, 94, BG, 10);
        box(g, 56, y + 18, 10, 58, KIND[k], 5);
        para(g, t, 88, y + 8, 29, 870, C.text, 2, 600);
        y += 104;
      }
    });
  }
}
