// ============================================================================
// imagelearn.js — من صورة الشعار إلى جرّات وقلم وقانون
//
//   ١. فصل الحبر عن الخلفية (لون الخلفية من حواف الصورة + عتبة Otsu، أو الشفافية)
//   ٢. خريطة المسافة (EDT) → سُمك الخط في كل نقطة
//   ٣. الهيكل (Zhang–Suen) → رسم بياني → تقليم الزوائد → جرّات متصلة عبر التقاطعات
//   ٤. قانون السن  w(φ) = d·√(sin²(φ−θ) + r²·cos²(φ−θ))  على كل نقاط الهيكل
//      → زاوية القلم واستدارته وعرضه، أو: سُمك واحد، أو: ضغط متغير
//   ٥. السطر (أكثر صف فيه هيكل أفقي) والوحدة (النقطة = عرض السن) والقانون (الألف)
//   ٦. النقاط والقطع المتكررة → نسخ مرتبطة (كما ينسخ المصمم بدل إعادة الرسم)
//   ٧. المحيط الدقيق (Marching squares بدقة أقل من البكسل + منحنيات بيزييه)
//
// كل الإحداثيات الداخلية بالبكسل (y للأسفل)، والناتج بوحدات التصميم (النقطة، y للأعلى).
// ============================================================================
import { rdp, M, transformNodes, DEG, bezPoint, bezSplit } from './geom.js';
import { fitOpen, fitRing, segmentsToNodes } from './fit.js';
import { fitNib } from './videolearn.js';
import { dnaFromFirstStem, makeDNA } from './dna.js';

const PAD = 2;

// ------------------------------------------------------------------ 1. ink
/**
 * Ink-ness field in [0,1] (0 = background, 1 = full ink) + binary mask.
 * Works for dark-on-light, light-on-dark, coloured ink and transparent PNGs.
 */
export function inkField(rgba, W, H, { invert = false, bias = 0 } = {}) {
  const N = W * H;
  const field = new Float32Array(N);
  let transparent = 0;
  for (let i = 0; i < N; i++) if (rgba[i * 4 + 3] < 128) transparent++;
  const info = { W, H };
  if (transparent > N * 0.04) {
    for (let i = 0; i < N; i++) field[i] = rgba[i * 4 + 3] / 255;
    info.mode = 'alpha';
  } else {
    // background colour = median of the border pixels
    const br = [], bg = [], bb = [];
    const pushPx = (x, y) => { const j = (y * W + x) * 4; br.push(rgba[j]); bg.push(rgba[j + 1]); bb.push(rgba[j + 2]); };
    for (let x = 0; x < W; x += 1) { pushPx(x, 0); pushPx(x, H - 1); }
    for (let y = 0; y < H; y += 1) { pushPx(0, y); pushPx(W - 1, y); }
    const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
    const B = [med(br), med(bg), med(bb)];
    const dist = new Float32Array(N);
    const hist = new Float64Array(443);
    for (let i = 0; i < N; i++) {
      const j = i * 4;
      const d = Math.hypot(rgba[j] - B[0], rgba[j + 1] - B[1], rgba[j + 2] - B[2]);
      dist[i] = d; hist[Math.min(442, d | 0)]++;
    }
    const t = otsu(hist);
    // mean distance of the ink class → full ink
    let s = 0, c = 0;
    for (let k = t + 1; k < 443; k++) { s += k * hist[k]; c += hist[k]; }
    const inkD = c ? s / c : 255;
    for (let i = 0; i < N; i++) field[i] = Math.min(1, dist[i] / Math.max(24, inkD));
    info.mode = 'color'; info.background = B; info.threshold = t; info.inkDistance = +inkD.toFixed(1);
  }
  if (invert) for (let i = 0; i < N; i++) field[i] = 1 - field[i];
  const iso = 0.5 - bias;
  const mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) mask[i] = field[i] >= iso ? 1 : 0;
  info.iso = iso;
  return { field, mask, info };
}

function otsu(hist) {
  let total = 0, sum = 0;
  for (let k = 0; k < hist.length; k++) { total += hist[k]; sum += k * hist[k]; }
  let wB = 0, sB = 0, best = 0, t = 0;
  for (let k = 0; k < hist.length; k++) {
    wB += hist[k]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sB += k * hist[k];
    const mB = sB / wB, mF = (sum - sB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; t = k; }
  }
  return t;
}

/** pad an array by PAD pixels on every side */
function pad(a, W, H, Ctor = Uint8Array) {
  const W2 = W + 2 * PAD, H2 = H + 2 * PAD;
  const o = new Ctor(W2 * H2);
  for (let y = 0; y < H; y++) o.set(a.subarray(y * W, y * W + W), (y + PAD) * W2 + PAD);
  return o;
}

/** 3×3 majority filter: removes jaggies & speckles before thinning */
function majority(mask, W, H) {
  const o = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const s = mask[i - W - 1] + mask[i - W] + mask[i - W + 1] + mask[i - 1] + mask[i] + mask[i + 1] + mask[i + W - 1] + mask[i + W] + mask[i + W + 1];
    o[i] = s >= 5 ? 1 : 0;
  }
  return o;
}

// ------------------------------------------------------------------ components
export function labelComponents(mask, W, H, value = 1) {
  const labels = new Int32Array(W * H);
  const comps = [];
  const stack = new Int32Array(W * H);
  let next = 0;
  for (let i = 0; i < W * H; i++) {
    if (mask[i] !== value || labels[i]) continue;
    const id = ++next;
    let sp = 0; stack[sp++] = i; labels[i] = id;
    let area = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, sx = 0, sy = 0, border = false;
    while (sp) {
      const p = stack[--sp];
      const x = p % W, y = (p / W) | 0;
      area++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const edge = x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1;
      if (edge) border = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (edge && (x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H)) continue;
        const q = p + dy * W + dx;
        if (mask[q] === value && !labels[q]) { labels[q] = id; stack[sp++] = q; }
      }
    }
    comps.push({ id, area, x0, y0, x1, y1, cx: sx / area, cy: sy / area, border });
  }
  return { labels, comps };
}

