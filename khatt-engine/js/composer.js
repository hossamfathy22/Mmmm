// ============================================================================
// composer.js — تركيب الكلمة/الشعار: الاتصال، الكشيدة، النقاط، الحركات، السطور، التحويلات
// Text → positioned strokes ("a logo") in design units.
//   • RTL layout of glyph forms, kashida stretching at joins
//   • chains the MAIN strokes of each connected part into ONE pen stroke
//     (continuous ductus, seamless joins, profile tapers only at part ends)
//   • dots (إعجام) as nib stamps / round / square / diamond / bar / hat / dash
//   • marks: hamza, madda, harakat
//   • multi-line stacking with justification by kashida (فيديو عزنا بطبعنا)
//   • whole-logo transforms: slant (shear), arc, vertical, mirror
// ============================================================================
import { shapeLine } from './shaping.js';
import { glyphGeometry, hamzaShape } from './letters.js';
import { M, transformNodes, DEG, bboxOf, unionBox } from './geom.js';

let UID = 1;
export const uid = (p = 's') => `${p}${(UID++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ------------------------------------------------------------------ dots
export function dotStrokes(n, anchor, dna, side = 'above') {
  const out = [];
  const sz = dna.dotSize ?? 1;
  const gap = (dna.dotGap ?? 0.35) + sz;
  const one = (x, y, extra = {}) => out.push(dotAt(x, y, dna, extra));
  if (n === 1) one(anchor.x, anchor.y);
  else if (n === 2) {
    if (dna.dot2 === 'dash') {
      const L = gap * 0.75, a = 160 * DEG;
      out.push({ n: [{ x: anchor.x - Math.cos(a) * L, y: anchor.y - Math.sin(a) * L }, { x: anchor.x + Math.cos(a) * L, y: anchor.y + Math.sin(a) * L }], kind: 'dot', name: 'نقطتان (شرطة)' });
    } else { one(anchor.x + gap / 2, anchor.y); one(anchor.x - gap / 2, anchor.y); }
  } else if (n === 3) {
    if (dna.dot3 === 'hat') { // فيديو هلا بشر: شرطة + علامة
      const L = gap * 0.85;
      out.push({ n: [{ x: anchor.x + L, y: anchor.y - 0.15 }, { x: anchor.x - L, y: anchor.y - 0.15 }], kind: 'dot', name: 'شرطة الشين' });
      out.push({ n: [{ x: anchor.x + 0.42, y: anchor.y + 0.45 }, { x: anchor.x, y: anchor.y + 1.0, c: 1 }, { x: anchor.x - 0.38, y: anchor.y + 0.5 }], kind: 'dot', name: 'علامة الشين' });
    } else if (dna.dot3 === 'bar') {
      const L = gap * 1.2;
      out.push({ n: [{ x: anchor.x + L, y: anchor.y }, { x: anchor.x - L, y: anchor.y }], kind: 'dot', name: 'شرطة' });
    } else {
      const up = side === 'below' ? -1 : 1;
      one(anchor.x + gap / 2, anchor.y); one(anchor.x - gap / 2, anchor.y); one(anchor.x, anchor.y + up * gap * 0.86);
    }
  }
  return out;
}
function dotAt(x, y, dna, extra) {
  const sz = (dna.dotSize ?? 1);
  const style = dna.dotStyle || 'nib';
  if (style === 'nib') {
    const a = (dna.dotAngle ?? -50) * DEG, L = 0.42 * sz;
    return { n: [{ x: x - Math.cos(a) * L, y: y - Math.sin(a) * L }, { x: x + Math.cos(a) * L, y: y + Math.sin(a) * L }], kind: 'dot', name: 'نقطة', ...extra };
  }
  return { n: [{ x, y }], kind: 'dot', dotShape: style, dotSize: sz, name: 'نقطة', ...extra };
}

// ------------------------------------------------------------------ marks
function markStrokes(mark, g, dna, scale = 0.5) {
  const t = g.top || { x: -0.5, y: dna.alef + 1 };
  const b = g.bottom || { x: -0.5, y: -1 };
  switch (mark) {
    case 'hamzaAbove': return [{ n: hamzaShape(t.x, t.y + 0.1, scale), kind: 'mark', name: 'همزة' }];
    case 'hamzaBelow': return [{ n: hamzaShape(b.x, b.y - 0.1, scale), kind: 'mark', name: 'همزة تحت' }];
    case 'madda': return [{ n: [{ x: t.x + 0.9, y: t.y }, { x: t.x + 0.4, y: t.y + 0.35 }, { x: t.x - 0.25, y: t.y - 0.05 }, { x: t.x - 0.85, y: t.y + 0.3 }], kind: 'mark', name: 'مدة' }];
    case 'wasla': return [{ n: [{ x: t.x + 0.5, y: t.y + 0.4 }, { x: t.x, y: t.y }, { x: t.x - 0.5, y: t.y + 0.4 }], kind: 'mark', name: 'وصلة' }];
    case 'fatha': return [{ n: [{ x: t.x + 0.55, y: t.y + 0.35 }, { x: t.x - 0.55, y: t.y - 0.05 }], kind: 'mark', name: 'فتحة' }];
    case 'fathatan': return [{ n: [{ x: t.x + 0.55, y: t.y + 0.35 }, { x: t.x - 0.55, y: t.y - 0.05 }], kind: 'mark' }, { n: [{ x: t.x + 0.55, y: t.y + 0.95 }, { x: t.x - 0.55, y: t.y + 0.55 }], kind: 'mark' }];
    case 'kasra': return [{ n: [{ x: b.x + 0.55, y: b.y + 0.2 }, { x: b.x - 0.55, y: b.y - 0.2 }], kind: 'mark', name: 'كسرة' }];
    case 'kasratan': return [{ n: [{ x: b.x + 0.55, y: b.y + 0.2 }, { x: b.x - 0.55, y: b.y - 0.2 }], kind: 'mark' }, { n: [{ x: b.x + 0.55, y: b.y - 0.4 }, { x: b.x - 0.55, y: b.y - 0.8 }], kind: 'mark' }];
    case 'damma': case 'dammatan': return [{ n: [{ x: t.x + 0.1, y: t.y + 0.15 }, { x: t.x + 0.35, y: t.y + 0.6 }, { x: t.x - 0.05, y: t.y + 0.75 }, { x: t.x - 0.1, y: t.y + 0.3 }, { x: t.x - 0.55, y: t.y - 0.3 }], kind: 'mark', name: 'ضمة' }];
    case 'shadda': return [{ n: [{ x: t.x + 0.7, y: t.y + 0.6 }, { x: t.x + 0.45, y: t.y + 0.05, c: 1 }, { x: t.x + 0.1, y: t.y + 0.45 }, { x: t.x - 0.2, y: t.y + 0.05, c: 1 }, { x: t.x - 0.55, y: t.y + 0.55 }], kind: 'mark', name: 'شدة' }];
    case 'sukun': return [{ n: [{ x: t.x, y: t.y + 0.7 }, { x: t.x - 0.35, y: t.y + 0.35 }, { x: t.x, y: t.y }, { x: t.x + 0.35, y: t.y + 0.35 }, { x: t.x, y: t.y + 0.7 }], kind: 'mark', name: 'سكون' }];
    default: return [];
  }
}

// --------------------------------------------------------------- terminals
function applyTerminal(stroke, dna) {
  if (!stroke.hd || dna.terminal !== 'barb') return stroke;
  const p = stroke.n[0];
  // شظية: a short hairline hook entering the stem top from the left
  stroke.n = [{ x: p.x - 0.55, y: p.y - 0.32 }, { x: p.x, y: p.y, c: 1 }, ...stroke.n.slice(1)];
  return stroke;
}

const offsetNodes = (nodes, dx, dy) => nodes.map((p) => {
  const o = { ...p, x: p.x + dx, y: p.y + dy };
  if (p.hi) o.hi = { x: p.hi.x + dx, y: p.hi.y + dy };
  if (p.ho) o.ho = { x: p.ho.x + dx, y: p.ho.y + dy };
  return o;
});

/**
 * Compose a line of text into strokes.
 * opts: { kashida: number | number[] (per join), chain: true, marks: true, harakat: true }
 * Returns { strokes:[{id,n,kind:'main'|'sub'|'dot'|'mark', glyph, order, name}], glyphs:[...], width, bbox }
 */
export function composeLine(text, dna, opts = {}) {
  const words = shapeLine(text);
  const strokes = [];
  const glyphs = [];
  let x = 0;
  let joinIdx = 0;
  const kash = opts.kashida ?? dna.kashida ?? 0;
  const kashAt = (i) => Array.isArray(kash) ? (kash[i] ?? 0) : kash;
  let order = 0;
  words.forEach((parts, wi) => {
    if (wi > 0) x -= dna.wordGap;
    parts.forEach((part, pi) => {
      if (pi > 0) x -= dna.partGap;
      let chain = null; // merged main stroke of this part
      part.forEach((gl, gi) => {
        const g = glyphGeometry(gl.skel, gl.form, dna);
        const gx = x;
        const gIndex = glyphs.length;
        glyphs.push({ ch: gl.ch, fam: gl.fam, skel: gl.skel, form: gl.form, x: gx, adv: g.adv, top: g.top && { x: g.top.x + gx, y: g.top.y }, bottom: g.bottom && { x: g.bottom.x + gx, y: g.bottom.y } });
        g.strokes.forEach((s) => {
          applyTerminal(s, dna);
          const n = offsetNodes(s.n, gx, 0);
          if (s.main && opts.chain !== false) {
            if (chain && (gl.form === 'med' || gl.form === 'fin')) {
              // continue the pen stroke: drop the duplicated join node when touching
              const last = chain.n[chain.n.length - 1];
              const first = n[0];
              if (Math.abs(last.x - first.x) < 1e-6 && Math.abs(last.y - first.y) < 1e-6) chain.n.push(...n.slice(1));
              else chain.n.push(...n);
              chain.glyphs.push(gIndex);
              chain.name += ' + ' + (s.name || gl.ch);
            } else {
              chain = { id: uid(), n, kind: 'main', glyphs: [gIndex], order: order++, name: s.name || gl.ch, hd: s.hd };
              strokes.push(chain);
            }
          } else {
            strokes.push({ id: uid(), n, kind: s.main ? 'main' : (s.mark ? 'mark' : 'sub'), glyphs: [gIndex], order: order++, name: s.name, hd: s.hd });
          }
        });
        // dots
        if (gl.dots && g.dots) {
          const side = gl.dots.side;
          const anc = side === 'inside' ? (g.dots.inside || g.dots.below) : side === 'below' ? g.dots.below : g.dots.above;
          if (anc) dotStrokes(gl.dots.n, { x: anc.x + gx, y: anc.y }, dna, side).forEach((d) => strokes.push({ id: uid(), ...d, glyphs: [gIndex], order: 1000 + order++ }));
        }
        if (opts.marks !== false && gl.mark) markStrokes(gl.mark, glyphs[gIndex], dna).forEach((m) => strokes.push({ id: uid(), ...m, glyphs: [gIndex], order: 2000 + order++ }));
        if (opts.harakat !== false && gl.harakat?.length) gl.harakat.forEach((h) => markStrokes(h, glyphs[gIndex], dna, 0.5).forEach((m) => strokes.push({ id: uid(), ...m, glyphs: [gIndex], order: 3000 + order++ })));
        x -= g.adv;
        // kashida after a joining glyph
        if (gi < part.length - 1) { const k = kashAt(joinIdx++); x -= k; }
      });
    });
  });
  // sort by drawing order (main strokes first per part, then subs, dots, marks)
  strokes.sort((a, b) => a.order - b.order);
  const width = -x;
  // shift so that the line spans [0, width] (left edge at 0) — easier for layout
  strokes.forEach((s) => { s.n = offsetNodes(s.n, width, 0); });
  glyphs.forEach((g) => { g.x += width; if (g.top) g.top.x += width; if (g.bottom) g.bottom.x += width; });
  return { strokes, glyphs, width, joins: joinIdx };
}

/**
 * Compose a whole logo (multi-line) with layout options.
 * layout: { align: 'right'|'center'|'left'|'justify', lineGap, slant, arc, vertical, mirror, kashida }
 */
export function composeLogo(text, dna, layout = {}) {
  const lines = text.split(/\n/).filter((l) => l.trim().length);
  const composed = lines.map((l) => composeLine(l, dna, { kashida: layout.kashida, chain: layout.chain, harakat: layout.harakat }));
  // justification by kashida: distribute extra length over the joins (التطويل)
  if (layout.align === 'justify' && composed.length > 1) {
    const maxW = Math.max(...composed.map((c) => c.width));
    composed.forEach((c, i) => {
      const extra = maxW - c.width;
      if (extra > 0.05 && c.joins > 0) {
        const k = (dna.kashida || 0) + extra / c.joins;
        composed[i] = composeLine(lines[i], dna, { kashida: k, chain: layout.chain, harakat: layout.harakat });
      }
    });
  }
  const maxW = Math.max(0, ...composed.map((c) => c.width));
  const lineH = dna.alef + (layout.lineGap ?? dna.lineGap ?? 3) + dna.bowl;
  let strokes = [];
  const glyphs = [];
  composed.forEach((c, i) => {
    let dx = 0;
    const al = layout.align || 'center';
    if (al === 'right' || al === 'justify') dx = maxW - c.width;
    else if (al === 'center') dx = (maxW - c.width) / 2;
    const dy = -i * lineH;
    c.strokes.forEach((s) => strokes.push({ ...s, line: i, n: offsetNodes(s.n, dx, dy) }));
    c.glyphs.forEach((g) => glyphs.push({ ...g, line: i, x: g.x + dx, y: dy }));
  });
  // ----- transforms
  const slant = layout.slant ?? dna.slant ?? 0;
  if (slant) {
    const m = M.shearX(Math.tan(slant * DEG));
    strokes = strokes.map((s) => ({ ...s, n: transformNodes(s.n, m) }));
  }
  if (layout.arc) strokes = strokes.map((s) => ({ ...s, n: arcNodes(s.n, maxW, layout.arc) }));
  if (layout.mirror) {
    const m = M.mul(M.translate(maxW, 0), M.scale(-1, 1));
    strokes = strokes.map((s) => ({ ...s, n: transformNodes(s.n, m) }));
  }
  if (layout.vertical) {
    const m = M.rotate(90 * DEG);
    strokes = strokes.map((s) => ({ ...s, n: transformNodes(s.n, m) }));
  }
  return { strokes, glyphs, lines: composed.length, width: maxW, lineH };
}

/** bend the baseline into an arc (degrees of arc over the full width) */
function arcNodes(nodes, width, arcDeg) {
  const ang = arcDeg * DEG;
  if (Math.abs(ang) < 1e-4) return nodes;
  const R = width / ang;
  const cx = width / 2;
  const f = (p) => {
    const t = (p.x - cx) / R; // angle
    const r = R + p.y;
    return { x: cx + r * Math.sin(t), y: r * Math.cos(t) - R };
  };
  return nodes.map((p) => {
    const o = { ...p, ...f(p) };
    if (p.hi) o.hi = f(p.hi);
    if (p.ho) o.ho = f(p.ho);
    return o;
  });
}

export function strokesBBox(strokes) {
  let b = null;
  strokes.forEach((s) => { b = unionBox(b, bboxOf(s.n.concat(s.n.flatMap((p) => [p.hi, p.ho].filter(Boolean))))); });
  return b || { x0: 0, y0: 0, x1: 1, y1: 1, w: 1, h: 1 };
}
