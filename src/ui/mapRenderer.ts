import { drawGlyphIcon } from './icons';
import { ARM_VEC, DIRS, type RoadNetwork } from '../world/roadNetwork';
import type { Landmark } from '../world/mapDefs';

export type MapDynamic = {
  player: { x: number; z: number; heading: number };
  route?: number[] | null;
  cars?: { x: number; z: number }[];
  markers?: { x: number; z: number; color: string }[];
  trail?: number[];
};

const DISTRICT_COLOR: Record<string, string> = {
  downtown: '#3b4658',
  commercial: '#3f4a5a',
  residential: '#39434f',
  suburb: '#374a3c',
  park: '#2f5b35',
  plaza: '#5a5345',
  school: '#5a4a34',
  industrial: '#44464b',
  lot: '#2f3238',
  hospital: '#4d4050',
  mosque: '#4b4a3a',
  campus: '#34503f',
  farm: '#3d4a2c',
  forest: '#24391f',
  fuel: '#4a4540',
};

/** Main roads are tinted warm so they stand out from grey side roads. */
export const MAIN_ROAD = '#e6cf9a';

/** Pre-rendered top-down map + dynamic overlays for the minimap, big map and cockpit screen. */
export class MapRenderer {
  readonly base: HTMLCanvasElement;
  readonly scale: number;
  private minX: number;
  private minZ: number;
  readonly landmarks: Landmark[];

  private marks = true;

  constructor(private net: RoadNetwork) {
    const ext = net.map.extent;
    this.landmarks = net.map.landmarks;
    this.scale = Math.min(1.4, 3400 / Math.max(ext.maxX - ext.minX, ext.maxZ - ext.minZ));
    this.minX = ext.minX;
    this.minZ = ext.minZ;
    const w = Math.ceil((ext.maxX - ext.minX) * this.scale);
    const h = Math.ceil((ext.maxZ - ext.minZ) * this.scale);
    this.base = document.createElement('canvas');
    this.base.width = w;
    this.base.height = h;
    this.paint(net);
  }

  /** Main-road tint and yield bars; off in the experiment control condition. */
  setPriorityMarks(on: boolean) {
    if (on === this.marks) return;
    this.marks = on;
    this.paint(this.net);
  }