/** remove ink specks and fill tiny holes */
function cleanMask(mask, W, H, minArea) {
  const { labels, comps } = labelComponents(mask, W, H, 1);
  const small = new Set(comps.filter((c) => c.area < minArea).map((c) => c.id));
  for (let i = 0; i < W * H; i++) if (small.has(labels[i])) mask[i] = 0;
  const bgl = labelComponents(mask, W, H, 0);
  const holes = new Set(bgl.comps.filter((c) => !c.border && c.area < minArea * 0.6).map((c) => c.id));
  for (let i = 0; i < W * H; i++) if (holes.has(bgl.labels[i])) mask[i] = 1;
  return mask;
}

// ------------------------------------------------------------------ 2. distance transform
/** exact Euclidean distance (px) from every ink pixel to the nearest background pixel */
export function edt(mask, W, H) {
  const INF = 1e20;
  const f = new Float64Array(Math.max(W, H));
  const d = new Float64Array(Math.max(W, H));
  const v = new Int32Array(Math.max(W, H));
  const z = new Float64Array(Math.max(W, H) + 1);
  const g = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = mask[i] ? INF : 0;
  const pass = (n) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = g[y * W + x]; pass(H); for (let y = 0; y < H; y++) g[y * W + x] = d[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = g[y * W + x]; pass(W); for (let x = 0; x < W; x++) g[y * W + x] = d[x]; }
  const out = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = Math.sqrt(g[i]);
  return out;
}

// ------------------------------------------------------------------ 3. skeleton
/** Zhang–Suen thinning (mask must have a zero border) */
export function thin(mask, W, H) {
  const s = mask.slice();
  let cand = [];
  for (let i = 0; i < W * H; i++) if (s[i]) cand.push(i);
  const del = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      del.length = 0;
      for (const i of cand) {
        if (!s[i]) continue;
        const p2 = s[i - W], p3 = s[i - W + 1], p4 = s[i + 1], p5 = s[i + W + 1], p6 = s[i + W], p7 = s[i + W - 1], p8 = s[i - 1], p9 = s[i - W - 1];
        const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (B < 2 || B > 6) continue;
        const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
        if (A !== 1) continue;
        if (step === 0) { if (p2 * p4 * p6 || p4 * p6 * p8) continue; }
        else if (p2 * p4 * p8 || p2 * p6 * p8) continue;
        del.push(i);
      }
      if (del.length) { changed = true; for (const i of del) s[i] = 0; }
    }
    cand = cand.filter((i) => s[i]);
  }
  return s;
}

/** Skeleton → graph of nodes (endpoints / junction clusters) and edges (pixel paths) */
function skeletonGraph(sk, W, H) {
  const ring = [-W - 1, -W, -W + 1, 1, W + 1, W, W - 1, -1]; // clockwise
  const four = [-W, 1, W, -1];
  const N = W * H;
  const isNode = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!sk[i]) continue;
    let t = 0, cnt = 0;
    for (let k = 0; k < 8; k++) { const a = sk[i + ring[k]], b = sk[i + ring[(k + 1) % 8]]; if (!a && b) t++; cnt += a; }
    if (t !== 2 || cnt === 0) isNode[i] = 1;
  }
  // cluster node pixels
  const nodeOf = new Int32Array(N).fill(-1);
  const nodes = [];
  for (let i = 0; i < N; i++) {
    if (!isNode[i] || nodeOf[i] >= 0) continue;
    const id = nodes.length, pix = [i];
    nodeOf[i] = id;
    for (let k = 0; k < pix.length; k++) for (const d of ring) { const q = pix[k] + d; if (isNode[q] && nodeOf[q] < 0) { nodeOf[q] = id; pix.push(q); } }
    let sx = 0, sy = 0; pix.forEach((p) => { sx += p % W; sy += (p / W) | 0; });
    nodes.push({ id, pix, x: sx / pix.length, y: sy / pix.length, edges: [] });
  }
  const visited = new Uint8Array(N);
  const edges = [];
  const addEdge = (pts, a, b, closed = false) => {
    const e = { id: edges.length, pts, a, b, closed, alive: true };
    edges.push(e);
    if (a != null) nodes[a].edges.push(e.id);
    if (b != null && !closed) nodes[b].edges.push(e.id);
    else if (b != null && closed) nodes[b].edges.push(e.id);
    return e;
  };
  const nextOf = (cur, prev, startNode, len) => {
    // a node pixel ends the edge (not the one we just left, unless the edge is long: a loop)
    let nodeHit = -1;
    for (const d of ring) {
      const q = cur + d;
      if (q === prev || !sk[q] || !isNode[q]) continue;
      if (nodeOf[q] === startNode && len < 3) continue;
      nodeHit = q; break;
    }
    if (nodeHit >= 0) return { q: nodeHit, node: true };
    for (const d of four) { const q = cur + d; if (q !== prev && sk[q] && !isNode[q] && !visited[q]) return { q, node: false }; }
    for (const d of ring) { const q = cur + d; if (q !== prev && sk[q] && !isNode[q] && !visited[q]) return { q, node: false }; }
    return null;
  };
  const pairsDone = new Set();
  for (const nd of nodes) {
    for (const p of nd.pix) {
      for (const d of ring) {
        const q = p + d;
        if (!sk[q]) continue;
        if (isNode[q]) {
          const o = nodeOf[q];
          if (o !== nd.id) { const key = Math.min(o, nd.id) + ':' + Math.max(o, nd.id); if (!pairsDone.has(key)) { pairsDone.add(key); addEdge([p, q], nd.id, o); } }
          continue;
        }
        if (visited[q]) continue;
        const pts = [p, q]; visited[q] = 1;
        let prev = p, cur = q, end = null;
        for (;;) {
          const n = nextOf(cur, prev, nd.id, pts.length);
          if (!n) break;
          pts.push(n.q);
          if (n.node) { end = nodeOf[n.q]; break; }
          visited[n.q] = 1; prev = cur; cur = n.q;
        }
        addEdge(pts, nd.id, end);
      }
    }
  }
  // pure loops (no node at all), e.g. a closed counter
  for (let i = 0; i < N; i++) {
    if (!sk[i] || isNode[i] || visited[i]) continue;
    const pts = [i]; visited[i] = 1;
    let prev = -1, cur = i;
    for (;;) {
      let nx = -1;
      for (const d of four) { const q = cur + d; if (q !== prev && sk[q] && !visited[q]) { nx = q; break; } }
      if (nx < 0) for (const d of ring) { const q = cur + d; if (q !== prev && sk[q] && !visited[q]) { nx = q; break; } }
      if (nx < 0) break;
      visited[nx] = 1; pts.push(nx); prev = cur; cur = nx;
    }
    if (pts.length >= 6) addEdge(pts, null, null, true);
  }
  return { nodes, edges };
}

