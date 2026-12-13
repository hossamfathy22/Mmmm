// ============================================================================
// geom.js — الهندسة الأساسية: المتجهات، منحنيات بيزييه، الشرائح، أخذ العينات
// Core geometry: vectors, cubic Béziers, Catmull-Rom → Bézier, arc-length sampling
// Design space is y-UP, units = "nuqta" (the width of the nib = one dot).
// ============================================================================

export const DEG = Math.PI / 180;
export const v = (x, y) => ({ x, y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, s) => ({ x: a.x * s, y: a.y * s });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const len = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const norm = (a) => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
export const perp = (a) => ({ x: -a.y, y: a.x });
export const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const lerpN = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const rot = (p, ang) => { const c = Math.cos(ang), s = Math.sin(ang); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };
export const rotAround = (p, o, ang) => add(o, rot(sub(p, o), ang));
export const angleOf = (a) => Math.atan2(a.y, a.x);

export function bezPoint(p0, p1, p2, p3, t) {
  const mt = 1 - t, a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}
export function bezTangent(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const x = 3 * mt * mt * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
  const y = 3 * mt * mt * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
  if (Math.abs(x) + Math.abs(y) < 1e-9) { // degenerate handle: fall back to chord
    return norm(sub(t < 0.5 ? p2 : p3, t < 0.5 ? p0 : p1));
  }
  return norm({ x, y });
}
export function bezSplit(p0, p1, p2, p3, t) {
  const a = lerp(p0, p1, t), b = lerp(p1, p2, t), c = lerp(p2, p3, t);
  const d = lerp(a, b, t), e = lerp(b, c, t), f = lerp(d, e, t);
  return [[p0, a, d, f], [f, e, c, p3]];
}

/**
 * A stroke skeleton is an array of nodes:
 *   { x, y, c?:bool corner, hi?:{x,y} in-handle (absolute), ho?:{x,y} out-handle (absolute),
 *     w?:width multiplier, a?:nib angle override (deg), p?:pressure 0..1 }
 * Missing handles are produced with Catmull-Rom (tension) so that the knowledge
 * base can be authored as plain points, while the editor can store explicit handles.
 */
export function toBeziers(nodes, closed = false, tension = 0.5) {
  const n = nodes.length;
  const segs = [];
  if (n < 2) return segs;
  const P = (i) => closed ? nodes[(i + n) % n] : nodes[clamp(i, 0, n - 1)];
  const tangentAt = (i) => {
    const cur = P(i);
    if (!closed && (i === 0 || i === n - 1)) {
      // End tangent: aim towards the neighbour's control direction (natural end)
      const nb = i === 0 ? P(1) : P(n - 2);
      const nb2 = i === 0 ? P(2) : P(n - 3);
      let d = i === 0 ? sub(nb, cur) : sub(cur, nb);
      if (n > 2 && !nb.c) {
        // reflect the neighbour's tangent for a smoother natural end
        const tn = i === 0 ? sub(nb2, cur) : sub(cur, nb2);
        const ch = norm(d);
        const tnn = norm(tn);
        const refl = sub(mul(ch, 2 * dot(tnn, ch)), tnn);
        d = mul(norm(lerp(ch, refl, 0.35)), len(d));
      }
      return d;
    }
    if (cur.c) return null; // corner: handles are aimed at neighbours
    const prev = P(i - 1), next = P(i + 1);
    return sub(next, prev);
  };
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = P(i), b = P(i + 1);
    const chord = dist(a, b);
    let h1, h2;
    if (a.ho) h1 = { x: a.ho.x, y: a.ho.y };
    else {
      const t = tangentAt(i);
      if (!t) h1 = lerp(a, b, 1 / 3);
      else {
        const k = (i === 0 && !closed) ? chord / 3 : chord * tension / 1.5;
        const tl = len(t) || 1;
        // scale relative to chord to avoid overshoot on uneven spacing
        h1 = add(a, mul(t, (k) / tl));
      }
    }
    if (b.hi) h2 = { x: b.hi.x, y: b.hi.y };
    else {
      const j = closed ? (i + 1) % n : i + 1;
      const t = tangentAt(j);
      if (!t) h2 = lerp(b, a, 1 / 3);
      else {
        const k = (j === n - 1 && !closed) ? chord / 3 : chord * tension / 1.5;
        const tl = len(t) || 1;
        h2 = sub(b, mul(t, k / tl));
      }
    }
    segs.push({ p0: { x: a.x, y: a.y }, p1: h1, p2: h2, p3: { x: b.x, y: b.y }, i0: i, i1: closed ? (i + 1) % n : i + 1 });
  }
  return segs;
}

/** Fill in explicit handles for every node (used when the editor needs to show handles). */
export function materializeHandles(nodes, closed = false) {
  const segs = toBeziers(nodes, closed);
  const out = nodes.map((nd) => ({ ...nd }));
  segs.forEach((s) => {
    if (!out[s.i0].ho) out[s.i0].ho = { ...s.p1 };
    if (!out[s.i1].hi) out[s.i1].hi = { ...s.p2 };
  });
  return out;
}

function segLength(s, steps = 16) {
  let L = 0, prev = s.p0;
  for (let k = 1; k <= steps; k++) {
    const p = bezPoint(s.p0, s.p1, s.p2, s.p3, k / steps);
    L += dist(prev, p); prev = p;
  }
  return L;
}