  private paint(net: RoadNetwork) {
    const w = this.base.width;
    const h = this.base.height;
    const g = this.base.getContext('2d')!;
    g.fillStyle = '#1f2a22';
    g.fillRect(0, 0, w, h);
    const X = (x: number) => (x - this.minX) * this.scale;
    const Z = (z: number) => (z - this.minZ) * this.scale;
    for (const b of net.blocks) {
      g.fillStyle = net.isOuterBlock(b) ? '#23302a' : DISTRICT_COLOR[b.district] ?? '#39434f';
      g.fillRect(X(b.rect.minX), Z(b.rect.minZ), (b.rect.maxX - b.rect.minX) * this.scale, (b.rect.maxZ - b.rect.minZ) * this.scale);
    }
    g.fillStyle = '#5b6068';
    for (const s of net.sidewalks) g.fillRect(X(s.minX), Z(s.minZ), (s.maxX - s.minX) * this.scale, (s.maxZ - s.minZ) * this.scale);
    const roadColor: Record<string, string> = { highway: '#e0b84f', boulevard: '#c9ccd2', avenue: '#b8bcc4', street: '#9ea3ab', oneway: '#9ea3ab', residential: '#8a8f97' };
    for (const e of net.edges) {
      g.fillStyle = this.marks && e.cls !== 'highway' && e.role === 'anayol' ? MAIN_ROAD : roadColor[e.cls];
      const hw = e.halfWidth;
      if (e.axis === 'ns') g.fillRect(X(e.x0 - hw), Z(e.z0), hw * 2 * this.scale, (e.z1 - e.z0) * this.scale);
      else g.fillRect(X(e.x0), Z(e.z0 - hw), (e.x1 - e.x0) * this.scale, hw * 2 * this.scale);
    }
    for (const n of net.nodes) {
      if (n.kind === 'bend') {
        const arms = DIRS.filter((d) => n.arms[d]);
        const e = n.arms[arms[0]]!;
        const p0 = { x: n.x + ARM_VEC[arms[0]][0] * n.radius, z: n.z + ARM_VEC[arms[0]][1] * n.radius };
        const p1 = { x: n.x + ARM_VEC[arms[1]][0] * n.radius, z: n.z + ARM_VEC[arms[1]][1] * n.radius };
        const a0 = Math.atan2(p0.z - n.cz, p0.x - n.cx);
        const a1 = Math.atan2(p1.z - n.cz, p1.x - n.cx);
        let d = a1 - a0;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        g.strokeStyle = roadColor.highway;
        g.lineWidth = e.halfWidth * 2 * this.scale;
        g.beginPath();
        g.arc(X(n.cx), Z(n.cz), n.radius * this.scale, a0, a0 + d, d < 0);
        g.stroke();
        continue;
      }
      if (n.kind === 'roundabout') {
        g.fillStyle = '#b3b7bf';
        for (const d of DIRS) {
          const e = n.arms[d];
          if (!e) continue;
          const v = ARM_VEC[d];
          const w = e.halfWidth;
          const x0 = Math.min(n.x + v[0] * n.hx, n.x) - (v[0] === 0 ? w : 0);
          const x1 = Math.max(n.x + v[0] * n.hx, n.x) + (v[0] === 0 ? w : 0);
          const z0 = Math.min(n.z + v[1] * n.hz, n.z) - (v[1] === 0 ? w : 0);
          const z1 = Math.max(n.z + v[1] * n.hz, n.z) + (v[1] === 0 ? w : 0);
          g.fillRect(X(x0), Z(z0), (x1 - x0) * this.scale, (z1 - z0) * this.scale);
        }
        g.beginPath();
        g.arc(X(n.x), Z(n.z), n.ringOuter * this.scale, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#2f5b35';
        g.beginPath();
        g.arc(X(n.x), Z(n.z), n.radius * this.scale, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      g.fillStyle = n.highway ? '#d7b453' : this.marks && DIRS.some((d) => n.arms[d]?.role === 'anayol') ? MAIN_ROAD : '#b3b7bf';
      g.fillRect(X(n.x - n.hx), Z(n.z - n.hz), n.hx * 2 * this.scale, n.hz * 2 * this.scale);
    }
    // one-way arrows
    g.fillStyle = 'rgba(40,50,70,0.8)';
    for (const e of net.edges) {
      if (!e.oneway) continue;
      const hdg = e.oneway === 1 ? e.heading : e.heading + Math.PI;
      for (let s = 20; s < e.length - 10; s += 40) {
        const x = X(e.x0 + e.dx * s);
        const z = Z(e.z0 + e.dz * s);
        g.save();
        g.translate(x, z);
        g.rotate(-hdg + Math.PI);
        g.beginPath();
        g.moveTo(0, -5);
        g.lineTo(4, 3);
        g.lineTo(-4, 3);
        g.closePath();
        g.fill();
        g.restore();
      }
    }
    // priority junctions: a red bar across each yielding approach
    g.fillStyle = '#e53935';
    for (const n of net.nodes) {
      if (!this.marks || !n.priority) continue;
      for (const d of DIRS) {
        const e = n.arms[d];
        if (!e || n.control[d] === 'none') continue;
        const [vx, vz] = ARM_VEC[d];
        const cx = n.x + vx * (n.hx + 2);
        const cz = n.z + vz * (n.hz + 2);
        const w = vx ? 1.6 : e.halfWidth;
        const h = vx ? e.halfWidth : 1.6;
        g.fillRect(X(cx - w), Z(cz - h), w * 2 * this.scale, h * 2 * this.scale);
      }
    }
    // signal junction dots
    for (const n of net.nodes) {
      if (!n.signalized) continue;
      g.fillStyle = '#f5b942';
      g.beginPath();
      g.arc(X(n.x), Z(n.z), 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }

  private toMap(x: number, z: number): [number, number] {
    return [(x - this.minX) * this.scale, (z - this.minZ) * this.scale];
  }

  /**
   * Heading-up minimap centred on the player. `range` = metres from centre to edge.
   * Screen up = player's forward.
   */
  drawMini(g: CanvasRenderingContext2D, w: number, h: number, d: MapDynamic, range = 120, round = true) {
    const s = (Math.min(w, h) / 2 / range) / this.scale;
    g.save();
    g.clearRect(0, 0, w, h);
    if (round) {
      g.beginPath();
      g.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
      g.clip();
    }
    g.fillStyle = '#1b231e';
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2 + h * 0.12);
    // forward (sin h, cos h) must point up (−y): rotate by (π − heading)
    g.rotate(d.player.heading - Math.PI);
    g.scale(s, s);
    const [px, pz] = this.toMap(d.player.x, d.player.z);
    g.translate(-px, -pz);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, 0, 0);
    this.overlays(g, d, 1 / s);
    g.restore();
    // player arrow
    g.save();
    g.translate(w / 2, h / 2 + h * 0.12);
    g.fillStyle = '#35a7ff';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(7, 7);
    g.lineTo(0, 3);
    g.lineTo(-7, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // north indicator (world −z) — on screen it lies along (−sin h, cos h)
    const r = Math.min(w, h) / 2 - 12;
    const nx = w / 2 - Math.sin(d.player.heading) * r;
    const ny = h / 2 + Math.cos(d.player.heading) * r;
    g.fillStyle = '#e53935';
    g.font = 'bold 12px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('K', nx, ny);
  }

  private overlays(g: CanvasRenderingContext2D, d: MapDynamic, px: number) {
    const X = (x: number) => (x - this.minX) * this.scale;
    const Z = (z: number) => (z - this.minZ) * this.scale;
    if (d.trail && d.trail.length > 3) {
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 2 * px;
      g.beginPath();
      g.moveTo(X(d.trail[0]), Z(d.trail[1]));
      for (let i = 2; i < d.trail.length; i += 2) g.lineTo(X(d.trail[i]), Z(d.trail[i + 1]));
      g.stroke();
    }
    if (d.route && d.route.length > 3) {
      g.strokeStyle = '#2d8cff';
      g.lineWidth = 5 * px;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(X(d.route[0]), Z(d.route[1]));
      for (let i = 2; i < d.route.length; i += 2) g.lineTo(X(d.route[i]), Z(d.route[i + 1]));
      g.stroke();
    }
    if (d.cars) {
      g.fillStyle = '#e0e4ea';
      for (const c of d.cars) {
        g.beginPath();
        g.arc(X(c.x), Z(c.z), 2.4 * px, 0, Math.PI * 2);
        g.fill();
      }
    }
    for (const lm of this.landmarks) {
      g.save();
      g.translate(X(lm.x), Z(lm.z));
      drawGlyphIcon(g, lm.icon, 15 * px);
      g.restore();
    }
    if (d.markers) {
      for (const m of d.markers) {
        g.fillStyle = m.color;
        g.strokeStyle = '#fff';
        g.lineWidth = 2 * px;
        g.beginPath();
        g.arc(X(m.x), Z(m.z), 6 * px, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
  }

  /** North-up full map fitted into the canvas. Returns click picking and a marker hit test. */
  drawFull(g: CanvasRenderingContext2D, w: number, h: number, d: MapDynamic): {
    at: (sx: number, sy: number) => { x: number; z: number };
    near: (sx: number, sy: number, x: number, z: number, radiusPx?: number) => boolean;
  } {
    const bw = this.base.width;
    const bh = this.base.height;
    const s = Math.min(w / bw, h / bh);
    const ox = (w - bw * s) / 2;
    const oy = (h - bh * s) / 2;
    g.save();
    g.clearRect(0, 0, w, h);
    g.translate(ox, oy);
    g.scale(s, s);
    g.drawImage(this.base, 0, 0);
    this.overlays(g, d, 1 / s);
    const [px, pz] = this.toMap(d.player.x, d.player.z);
    g.translate(px, pz);
    g.rotate(Math.PI - d.player.heading);
    g.fillStyle = '#35a7ff';
    g.strokeStyle = '#fff';
    g.lineWidth = 2 / s;
    g.beginPath();
    g.moveTo(0, -12 / s);
    g.lineTo(9 / s, 9 / s);
    g.lineTo(0, 4 / s);
    g.lineTo(-9 / s, 9 / s);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    const at = (sx: number, sy: number) => ({ x: (sx - ox) / s / this.scale + this.minX, z: (sy - oy) / s / this.scale + this.minZ });
    const near = (sx: number, sy: number, x: number, z: number, radiusPx = 18) => {
      const mx = ox + (x - this.minX) * this.scale * s;
      const mz = oy + (z - this.minZ) * this.scale * s;
      return Math.hypot(sx - mx, sy - mz) <= radiusPx;
    };
    return { at, near };
  }

  /** Static overview (for reports): driven path coloured by speed + event pins. */
  drawTrace(g: CanvasRenderingContext2D, w: number, h: number, pts: { x: number; z: number; v: number }[], pins: { x: number; z: number; color: string }[]) {
    if (!pts.length) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    const pad = 60;
    minX -= pad;
    maxX += pad;
    minZ -= pad;
    maxZ += pad;
    const s = Math.min(w / (maxX - minX), h / (maxZ - minZ));
    const ox = (w - (maxX - minX) * s) / 2;
    const oy = (h - (maxZ - minZ) * s) / 2;
    g.save();
    g.fillStyle = '#10151c';
    g.fillRect(0, 0, w, h);
    g.translate(ox, oy);
    g.scale(s / this.scale, s / this.scale);
    g.translate(-(minX - this.minX) * this.scale, -(minZ - this.minZ) * this.scale);
    g.globalAlpha = 0.75;
    g.drawImage(this.base, 0, 0);
    g.globalAlpha = 1;
    g.restore();
    const P = (x: number, z: number): [number, number] => [ox + (x - minX) * s, oy + (z - minZ) * s];
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const t = Math.min(1, b.v / 70);
      g.strokeStyle = `hsl(${200 - t * 200}, 90%, 55%)`;
      g.beginPath();
      g.moveTo(...P(a.x, a.z));
      g.lineTo(...P(b.x, b.z));
      g.stroke();
    }
    for (const p of pins) {
      const [x, y] = P(p.x, p.z);
      g.fillStyle = p.color;
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(x, y, 5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  }
}
