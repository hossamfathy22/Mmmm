// ============================================================================
// nib.js — محاكاة سن القلم والفرشاة
// Exact sweep of a convex nib along a skeleton:
//   swept area = ⋃ convexHull(nib(sᵢ) ∪ nib(sᵢ₊₁))
// Every piece is convex and CCW, so filling all pieces with the non-zero rule
// (or uniting them with Clipper) gives the exact calligraphic shape — including
// hairlines where the stroke travels along the nib edge, loops, and self-overlaps.
//
// Supports the Illustrator "Calligraphic Brush Options" model seen in the videos
// (Angle / Roundness / Size with Fixed | Pressure | Random variation) and the
// FontLab "power nib" model (per-node nib angle + width).
// ============================================================================
import { DEG, convexHull, clamp, seededRandom, sampleSkeleton, lerpN } from './geom.js';

// ---------------------------------------------------------------- nib shapes
const CIRCLE_CACHE = new Map();
function unitCircle(n) {
  if (!CIRCLE_CACHE.has(n)) {
    const a = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; a.push([Math.cos(t), Math.sin(t)]); }
    CIRCLE_CACHE.set(n, a);
  }
  return CIRCLE_CACHE.get(n);
}

/**
 * Nib outline polygon centred at (cx,cy).
 * shape: 'ellipse' | 'flat' | 'rect' | 'round' | 'diamond'
 * a = half of the nib width (major semi-axis), b = a*roundness, ang in radians.
 */
export function nibPolygon(shape, cx, cy, a, b, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const T = (x, y) => ({ x: cx + x * c - y * s, y: cy + x * s + y * c });
  if (a <= 1e-6) return [{ x: cx, y: cy }];
  switch (shape) {
    case 'flat': return [T(-a, 0), T(a, 0)];
    case 'rect': return [T(-a, -b), T(a, -b), T(a, b), T(-a, b)];
    case 'diamond': return [T(-a, 0), T(0, -b), T(a, 0), T(0, b)];
    case 'round': {
      const n = a > 2 ? 28 : 18;
      return unitCircle(n).map(([x, y]) => ({ x: cx + x * a, y: cy + y * a }));
    }
    default: { // ellipse
      if (b < a * 0.025) return [T(-a, 0), T(a, 0)];
      const n = b / a > 0.5 ? 24 : 16;
      return unitCircle(n).map(([x, y]) => T(x * a, y * b));
    }
  }
}

// ----------------------------------------------------------- width profiles
/**
 * Width profiles (فرشاة الضغط / Width profile) — multiplier in [0..1] at arc
 * position s (0..L). Taper lengths are in design units so that short and long
 * strokes taper alike (like a real pen lifting off).
 */
export const PROFILES = {
  none: { label: 'ثابت (بدون ضغط)' },
  'taper-both': { label: 'رفيع-سميك-رفيع (ورقة)' },
  leaf: { label: 'هلالي (جيبي)' },
  'taper-end': { label: 'يرفع في النهاية' },
  'taper-start': { label: 'يبدأ رفيعاً' },
  spike: { label: 'ماركر حاد (هجوم سريع)' },
  bulb: { label: 'ينتفخ في النهاية' },
  pressure: { label: 'ضغط التابلت المسجّل' },
};

const ease = (t) => t * t * (3 - 2 * t);

export function profileAt(profile, s, L, p = 1) {
  const type = profile?.type || 'none';
  const min = profile?.min ?? 0.04;
  const ts = Math.max(1e-3, Math.min(profile?.start ?? 1.2, L * 0.5));
  const te = Math.max(1e-3, Math.min(profile?.end ?? 1.2, L * 0.5));
  const pw = profile?.power ?? 1;
  let f = 1;
  switch (type) {
    case 'none': f = 1; break;
    case 'taper-both': f = Math.min(ease(clamp(s / ts, 0, 1)), ease(clamp((L - s) / te, 0, 1))); break;
    case 'leaf': f = Math.pow(Math.sin(Math.PI * clamp(s / (L || 1), 0, 1)), 0.6 * pw); break;
    case 'taper-end': f = ease(clamp((L - s) / te, 0, 1)); break;
    case 'taper-start': f = ease(clamp(s / ts, 0, 1)); break;
    case 'spike': f = Math.min(Math.pow(clamp(s / (ts * 0.35), 0, 1), 0.5), ease(clamp((L - s) / te, 0, 1))); break;
    case 'bulb': f = 0.35 + 0.65 * Math.pow(clamp(s / (L || 1), 0, 1), 0.8); break;
    case 'pressure': f = p; break;
    default: f = 1;
  }
  return min + (1 - min) * clamp(f, 0, 1);
}

