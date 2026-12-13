// ============================================================================
// imagefit.js — مطابقة الجرّات بالصورة (Inverse rendering)
//
// بعد استخراج الهيكل يُرسم كل شيء بالقلم ويُقارن بالصورة بكسلاً ببكسل:
//   ١. ضبط القلم كله (الحجم، الزاوية، الاستدارة) لأقل فرق
//   ٢. تحريك كل نقطة (ومقبضيها) خطوات صغيرة تتناقص، وقبول الحركة فقط إن قلّ الفرق
//      (والنسخ المرتبطة تتحرك مع أصلها، فتبقى القطع المكررة متطابقة)
//   ٣. في وضع الضغط: ضبط عرض الجرّة عند كل نقطة
// الفرق = عدد البكسلات التي يختلف فيها (حبر الرسم) عن (حبر الصورة) — XOR.
// ============================================================================
import { renderStroke } from './methods.js';
import { transformNodes, toBeziers } from './geom.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * @param {object} o
 *   strokes  — the document's stroke array (image strokes are edited in place)
 *   style    — document style (pen may be adjusted when o.pen)
 *   mask     — Uint8Array ink mask of the analysis image (w×h)
 *   w,h, unit, rightPx, baselinePx — placement (analysis px)
 *   passes   — node passes (default 3), pen — adjust the pen globally (default true)
 *   onProgress(fraction, text)
 * @returns {{before:number, after:number, moves:number, pen?:object}} IoU before/after
 */
