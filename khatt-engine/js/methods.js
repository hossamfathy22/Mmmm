// ============================================================================
// methods.js — طرق الرسم المستخلصة من الفيديوهات (كلها خيارات لنفس الهيكل)
//   calligraphic : فرشاة الخط Calligraphic Brush (زاوية/استدارة/حجم) — شاي، هلا، مكة، صنعاء، عزنا
//   pressure     : فرشاة الضغط / Width profile (رفيع-سميك-رفيع) — مغزل
//   marker       : فرشاة الماركر / Art brush (جرافيتي) — حبشتكلات
//   monoline     : خط أحادي السمك + قصّات مائلة + سيريف مسطح — فيلارية
//   geometric    : كوفي هندسي (زوايا 45/90، شطف، نقاط معينات) — عزنا (الكوفي)
//   faceted      : مضلّع ذو أوجه مع فراغات وتدوير خفيف للزوايا — جلمود
//   outline      : رسم بالمحيط (Pen tool) ثم Fill + Unite، نهايات كروية — Calla / أوسان
//   latin        : مطابقة لاتيني (قلم مستطيل، تباين معكوس، سيريف) — تعريب الشعارات اللاتينية
// Every method returns polygons in design units; union/fit happens at export.
// ============================================================================
import { sweepStroke, nibPolygon } from './nib.js';
import { sampleSkeleton, rdp, DEG, sub, norm, add, mul, perp, dist, convexHull, toBeziers, bezPoint } from './geom.js';
import { unionPolys, strokePolyline, offsetPolygons, booleanOp, halfPlane } from './boolean.js';
import { rdpClosed } from './fit.js';

export const METHODS = {
  calligraphic: { label: 'قلم الخط (فرشاة كاليغرافي)', video: 'شاي 74°/10%/10pt — هلا 68°/12%/15pt — مكة 40°/15% — صنعاء 0°/18% — عزنا 85°/8%' },
  pressure: { label: 'فرشاة الضغط (Width Profile)', video: 'مغزل: جرّات مقطّعة رفيعة الطرفين' },
  marker: { label: 'ماركر / جرافيتي (Art Brush)', video: 'حبشتكلات: فرشاة ماركر ثم تدوير عمودي' },
  monoline: { label: 'أحادي السمك + قصّات', video: 'فيلارية: سمك ثابت، سيريف مسطح بزيادات متساوية، قصّات مائلة' },
  geometric: { label: 'كوفي هندسي', video: 'عزنا: زوايا 45°، معينات، سطور متراكبة بمسافات متساوية' },
  faceted: { label: 'مضلّع بأوجه (حجري)', video: 'جلمود: أوجه حادة مع فراغات وتدوير خفيف' },
  outline: { label: 'محيط (Pen Tool) + نهايات كروية', video: 'Calla / أوسان: رسم المحيط ثم Fill و Unite وتنظيف النقاط' },
  latin: { label: 'مطابقة اللاتيني (تعريب)', video: 'برادا: نسخ السيريف والأقواس والأقطار من الحروف اللاتينية' },
};

export const DEFAULT_STYLE = {
  method: 'calligraphic',
  pen: { shape: 'ellipse', size: 1, angle: 70, roundness: 0.12, angleMode: 'fixed', angleVar: 0, sizeMode: 'fixed', sizeVar: 0, followOffset: 90, profile: { type: 'none', start: 1.2, end: 1.6, min: 0.04 }, seed: 7 },
  mono: { width: 0.7, cap: 'butt', join: 'round', cut: 0, serif: false, serifOver: 0.35, serifH: 0.32, miter: 3 },
  geo: { snap: 45, eps: 0.32, width: 0.8, radius: 0.0, chamfer: true },
  facet: { eps: 0.22, gap: 0.07, round: 0.04 },
  outline: { mode: 'fill', stroke: 0.08, ball: 0, inline: 0.18 },
  marker: { jitter: 6 },
  smooth: 0.02, // fitting tolerance at export
};

/** Merge a style with defaults (deep for nested groups) */
export function makeStyle(over = {}) {
  const s = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  for (const k of Object.keys(over)) {
    if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && s[k] && typeof s[k] === 'object') s[k] = { ...s[k], ...over[k], ...(k === 'pen' && over.pen.profile ? { profile: { ...s.pen.profile, ...over.pen.profile } } : {}) };
    else s[k] = over[k];
  }
  return s;
}

