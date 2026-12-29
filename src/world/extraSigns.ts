/** Additional Turkish-style traffic signs: faces (128 px cells) and their meanings. */
export const EXTRA_SIGNS = [
  'priority',
  'priorityEnd',
  'priorityAhead',
  'noOvertake',
  'noOvertakeEnd',
  'noLeft',
  'noRight',
  'noUturn',
  'mustStraight',
  'mustLeft',
  'mustRight',
  'mustStraightLeft',
  'mustStraightRight',
  'mustLeftRight',
  'pedAhead',
  'children',
  'slippery',
  'roadWorks',
  'noParking',
  'noStopping',
  'direction',
  'place',
] as const;
export type ExtraSign = (typeof EXTRA_SIGNS)[number];

const RED = '#d01f1f';
const BLUE = '#1d5fbf';
const INK = '#111';

export function isExtraSign(k: string): k is ExtraSign {
  return (EXTRA_SIGNS as readonly string[]).includes(k);
}

/** Draw one sign face into a 128×128 cell at (ox, oy). */
export function drawExtraSign(g: CanvasRenderingContext2D, k: ExtraSign, ox: number, oy: number) {
  g.save();
  g.translate(ox + 64, oy + 64);
  g.lineJoin = 'round';
  g.lineCap = 'butt';
  const poly = (pts: number[], fill: string, stroke?: string, lw = 0) => {
    g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = lw;
      g.stroke();
    }
  };
  const disc = (x: number, y: number, r: number, fill: string, stroke?: string, lw = 0) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = lw;
      g.stroke();
    }
  };
  const line = (pts: number[], color: string, lw: number) => {
    g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.strokeStyle = color;
    g.lineWidth = lw;
    g.stroke();
  };
  const head = (x: number, y: number, a: number, s: number, color: string) => {
    const c = Math.cos(a), n = Math.sin(a);
    poly([x + c * s, y + n * s, x - n * s * 0.9, y + c * s * 0.9, x + n * s * 0.9, y - c * s * 0.9], color);
  };
  const ban = () => disc(0, 0, 54, '#fff', RED, 13);
  const warn = () => poly([0, -54, 55, 48, -55, 48], '#fff', RED, 10);
  const slash = () => line([-38, -38, 38, 38], RED, 11);
  const diamond = () => {
    poly([0, -60, 60, 0, 0, 60, -60, 0], '#fff', INK, 3);
    poly([0, -38, 38, 0, 0, 38, -38, 0], '#f6b800', INK, 2);
  };
  const car = (x: number, color: string) => {
    poly([x - 17, 14, x - 17, 0, x - 11, -2, x - 8, -14, x + 8, -14, x + 11, -2, x + 17, 0, x + 17, 14], color);
    g.fillStyle = color;
    g.fillRect(x - 15, 14, 8, 7);
    g.fillRect(x + 7, 14, 8, 7);
  };
  const turnArrow = (d: number, color: string, x = 0) => {
    line([x - d * 12, 34, x - d * 12, -8, x + d * 14, -8], color, 11);
    head(x + d * 12, -8, d > 0 ? 0 : Math.PI, 20, color);
  };
  const up = (color: string, x = 0, top = -22) => {
    line([x, 38, x, top], color, 12);
    head(x, top + 2, -Math.PI / 2, 22, color);
  };
  const person = (x: number, y: number, s: number) => {
    disc(x, y - 16 * s, 6 * s, INK);
    g.lineCap = 'round';
    line([x, y - 8 * s, x - 1 * s, y + 6 * s], INK, 8 * s);
    line([x - 1 * s, y + 6 * s, x - 9 * s, y + 22 * s], INK, 5.5 * s);
    line([x - 1 * s, y + 6 * s, x + 8 * s, y + 22 * s], INK, 5.5 * s);
    line([x - 10 * s, y + 2 * s, x, y - 6 * s, x + 10 * s, y], INK, 4.5 * s);
    g.lineCap = 'butt';
  };
  const label = (t: string, x: number, y: number, size: number, color: string) => {
    g.fillStyle = color;
    g.font = `bold ${size}px "Segoe UI", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, x, y, 108);
  };
  switch (k) {
    case 'priority':
      diamond();
      break;
    case 'priorityEnd':
      diamond();
      for (const o of [-8, 0, 8]) line([-26 + o, 26 + o, 26 + o, -26 + o], INK, 5);
      break;
    case 'priorityAhead':
      warn();
      line([0, 40, 0, 0], INK, 13);
      head(0, 2, -Math.PI / 2, 16, INK);
      line([-24, 22, 24, 22], INK, 6);
      break;
    case 'noOvertake':
      ban();
      car(-20, RED);
      car(20, INK);
      break;
    case 'noOvertakeEnd':
      disc(0, 0, 59, '#fff', INK, 3);
      car(-20, '#888');
      car(20, '#888');
      for (const o of [-10, -5, 0, 5, 10]) line([-40 + o, 40 + o, 40 + o, -40 + o], INK, 2.5);
      break;
    case 'noLeft':
      ban();
      turnArrow(-1, INK);
      slash();
      break;
    case 'noRight':
      ban();
      turnArrow(1, INK);
      slash();
      break;
    case 'noUturn':
      ban();
      g.beginPath();
      g.moveTo(14, 32);
      g.lineTo(14, -10);
      g.arc(0, -10, 14, 0, Math.PI, true);
      g.lineTo(-14, 6);
      g.strokeStyle = INK;
      g.lineWidth = 10;
      g.stroke();
      head(-14, 4, Math.PI / 2, 18, INK);
      slash();
      break;
    case 'mustStraight':
      disc(0, 0, 60, BLUE);
      up('#fff');
      break;
    case 'mustLeft':
    case 'mustRight':
      disc(0, 0, 60, BLUE);
      turnArrow(k === 'mustLeft' ? -1 : 1, '#fff');
      break;
    case 'mustStraightLeft':
    case 'mustStraightRight': {
      const d = k === 'mustStraightLeft' ? -1 : 1;
      disc(0, 0, 60, BLUE);
      up('#fff', -d * 12);
      line([-d * 12, 10, d * 20, 10], '#fff', 10);
      head(d * 18, 10, d > 0 ? 0 : Math.PI, 18, '#fff');
      break;
    }
    case 'mustLeftRight':
      disc(0, 0, 60, BLUE);
      line([0, 38, 0, -6], '#fff', 11);
      line([-24, -6, 24, -6], '#fff', 11);
      head(22, -6, 0, 20, '#fff');
      head(-22, -6, Math.PI, 20, '#fff');
      break;
    case 'pedAhead':
      warn();
      person(0, 12, 1.05);
      for (const x of [-24, -10, 4, 18]) poly([x, 41, x + 8, 41, x + 6, 36, x - 2, 36], INK);
      break;
    case 'children':
      warn();
      person(-10, 16, 0.95);
      person(13, 22, 0.75);
      break;
    case 'slippery':
      warn();
      g.save();
      g.translate(2, 8);
      g.rotate(-0.25);
      g.scale(0.9, 0.9);
      car(0, '#111');
      g.restore();
      for (const x of [-12, 10]) {
        g.beginPath();
        g.moveTo(x, 26);
        g.bezierCurveTo(x - 14, 30, x + 12, 34, x - 4, 41);
        g.strokeStyle = INK;
        g.lineWidth = 4;
        g.stroke();
      }
      break;
    case 'roadWorks':
      warn();
      person(-8, 16, 0.95);
      line([2, 16, 14, 34], INK, 4);
      poly([6, 41, 22, 24, 36, 41], INK);
      break;
    case 'noParking':
      disc(0, 0, 54, BLUE, RED, 13);
      slash();
      break;
    case 'noStopping':
      disc(0, 0, 54, BLUE, RED, 13);
      slash();
      line([-38, 38, 38, -38], RED, 11);
      break;
    case 'direction':
      poly([-60, -34, 36, -34, 62, 0, 36, 34, -60, 34], BLUE, '#fff', 4);
      label('MERKEZ', -8, 1, 22, '#fff');
      break;
    case 'place':
      poly([-60, -32, 60, -32, 60, 32, -60, 32], '#f5d23a', INK, 4);
      label('ŞEHİR', 0, 1, 30, INK);
      break;
  }
  g.restore();
}
