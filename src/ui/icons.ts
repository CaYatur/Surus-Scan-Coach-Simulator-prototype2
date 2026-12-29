import { GLYPH_ICON, ICONS } from './iconSet';

/**
 * One consistent SVG icon set for the whole interface.
 *
 * Emoji stay in the data (mission catalogue, saved sessions, phone-link messages) so stored
 * records and the link protocol are untouched; they are swapped for inline SVG when rendered.
 * Add data-keep-glyphs to an element whose symbols must stay literal.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const ARROWS: Record<string, string> = { '←': 'arrow-left', '→': 'arrow-right', '↑': 'arrow-up', '↓': 'arrow-down' };
const FILLED = new Set(['★', '⭐', '🌟', '▶']);

// Flag pairs, or one pictographic / mapped symbol with optional modifiers and ZWJ joins.
const GLYPH_SRC =
  '(?:\\p{Regional_Indicator}{2}|(?:[\\u2190-\\u2193\\u2194\\u21A9\\u21AA\\u21B0\\u21B1\\u21BA\\u21BB\\u2307\\u23F1-\\u23FA\\u25B6\\u25C0\\u25CB\\u25CE\\u25CF\\u25D0\\u2605\\u2606\\u26D9\\u2713-\\u2718\\u279C\\u27A4]|(?![\\u00A9\\u00AE\\u2122\\u2194-\\u2199\\u25AA\\u25AB\\u25FB-\\u25FE])\\p{Extended_Pictographic})[\\uFE0F\\uFE0E\\p{Emoji_Modifier}]*(?:\\u200D\\p{Extended_Pictographic}[\\uFE0F\\p{Emoji_Modifier}]*)*)';
const GLYPH_RE = new RegExp(GLYPH_SRC, 'gu');
const HAS_RE = /[←-⯿〰〽㊗㊙\u{1F000}-\u{1FAFF}]/u;

const SKIP = 'svg, script, style, textarea, kbd, .stimulus, .psy-stage, [data-keep-glyphs]';
/** Headings and tabs read better without a decorative leading icon. */
const PLAIN_LEAD = 'h1, h2, h3, h4, .tabs-big button, .radio-card b, .radio-card strong';

export function iconNameFor(glyph: string): string {
  const g = glyph.replace(/[\uFE0F\uFE0E]/g, '');
  if (/^\p{Regional_Indicator}/u.test(g)) return 'map-pin';
  const first = String.fromCodePoint(g.codePointAt(0) ?? 0);
  return GLYPH_ICON[first] ?? ARROWS[first] ?? 'circle-dot';
}

function inner(name: string): string {
  return ICONS[name] ?? ICONS['circle-dot'];
}

/** Inline SVG markup for a named icon. */
export function icon(name: string, cls = ''): string {
  return `<svg class="ic${cls ? ' ' + cls : ''}" data-ic="${name}" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner(name)}</svg>`;
}

const cache = new Map<string, SVGSVGElement>();
function iconNode(name: string, filled: boolean, cls: string): SVGSVGElement {
  let tpl = cache.get(name);
  if (!tpl) {
    const box = document.createElement('template');
    box.innerHTML = icon(name);
    tpl = box.content.firstElementChild as SVGSVGElement;
    cache.set(name, tpl);
  }
  const n = tpl.cloneNode(true) as SVGSVGElement;
  if (filled) n.setAttribute('fill', 'currentColor');
  if (cls) n.setAttribute('class', `ic ${cls}`);
  return n;
}

/** Remove pictographic symbols from plain text (select options). */
export function stripGlyphs(text: string): string {
  return text.replace(GLYPH_RE, (g) => (ARROWS[g] ? g : '')).replace(/^\s+/, '');
}