// ------------------------------------------------------------ dot shapes
function dotShape(stroke, style) {
  const p = stroke.n[0];
  const sz = (stroke.dotSize ?? 1) * (style.pen.size ?? 1) * 0.5;
  switch (stroke.dotShape) {
    case 'round': return [nibPolygon('round', p.x, p.y, sz * 0.95, sz * 0.95, 0)];
    case 'square': return [nibPolygon('rect', p.x, p.y, sz * 0.8, sz * 0.8, 0)];
    case 'diamond': return [nibPolygon('diamond', p.x, p.y, sz * 1.05, sz * 1.05, 0)];
    case 'bar': return [nibPolygon('rect', p.x, p.y, sz * 1.4, sz * 0.5, 0)];
    default: return [nibPolygon('rect', p.x, p.y, sz * 0.75, sz * 0.75, 45 * DEG)];
  }
}

const ends = (pts) => {
  if (pts.length < 2) return [];
  const a = pts[0], b = pts[Math.min(pts.length - 1, 2)];
  const y = pts[pts.length - 1], z = pts[Math.max(0, pts.length - 3)];
  return [{ p: a, t: norm(sub(a, b)) }, { p: y, t: norm(sub(y, z)) }];
};

// ------------------------------------------------------------ per-method
function calligraphic(stroke, style, i, opts) {
  const pen = { ...style.pen, ...(stroke.pen || {}) };
  if (style.dnaTerminal === 'taper' && stroke.kind === 'main' && (!pen.profile || pen.profile.type === 'none')) pen.profile = { type: 'taper-end', end: 1.8, min: 0.05 };
  return sweepStroke(stroke.n, pen, { strokeIndex: i, closed: stroke.closed, upto: opts.upto, step: opts.step }).pieces;
}

function pressure(stroke, style, i, opts) {
  const pen = { ...style.pen, shape: 'round', roundness: 1, ...(stroke.pen || {}) };
  const hasP = stroke.n.some((n) => n.p != null && n.p !== 1);
  // measured widths (traced from an image) already carry the whole profile: no extra taper
  const hasW = stroke.n.some((n) => n.w != null && n.w !== 1);
  if (hasW && !hasP) pen.profile = { type: 'none' };
  else if (!pen.profile || pen.profile.type === 'none') pen.profile = hasP ? { type: 'pressure', min: 0.03 } : { type: 'taper-both', start: 1.4, end: 1.8, min: 0.03 };
  if (stroke.kind === 'dot' && !hasW) pen.profile = { type: 'leaf', min: 0.2 };
  return sweepStroke(stroke.n, pen, { strokeIndex: i, closed: stroke.closed, upto: opts.upto, step: opts.step }).pieces;
}

function marker(stroke, style, i, opts) {
  const pen = { ...style.pen, shape: 'ellipse', roundness: Math.max(0.35, style.pen.roundness), angleMode: 'random', angleVar: style.marker.jitter, sizeMode: 'random', sizeVar: 0.08, ...(stroke.pen || {}) };
  pen.profile = stroke.kind === 'dot' ? { type: 'none' } : { type: 'spike', start: 1.0, end: 1.4, min: 0.12 };
  return sweepStroke(stroke.n, pen, { strokeIndex: i, closed: stroke.closed, upto: opts.upto, step: opts.step }).pieces;
}

function polylineOf(stroke, opts, step = 0.05) {
  const s = sampleSkeleton(stroke.n, { closed: stroke.closed, step });
  let pts = s.map((q) => ({ x: q.x, y: q.y }));
  if (opts.upto != null && isFinite(opts.upto)) pts = s.filter((q) => q.s <= opts.upto).map((q) => ({ x: q.x, y: q.y }));
  return pts;
}