// --------------------------------------------------------------- the sweep
/**
 * Compute the sweep pieces of a stroke.
 * @param {Array} nodes skeleton nodes
 * @param {Object} pen  { shape, size, angle(deg), roundness, angleMode, angleVar, sizeMode, sizeVar,
 *                        followOffset(deg), profile, seed, scale }
 * @returns {{pieces: Array<Array<{x,y}>>, samples: Array}}
 */
export function sweepStroke(nodes, pen, opts = {}) {
  const samples = opts.samples || sampleSkeleton(nodes, { closed: !!opts.closed, step: opts.step || adaptiveStep(pen) });
  const pieces = [];
  if (!samples.length) return { pieces, samples };
  const L = samples.total || 0;
  const rnd = seededRandom((pen.seed ?? 7) * 7919 + (opts.strokeIndex ?? 0) * 104729);
  const strokeAngleJitter = pen.angleMode === 'random' ? (rnd() * 2 - 1) * (pen.angleVar || 0) : 0;
  const strokeSizeJitter = pen.sizeMode === 'random' ? (rnd() * 2 - 1) * (pen.sizeVar || 0) : 0;
  const scale = (pen.scale ?? 1) * (opts.scale ?? 1);
  const shape = pen.shape || 'ellipse';
  const upto = opts.upto ?? Infinity; // for progressive (animated) drawing

  const nibAt = (sm) => {
    let size = (pen.size ?? 1) + strokeSizeJitter;
    if (pen.sizeMode === 'pressure') size = (pen.size ?? 1) + (pen.sizeVar || 0) * (2 * (sm.p ?? 1) - 1);
    size *= scale * (sm.w ?? 1) * profileAt(pen.profile, sm.s, L, sm.p ?? 1);
    let ang;
    if (sm.a != null) ang = sm.a; // per-node override (FontLab power nib)
    else if (pen.angleMode === 'follow') ang = Math.atan2(sm.ty, sm.tx) / DEG + (pen.followOffset ?? 90);
    else ang = (pen.angle ?? 70) + strokeAngleJitter;
    if (pen.angleMode === 'pressure') ang += (pen.angleVar || 0) * (2 * (sm.p ?? 1) - 1);
    const a = Math.max(0, size / 2);
    const rr = shape === 'round' ? 1 : clamp(pen.roundness ?? 0.1, 0, 1);
    return nibPolygon(shape, sm.x, sm.y, a, a * rr, ang * DEG);
  };

  let prev = nibAt(samples[0]);
  if (samples.length === 1 || L === 0) {
    pieces.push(convexHull(prev.length > 2 ? prev : prev.concat([{ x: prev[0].x + 1e-4, y: prev[0].y + 1e-4 }])));
    return { pieces, samples };
  }
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].s > upto) {
      // partial last piece for animation
      const sa = samples[i - 1], sb = samples[i];
      const t = clamp((upto - sa.s) / ((sb.s - sa.s) || 1), 0, 1);
      const sm = { ...sa, x: lerpN(sa.x, sb.x, t), y: lerpN(sa.y, sb.y, t), s: upto };
      const cur = nibAt(sm);
      const hull = convexHull(prev.concat(cur));
      if (hull.length >= 3) pieces.push(hull);
      break;
    }
    const cur = nibAt(samples[i]);
    const hull = convexHull(prev.concat(cur));
    if (hull.length >= 3) pieces.push(hull);
    prev = cur;
  }
  return { pieces, samples };
}

function adaptiveStep(pen) {
  // finer steps for thin flat nibs (hairlines need precision)
  const r = pen.roundness ?? 0.1;
  const base = (pen.size ?? 1) * 0.08;
  return clamp(r < 0.15 ? base * 0.75 : base, 0.025, 0.12);
}

/**
 * Width of the sweep for travel direction phi (radians): the classic broad-nib law
 *   w(φ) = d · √( sin²(φ−θ) + r² cos²(φ−θ) )
 * Used by the analyser and by video learning to fit θ, d, r.
 */
export function nibWidthForDirection(phi, d, thetaRad, r) {
  const s = Math.sin(phi - thetaRad), c = Math.cos(phi - thetaRad);
  return d * Math.sqrt(s * s + r * r * c * c);
}

/** Build a Path2D-compatible SVG path string from polygons */
export function polysToPathData(polys, toScreen, precision = 2) {
  const f = (n) => n.toFixed(precision);
  let d = '';
  for (const poly of polys) {
    if (!poly.length) continue;
    const p0 = toScreen ? toScreen(poly[0]) : poly[0];
    d += `M${f(p0.x)} ${f(p0.y)}`;
    for (let i = 1; i < poly.length; i++) {
      const p = toScreen ? toScreen(poly[i]) : poly[i];
      d += `L${f(p.x)} ${f(p.y)}`;
    }
    d += 'Z';
  }
  return d;
}