const degree = (g, n) => n.edges.filter((e) => g.edges[e].alive).length;

/** remove spurs (short branches created by stroke ends & corners), then merge degree-2 nodes */
function pruneGraph(g, dt, W, dEst) {
  for (let iter = 0; iter < 3; iter++) {
    let removed = 0;
    for (const e of g.edges) {
      if (!e.alive || e.closed) continue;
      const da = e.a != null ? degree(g, g.nodes[e.a]) : 0, db = e.b != null ? degree(g, g.nodes[e.b]) : 0;
      const L = e.pts.length;
      if ((da === 1 && db >= 3) || (db === 1 && da >= 3)) {
        // medial-axis reconstruction test: the branch is spurious when the junction's inscribed
        // disk (almost) already covers its tip disk — i.e. removing it loses only a corner sliver
        const j = da >= 3 ? g.nodes[e.a] : g.nodes[e.b];
        const tip = da >= 3 ? e.pts[e.pts.length - 1] : e.pts[0];
        const rj = dt[Math.round(j.y) * W + Math.round(j.x)] || dEst / 2;
        const rt = dt[tip] || 1;
        const tx = tip % W, ty = (tip / W) | 0;
        const Lc = Math.hypot(tx - j.x, ty - j.y);
        if (Lc + rt <= rj + 0.35 * dEst || L < 3) { e.alive = false; removed++; }
      } else if (da <= 1 && db <= 1 && L < Math.max(3, dEst * 0.35)) { e.alive = false; removed++; }
    }
    // merge nodes of degree 2
    for (const n of g.nodes) {
      const live = n.edges.filter((id) => g.edges[id].alive);
      if (live.length !== 2 || live[0] === live[1]) continue;
      const [e1, e2] = live.map((id) => g.edges[id]);
      if (e1.closed || e2.closed) continue;
      const p1 = e1.b === n.id ? e1.pts : e1.pts.slice().reverse();
      const o1 = e1.b === n.id ? e1.a : e1.b;
      const p2 = e2.a === n.id ? e2.pts : e2.pts.slice().reverse();
      const o2 = e2.a === n.id ? e2.b : e2.a;
      e1.alive = false; e2.alive = false;
      const ne = { id: g.edges.length, pts: p1.concat(p2.slice(1)), a: o1, b: o2, closed: false, alive: true };
      if (o1 === n.id && o2 === n.id) { ne.closed = true; }
      g.edges.push(ne);
      if (o1 != null) g.nodes[o1].edges.push(ne.id);
      if (o2 != null && o2 !== o1) g.nodes[o2].edges.push(ne.id);
      n.edges = [];
      removed++;
    }
    if (!removed) break;
  }
}

/** Join edges through junctions where the pen most likely went straight on → pen strokes */
function chainStrokes(g, W, dEst) {
  const xy = (p) => ({ x: p % W, y: (p / W) | 0 });
  const live = g.edges.filter((e) => e.alive);
  const pairOf = new Map(); // "edgeId:end" -> "edgeId:end"
  const dirAt = (e, end) => {
    const pts = end === 'a' ? e.pts : e.pts.slice().reverse();
    const n = g.nodes[end === 'a' ? e.a : e.b];
    const k = Math.min(pts.length - 1, Math.max(2, Math.round(dEst * 1.1)));
    const q = xy(pts[k]);
    const dx = q.x - n.x, dy = q.y - n.y, l = Math.hypot(dx, dy) || 1;
    return { x: dx / l, y: dy / l };
  };
  for (const n of g.nodes) {
    const ends = [];
    for (const id of n.edges) {
      const e = g.edges[id];
      if (!e.alive) continue;
      if (e.a === n.id) ends.push({ e, end: 'a' });
      if (e.b === n.id && !(e.a === n.id && e.closed)) ends.push({ e, end: 'b' });
    }
    if (ends.length < 2) continue;
    ends.forEach((o) => { o.d = dirAt(o.e, o.end); });
    const cands = [];
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      if (ends[i].e === ends[j].e) continue;
      const c = ends[i].d.x * ends[j].d.x + ends[i].d.y * ends[j].d.y; // −1 = straight through
      if (c < -Math.cos(55 * DEG)) cands.push({ i, j, c });
    }
    cands.sort((p, q) => p.c - q.c);
    const used = new Set();
    for (const { i, j } of cands) {
      if (used.has(i) || used.has(j)) continue;
      used.add(i); used.add(j);
      const a = ends[i].e.id + ':' + ends[i].end, b = ends[j].e.id + ':' + ends[j].end;
      pairOf.set(a, b); pairOf.set(b, a);
    }
  }
  const done = new Set();
  const chains = [];
  const walk = (e0, fromEnd) => {
    // traverse starting at edge e0 entering from its `fromEnd`
    const pts = [];
    let e = e0, enter = fromEnd;
    const juncs = [];
    const n0 = g.nodes[fromEnd === 'a' ? e0.a : e0.b];
    const d0 = n0 ? degree(g, n0) : 1;
    let d1 = 1;
    for (let guard = 0; guard < 10000; guard++) {
      done.add(e.id);
      const seq = enter === 'a' ? e.pts : e.pts.slice().reverse();
      const startN = g.nodes[enter === 'a' ? e.a : e.b];
      if (!pts.length && startN) pts.push({ x: startN.x, y: startN.y });
      seq.forEach((p, k) => { if (k === 0 && startN) return; pts.push(xy(p)); });
      const exit = enter === 'a' ? 'b' : 'a';
      const exN = g.nodes[exit === 'a' ? e.a : e.b];
      if (exN) { pts[pts.length - 1] = { x: exN.x, y: exN.y }; if (degree(g, exN) >= 3) juncs.push(pts.length - 1); }
      d1 = exN ? degree(g, exN) : 1;
      const nx = pairOf.get(e.id + ':' + exit);
      if (!nx) break;
      const [id, end] = nx.split(':');
      const ne = g.edges[+id];
      if (done.has(ne.id)) { return { pts, juncs, closed: true }; }
      e = ne; enter = end;
    }
    return { pts, juncs, closed: false, free: [d0 <= 1, d1 <= 1] };
  };
  // start from free ends first
  for (const e of live) {
    if (done.has(e.id) || e.closed) continue;
    for (const end of ['a', 'b']) {
      if (done.has(e.id)) break;
      if (!pairOf.has(e.id + ':' + end)) chains.push(walk(e, end));
    }
  }
  for (const e of live) {
    if (done.has(e.id)) continue;
    if (e.closed && !pairOf.has(e.id + ':a')) {
      done.add(e.id);
      const pts = e.pts.map(xy);
      chains.push({ pts, juncs: [], closed: true });
    } else chains.push(walk(e, 'a'));
  }
  return chains.filter((c) => c.pts.length >= 2);
}