export async function refineToImage(o) {
  const { strokes, style, mask, w, h, unit, rightPx, baselinePx } = o;
  const passes = o.passes ?? 3;
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = cv.getContext('2d', { willReadFrequently: true });
  const P = (q) => [q.x * unit + rightPx + 0.5, baselinePx - q.y * unit + 0.5];
  const editable = strokes.filter((s) => (s.src === 'image') && !s.hidden && s.kind !== 'shape');
  const byId = new Map(strokes.map((s) => [s.id, s]));
  const sources = editable.filter((s) => !s.ref);
  const copiesOf = new Map(sources.map((s) => [s.id, []]));
  editable.forEach((s) => { if (s.ref && copiesOf.has(s.ref.src)) copiesOf.get(s.ref.src).push(s); });
  const others = strokes.filter((s) => !s.hidden && !editable.includes(s)); // fixed ink (e.g. visible outlines)

  // a coarser sweep step is still exact for the hull pieces (≈ L²κ/8 error), and much faster
  const polysOf = (s, nodes) => renderStroke({ ...s, n: nodes ?? s.n }, style, 0, { step: 0.08 });
  /** pixel box that can change when node k moves: its neighbouring Bézier segments + the nib radius */
  const affectedBox = (s, a, b, k) => {
    const pts = [];
    const margin = ((style.pen.size ?? 1) * Math.max(1, ...a.map((q) => q.w ?? 1), ...b.map((q) => q.w ?? 1)) * 0.6 + 0.12) * unit;
    for (const nodes of [a, b]) {
      const segs = toBeziers(nodes, !!s.closed);
      if (!segs.length) nodes.forEach((q) => pts.push(q));
      segs.forEach((sg) => { const near = [sg.i0, sg.i1].some((i) => Math.abs(i - k) <= 2 || (s.closed && Math.abs(i - k) >= nodes.length - 2)); if (near) pts.push(sg.p0, sg.p1, sg.p2, sg.p3); });
    }
    if (!pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach((q) => { const [x, y] = P(q); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
    x0 = Math.max(0, Math.floor(x0 - margin)); y0 = Math.max(0, Math.floor(y0 - margin));
    x1 = Math.min(w - 1, Math.ceil(x1 + margin)); y1 = Math.min(h - 1, Math.ceil(y1 + margin));
    return x1 < x0 || y1 < y0 ? null : { x0, y0, rw: x1 - x0 + 1, rh: y1 - y0 + 1 };
  };
  const nodesOfCopy = (c, srcNodes) => transformNodes(srcNodes, c.ref.m);
  const bboxPx = (list) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    list.forEach((polys) => polys.forEach((poly) => poly.forEach((q) => { const [x, y] = P(q); if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; })));
    if (!isFinite(x0)) return null;
    x0 = Math.max(0, Math.floor(x0) - 1); y0 = Math.max(0, Math.floor(y0) - 1);
    x1 = Math.min(w - 1, Math.ceil(x1) + 1); y1 = Math.min(h - 1, Math.ceil(y1) + 1);
    return x1 < x0 || y1 < y0 ? null : { x0, y0, rw: x1 - x0 + 1, rh: y1 - y0 + 1 };
  };
  const raster = (polys, R) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, R.rw + 2, R.rh + 2);
    g.setTransform(1, 0, 0, 1, -R.x0, -R.y0);
    g.beginPath();
    // world box of the ROI: draw only the pieces that can touch it
    const wx0 = (R.x0 - 1 - rightPx - 0.5) / unit, wx1 = (R.x0 + R.rw + 1 - rightPx - 0.5) / unit;
    const wy1 = (baselinePx + 0.5 - (R.y0 - 1)) / unit, wy0 = (baselinePx + 0.5 - (R.y0 + R.rh + 1)) / unit;
    for (const poly of polys) {
      let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
      for (const q of poly) { if (q.x < ax) ax = q.x; if (q.x > bx) bx = q.x; if (q.y < ay) ay = q.y; if (q.y > by) by = q.y; }
      if (bx < wx0 || ax > wx1 || by < wy0 || ay > wy1) continue;
      poly.forEach((q, j) => { const [x, y] = P(q); if (j) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath();
    }
    g.fillStyle = '#000';
    g.fill('nonzero');
    const d = g.getImageData(0, 0, R.rw, R.rh).data;
    const out = new Uint8Array(R.rw * R.rh);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    return out;
  };

  // ---- coverage counts of everything that is drawn
  let cov;
  const cache = new Map(); // stroke id -> polys
  const buildCoverage = () => {
    cov = new Uint16Array(w * h);
    const full = { x0: 0, y0: 0, rw: w, rh: h };
    const add = (polys) => { if (!polys.length) return; const R = bboxPx([polys]); if (!R) return; const r = raster(polys, R); for (let y = 0; y < R.rh; y++) for (let x = 0; x < R.rw; x++) if (r[y * R.rw + x]) cov[(y + R.y0) * w + x + R.x0]++; };
    cache.clear();
    for (const s of sources) { const p = polysOf(s); cache.set(s.id, p); add(p); for (const c of copiesOf.get(s.id)) { const pc = polysOf(c, nodesOfCopy(c, s.n)); cache.set(c.id, pc); add(pc); } }
    for (const s of others) add(renderStroke(s, style, 0));
    return full;
  };
  const iou = () => { let a = 0, u = 0; for (let i = 0; i < w * h; i++) { const r = cov[i] > 0 ? 1 : 0, m = mask[i]; a += r & m; u += r | m; } return u ? a / u : 0; };
  const xorAll = () => { let e = 0; for (let i = 0; i < w * h; i++) e += ((cov[i] > 0 ? 1 : 0) !== mask[i]) ? 1 : 0; return e; };

  /** change in XOR error if `oldP` is replaced by `newP` (does not apply) — returns {d, apply} */
  const delta = (oldP, newP, box) => {
    const R = box || bboxPx([oldP, newP]);
    if (!R) return { d: 0, apply: () => {}, revert: () => {} };
    const O = raster(oldP, R), N = raster(newP, R);
    let d = 0;
    for (let y = 0; y < R.rh; y++) for (let x = 0; x < R.rw; x++) {
      const k = y * R.rw + x;
      if (O[k] === N[k]) continue;
      const i = (y + R.y0) * w + x + R.x0;
      const before = cov[i] > 0 ? 1 : 0;
      const after = (cov[i] - O[k] + N[k]) > 0 ? 1 : 0;
      d += (after !== mask[i] ? 1 : 0) - (before !== mask[i] ? 1 : 0);
    }
    const upd = (sgn) => { for (let y = 0; y < R.rh; y++) for (let x = 0; x < R.rw; x++) { const k = y * R.rw + x; if (O[k] !== N[k]) cov[(y + R.y0) * w + x + R.x0] += sgn * (N[k] - O[k]); } };
    return { d, apply: () => upd(1), revert: () => upd(-1) };
  };

  /** try new nodes for a source stroke (+ its linked copies); keep if the error drops */
  const tryNodes = (s, nn, k) => {
    const members = [s, ...copiesOf.get(s.id)];
    let total = 0;
    const applied = [];
    for (const m of members) {
      const nodes = m === s ? nn : nodesOfCopy(m, nn);
      const np = polysOf(m, nodes);
      const box = k == null ? null : affectedBox(m, m.n, nodes, k);
      const r = delta(cache.get(m.id), np, box);
      r.apply(); // tentatively, so overlapping members are counted right
      applied.push({ m, np, r, box, old: cache.get(m.id) });
      cache.set(m.id, np);
      total += r.d;
    }
    if (total < 0) { s.n = nn; members.forEach((m) => { if (m.ref) m.n = nodesOfCopy(m, nn); }); return total; }
    // revert
    for (const a of applied.reverse()) { a.r.revert(); cache.set(a.m.id, a.old); }
    return 0;
  };

  const moveNode = (nodes, k, dx, dy) => nodes.map((nd, i) => {
    if (i !== k) return nd;
    const o2 = { ...nd, x: nd.x + dx, y: nd.y + dy };
    if (nd.hi) o2.hi = { x: nd.hi.x + dx, y: nd.hi.y + dy };
    if (nd.ho) o2.ho = { x: nd.ho.x + dx, y: nd.ho.y + dy };
    return o2;
  });
  const scaleHandle = (nodes, k, which, f) => nodes.map((nd, i) => {
    if (i !== k || !nd[which]) return nd;
    return { ...nd, [which]: { x: nd.x + (nd[which].x - nd.x) * f, y: nd.y + (nd[which].y - nd.y) * f } };
  });
  const setW = (nodes, k, f) => nodes.map((nd, i) => (i === k ? { ...nd, w: Math.max(0.05, (nd.w ?? 1) * f) } : nd));

  const t0 = now();
  buildCoverage();
  const before = iou();
  let moves = 0;
  const yieldUI = async () => new Promise((r) => setTimeout(r, 0));
  let last = now();
  const tick = async (f, text) => { if (now() - last > 40) { o.onProgress && o.onProgress(f, text); await yieldUI(); last = now(); } };

  // ---- 1. the pen as a whole
  let penOut = null;
  if (o.pen !== false && sources.length) {
    const m = style.method;
    const knobs = m === 'calligraphic' ? [['size', 0.06, 'mul'], ['angle', 2, 'add'], ['roundness', 0.025, 'add']]
      : m === 'pressure' ? [['size', 0.06, 'mul']]
        : m === 'monoline' ? [['mono.width', 0.06, 'mul']] : m === 'geometric' ? [['geo.width', 0.06, 'mul']] : [];
    const get = (k) => (k.includes('.') ? style[k.split('.')[0]][k.split('.')[1]] : style.pen[k]);
    const set = (k, v) => { if (k.includes('.')) style[k.split('.')[0]][k.split('.')[1]] = v; else style.pen[k] = v; };
    let err = xorAll();
    for (let round = 0; round < 3; round++) {
      let improved = false;
      for (const [k, step, mode] of knobs) {
        for (const sign of [1, -1]) {
          const old = get(k);
          let nv = mode === 'mul' ? old * (1 + sign * step / (round + 1)) : old + sign * step / (round + 1);
          if (k === 'roundness') nv = Math.min(1, Math.max(0.02, nv));
          set(k, nv);
          buildCoverage();
          const e = xorAll();
          if (e < err) { err = e; improved = true; break; }
          set(k, old);
        }
        await tick(0.05 + round * 0.03, 'ضبط القلم…');
      }
      if (!improved && round > 0) break;
    }
    // tidy values for the panel (Illustrator-like precision)
    style.pen.angle = Math.round(style.pen.angle * 2) / 2;
    if (style.pen.roundness != null) style.pen.roundness = Math.round(style.pen.roundness * 200) / 200;
    if (style.pen.size != null) style.pen.size = Math.round(style.pen.size * 100) / 100;
    buildCoverage();
    penOut = { size: +(style.pen.size ?? 1).toFixed(3), angle: +(+style.pen.angle).toFixed(1), roundness: +(+style.pen.roundness).toFixed(3) };
  }

  // ---- 2. node positions, handle lengths (and widths in pressure mode)
  const totalNodes = sources.reduce((n, s) => n + s.n.length, 0) || 1;
  const steps = [0.3, 0.15, 0.07, 0.035].slice(0, Math.max(1, passes + 1));
  const budget = o.budgetMs ?? 20000;
  for (let pi = 0; pi < steps.length; pi++) {
    if (now() - t0 > budget) break;
    const st = steps[pi];
    let done = 0;
    for (const s of sources) {
      for (let k = 0; k < s.n.length; k++) {
        let improved = true, guard = 0;
        while (improved && guard++ < 4) {
          improved = false;
          for (const [dx, dy] of [[st, 0], [-st, 0], [0, st], [0, -st]]) {
            if (tryNodes(s, moveNode(s.n, k, dx, dy), k) < 0) { moves++; improved = true; break; }
          }
        }
        if (pi > 0) {
          for (const which of ['hi', 'ho']) for (const f of [1.25, 0.8]) if (s.n[k][which] && tryNodes(s, scaleHandle(s.n, k, which, f), k) < 0) { moves++; break; }
          if (s.n[k].w != null) for (const f of [1.12, 0.89]) if (tryNodes(s, setW(s.n, k, f), k) < 0) { moves++; break; }
        }
        done++;
        await tick(0.15 + 0.85 * (pi + done / totalNodes) / steps.length, `مطابقة النقاط بالصورة… (${pi + 1}/${steps.length})`);
      }
    }
  }
  const after = iou();
  o.onProgress && o.onProgress(1, 'تمت المطابقة');
  return { before: +before.toFixed(3), after: +after.toFixed(3), moves, pen: penOut, ms: Math.round(now() - t0) };
}
