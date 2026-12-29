import { drawIcon } from '../ui/icons';
import { C, CanvasPanel, box, text } from './canvas';

export type Widget = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  /** Name from the shared icon set. */
  icon?: string;
  sub?: string;
  value?: string;
  kind?: 'primary' | 'tab' | 'ghost' | 'area';
  active?: boolean;
  /** dir is -1/+1 for left/right adjustment, 0 for a plain press. */
  press: (dir: number, at?: { x: number; y: number }) => void;
};

export type Page = {
  id: string;
  title: string;
  subtitle?: string;
  widgets: Widget[];
  draw?: (g: CanvasRenderingContext2D) => void;
  back?: () => void;
  focus?: string;
};

export const MENU_W = 1280;
export const MENU_H = 900;

export function hitTest(widgets: Widget[], x: number, y: number): Widget | null {
  for (let i = widgets.length - 1; i >= 0; i--) {
    const w = widgets[i];
    if (x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h) return w;
  }
  return null;
}

/** Next focusable widget in reading order. */
export function stepFocus(widgets: Widget[], id: string | null, d: number): string | null {
  const list = widgets.filter((w) => w.kind !== 'area');
  if (!list.length) return null;
  const i = list.findIndex((w) => w.id === id);
  if (i < 0) return list[0].id;
  return list[(i + d + list.length) % list.length].id;
}

/** In-world menu: one canvas panel with pointer and focus navigation. */
export class VrMenu {
  readonly panel = new CanvasPanel(MENU_W, MENU_H, 1.6, true);
  page: Page | null = null;
  focus: string | null = null;
  /** Footer hint and a short notice, set by the manager. */
  hint = 'Tetik: seç   ·   Çubuk: gezin   ·   A: onayla   ·   B: geri';
  notice = '';

  setFooter(hint: string, notice: string) {
    if (hint === this.hint && notice === this.notice) return;
    this.hint = hint;
    this.notice = notice;
    this.draw();
  }

  target(x: number, y: number): Widget | null {
    return this.page ? hitTest(this.page.widgets, x, y) : null;
  }
  private build: (() => Page) | null = null;

  get open() {
    return !!this.page;
  }

  show(build: () => Page) {
    const prev = this.page?.id;
    this.build = build;
    this.page = build();
    if (prev !== this.page.id || !this.page.widgets.some((w) => w.id === this.focus)) {
      this.focus = this.page.focus ?? this.page.widgets.find((w) => w.kind === 'primary')?.id ?? stepFocus(this.page.widgets, null, 1);
    }
    this.panel.mesh.visible = true;
    this.draw();
  }

  refresh() {
    if (this.build) this.show(this.build);
  }

  hide() {
    this.page = null;
    this.build = null;
    this.panel.mesh.visible = false;
  }

  /** Returns the id under the pointer; focus moves only when it differs from `prev`. */
  hover(x: number, y: number, prev: string | null): string | null {
    if (!this.page) return null;
    const w = hitTest(this.page.widgets, x, y);
    if (w && w.kind !== 'area' && w.id !== prev && w.id !== this.focus) {
      this.focus = w.id;
      this.draw();
    }
    return w?.id ?? null;
  }

  click(x: number, y: number): boolean {
    if (!this.page) return false;
    const w = hitTest(this.page.widgets, x, y);
    if (!w) return false;
    const rel = (x - w.x) / w.w;
    const dir = w.value === undefined ? 0 : rel > 0.5 && rel < 0.7 ? -1 : 1;
    this.activate(w, dir, { x: x - w.x, y: y - w.y });
    return true;
  }

  move(d: number) {
    if (!this.page) return;
    this.focus = stepFocus(this.page.widgets, this.focus, d);
    this.draw();
  }

  adjust(d: number) {
    const w = this.page?.widgets.find((q) => q.id === this.focus);
    if (!w) return;
    if (w.value !== undefined) this.activate(w, d);
    else this.move(d);
  }

  select() {
    const w = this.page?.widgets.find((q) => q.id === this.focus);
    if (w) this.activate(w, w.value !== undefined ? 1 : 0);
  }

  back() {
    this.page?.back?.();
  }

  private activate(w: Widget, dir: number, at?: { x: number; y: number }) {
    const before = this.build;
    w.press(dir, at);
    if (this.build && this.build === before) this.refresh();
  }

  private draw() {
    const p = this.page;
    if (!p) return;
    const g = this.panel.g;
    this.panel.clear();
    box(g, 2, 2, MENU_W - 4, MENU_H - 4, 'rgba(17,19,21,0.98)', 12, C.lineStrong);
    const lead = p.id === 'main' ? 64 : 0;
    if (lead) drawIcon(g, 'logo', 80, 70, 50, C.accent);
    const right = Math.min(MENU_W - 56, ...p.widgets.filter((w) => w.y < 100).map((w) => w.x - 20));
    text(g, p.title, 56 + lead, 70, 44, C.text, 600, 'left', right - 56 - lead);
    if (p.subtitle) text(g, p.subtitle, 56, 122, 26, C.dim, 400, 'left', MENU_W - 112);
    p.draw?.(g);
    for (const w of p.widgets) {
      if (w.kind === 'area') continue;
      const f = w.id === this.focus;
      const primary = w.kind === 'primary';
      const on = w.kind === 'tab' && w.active;
      const fill = primary ? (f ? C.accentHi : C.accentBg) : f ? C.panelHi : on ? C.accentSoft : w.kind === 'ghost' ? C.bg : C.panel;
      box(g, w.x, w.y, w.w, w.h, fill, 8, primary ? (f ? '#fff' : undefined) : f || on ? C.accent : C.line);
      if (f && !primary) {
        g.lineWidth = 4;
        g.stroke();
      }
      const cy = w.y + w.h / 2;
      if (w.kind === 'tab') {
        text(g, w.label, w.x + w.w / 2, cy, 26, on || f ? C.text : C.text2, 500, 'center', w.w - 20);
        continue;
      }
      const tx = w.x + (w.icon ? 88 : 28);
      if (w.icon) drawIcon(g, w.icon, w.x + 48, cy, 36, primary ? '#fff' : C.text2);
      const maxW = (w.value !== undefined ? w.w * 0.5 : w.w - 28) - (tx - w.x);
      if (w.sub) {
        text(g, w.label, tx, cy - 17, 30, C.text, 500, 'left', maxW);
        text(g, w.sub, tx, cy + 20, 23, primary ? '#e3edf8' : C.dim, 400, 'left', maxW);
      } else text(g, w.label, tx, cy, 29, C.text, 500, 'left', maxW);
      if (w.value !== undefined) {
        drawIcon(g, 'chevron-left', w.x + w.w * 0.56, cy, 32, C.dim);
        text(g, w.value, w.x + w.w * 0.76, cy, 27, C.accent, 500, 'center', w.w * 0.32);
        drawIcon(g, 'chevron-right', w.x + w.w * 0.96, cy, 32, C.dim);
      }
    }
    text(g, this.notice || this.hint, MENU_W / 2, MENU_H - 32, 22, this.notice ? C.accent : C.dim, this.notice ? 600 : 400, 'center', MENU_W - 80);
    this.panel.commit();
  }
}