function monoline(stroke, style, i, opts) {
  const m = style.mono;
  const w = (stroke.pen?.size ?? style.pen.size) * m.width;
  let pts = polylineOf(stroke, opts);
  if (pts.length < 2) return pts.length ? [nibPolygon('round', pts[0].x, pts[0].y, w / 2, w / 2, 0)] : [];
  pts = rdp(pts, 0.004);
  const cut = m.cut || 0;
  let polys = strokePolyline(pts, w, { join: m.join, cap: cut ? 'square' : m.cap, miterLimit: m.miter });
  if (cut && !stroke.closed) {
    // angled terminal cuts (قصّات مائلة): cut the square cap with a line at `cut` degrees
    for (const e of ends(pts)) {
      const dir = { x: Math.cos(cut * DEG), y: Math.sin(cut * DEG) };
      let nrm = perp(dir);
      if (nrm.x * e.t.x + nrm.y * e.t.y < 0) nrm = mul(nrm, -1);
      if (Math.abs(nrm.x * e.t.x + nrm.y * e.t.y) < 0.2) nrm = e.t; // cut parallel to stroke → plain butt
      polys = booleanOp(polys, [halfPlane(e.p, nrm, w * 0.9)], 'difference');
    }
  }
  if (m.serif && !stroke.closed && stroke.kind !== 'dot') {
    // slab serifs with equal overhangs at vertical stem ends (فيلارية)
    const extra = [];
    for (const e of ends(pts)) {
      if (Math.abs(e.t.y) > 0.8) {
        const over = m.serifOver * (style.pen.size ?? 1), h = m.serifH * w * 2;
        const cy = e.p.y + (e.t.y > 0 ? -h / 2 : h / 2) + (e.t.y > 0 ? w * 0.0 : 0);
        extra.push(nibPolygon('rect', e.p.x, cy, w / 2 + over, h / 2, 0));
      }
    }
    if (extra.length) polys = polys.concat(extra);
  }
  return polys;
}

/** snap a polyline's directions to multiples of `snap` degrees (Kufi grid) */
export function quantizePolyline(pts, snap = 45, eps = 0.3) {
  let s = rdp(pts, eps);
  if (s.length < 2) return s;
  const snapped = [];
  const lines = [];
  for (let k = 0; k < s.length - 1; k++) {
    const d = sub(s[k + 1], s[k]);
    const L = Math.hypot(d.x, d.y);
    if (L < 1e-6) continue;
    const a = Math.round(Math.atan2(d.y, d.x) / (snap * DEG)) * snap * DEG;
    lines.push({ p: s[k], q: s[k + 1], dir: { x: Math.cos(a), y: Math.sin(a) }, mid: { x: (s[k].x + s[k + 1].x) / 2, y: (s[k].y + s[k + 1].y) / 2 } });
  }
  if (!lines.length) return s;
  // each snapped line passes through its segment midpoint; vertices = intersections
  snapped.push(projectOnLine(lines[0].p, lines[0]));
  for (let k = 0; k < lines.length - 1; k++) {
    const A = lines[k], B = lines[k + 1];
    const X = intersectLines(A.mid, A.dir, B.mid, B.dir);
    if (X && dist(X, A.q) < 3) snapped.push(X);
    else { snapped.push(projectOnLine(A.q, A)); snapped.push(projectOnLine(A.q, B)); }
  }
  snapped.push(projectOnLine(lines[lines.length - 1].q, lines[lines.length - 1]));
  // drop zero-length and merge collinear
  const out = [snapped[0]];
  for (let k = 1; k < snapped.length; k++) if (dist(snapped[k], out[out.length - 1]) > 0.05) out.push(snapped[k]);
  return out;
}
function projectOnLine(p, L) { const t = (p.x - L.mid.x) * L.dir.x + (p.y - L.mid.y) * L.dir.y; return add(L.mid, mul(L.dir, t)); }
function intersectLines(p, d, q, e) {
  const den = d.x * e.y - d.y * e.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / den;
  return add(p, mul(d, t));
}

function geometric(stroke, style, i, opts) {
  const g = style.geo;
  const w = (stroke.pen?.size ?? style.pen.size) * g.width;
  if (stroke.kind === 'dot') { const c = stroke.n.reduce((a, p) => add(a, mul(p, 1 / stroke.n.length)), { x: 0, y: 0 }); return [nibPolygon('diamond', c.x, c.y, w * 0.85, w * 0.85, 0)]; }
  const pts = quantizePolyline(polylineOf(stroke, opts, 0.08), g.snap, g.eps);
  if (pts.length < 2) return [];
  let polys = strokePolyline(pts, w, { join: g.chamfer ? 'bevel' : 'miter', cap: 'butt', miterLimit: 10 });
  if (g.radius > 0) polys = offsetPolygons(offsetPolygons(polys, -g.radius, 'round'), g.radius, 'round');
  return polys;
}

