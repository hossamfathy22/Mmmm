// ============================================================================
// fit.js — تنعيم المحيطات وتحويلها إلى منحنيات بيزييه نظيفة (مثل تنظيف النقاط في FontLab)
// Philip J. Schneider's "An Algorithm for Automatically Fitting Digitized Curves"
// (Graphics Gems, 1990) + corner detection, applied to closed rings.
// Produces few, well-placed nodes — smooth output for logos (الدقة والنعومة).
// ============================================================================
import { add, sub, mul, dot, len, norm, dist, rdp } from './geom.js';

function bez(ctrl, t) {
  const mt = 1 - t;
  return add(add(mul(ctrl[0], mt * mt * mt), mul(ctrl[1], 3 * mt * mt * t)), add(mul(ctrl[2], 3 * mt * t * t), mul(ctrl[3], t * t * t)));
}
function bezD1(ctrl, t) {
  const mt = 1 - t;
  return add(add(mul(sub(ctrl[1], ctrl[0]), 3 * mt * mt), mul(sub(ctrl[2], ctrl[1]), 6 * mt * t)), mul(sub(ctrl[3], ctrl[2]), 3 * t * t));
}
function bezD2(ctrl, t) {
  return add(mul(add(sub(ctrl[2], mul(ctrl[1], 2)), ctrl[0]), 6 * (1 - t)), mul(add(sub(ctrl[3], mul(ctrl[2], 2)), ctrl[1]), 6 * t));
}

function chordParams(pts) {
  const u = [0];
  for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + dist(pts[i], pts[i - 1]));
  const L = u[u.length - 1] || 1;
  return u.map((x) => x / L);
}

function generateBezier(pts, u, t1, t2) {
  const first = pts[0], last = pts[pts.length - 1];
  let C00 = 0, C01 = 0, C11 = 0, X0 = 0, X1 = 0;
  for (let i = 0; i < pts.length; i++) {
    const t = u[i], mt = 1 - t;
    const b0 = mt * mt * mt, b1 = 3 * mt * mt * t, b2 = 3 * mt * t * t, b3 = t * t * t;
    const A1 = mul(t1, b1), A2 = mul(t2, b2);
    C00 += dot(A1, A1); C01 += dot(A1, A2); C11 += dot(A2, A2);
    const tmp = sub(pts[i], add(mul(first, b0 + b1), mul(last, b2 + b3)));
    X0 += dot(A1, tmp); X1 += dot(A2, tmp);
  }
  const det = C00 * C11 - C01 * C01;
  let a1 = 0, a2 = 0;
  if (Math.abs(det) > 1e-12) { a1 = (X0 * C11 - X1 * C01) / det; a2 = (C00 * X1 - C01 * X0) / det; }
  const segLen = dist(first, last);
  const eps = 1e-6 * segLen;
  if (a1 < eps || a2 < eps || a1 > segLen * 3 || a2 > segLen * 3) { a1 = a2 = segLen / 3; }
  return [first, add(first, mul(t1, a1)), add(last, mul(t2, a2)), last];
}

function maxError(pts, ctrl, u) {
  let maxD = 0, idx = Math.floor(pts.length / 2);
  for (let i = 1; i < pts.length - 1; i++) {
    const d = dist(bez(ctrl, u[i]), pts[i]);
    if (d > maxD) { maxD = d; idx = i; }
  }
  return [maxD, idx];
}

function reparam(pts, u, ctrl) {
  return u.map((t, i) => {
    const d = sub(bez(ctrl, t), pts[i]);
    const d1 = bezD1(ctrl, t), d2 = bezD2(ctrl, t);
    const num = dot(d, d1), den = dot(d1, d1) + dot(d, d2);
    if (Math.abs(den) < 1e-12) return t;
    return Math.min(1, Math.max(0, t - num / den));
  });
}

function fitCubic(pts, t1, t2, err, out, depth = 0) {
  if (pts.length === 2) {
    const d = dist(pts[0], pts[1]) / 3;
    out.push([pts[0], add(pts[0], mul(t1, d)), add(pts[1], mul(t2, d)), pts[1]]);
    return;
  }
  let u = chordParams(pts);
  let ctrl = generateBezier(pts, u, t1, t2);
  let [e, split] = maxError(pts, ctrl, u);
  if (e < err) { out.push(ctrl); return; }
  if (e < err * 4) {
    for (let k = 0; k < 8; k++) {
      u = reparam(pts, u, ctrl);
      ctrl = generateBezier(pts, u, t1, t2);
      [e, split] = maxError(pts, ctrl, u);
      if (e < err) { out.push(ctrl); return; }
    }
  }
  if (depth > 18 || pts.length < 4) { out.push(ctrl); return; }
  split = Math.max(1, Math.min(pts.length - 2, split));
  const tc = norm(sub(pts[split - 1], pts[split + 1]));
  fitCubic(pts.slice(0, split + 1), t1, tc, err, out, depth + 1);
  fitCubic(pts.slice(split), mul(tc, -1), t2, err, out, depth + 1);
}