/**
 * The skeleton of a stroke stops short of its tip (by about the nib radius, and spur pruning
 * removes the forks of a cut end). March along the end tangent to the ink boundary and put the
 * nib centre back at  boundary − ρ(t)  where ρ is the nib's radius in that direction.
 */
function extendEnds(pts, free, mask, W, rho, maxLen) {
  const out = pts.slice();
  const n = pts.length;
  if (n < 3) return out;
  const k = Math.min(n - 1, Math.max(3, Math.round(maxLen / 5)));
  const ext = (e, q) => {
    let tx = e.x - q.x, ty = e.y - q.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    let s = 0;
    while (s < maxLen) { const x = Math.round(e.x + tx * (s + 0.5)), y = Math.round(e.y + ty * (s + 0.5)); if (!mask[y * W + x]) break; s += 0.5; }
    const L = s - rho(tx, ty);
    return L > 0.75 ? { x: e.x + tx * L, y: e.y + ty * L } : null;
  };
  if (free[1]) { const p = ext(pts[n - 1], pts[n - 1 - k]); if (p) out.push(p); }
  if (free[0]) { const p = ext(pts[0], pts[k]); if (p) out.unshift(p); }
  return out;
}

/** light smoothing of a pixel path (keeps the ends) */
function smoothPath(pts, closed, passes = 2) {
  let p = pts;
  for (let k = 0; k < passes; k++) {
    const n = p.length, o = p.slice();
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) continue;
      const a = p[(i - 1 + n) % n], c = p[(i + 1) % n];
      o[i] = { x: (a.x + 2 * p[i].x + c.x) / 4, y: (a.y + 2 * p[i].y + c.y) / 4 };
    }
    p = o;
  }
  return p;
}

// ------------------------------------------------------------------ 7. exact outline
/**
 * Marching squares on the ink field restricted to one component (sub-pixel contour).
 * Returns rings in px, oriented so that ink is on the left (y-down) — outer and holes opposite.
 */
export function contourComponent(field, labels, id, W, H, box, iso) {
  const x0 = Math.max(0, box.x0 - 2), y0 = Math.max(0, box.y0 - 2), x1 = Math.min(W - 1, box.x1 + 2), y1 = Math.min(H - 1, box.y1 + 2);
  const near = (x, y) => {
    const i = y * W + x;
    if (labels[i] === id) return true;
    if (labels[i] !== 0) return false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (labels[i + dy * W + dx] === id) return true;
    return false;
  };
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const F = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const X = x + x0, Y = y + y0;
    F[y * cw + x] = (X > 0 && Y > 0 && X < W - 1 && Y < H - 1 && near(X, Y)) ? field[Y * W + X] : 0;
  }
  const val = (x, y) => (x < 0 || y < 0 || x >= cw || y >= ch ? 0 : F[y * cw + x]);
  // edge keys: horizontal edge (x,y)-(x+1,y) → 2*(y*(cw+1)+x); vertical (x,y)-(x,y+1) → +1
  const segs = new Map();
  const pt = new Map();
  const ekey = (x, y, h) => 2 * ((y + 1) * (cw + 3) + (x + 1)) + (h ? 0 : 1);
  const cross = (xa, ya, xb, yb) => {
    const a = val(xa, ya), b = val(xb, yb);
    const t = (iso - a) / ((b - a) || 1e-9);
    return { x: xa + (xb - xa) * t + x0, y: ya + (yb - ya) * t + y0 };
  };
  for (let y = -1; y < ch; y++) for (let x = -1; x < cw; x++) {
    const c = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]; // TL TR BR BL (clockwise in y-down)
    const ins = c.map(([a, b]) => val(a, b) >= iso);
    const k = ins.filter(Boolean).length;
    if (k === 0 || k === 4) continue;
    // edges: 0 top(TL-TR) 1 right(TR-BR) 2 bottom(BR-BL) 3 left(BL-TL)
    const E = [[0, 1], [1, 2], [2, 3], [3, 0]];
    const keyOf = (e) => (e === 0 ? ekey(x, y, true) : e === 1 ? ekey(x + 1, y, false) : e === 2 ? ekey(x, y + 1, true) : ekey(x, y, false));
    const ptOf = (e) => { const kk = keyOf(e); if (!pt.has(kk)) { const [i, j] = E[e]; pt.set(kk, cross(c[i][0], c[i][1], c[j][0], c[j][1])); } return kk; };
    const crossing = [0, 1, 2, 3].filter((e) => ins[E[e][0]] !== ins[E[e][1]]);
    let pairs;
    if (crossing.length === 2) pairs = [[crossing[0], crossing[1]]];
    else {
      const center = (val(x, y) + val(x + 1, y) + val(x + 1, y + 1) + val(x, y + 1)) / 4 >= iso;
      // cut off the corners whose state differs from the centre: corner i sits between edges (i-1) and i
      pairs = [];
      for (let i = 0; i < 4; i++) if (ins[i] !== center) pairs.push([(i + 3) % 4, i]);
    }
    for (const [ea, eb] of pairs) {
      const ka = ptOf(ea), kb = ptOf(eb);
      const A = pt.get(ka), B = pt.get(kb);
      // corner shared by the two edges (adjacent edges) or an endpoint of ea
      const shared = E[ea].find((v) => E[eb].includes(v));
      const ci = shared != null ? shared : E[ea][0];
      const C = { x: c[ci][0] + x0, y: c[ci][1] + y0 };
      const side = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
      // want ink on the left of A→B in y-down coords (side < 0 for the inside corner)
      const insideLeft = ins[ci] ? side < 0 : side > 0;
      if (insideLeft) segs.set(ka, kb); else segs.set(kb, ka);
    }
  }
  const rings = [];
  const used = new Set();
  for (const start of segs.keys()) {
    if (used.has(start)) continue;
    const ring = [];
    let k = start;
    for (let guard = 0; guard < 1e6; guard++) {
      if (used.has(k)) break;
      used.add(k);
      ring.push(pt.get(k));
      const nk = segs.get(k);
      if (nk == null) break;
      k = nk;
    }
    if (ring.length >= 4) rings.push(ring);
  }
  return rings;
}