function convert(node: Text) {
  const text = node.data;
  if (!HAS_RE.test(text)) return;
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP)) return;
  if (parent.closest('option, optgroup')) {
    const clean = stripGlyphs(text);
    if (clean !== text) node.data = clean;
    return;
  }
  const matches = [...text.matchAll(GLYPH_RE)];
  if (!matches.length) return;
  const alone = text.replace(GLYPH_RE, '').trim() === '';
  const frag = document.createDocumentFragment();
  let pos = 0;
  let changed = false;
  for (const m of matches) {
    const g = m[0];
    const at = m.index ?? 0;
    const before = text.slice(pos, at);
    const leading = !node.previousSibling && text.slice(0, at).trim() === '';
    // Arrows inside sentences are ordinary punctuation.
    if (ARROWS[g] && !alone && (!leading || /^\s*[←-↓]/.test(text.slice(at + g.length)))) continue;
    changed = true;
    const base = String.fromCodePoint(g.codePointAt(0) ?? 0);
    pos = at + g.length;
    if (leading && !alone && !ARROWS[g] && !'✓✔✗✖⚠'.includes(base) && parent.closest(PLAIN_LEAD)) {
      if (text[pos] === ' ') pos++;
      continue;
    }
    let name = iconNameFor(g);
    if (base === '▶' && parent.classList.contains('cmp-sig')) name = 'tri-right';
    if (base === '●' && parent.closest('.cmp-mission')) name = 'chevron-right';
    if (before) frag.append(before);
    frag.append(iconNode(name, FILLED.has(base), alone ? 'ic-solo' : base === '☆' ? 'ic-off' : ''));
  }
  if (!changed) return;
  if (pos < text.length) frag.append(text.slice(pos));
  node.replaceWith(frag);
}

/** Replace every emoji under root with its SVG icon. */
export function iconize(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    convert(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  if ((root as Element).namespaceURI === SVG_NS) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (HAS_RE.test((n as Text).data)) hits.push(n as Text);
  for (const n of hits) convert(n);
}

/** Keep the whole document iconised. Mutations are handled before the next paint. */
export function installIcons(root: HTMLElement = document.body) {
  iconize(root);
  const obs = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') iconize(r.target);
      else for (const n of r.addedNodes) if (n.isConnected) iconize(n);
    }
  });
  obs.observe(root, { childList: true, subtree: true, characterData: true });
  return obs;
}

// ——— canvas ———
const paths = new Map<string, Path2D>();
function pathFor(name: string): Path2D {
  let p = paths.get(name);
  if (p) return p;
  p = new Path2D();
  const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG_NS}">${inner(name)}</svg>`, 'image/svg+xml');
  for (const e of doc.documentElement.children) {
    const v = (k: string) => parseFloat(e.getAttribute(k) ?? '0');
    switch (e.tagName) {
      case 'path':
        p.addPath(new Path2D(e.getAttribute('d') ?? ''));
        break;
      case 'circle':
        p.moveTo(v('cx') + v('r'), v('cy'));
        p.arc(v('cx'), v('cy'), v('r'), 0, Math.PI * 2);
        break;
      case 'ellipse':
        p.moveTo(v('cx') + v('rx'), v('cy'));
        p.ellipse(v('cx'), v('cy'), v('rx'), v('ry'), 0, 0, Math.PI * 2);
        break;
      case 'rect':
        p.roundRect(v('x'), v('y'), v('width'), v('height'), v('rx') || v('ry'));
        break;
      case 'line':
        p.moveTo(v('x1'), v('y1'));
        p.lineTo(v('x2'), v('y2'));
        break;
      case 'polyline':
      case 'polygon': {
        const pts = (e.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
        for (let i = 0; i + 1 < pts.length; i += 2) {
          if (i) p.lineTo(pts[i], pts[i + 1]);
          else p.moveTo(pts[i], pts[i + 1]);
        }
        if (e.tagName === 'polygon') p.closePath();
        break;
      }
    }
  }
  paths.set(name, p);
  return p;
}

/** Draw a named icon centred on (x, y), without a backdrop. */
export function drawIcon(g: CanvasRenderingContext2D, name: string, x: number, y: number, size: number, color: string) {
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 24, size / 24);
  g.strokeStyle = color;
  g.lineWidth = 1.75;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke(pathFor(name));
  g.restore();
}

/** Draw the icon for a glyph centred on the current canvas origin. */
export function drawGlyphIcon(g: CanvasRenderingContext2D, glyph: string, size: number, color = '#e6e8ea') {
  g.save();
  g.beginPath();
  g.arc(0, 0, size * 0.8, 0, Math.PI * 2);
  g.fillStyle = 'rgba(18, 20, 22, 0.92)';
  g.fill();
  g.lineWidth = size * 0.08;
  g.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  g.stroke();
  g.translate(-size / 2, -size / 2);
  g.scale(size / 24, size / 24);
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke(pathFor(iconNameFor(glyph)));
  g.restore();
}
