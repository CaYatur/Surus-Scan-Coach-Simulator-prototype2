import * as THREE from 'three';

/** Same tokens as the design system in theme.css. */
export const C = {
  bg: '#111315',
  panel: '#1d2023',
  panelHi: '#2c3136',
  line: '#2c3035',
  lineStrong: '#41464c',
  text: '#f1f2f3',
  text2: '#c9cdd1',
  dim: '#a0a6ad',
  accent: '#7fb0e6',
  accentBg: '#2f6aa8',
  accentHi: '#3878bb',
  accentSoft: '#232b34',
  good: '#6cc08b',
  warn: '#e3b45c',
  bad: '#ec756e',
};

export const font = (px: number, weight = 500) => `${Math.min(700, weight)} ${px}px "Plex Sans", "Segoe UI", system-ui, Roboto, Arial, sans-serif`;

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, r = 8, stroke?: string) {
  roundRect(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 2;
    g.stroke();
  }
}

export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, color = C.text, weight = 500, align: CanvasTextAlign = 'left', maxW = 0) {
  g.font = font(px, weight);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  let t = s;
  if (maxW && g.measureText(t).width > maxW) {
    while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    t = t.trimEnd() + '…';
  }
  g.fillText(t, x, y);
}

export function wrap(g: CanvasRenderingContext2D, s: string, px: number, maxW: number, maxLines = 3, weight = 500): string[] {
  g.font = font(px, weight);
  const lines: string[] = [];
  let cur = '';
  const words = s.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (g.measureText(next).width <= maxW || !cur) cur = next;
    else if (lines.length === maxLines - 1) {
      cur = [cur, ...words.slice(i)].join(' ');
      break;
    } else {
      lines.push(cur);
      cur = words[i];
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Wrapped paragraph; returns the height used. */
export function para(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, maxW: number, color = C.dim, maxLines = 3, weight = 500): number {
  const lines = wrap(g, s, px, maxW, maxLines, weight);
  const lh = px * 1.35;
  lines.forEach((l, i) => text(g, l, x, y + lh * (i + 0.5), px, color, weight, 'left', maxW));
  return lines.length * lh;
}

export function tone(v: number) {
  return v >= 80 ? C.good : v >= 60 ? C.warn : C.bad;
}

/** A flat canvas-textured panel in the scene. */
export class CanvasPanel {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  readonly tex: THREE.CanvasTexture;
  readonly mesh: THREE.Mesh;
  constructor(
    readonly w: number,
    readonly h: number,
    readonly meters: number,
    onTop = false
  ) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.g = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, fog: false, depthTest: !onTop, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(meters, (meters * h) / w), mat);
    this.mesh.renderOrder = onTop ? 1000 : 10;
  }
  clear() {
    this.g.clearRect(0, 0, this.w, this.h);
  }
  commit() {
    this.tex.needsUpdate = true;
  }
}