const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j].x * r[i].y - r[i].x * r[j].y); return a / 2; };
const inPoly = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };

/** closed fitted segments → closed node list (explicit handles, corners flagged) */
function closedNodes(segs) {
  const nodes = segmentsToNodes(segs);
  if (nodes.length < 2) return nodes;
  const last = nodes.pop();
  nodes[0].hi = last.hi;
  const a = norm2(nodes[0].x - nodes[0].hi.x, nodes[0].y - nodes[0].hi.y), b = norm2(nodes[0].ho.x - nodes[0].x, nodes[0].ho.y - nodes[0].y);
  if (a.x * b.x + a.y * b.y < 0.94) nodes[0].c = true;
  return nodes;
}
const norm2 = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };

/**
 * Split Bézier segments (shape unchanged, de Casteljau) where the measured stroke width
 * departs from the smooth interpolation between the end nodes — faithful width profile.
 */
function refineWidth(segs, wOf, tol = 0.1, depth = 3) {
  const sm = (t) => t * t * (3 - 2 * t);
  const out = [];
  const go = (sg, dep) => {
    const w0 = wOf(sg[0]), w1 = wOf(sg[3]);
    let worst = 0, wt = 0.5;
    for (const t of [0.25, 0.5, 0.75]) {
      const e = Math.abs(wOf(bezPoint(sg[0], sg[1], sg[2], sg[3], t)) - (w0 + (w1 - w0) * sm(t)));
      if (e > worst) { worst = e; wt = t; }
    }
    if (dep > 0 && worst > tol) { const [a, b] = bezSplit(sg[0], sg[1], sg[2], sg[3], wt); go(a, dep - 1); go(b, dep - 1); }
    else out.push(sg);
  };
  segs.forEach((sg) => go(sg, depth));
  return out;
}

// ------------------------------------------------------------------ main
/**
 * Analyse a logo image.
 * @param {Uint8ClampedArray} rgba  image pixels (already scaled by the caller)
 * @param {number} W @param {number} H
 * @param {object} opts {invert, bias, outline:true, link:true}
 * @returns report + strokes (design units) + placement of the reference image
 */