/**
 * Sample a skeleton densely. Returns [{x,y,tx,ty,s (arc length), u (0..1 along stroke), w,a,p, corner}]
 * Attributes w/a/p are interpolated between nodes.
 */
export function sampleSkeleton(nodes, { closed = false, step = 0.06, tension = 0.5 } = {}) {
  const segs = toBeziers(nodes, closed, tension);
  const out = [];
  if (!segs.length) {
    if (nodes.length === 1) out.push({ x: nodes[0].x, y: nodes[0].y, tx: 1, ty: 0, s: 0, u: 0, w: nodes[0].w ?? 1, a: nodes[0].a, p: nodes[0].p ?? 1, corner: false });
    return out;
  }
  let S = 0;
  segs.forEach((sg, si) => {
    const L = segLength(sg);
    const nSteps = Math.max(2, Math.ceil(L / step));
    const A = nodes[sg.i0], B = nodes[sg.i1];
    for (let k = si === 0 ? 0 : 1; k <= nSteps; k++) {
      const t = k / nSteps;
      const p = bezPoint(sg.p0, sg.p1, sg.p2, sg.p3, t);
      const tg = bezTangent(sg.p0, sg.p1, sg.p2, sg.p3, t);
      if (out.length) S += dist(out[out.length - 1], p);
      const aA = A.a, aB = B.a;
      let a;
      if (aA != null && aB != null) a = lerpN(aA, aB, t);
      else a = aA != null ? aA : aB != null ? aB : undefined;
      // interpolate missing per-node angle smoothly only if both defined; else hold
      out.push({
        x: p.x, y: p.y, tx: tg.x, ty: tg.y, s: S,
        w: lerpN(A.w ?? 1, B.w ?? 1, smooth01(t)),
        a: (aA != null || aB != null) ? (aA != null && aB != null ? a : (t < 0.5 ? (aA ?? aB) : (aB ?? aA))) : undefined,
        p: lerpN(A.p ?? 1, B.p ?? 1, t),
        corner: k === 0 ? !!A.c : (k === nSteps ? !!B.c : false),
        seg: si, t,
      });
    }
  });
  const total = S || 1;
  out.forEach((o) => { o.u = o.s / total; });
  out.length && (out.total = total);
  return out;
}

const smooth01 = (t) => t * t * (3 - 2 * t);

export function polyArea(poly) {
  let A = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    A += a.x * b.y - b.x * a.y;
  }
  return A / 2;
}

/** Andrew's monotone chain convex hull — returns CCW hull (y-up) */
export function convexHull(pts) {
  if (pts.length < 3) return pts.slice();
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(sub(lower[lower.length - 1], lower[lower.length - 2]), sub(q, lower[lower.length - 2])) <= 1e-12) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(sub(upper[upper.length - 1], upper[upper.length - 2]), sub(q, upper[upper.length - 2])) <= 1e-12) upper.pop();
    upper.push(q);
  }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

export function bboxOf(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y;
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

export function unionBox(a, b) {
  if (!a) return b; if (!b) return a;
  const x0 = Math.min(a.x0, b.x0), y0 = Math.min(a.y0, b.y0), x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1);
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** Ramer–Douglas–Peucker simplification for polylines (closed handled by caller) */
export function rdp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop();
    const a = pts[i0], b = pts[i1];
    const ab = sub(b, a), L = len(ab) || 1e-9;
    let best = -1, bi = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = Math.abs(cross(ab, sub(pts[i], a))) / L;
      if (d > best) { best = d; bi = i; }
    }
    if (best > eps) { keep[bi] = 1; stack.push([i0, bi], [bi, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Transform helpers: affine matrix [a,b,c,d,e,f]  x' = a x + c y + e ; y' = b x + d y + f */
export const M = {
  id: () => [1, 0, 0, 1, 0, 0],
  mul: (m, n) => [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ],
  translate: (x, y) => [1, 0, 0, 1, x, y],
  scale: (sx, sy = sx) => [sx, 0, 0, sy, 0, 0],
  rotate: (a) => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0],
  shearX: (k) => [1, 0, k, 1, 0, 0],
  apply: (m, p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }),
  applyVec: (m, p) => ({ x: m[0] * p.x + m[2] * p.y, y: m[1] * p.x + m[3] * p.y }),
  invert: (m) => {
    const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
    return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
  },
};

/** Transform a node list (including handles) with an affine matrix */
export function transformNodes(nodes, m) {
  return nodes.map((nd) => {
    const p = M.apply(m, nd);
    const o = { ...nd, x: p.x, y: p.y };
    if (nd.hi) o.hi = M.apply(m, nd.hi);
    if (nd.ho) o.ho = M.apply(m, nd.ho);
    return o;
  });
}

export function nearestOnPolyline(pts, q) {
  let best = { d: Infinity, i: -1, t: 0, p: null };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const ab = sub(b, a);
    const L2 = dot(ab, ab) || 1e-12;
    const t = clamp(dot(sub(q, a), ab) / L2, 0, 1);
    const p = add(a, mul(ab, t));
    const d = dist(p, q);
    if (d < best.d) best = { d, i, t, p };
  }
  return best;
}

export function seededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}