/** tangent estimate from neighbours within a window (robust to jitter) */
function tangentAt(pts, i, dir, win) {
  const n = pts.length;
  const p = pts[i];
  let acc = { x: 0, y: 0 };
  for (let k = 1; k <= win; k++) {
    const j = i + dir * k;
    if (j < 0 || j >= n) break;
    acc = add(acc, mul(norm(sub(pts[j], p)), 1 / k));
  }
  return len(acc) < 1e-9 ? norm(sub(pts[Math.max(0, Math.min(n - 1, i + dir))], p)) : norm(acc);
}

/**
 * Fit a closed ring with cubic Béziers.
 * @returns array of segments [p0,p1,p2,p3]
 */
export function fitRing(ring, { error = 0.02, cornerDeg = 38, simplify = 0.004 } = {}) {
  let pts = ring.slice();
  if (pts.length < 3) return [];
  if (dist(pts[0], pts[pts.length - 1]) < 1e-9) pts.pop();
  // light pre-simplification (removes collinear micro-points of the sweep pieces)
  pts = rdpClosed(pts, simplify);
  const n = pts.length;
  if (n < 3) return [];
  // corner detection: turning angle measured over a small arc window
  const win = 2;
  const cos = Math.cos(cornerDeg * Math.PI / 180);
  const corners = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const a2 = pts[(i - win + n) % n], c2 = pts[(i + win) % n];
    const d1 = norm(sub(b, a)), d2 = norm(sub(c, b));
    const e1 = norm(sub(b, a2)), e2 = norm(sub(c2, b));
    if (dot(d1, d2) < cos && dot(e1, e2) < cos + 0.15) corners.push(i);
  }
  let starts = corners;
  let smoothSplit = false;
  if (!starts.length) {
    // no corners: split at x/y extremes for nice node placement (as type designers do)
    let iminx = 0, imaxx = 0;
    for (let i = 0; i < n; i++) { if (pts[i].x < pts[iminx].x) iminx = i; if (pts[i].x > pts[imaxx].x) imaxx = i; }
    starts = [...new Set([iminx, imaxx])].sort((a, b) => a - b);
    if (starts.length < 2) starts = [0, Math.floor(n / 2)];
    smoothSplit = true;
  }
  const segsOut = [];
  for (let k = 0; k < starts.length; k++) {
    const i0 = starts[k], i1 = starts[(k + 1) % starts.length];
    const run = [];
    let i = i0;
    for (;;) { run.push(pts[i]); if (i === i1 && run.length > 1) break; i = (i + 1) % n; if (run.length > n + 1) break; }
    if (run.length < 2) continue;
    let t1, t2;
    if (smoothSplit) {
      t1 = norm(sub(pts[(i0 + 1) % n], pts[(i0 - 1 + n) % n]));
      t2 = mul(norm(sub(pts[(i1 + 1) % n], pts[(i1 - 1 + n) % n])), -1);
    } else {
      t1 = tangentAt(run, 0, 1, 3);
      t2 = tangentAt(run, run.length - 1, -1, 3);
    }
    fitCubic(run, t1, t2, error, segsOut);
  }
  return segsOut;
}

export function rdpClosed(pts, eps, minPts = 8) {
  if (pts.length < minPts || eps <= 0) return pts;
  const half = Math.floor(pts.length / 2);
  const a = rdp(pts.slice(0, half + 1), eps);
  const b = rdp(pts.slice(half).concat([pts[0]]), eps);
  return a.slice(0, -1).concat(b.slice(0, -1));
}

export function segmentsToPathData(segs, toScreen, precision = 3) {
  if (!segs.length) return '';
  const f = (n) => +n.toFixed(precision);
  const T = toScreen || ((p) => p);
  let p = T(segs[0][0]);
  let d = `M${f(p.x)} ${f(p.y)}`;
  for (const s of segs) {
    const a = T(s[1]), b = T(s[2]), c = T(s[3]);
    d += `C${f(a.x)} ${f(a.y)} ${f(b.x)} ${f(b.y)} ${f(c.x)} ${f(c.y)}`;
  }
  return d + 'Z';
}

/** Fit an open polyline (for converting freehand input into an editable skeleton) */
export function fitOpen(pts, error = 0.08) {
  if (pts.length < 2) return [];
  const clean = [pts[0]];
  for (let i = 1; i < pts.length; i++) if (dist(pts[i], clean[clean.length - 1]) > 1e-4) clean.push(pts[i]);
  if (clean.length < 2) return [];
  const out = [];
  fitCubic(clean, tangentAt(clean, 0, 1, 3), tangentAt(clean, clean.length - 1, -1, 3), error, out);
  return out;
}

/** Convert fitted segments into editable skeleton nodes with explicit handles */
export function segmentsToNodes(segs) {
  if (!segs.length) return [];
  const nodes = [{ x: segs[0][0].x, y: segs[0][0].y, ho: { ...segs[0][1] } }];
  segs.forEach((s, i) => {
    const nd = { x: s[3].x, y: s[3].y, hi: { ...s[2] } };
    if (i + 1 < segs.length) {
      nd.ho = { ...segs[i + 1][1] };
      const a = norm(sub(s[3], s[2])), b = norm(sub(segs[i + 1][1], s[3]));
      if (dot(a, b) < 0.94) nd.c = true;
    }
    nodes.push(nd);
  });
  return nodes;
}