export function analyzeLogoImage(rgba, W, H, opts = {}) {
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  const { field: f0, mask: m0, info } = inkField(rgba, W, H, opts);
  const W2 = W + 2 * PAD, H2 = H + 2 * PAD;
  const field = pad(f0, W, H, Float32Array);
  let mask = majority(pad(m0, W, H), W2, H2);
  const inkPx = mask.reduce((s, v) => s + v, 0);
  if (inkPx < 30) throw new Error('لم أجد حبراً في الصورة — جرّب «عكس الألوان» أو صورة أوضح');
  if (inkPx > W2 * H2 * 0.7) throw new Error('الحبر يغطي معظم الصورة — فعّل «عكس الألوان»');
  mask = cleanMask(mask, W2, H2, Math.max(8, Math.round(W * H * 0.00002)));
  const dist = edt(mask, W2, H2);
  const sk = thin(mask, W2, H2);
  // rough stroke width from the skeleton (before pruning)
  const skW = [];
  for (let i = 0; i < W2 * H2; i++) if (sk[i]) skW.push(Math.max(1, 2 * dist[i] - 1));
  skW.sort((a, b) => a - b);
  const dEst = skW[Math.floor(skW.length * 0.9)] || 8;
  const g = skeletonGraph(sk, W2, H2);
  pruneGraph(g, dist, W2, dEst);
  const { labels, comps } = labelComponents(mask, W2, H2, 1);
  const chains = chainStrokes(g, W2, dEst).map((c) => {
    const p0 = c.pts[Math.floor(c.pts.length / 2)];
    return { ...c, comp: labels[Math.round(p0.y) * W2 + Math.round(p0.x)] || labels[Math.round(c.pts[0].y) * W2 + Math.round(c.pts[0].x)] };
  });

  // ---- nib law samples along the skeleton (away from ends & junctions)
  const samples = [], widths = [], horiz = [];
  const junctions = g.nodes.filter((n) => degree(g, n) >= 3);
  for (const c of chains) {
    const n = c.pts.length;
    const k = Math.max(2, Math.round(dEst / 3));
    if (n < 2 * k + 3) continue;
    for (let i = k; i < n - k; i++) {
      const p = c.pts[i];
      if (!c.closed && (i < dEst * 0.9 || n - 1 - i < dEst * 0.9)) continue;
      if (junctions.some((j) => Math.hypot(j.x - p.x, j.y - p.y) < dEst * 1.1)) continue;
      const a = c.pts[i - k], b = c.pts[i + k];
      const phi = Math.atan2(-(b.y - a.y), b.x - a.x);
      const w = Math.max(1, 2 * dist[Math.round(p.y) * W2 + Math.round(p.x)] - 1);
      samples.push([phi, w]); widths.push(w);
      if (Math.abs(Math.sin(phi)) < 0.33) horiz.push(p.y);
    }
  }
  const step = Math.max(1, Math.floor(samples.length / 2500));
  const fit = fitNib(samples.filter((_, i) => i % step === 0));
  widths.sort((a, b) => a - b);
  const medW = widths[widths.length >> 1] || dEst;
  const meanW = widths.reduce((s, v) => s + v, 0) / Math.max(1, widths.length);
  const cv = Math.sqrt(widths.reduce((s, v) => s + (v - meanW) ** 2, 0) / Math.max(1, widths.length)) / Math.max(1e-9, meanW);
  const relErr = fit ? fit.errPx / Math.max(1e-9, fit.widthPx) : 1;
  // straight-line share at 45° multiples → hint for the geometric (Kufi) method
  let q45 = 0;
  samples.forEach(([phi]) => { const a = ((phi / DEG) % 45 + 45) % 45; if (a < 6 || a > 39) q45++; });
  q45 /= Math.max(1, samples.length);
  let method, unit;
  if (cv < 0.13) { method = q45 > 0.85 ? 'geometric' : 'monoline'; unit = medW; }
  else if (fit && relErr < 0.17) { method = 'calligraphic'; unit = fit.widthPx; }
  else { method = 'pressure'; unit = widths[Math.floor(widths.length * 0.9)] || dEst; }
  unit = Math.max(2, unit || dEst);

  // ---- baseline: densest row of horizontal skeleton
  let base;
  if (horiz.length > 10) {
    const hist = new Float64Array(H2);
    horiz.forEach((y) => { hist[Math.round(y)]++; });
    const r = Math.max(1, Math.round(unit / 4));
    let best = -1, y0b = 0, y1b = 0;
    for (let y = 0; y < H2; y++) {
      let s = 0; for (let k = -r; k <= r; k++) s += hist[y + k] || 0;
      if (s > best) { best = s; y0b = y1b = y; } else if (s === best && y1b === y - 1) y1b = y;
    }
    base = (y0b + y1b) / 2;
  } else {
    let maxY = 0; for (let i = 0; i < W2 * H2; i++) if (mask[i]) maxY = Math.max(maxY, (i / W2) | 0);
    base = maxY - unit / 2;
  }
  let xRight = 0, inkTop = H2, inkBot = 0;
  for (const c of comps) { xRight = Math.max(xRight, c.x1); inkTop = Math.min(inkTop, c.y0); inkBot = Math.max(inkBot, c.y1); }
  const toD = (p) => ({ x: (p.x - xRight) / unit, y: (base - p.y) / unit });
  // radius of the pen footprint along a direction (px, image coords y-down)
  const rhoOf = (tx, ty) => {
    if (method === 'calligraphic' && fit) {
      const phi = Math.atan2(-ty, tx) - fit.angle * DEG;
      const a = unit / 2, b = Math.max(0.5, fit.roundness * unit / 2);
      return 1 / Math.sqrt((Math.cos(phi) / a) ** 2 + (Math.sin(phi) / b) ** 2);
    }
    return method === 'pressure' ? unit * 0.25 : medW / 2;
  };
  const wAt = (p) => Math.max(0.05, Math.min(4, (2 * dist[Math.round(p.y) * W2 + Math.round(p.x)] - 1) / unit));

  // ---- dots (small compact components) and repeated components
  const dotIds = new Set();
  const compInfo = new Map();
  for (const c of comps) {
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
    const chainsOf = chains.filter((ch) => ch.comp === c.id);
    const hasJunction = chainsOf.some((ch) => ch.juncs.length);
    const isDot = c.area < 2.6 * unit * unit && Math.max(w, h) < 3.0 * unit && !hasJunction;
    compInfo.set(c.id, { ...c, w, h, isDot, chains: chainsOf });
    if (isDot) dotIds.add(c.id);
  }
  const pixelsOf = (c) => { const out = []; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (labels[y * W2 + x] === c.id) out.push([x, y]); return out; };
  const dotGeom = (c) => {
    const px = pixelsOf(c);
    let sxx = 0, syy = 0, sxy = 0;
    px.forEach(([x, y]) => { const dx = x - c.cx, dy = y - c.cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; });
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const ux = Math.cos(ang), uy = Math.sin(ang);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    px.forEach(([x, y]) => { const dx = x - c.cx, dy = y - c.cy; const a = dx * ux + dy * uy, b = -dx * uy + dy * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); });
    const L = a1 - a0 + 1, minor = b1 - b0 + 1;
    return { ang, ux, uy, L, minor, mid: (a0 + a1) / 2 };
  };

  // repeated non-dot components (same shape somewhere else) → linked copies
  const crop = (c) => { const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = labels[(y + c.y0) * W2 + x + c.x0] === c.id ? 1 : 0; return { a, w, h }; };
  const iou = (A, B) => {
    let best = 0, off = null;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      let inter = 0, uni = 0;
      const w = Math.max(A.w, B.w + ox), h = Math.max(A.h, B.h + oy);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const a = x < A.w && y < A.h ? A.a[y * A.w + x] : 0;
        const bx = x - ox, by = y - oy;
        const b = bx >= 0 && by >= 0 && bx < B.w && by < B.h ? B.a[by * B.w + bx] : 0;
        inter += a & b; uni += a | b;
      }
      const v = inter / Math.max(1, uni);
      if (v > best) { best = v; off = { ox, oy }; }
    }
    return { v: best, off };
  };
  const copyOf = new Map(); // compId -> {src, dx, dy}
  const big = [...compInfo.values()].filter((c) => !c.isDot && c.area > unit * unit).sort((a, b) => b.x1 - a.x1);
  const close = (a, b, t) => Math.abs(a - b) / Math.max(a, b) < t;
  for (let i = 0; i < big.length; i++) {
    if (copyOf.has(big[i].id)) continue;
    const A = crop(big[i]);
    for (let j = i + 1; j < big.length; j++) {
      const c = big[j];
      if (copyOf.has(c.id) || !close(c.area, big[i].area, 0.07) || !close(c.w, big[i].w, 0.07) || !close(c.h, big[i].h, 0.07)) continue;
      const r = iou(A, crop(c));
      if (r.v >= 0.86) copyOf.set(c.id, { src: big[i].id, dx: (c.x0 - big[i].x0 - r.off.ox) / unit, dy: -(c.y0 - big[i].y0 - r.off.oy) / unit, iou: +r.v.toFixed(3) });
    }
  }

  // ---- build pen strokes
  const strokes = [];
  let sid = 0;
  const newId = () => 'img' + (++sid) + '_' + Math.random().toString(36).slice(2, 6);
  const faithful = method === 'pressure';
  const compStrokes = new Map(); // compId -> [stroke]
  const orderComps = [...compInfo.values()].sort((a, b) => b.x1 - a.x1);
  for (const c of orderComps) {
    if (c.isDot || copyOf.has(c.id)) continue;
    const list = [];
    for (const ch of c.chains) {
      let pts = smoothPath(ch.pts, ch.closed, 2);
      if (!ch.closed && ch.free) pts = extendEnds(pts, ch.free, mask, W2, rhoOf, unit * 4);
      pts = rdp(pts, 0.35);
      if (pts.length < 2) continue;
      let d = pts.map(toD);
      if (!ch.closed) {
        const A = d[0], B = d[d.length - 1];
        const startAtB = Math.abs(B.x - A.x) >= 0.6 * Math.abs(B.y - A.y) ? B.x > A.x : B.y > A.y;
        if (startAtB) { d = d.reverse(); pts = pts.reverse(); }
      }
      let nodes;
      if (ch.closed) {
        const segs = fitRing(d, { error: 0.7 / unit, simplify: 0.2 / unit });
        nodes = closedNodes(segs);
      } else {
        let segs = d.length >= 3 ? fitOpen(d, 0.7 / unit) : [];
        if (faithful) segs = refineWidth(segs, (q) => wAt({ x: q.x * unit + xRight, y: base - q.y * unit }));
        nodes = segs.length ? segmentsToNodes(segs) : d.map((p) => ({ x: p.x, y: p.y }));
      }
      if (nodes.length < 1) continue;
      // measured width per node (used by the faithful/pressure mode, kept as `mw` otherwise)
      nodes.forEach((nd) => {
        const px = { x: nd.x * unit + xRight, y: base - nd.y * unit };
        const w = +wAt(px).toFixed(3);
        nd.mw = w; if (faithful) nd.w = w;
      });
      const len = ch.pts.length / unit;
      list.push({ id: newId(), n: nodes, closed: !!ch.closed || undefined, kind: len > 2.2 ? 'main' : 'sub', name: `جرّة من الصورة ${strokes.length + list.length + 1}`, src: 'image', comp: c.id });
    }
    compStrokes.set(c.id, list);
    strokes.push(...list);
  }
  // linked copies of repeated components
  const links = [];
  for (const [cid, cp] of copyOf) {
    const srcList = compStrokes.get(cp.src) || [];
    srcList.forEach((s) => {
      const m = M.translate(cp.dx, cp.dy);
      strokes.push({ ...JSON.parse(JSON.stringify(s)), id: newId(), n: transformNodes(s.n, m), ref: { src: s.id, m }, name: s.name + ' (نسخة مرتبطة)', comp: cid });
    });
    links.push({ comp: cid, src: cp.src, iou: cp.iou, kind: 'part' });
  }
  // dots, grouped by similarity: the first of each group is drawn, the rest are linked copies
  const dots = orderComps.filter((c) => c.isDot).map((c) => ({ c, g: dotGeom(c) }));
  const groups = [];
  for (const d of dots) {
    const gr = groups.find((G) => close(G.ref.c.area, d.c.area, 0.2) && close(G.ref.g.L, d.g.L, 0.2) && close(G.ref.g.minor, d.g.minor, 0.28) && Math.abs(Math.sin(G.ref.g.ang - d.g.ang)) < Math.sin(14 * DEG));
    if (gr) gr.items.push(d); else groups.push({ ref: d, items: [d] });
  }
  for (const G of groups) {
    const { c, g: dg } = G.ref;
    const half = Math.max(0, (dg.L - dg.minor) / 2) * 0.9;
    const cx = c.cx + dg.ux * dg.mid, cy = c.cy + dg.uy * dg.mid;
    const a = toD({ x: cx + dg.ux * half, y: cy + dg.uy * half }), b = toD({ x: cx - dg.ux * half, y: cy - dg.uy * half });
    const [p, q] = a.x >= b.x ? [a, b] : [b, a];
    const wv = +(dg.minor / unit).toFixed(3);
    const nodes = half < 0.08 * unit ? [{ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, mw: wv }] : [{ x: p.x, y: p.y, mw: wv }, { x: q.x, y: q.y, mw: wv }];
    if (faithful) nodes.forEach((nd) => { nd.w = wv; });
    const src = { id: newId(), n: nodes, kind: 'dot', name: 'نقطة من الصورة', src: 'image', comp: c.id };
    if (nodes.length === 1) { src.dotShape = Math.abs(dg.L - dg.minor) < 0.15 * dg.L ? 'round' : 'nib'; src.dotSize = +(Math.sqrt(c.area) / unit).toFixed(2); }
    strokes.push(src);
    G.items.slice(1).forEach((it) => {
      const m = M.translate((it.c.cx - c.cx) / unit, -(it.c.cy - c.cy) / unit);
      strokes.push({ ...JSON.parse(JSON.stringify(src)), id: newId(), n: transformNodes(src.n, m), ref: { src: src.id, m }, name: 'نقطة (نسخة مرتبطة)', comp: it.c.id });
    });
    if (G.items.length > 1) links.push({ kind: 'dot', count: G.items.length });
  }
  strokes.forEach((s, i) => { s.order = 8000 + i; });

  // ---- exact outline (Image-Trace-like) per component
  const shapes = [];
  if (opts.outline !== false) {
    for (const c of orderComps) {
      const rings = contourComponent(field, labels, c.id, W2, H2, c, info.iso);
      const dr = rings.map((r) => r.map(toD)).filter((r) => Math.abs(ringArea(r)) > 0.02);
      // nesting depth → outer (even) / hole (odd)
      const depth = dr.map((r, i) => dr.reduce((k, o, j) => k + (j !== i && Math.abs(ringArea(o)) > Math.abs(ringArea(r)) && inPoly(r[0], o) ? 1 : 0), 0));
      const outers = dr.map((r, i) => ({ r, i })).filter((o) => depth[o.i] % 2 === 0);
      for (const o of outers) {
        const holes = dr.filter((r, i) => depth[i] === depth[o.i] + 1 && inPoly(r[0], o.r));
        const fitR = (r) => closedNodes(fitRing(r, { error: 0.45 / unit, simplify: 0.12 / unit, cornerDeg: 40 }));
        const n = fitR(o.r);
        if (n.length < 2) continue;
        shapes.push({ id: newId(), kind: 'shape', closed: true, n, holes: holes.map(fitR).filter((h) => h.length >= 2), name: 'محيط من الصورة', src: 'image-outline', comp: c.id, order: 7000 + shapes.length });
      }
    }
  }

  // ---- the law (DNA) from the tallest near-vertical stroke
  let stem = null;
  for (const s of strokes) {
    if (s.kind !== 'main' && s.kind !== 'sub') continue;
    const ys = s.n.map((p) => p.y);
    const top = s.n[ys.indexOf(Math.max(...ys))], bot = s.n[ys.indexOf(Math.min(...ys))];
    const h = top.y - bot.y, dx = top.x - bot.x;
    if (h > 2.5 && Math.abs(Math.atan2(dx, h)) < 25 * DEG && (!stem || h > stem.top.y - stem.bottom.y)) stem = { top, bottom: bot };
  }
  const depthBelow = (inkBot - base) / unit - 0.5;
  let dna = null;
  if (stem) {
    dna = dnaFromFirstStem(stem, makeDNA());
    if (depthBelow > 0.8) { dna.bowl = +Math.min(dna.bowl * 1.6, depthBelow * 0.9).toFixed(2); dna.descender = +Math.max(1.5, depthBelow).toFixed(2); }
  }
  const dotAng = groups.length ? groups[0].ref.g.ang : null;

  return {
    info,
    unitPx: +unit.toFixed(2),
    method,
    nib: fit ? { angle: fit.angle, roundness: fit.roundness, widthPx: fit.widthPx, errPx: fit.errPx, relErr: +relErr.toFixed(3), n: fit.n } : null,
    widths: { median: +medW.toFixed(2), cv: +cv.toFixed(3), est: +dEst.toFixed(2), q45: +q45.toFixed(2) },
    baselinePx: base - PAD,
    rightPx: xRight - PAD,
    sizePx: [W, H],
    heightDots: +((inkBot - inkTop) / unit).toFixed(2),
    stem: stem ? { height: +(stem.top.y - stem.bottom.y).toFixed(2), slant: dna?.slant ?? 0 } : null,
    dna,
    dotAngleDeg: dotAng == null ? null : +(-dotAng / DEG).toFixed(1),
    counts: { components: comps.length, dots: dots.length, strokes: strokes.filter((s) => !s.ref && s.kind !== 'dot').length, linked: strokes.filter((s) => s.ref).length, shapes: shapes.length },
    links,
    strokes,
    shapes,
    ms: Math.round((typeof performance !== 'undefined' ? performance : Date).now() - t0),
  };
}

