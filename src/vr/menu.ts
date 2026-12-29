import { C, CanvasPanel, box, text } from './canvas';

export type Widget = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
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
    box(g, 2, 2, MENU_W - 4, MENU_H - 4, 'rgba(18,22,28,0.97)', 28, C.line);
    text(g, p.title, 56, 70, 46, C.text, 650, 'left', 900);
    if (p.subtitle) text(g, p.subtitle, 56, 122, 26, C.dim, 500, 'left', MENU_W - 112);
    p.draw?.(g);
    for (const w of p.widgets) {
      if (w.kind === 'area') continue;
      const f = w.id === this.focus;
      const fill = w.kind === 'primary' ? (f ? '#2a67a6' : C.accentBg) : w.kind === 'tab' && w.active ? C.accentBg : f ? C.panelHi : w.kind === 'ghost' ? C.bg : C.panel;
      box(g, w.x, w.y, w.w, w.h, fill, 14, f ? C.accent : w.kind === 'ghost' ? C.line : undefined);
      const cy = w.y + w.h / 2;
      if (w.kind === 'tab') {
        text(g, w.label, w.x + w.w / 2, cy, 26, w.active || f ? C.text : C.dim, 600, 'center', w.w - 20);
        continue;
      }
      const maxW = w.value !== undefined ? w.w * 0.5 - 30 : w.w - 56;
      if (w.sub) {
        text(g, w.label, w.x + 28, cy - 17, 30, C.text, 600, 'left', maxW);
        text(g, w.sub, w.x + 28, cy + 20, 23, w.kind === 'primary' ? '#c9dcf0' : C.dim, 500, 'left', maxW);
      } else text(g, w.label, w.x + 28, cy, 29, C.text, 600, 'left', maxW);
      if (w.value !== undefined) {
        text(g, '‹', w.x + w.w * 0.56, cy - 2, 40, C.dim, 500, 'center');
        text(g, w.value, w.x + w.w * 0.76, cy, 27, C.accent, 600, 'center', w.w * 0.32);
        text(g, '›', w.x + w.w * 0.96, cy - 2, 40, C.dim, 500, 'center');
      }
    }
    text(g, 'Tetik: seç     Çubuk: gezin     A: onayla     B: geri', MENU_W / 2, MENU_H - 32, 22, C.dim, 500, 'center');
    this.panel.commit();
  }
}