function faceted(stroke, style, i, opts) {
  const f = style.facet;
  const base = calligraphic(stroke, style, i, opts);
  const rings = unionPolys(base, { clean: 0.004 });
  let polys = rings.map((r) => rdpClosed(r.pts, f.eps * (style.pen.size ?? 1), 4)).filter((r) => r.length >= 3);
  if (f.gap > 0) polys = offsetPolygons(polys, -f.gap, 'miter');
  if (f.round > 0) polys = offsetPolygons(offsetPolygons(polys, -f.round, 'round'), f.round, 'round');
  return polys;
}

function latin(stroke, style, i, opts) {
  const pen = { ...style.pen, shape: 'rect', angle: style.pen.angle ?? 8, ...(stroke.pen || {}) };
  return sweepStroke(stroke.n, pen, { strokeIndex: i, closed: stroke.closed, upto: opts.upto, step: opts.step }).pieces;
}

const IMPL = { calligraphic, pressure, marker, monoline, geometric, faceted, outline: calligraphic, latin };

/** Ball terminals (نهايات كروية) for outline/any method */
function balls(stroke, style) {
  const r = style.outline.ball * (style.pen.size ?? 1);
  if (!r || stroke.kind === 'dot' || stroke.closed) return [];
  const out = [];
  const last = stroke.n[stroke.n.length - 1];
  out.push(nibPolygon('round', last.x, last.y, r, r, 0));
  return out;
}

/** Flatten a closed Bézier contour (+ holes) into polygons: outer CCW, holes CW (nonzero union keeps holes) */
export function shapePolys(stroke) {
  if (stroke.polys) return stroke.polys;
  const flat = (nodes) => {
    const out = [];
    toBeziers(nodes, true).forEach((sg) => {
      const L = Math.hypot(sg.p1.x - sg.p0.x, sg.p1.y - sg.p0.y) + Math.hypot(sg.p2.x - sg.p1.x, sg.p2.y - sg.p1.y) + Math.hypot(sg.p3.x - sg.p2.x, sg.p3.y - sg.p2.y);
      const k = Math.max(2, Math.min(48, Math.ceil(L / 0.06)));
      for (let i = 0; i < k; i++) out.push(bezPoint(sg.p0, sg.p1, sg.p2, sg.p3, i / k));
    });
    return out;
  };
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j].x * r[i].y - r[i].x * r[j].y; return a / 2; };
  const outer = flat(stroke.n);
  if (outer.length < 3) return [];
  if (area(outer) < 0) outer.reverse();
  const holes = (stroke.holes || []).map(flat).filter((h) => h.length >= 3).map((h) => (area(h) > 0 ? h.reverse() : h));
  return [outer, ...holes];
}

/**
 * Render one stroke to polygons.
 * opts.upto: arc length for progressive drawing (ductus animation)
 */
export function renderStroke(stroke, style, index = 0, opts = {}) {
  if (stroke.hidden) return [];
  if (stroke.kind === 'dot' && stroke.dotShape && style.method !== 'geometric') return dotShape(stroke, style);
  if (stroke.kind === 'shape') return shapePolys(stroke); // outline shapes (Pen tool / image trace)
  const method = stroke.method || style.method;
  const fn = IMPL[method] || calligraphic;
  let polys = fn(stroke, style, index, opts);
  if ((method === 'outline' || style.outline.ball) && (opts.upto == null || !isFinite(opts.upto))) polys = polys.concat(balls(stroke, style));
  return polys;
}

/** Render all strokes; returns [{id, polys}] */
export function renderAll(strokes, style, opts = {}) {
  return strokes.map((s, i) => ({ id: s.id, polys: renderStroke(s, style, i, opts) }));
}

/** Expand + Unite (مثل Expand ثم Pathfinder Unite) → rings [{pts, hole}] */
export function uniteRendered(rendered, { clean = 0.003 } = {}) {
  const all = [];
  rendered.forEach((r) => r.polys.forEach((p) => { if (p.length >= 3) all.push(p); }));
  return unionPolys(all, { clean });
}

/** Width of the nib for a given travel direction — exposed for the harmony analyser */
export function nibFootprint(style) {
  const p = style.pen;
  return nibPolygon(p.shape || 'ellipse', 0, 0, (p.size ?? 1) / 2, (p.size ?? 1) / 2 * (p.roundness ?? 0.1), (p.angle ?? 70) * DEG);
}
export { convexHull };
