// ============================================================================
// boolean.js — عمليات المسارات (توحيد، إزاحة، قص) عبر مكتبة Clipper
// Pathfinder-like operations used for "Expand + Unite" (as in the videos),
// monoline offsets (caps/joins), faceted gaps and terminal cuts.
// ============================================================================

const SCALE = 1000;
function CL() {
  const lib = globalThis.ClipperLib;
  if (!lib) throw new Error('ClipperLib not loaded');
  return lib;
}
const toPath = (poly) => poly.map((p) => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
const fromPath = (path) => path.map((p) => ({ x: p.X / SCALE, y: p.Y / SCALE }));

/** Union of polygons with the non-zero rule. Returns rings [{pts, hole}] */
export function unionPolys(polys, { clean = 0.002 } = {}) {
  const lib = CL();
  const c = new lib.Clipper();
  const paths = polys.filter((p) => p.length >= 3).map(toPath);
  c.AddPaths(paths, lib.PolyType.ptSubject, true);
  const sol = new lib.Paths();
  c.Execute(lib.ClipType.ctUnion, sol, lib.PolyFillType.pftNonZero, lib.PolyFillType.pftNonZero);
  let out = sol;
  if (clean > 0) out = lib.Clipper.CleanPolygons(sol, clean * SCALE);
  return out.filter((p) => p.length >= 3).map((p) => ({ pts: fromPath(p), hole: !lib.Clipper.Orientation(p) }));
}

/** Boolean op between two sets: 'union'|'intersection'|'difference'|'xor' */
export function booleanOp(a, b, op = 'difference') {
  const lib = CL();
  const c = new lib.Clipper();
  c.AddPaths(a.filter((p) => p.length >= 3).map(toPath), lib.PolyType.ptSubject, true);
  c.AddPaths(b.filter((p) => p.length >= 3).map(toPath), lib.PolyType.ptClip, true);
  const sol = new lib.Paths();
  const type = { union: lib.ClipType.ctUnion, intersection: lib.ClipType.ctIntersection, difference: lib.ClipType.ctDifference, xor: lib.ClipType.ctXor }[op];
  c.Execute(type, sol, lib.PolyFillType.pftNonZero, lib.PolyFillType.pftNonZero);
  return sol.map(fromPath);
}

/**
 * Offset an open polyline (monoline stroke) — خط أحادي السمك
 * join: 'miter'|'round'|'bevel' ; cap: 'butt'|'round'|'square'
 */
export function strokePolyline(pts, width, { join = 'miter', cap = 'butt', miterLimit = 4 } = {}) {
  const lib = CL();
  const co = new lib.ClipperOffset(miterLimit, 0.01 * SCALE);
  const jt = { miter: lib.JoinType.jtMiter, round: lib.JoinType.jtRound, bevel: lib.JoinType.jtSquare }[join] ?? lib.JoinType.jtMiter;
  const et = { butt: lib.EndType.etOpenButt, round: lib.EndType.etOpenRound, square: lib.EndType.etOpenSquare }[cap] ?? lib.EndType.etOpenButt;
  const path = toPath(pts);
  // remove consecutive duplicates (Clipper dislikes them)
  const clean = path.filter((p, i) => i === 0 || p.X !== path[i - 1].X || p.Y !== path[i - 1].Y);
  if (clean.length < 2) return [];
  co.AddPath(clean, jt, et);
  const out = new lib.Paths();
  co.Execute(out, (width / 2) * SCALE);
  return out.map(fromPath);
}

/** Offset closed polygons (negative = shrink) */
export function offsetPolygons(polys, delta, join = 'miter') {
  const lib = CL();
  const co = new lib.ClipperOffset(3, 0.01 * SCALE);
  const jt = { miter: lib.JoinType.jtMiter, round: lib.JoinType.jtRound, bevel: lib.JoinType.jtSquare }[join];
  co.AddPaths(polys.filter((p) => p.length >= 3).map(toPath), jt, lib.EndType.etClosedPolygon);
  const out = new lib.Paths();
  co.Execute(out, delta * SCALE);
  return out.map(fromPath);
}

/** Half-plane as a big polygon: keeps the side where (p - o)·n >= 0 */
export function halfPlane(o, n, size = 400) {
  const t = { x: -n.y, y: n.x };
  return [
    { x: o.x + t.x * size, y: o.y + t.y * size },
    { x: o.x + t.x * size + n.x * size, y: o.y + t.y * size + n.y * size },
    { x: o.x - t.x * size + n.x * size, y: o.y - t.y * size + n.y * size },
    { x: o.x - t.x * size, y: o.y - t.y * size },
  ];
}

export function ringArea(pts) {
  let A = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    A += a.x * b.y - b.x * a.y;
  }
  return A / 2;
}