/** Quick stroke-width estimate (px): 90th percentile of the distance-map ridge — used to pick the analysis scale */
export function estimateStrokeWidth(rgba, W, H, opts = {}) {
  const { mask: m0 } = inkField(rgba, W, H, opts);
  const W2 = W + 2 * PAD, H2 = H + 2 * PAD;
  const mask = majority(pad(m0, W, H), W2, H2);
  const dist = edt(mask, W2, H2);
  const ridge = [];
  for (let y = 1; y < H2 - 1; y++) for (let x = 1; x < W2 - 1; x++) {
    const i = y * W2 + x, v = dist[i];
    if (v < 1) continue;
    if (v >= dist[i - 1] && v >= dist[i + 1] && v >= dist[i - W2] && v >= dist[i + W2]) ridge.push(2 * v - 1);
  }
  if (ridge.length < 10) return 0;
  ridge.sort((a, b) => a - b);
  return ridge[Math.floor(ridge.length * 0.9)];
}

/** Pen/method settings suggested by the analysis (to apply to the document style) */
export function suggestedStyle(rep) {
  const out = { method: rep.method };
  if (rep.method === 'calligraphic' && rep.nib) out.pen = { angle: rep.nib.angle, roundness: Math.max(0.03, rep.nib.roundness), size: 1, shape: 'ellipse', angleMode: 'fixed', sizeMode: 'fixed' };
  else if (rep.method === 'pressure') out.pen = { size: 1, shape: 'round', roundness: 1, angleMode: 'fixed', sizeMode: 'fixed', profile: { type: 'none' } };
  else if (rep.method === 'monoline' || rep.method === 'geometric') out.pen = { size: 1, profile: { type: 'none' } };
  if (rep.method === 'monoline') out.mono = { width: 1 };
  if (rep.method === 'geometric') out.geo = { width: 1 };
  return out;
}
