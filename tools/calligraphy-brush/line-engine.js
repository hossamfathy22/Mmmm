/* The line engine: writes a new word from a logo by the designer's line method.

   A letter is read as lines, not as a picture: ع is an upright on the left with a flat stroke going right from its top; ح is an
   upright on the right with a flat stroke going left from its top; ل is a tall tooth; س is three teeth and a bowl that goes down
   below the line. The logo is searched for the lines that fit best (an upright and a flat stroke meeting the same way), they are
   cut out where the white separates them, made longer only along their own slant or their own flat stroke (never scaled, bent or
   turned), and put together on the logo's guide lines with the logo's own spacing. A reference font, written at the logo's size
   on its lines and slant, says where each part of each letter goes and how long it is.

   Every step is recorded (what was done, the numbers, a picture) so a person can follow and check it.

   Steps:
   1  the ink                 the logo's pixels, worked at a scale where its stem is about 72 px across
   2  the slant               the angle that makes the stems stand upright
   3  stem and hairline       how thick the uprights are and how thin the flat strokes are
   4  the guide lines         stem tops (T), short teeth (T2), the line (B), the lowest tail (D), the highest top (A)
   5  the parts               uprights (with the kind of top and of foot), flat strokes (with their free ends), the corners where
                              a flat stroke leaves an upright's top (Γ going right, ㄱ going left), the run of teeth, the bowl, the
                              tail, the dot, and from a Latin line a loop with a descender
   6  the reference font      ranked against the logo's own word, then the new word written on the logo's lines and slant,
                              split into its letters
   7  the spacing             the logo's own gap between letters, the reference's gap between words
   8  each letter by lines    from the right, every letter built from the parts its lines call for
   9  the word                put together, tails cut short where the next letter comes down, dots
   10 beside the logo         black, coloured by where each part came from, over the reference, copies changing one letter

   It runs the same in a page and in Node: images come in as grey pixels, fonts through a drawText(text, family, px) function the
   host supplies. Numbers given to people are in the logo's own pixels. */
'use strict';
const LINES = (() => {

/* ---------------------------------------------------------------- bitmaps */
const bm = (w, h) => ({ w, h, a: new Uint8Array(w * h) });
const bcopy = m => ({ w: m.w, h: m.h, a: m.a.slice() });
const median = v => { if (!v.length) return NaN; const a = Float64Array.from(v).sort(), n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const R = Math.round;

/* a piece: a bitmap cropped to its ink with its top-left at (x0, y0) in working pixels, and where it came from */
function piece(m, x0 = 0, y0 = 0, src = '') {
  let xa = m.w, xb = -1, ya = m.h, yb = -1; const { w, h, a } = m;
  for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) if (a[o + x]) { if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y; } }
  if (yb < 0) return { m: bm(1, 1), x0, y0, src, empty: true };
  const o = bm(xb - xa + 1, yb - ya + 1);
  for (let y = ya; y <= yb; y++) o.a.set(a.subarray(y * w + xa, y * w + xb + 1), (y - ya) * o.w);
  return { m: o, x0: x0 + xa, y0: y0 + ya, src };
}
const box = p => [p.x0, p.x0 + p.m.w, p.y0, p.y0 + p.m.h];          // [x0, x1, y0, y1), working px
function inkAt(p, x, y) { x = R(x) - p.x0; y = R(y) - p.y0; return x >= 0 && y >= 0 && x < p.m.w && y < p.m.h && p.m.a[y * p.m.w + x] === 1; }
/* the ink's left or right edge of a piece on row y (working px); null where the row has no ink */
function edge(p, y, side) {
  const r = R(y) - p.y0; if (r < 0 || r >= p.m.h) return null; const o = r * p.m.w; let f = -1, l = -1;
  for (let x = 0; x < p.m.w; x++) if (p.m.a[o + x]) { if (f < 0) f = x; l = x; }
  if (f < 0) return null; return side === 'left' ? p.x0 + f : p.x0 + l + 1;
}
function union(ps, src) {
  ps = ps.filter(p => p && !p.empty); if (!ps.length) return { m: bm(1, 1), x0: 0, y0: 0, src, empty: true };
  const x0 = Math.min(...ps.map(p => p.x0)), y0 = Math.min(...ps.map(p => p.y0));
  const x1 = Math.max(...ps.map(p => p.x0 + p.m.w)), y1 = Math.max(...ps.map(p => p.y0 + p.m.h));
  const m = bm(x1 - x0, y1 - y0);
  for (const p of ps) for (let y = 0; y < p.m.h; y++) { const o = (p.y0 - y0 + y) * m.w + p.x0 - x0, q = y * p.m.w; for (let x = 0; x < p.m.w; x++) if (p.m.a[q + x]) m.a[o + x] = 1; }
  return { m, x0, y0, src: src || ps[0].src };
}
const place = (p, dx, dy = 0) => ({ m: p.m, x0: p.x0 + R(dx), y0: p.y0 + R(dy), src: p.src, empty: p.empty });

/* ---------------------------------------------------------------- image helpers */
function otsu(g) {
  const hst = new Float64Array(256); for (let i = 0; i < g.length; i++) hst[g[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hst[i];
  let wb = 0, sb = 0, best = 0, thr = 128; const n = g.length;
  for (let t = 0; t < 256; t++) { wb += hst[t]; if (!wb) continue; const wf = n - wb; if (!wf) break; sb += t * hst[t];
    const mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) * (mb - mf); if (v > best) { best = v; thr = t; } }
  return thr + 0.5;
}
/* cubic upscale by an integer factor (Keys, a = -0.5), so the cut edges stay smooth at the working scale */
function upscale(g, w, h, k) {
  if (k === 1) return Float32Array.from(g);
  const W = w * k, H = h * k, tmp = new Float32Array(W * h), out = new Float32Array(W * H);
  const cub = t => { t = Math.abs(t); const a = -0.5; return t <= 1 ? (a + 2) * t * t * t - (a + 3) * t * t + 1 : t < 2 ? a * t * t * t - 5 * a * t * t + 8 * a * t - 4 * a : 0; };
  const wts = []; for (let i = 0; i < k; i++) { const f = (i + 0.5) / k - 0.5, b = Math.floor(f), t = f - b; wts.push([b, [cub(1 + t), cub(t), cub(1 - t), cub(2 - t)]]); }
  for (let y = 0; y < h; y++) for (let X = 0; X < W; X++) { const [b, c] = wts[X % k], x = Math.floor(X / k) + b; let s = 0;
    for (let j = -1; j <= 2; j++) s += c[j + 1] * g[y * w + clamp(x + j, 0, w - 1)]; tmp[y * W + X] = s; }
  for (let Y = 0; Y < H; Y++) { const [b, c] = wts[Y % k], y = Math.floor(Y / k) + b; for (let X = 0; X < W; X++) { let s = 0;
    for (let j = -1; j <= 2; j++) s += c[j + 1] * tmp[clamp(y + j, 0, h - 1) * W + X]; out[Y * W + X] = s; } }
  return out;
}
function label(m) {
  const { w, h, a } = m, lab = new Int32Array(w * h), sz = [0], bx = [null], st = []; let n = 0;
  for (let i = 0; i < w * h; i++) { if (!a[i] || lab[i]) continue; n++; let c = 0, xa = w, xb = 0, ya = h, yb = 0; lab[i] = n; st.push(i);
    while (st.length) { const j = st.pop(); c++; const x = j % w, y = (j - x) / w; if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const q = Y * w + X; if (a[q] && !lab[q]) { lab[q] = n; st.push(q); } } }
    sz.push(c); bx.push([xa, xb + 1, ya, yb + 1]); }
  return { lab, n, sz, bx };
}
function runsOf(a, o, n) { const r = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && a[o + i]; if (on && s < 0) s = i; else if (!on && s >= 0) { r.push([s, i]); s = -1; } } return r; }
function mode(vals, binw) {
  if (!vals.length) return NaN; const h = new Map(); for (const v of vals) { const b = R(v / binw); h.set(b, (h.get(b) || 0) + 1); }
  let best = null, bc = -1; for (const [b, c] of h) { const cc = c + 0.5 * ((h.get(b - 1) || 0) + (h.get(b + 1) || 0)); if (cc > bc) { bc = cc; best = b; } }
  const near = vals.filter(v => Math.abs(v / binw - best) <= 1.5); return median(near);
}
/* rows shifted so the stems stand upright: x' = x - (B - y) * SL (B, the line, stays put) */
function unslant(m, SL, B) {
  const sh = y => R((B - y) * SL); let lo = 0, hi = 0; for (const y of [0, m.h - 1]) { lo = Math.min(lo, -sh(y)); hi = Math.max(hi, -sh(y)); }
  const W = m.w + hi - lo, o = bm(W, m.h);
  for (let y = 0; y < m.h; y++) { const d = -sh(y) - lo; o.a.set(m.a.subarray(y * m.w, (y + 1) * m.w), y * W + d); }
  return { m: o, dx: -lo };      // unslanted column X = x - sh(y) + dx
}

/* ---------------------------------------------------------------- 1-4: read the logo */
/* what the method needs, said when a logo does not have it */
const NOT_LINES = 'طريقة الخطوط لشعار مبني من قوائم مستقيمة وشرطات وخط رفيع، كالعين «[» والحاء «]». هذا الشعار ليس كذلك:';
function read(gray, w, h, opt = {}) {
  const s = { steps: [], opt };
  const step = (id, title, text, nums = {}, pic = null) => s.steps.push({ id, title, text, nums, pic });
  // 1 the ink
  const thr0 = otsu(gray);
  let dark = 0, edge0 = 0; for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { edge0++; if (gray[y * w + x] < thr0) dark++; }
  const inv = dark > edge0 / 2;
  const g1 = inv ? gray.map(v => 255 - v) : gray, thr = inv ? 255 - thr0 : thr0;   // light ink on a dark ground is turned dark on light
  const ink1 = bm(w, h); for (let i = 0; i < w * h; i++) ink1.a[i] = g1[i] < thr ? 1 : 0;
  // a first stem width at the image's own size, from horizontal runs weighted by their length
  const rl = []; for (let y = 0; y < h; y++) for (const [a, b] of runsOf(ink1.a, y * w, w)) if (b - a >= 3 && b - a < w / 4) for (let i = 0; i < b - a; i++) rl.push(b - a);
  const S0 = mode(rl, 1);
  const k = clamp(R(72 / S0), 1, 6);
  const big = upscale(g1, w, h, k), M = bm(w * k, h * k);
  for (let i = 0; i < big.length; i++) M.a[i] = big[i] < thr ? 1 : 0;
  Object.assign(s, { k, W: M.w, H: M.h, M, thr, inv, gray: g1, ink1, w0: w, h0: h });
  // the lines of writing: bands of rows with ink, the main one is the one with most ink (the Arabic word unless told otherwise)
  const rows = new Float64Array(M.h); for (let y = 0; y < M.h; y++) { let c = 0; const o = y * M.w; for (let x = 0; x < M.w; x++) c += M.a[o + x]; rows[y] = c; }
  const gapMin = R(0.35 * S0 * k), bands = []; let st = -1, last = -1;
  for (let y = 0; y < M.h; y++) { if (rows[y] > 0) { if (st < 0) st = y; else if (y - last > gapMin) { bands.push([st, last + 1]); st = y; } last = y; } }
  if (st >= 0) bands.push([st, last + 1]);
  if (!bands.length || !(S0 > 0)) throw new Error('لم أجد في الصورة حبراً يُقرأ: يلزم شعار داكن على خلفية فاتحة أو العكس.');
  const inkIn = ([a, b]) => { let c = 0; for (let y = a; y < b; y++) c += rows[y]; return c; };
  // join a thin band that sits on top of a bigger one (bars and dots above a word belong to it)
  const merged = []; for (const b of bands) { const p = merged[merged.length - 1];
    if (p && b[0] - p[1] < 2.2 * S0 * k && (inkIn(p) < 0.25 * inkIn(b) || inkIn(b) < 0.25 * inkIn(p))) p[1] = b[1]; else merged.push(b.slice()); }
  // Arabic letters join: the Arabic line is the one whose widest joined piece is widest for its height (Latin letters stand apart)
  const joinScore = ([a, b]) => { const m = bm(M.w, b - a); m.a.set(M.a.subarray(a * M.w, b * M.w)); const L = label(m);
    let wmax = 0; for (let i = 1; i <= L.n; i++) if (L.sz[i] > 0.05 * S0 * S0 * k * k) wmax = Math.max(wmax, L.bx[i][1] - L.bx[i][0]); return wmax / (b - a); };
  merged.forEach(b => { b.join = joinScore(b); b.ink = inkIn(b); });
  merged.sort((a, b) => b.join - a.join);
  const main = opt.band != null ? merged[opt.band] : merged[0];
  s.bands = merged; s.main = main; s.latin = merged.length > 1 ? merged.find(b => b !== main) : null;
  const A = bm(M.w, main[1] - main[0]); A.a.set(M.a.subarray(main[0] * M.w, main[1] * M.w));
  s.ar = { m: A, x0: 0, y0: main[0] };
  step('ink', 'الحبر', 'صورة الشعار بالأبيض والأسود، مكبّرة حتى يصير عرض القائم نحو 72 نقطة، ليبقى القصّ ناعماً. الكلمة العربية هي السطر الأكثر حبراً.',
    { 'عتبة الحبر': R(thr), 'التكبير': k + '×', 'عدد الأسطر': merged.length });
  // 2 the slant: the shear that makes the column profile sharpest (stems upright), searched at the image's own size
  const a1 = bm(w, R((main[1] - main[0]) / k)); for (let y = 0; y < a1.h; y++) a1.a.set(ink1.a.subarray((R(main[0] / k) + y) * w, (R(main[0] / k) + y + 1) * w), y * w);
  const score = SL => { const u = unslant(a1, SL, a1.h).m, c = new Float64Array(u.w); for (let y = 0; y < u.h; y++) for (let x = 0; x < u.w; x++) c[x] += u.a[y * u.w + x]; let q = 0; for (const v of c) q += v * v; return q; };
  let SL = 0, best = -1; for (let t = -0.6; t <= 0.6001; t += 0.01) { const q = score(t); if (q > best) { best = q; SL = t; } }
  for (let t = SL - 0.012; t <= SL + 0.012; t += 0.001) { const q = score(t); if (q > best) { best = q; SL = t; } }
  s.SL = SL; s.a1 = { m: a1, y0: R(main[0] / k) };
  step('slant', 'الميل', 'الزاوية التي تجعل القوائم واقفة: يُمال كل سطر من الصورة بمقدار بعده عن السطر حتى يصير ظلّ الأعمدة أحدّ ما يكون.',
    { 'الميل (أفقي لكل نقطة رأسية)': SL.toFixed(3), 'بالدرجات': (Math.atan(SL) * 180 / Math.PI).toFixed(1) + '°' });
  // 3 stems: in the upright picture, rows of the same width standing on each other
  const Bguess = A.h;
  const U = unslant(A, SL, Bguess); U.P = Bguess; s.U = U;
  const S1 = S0 * k;
  let stems = findStems(U.m, S1);
  // the slant made exact from the stems themselves: what they still lean in the upright picture is taken off
  const res = median(stems.filter(q => !q.diag).map(q => q.lean));
  if (Number.isFinite(res) && Math.abs(res) > 0.001) { s.SL = SL = SL - res; const U2 = unslant(A, SL, Bguess); U.m = U2.m; U.dx = U2.dx; stems = findStems(U.m, S1); }
  s.diagonals = stems.filter(q => q.diag); stems = stems.filter(q => !q.diag);
  // no straight uprights (a round or brush-written logo): the method goes on with what the ink itself says. The stroke's width is
  // read on the middle line of the ink (twice the distance to the white there): the thick strokes give the upright's width, the
  // thinnest the hairline. A slant is kept only if it really makes the ink stand up better than none.
  let S, t;
  if (stems.length < 2) {
    s.noStems = true;
    const g0 = score(0); if (!(best > 1.04 * g0)) { s.SL = SL = 0; const U2 = unslant(A, 0, Bguess); U.m = U2.m; U.dx = U2.dx; }
    const d1 = dist(a1), sk1 = thin(a1), th = []; for (let i = 0; i < sk1.a.length; i++) if (sk1.a[i] && d1[i] >= 1) th.push(2 * d1[i]);
    th.sort((p, q) => p - q); const qt = f => th.length ? th[R(f * (th.length - 1))] : S0;
    S = qt(0.7) * k; t = Math.min(S, qt(0.15) * k);
    stems = [];
  } else S = median(stems.map(q => q.wd));
  s.steps[s.steps.length - 1].nums['الميل (أفقي لكل نقطة رأسية)'] = SL.toFixed(3); s.steps[s.steps.length - 1].nums['بالدرجات'] = (Math.atan(SL) * 180 / Math.PI).toFixed(1) + '°';
  // the hairline: short vertical runs (flat strokes), their most common height
  if (!s.noStems) { const vr = []; for (let x = 0; x < U.m.w; x++) { let a = -1; for (let y = 0; y <= U.m.h; y++) { const on = y < U.m.h && U.m.a[y * U.m.w + x]; if (on && a < 0) a = y; else if (!on && a >= 0) { if (y - a < 0.45 * S && y - a >= 0.08 * S) vr.push(y - a); a = -1; } } }
    t = mode(vr, 1); }
  Object.assign(s, { S, t, stemsU: stems });
  if (s.noStems) step('stroke', 'عرض الخط', 'لم أجد قوائم مستقيمة واقفة، فالطريقة تكمل بما يقوله الحبر نفسه: عرض الخط يُقرأ على وسط الحبر (ضعف بُعده عن البياض). الأعرض يعطي عرض الضربة الغليظة، والأدق يعطي الخط الرفيع.',
    { 'عرض الضربة الغليظة': (S / k).toFixed(1), 'الخط الرفيع': (t / k).toFixed(1), 'النسبة': (S / t).toFixed(1) + ':1', 'عدد القوائم المستقيمة': 0 });
  else step('stroke', 'القائم والخط الرفيع', 'عرض القائم من صفوف متساوية العرض فوق بعضها في الصورة الواقفة، والخط الرفيع من أكثر ارتفاع للخطوط الأفقية القصيرة.',
    { 'عرض القائم': (S / k).toFixed(1), 'سمك الخط الرفيع': (t / k).toFixed(1), 'النسبة': (S / t).toFixed(1) + ':1', 'عدد القوائم': stems.length });
  // 4 the guide lines (rows in the main band's frame, then in the image's)
  const y0 = main[0];
  let T, T2, bots;
  if (!s.noStems) {
    const tops = stems.map(q => q.inkTop);
    T = Math.min(...clusters(tops, 0.12 * S).filter(c => c.n >= 2).map(c => c.v).concat([median(tops)]));
    // two clear groups of tops, far apart (alefs and lams over short teeth): the higher is the highest line, the lower the stems' line
    const grp = clusters(tops, 0.12 * S).filter(c => c.n >= 2).sort((a, b) => a.v - b.v);
    if (grp.length >= 2 && grp[1].v - grp[0].v > 1.2 * S) { s.Aline = grp[0].v; T = grp[1].v; }
    const lower = clusters(tops.filter(v => v > T + 0.15 * S), 0.12 * S).filter(c => c.n >= 2).sort((a, b) => b.n - a.n);
    T2 = lower.length && lower[0].v < T + 0.8 * S ? lower[0].v : T;
    // the line: most columns end there (the thin bases and the teeth's feet); tails go further down
    bots = []; for (let x = 0; x < A.w; x++) { let b = -1; for (let y = A.h - 1; y >= 0; y--) if (A.a[y * A.w + x]) { b = y + 1; break; } if (b > T + S) bots.push(b); }
  } else {
    // without uprights: the line is still where most columns end; the short letters' top is where the columns that rise clearly
    // above the line most often stop (their middle), the tall ones going higher
    bots = []; const tp = []; for (let x = 0; x < A.w; x++) { let b = -1, a = -1; for (let y = A.h - 1; y >= 0; y--) if (A.a[y * A.w + x]) { b = y + 1; break; }
      for (let y = 0; y < A.h; y++) if (A.a[y * A.w + x]) { a = y; break; } if (b > 0) { bots.push(b); tp.push(a); } }
    const B0 = mode(bots, 1), rise = tp.filter(v => v < B0 - 1.2 * S);
    T = T2 = rise.length ? median(rise) : B0 - 2 * S;
  }
  const Bm = mode(bots, 1);
  const B = median(bots.filter(v => Math.abs(v - Bm) <= 0.08 * S));
  const D = Math.max(...bots);
  // the highest top that is not a dot
  const L = label(A); let Atop = A.h;
  const dots = [];
  for (let i = 1; i <= L.n; i++) { const [xa, xb, ya, yb] = L.bx[i], bw = xb - xa, bh = yb - ya, fill = L.sz[i] / (bw * bh);
    if (L.sz[i] < 0.02 * S * S) continue;
    const round = bw < 2 * S && bh < 2 * S && Math.abs(bw - bh) < 0.25 * Math.max(bw, bh) && fill > 0.65;
    if (round) { // a dot is solid all through (one run on every row and every column); a hamza, a small mark, is not
      let solid = true; for (let y = ya; y < yb && solid; y++) { let r = 0, on = false; for (let x = xa; x < xb; x++) { const v = L.lab[y * A.w + x] === i; if (v && !on) r++; on = v; } if (r > 1) solid = false; }
      for (let x = xa; x < xb && solid; x++) { let r = 0, on = false; for (let y = ya; y < yb; y++) { const v = L.lab[y * A.w + x] === i; if (v && !on) r++; on = v; } if (r > 1) solid = false; }
      if (solid) dots.push({ id: i, x0: xa, x1: xb, y0: ya + y0, y1: yb + y0, d: (bw + bh) / 2, fill }); continue; }
    Atop = Math.min(Atop, ya); }
  dots.sort((a, b) => b.fill - a.fill);
  Object.assign(s, { T: T + y0, T2: T2 + y0, B: B + y0, D: D + y0, A: (s.Aline != null ? s.Aline : Atop) + y0, dots, lab: L });
  s.stems = stems.map(q => toImage(s, q));
  step('guides', 'خطوط الشعار', 'رؤوس القوائم (T) ورؤوس الأسنان القصيرة (T2) من أكثر الرؤوس تكراراً، والسطر (B) حيث تنتهي أكثر الأعمدة، وخط النزول (D) أسفل ذيل، والأعلى (A) أعلى حبر غير النقطة.',
    { A: (s.A / k).toFixed(1), T: (s.T / k).toFixed(1), T2: (s.T2 / k).toFixed(1), B: (s.B / k).toFixed(1), D: (s.D / k).toFixed(1) });
  return s;
}
function clusters(v, tol) {
  const a = v.slice().sort((p, q) => p - q), out = []; for (const x of a) { const c = out[out.length - 1]; if (c && x - c.last <= tol) { c.all.push(x); c.last = x; } else out.push({ all: [x], last: x }); }
  return out.map(c => ({ v: median(c.all), n: c.all.length }));
}
/* stems in the upright picture: horizontal runs of about the stem's width, standing on each other over a good height */
function findStems(U, S0) {
  const { w, h, a } = U, rowsR = [];
  for (let y = 0; y < h; y++) rowsR.push(runsOf(a, y * w, w).filter(([p, q]) => q - p >= 0.6 * S0 && q - p <= 1.6 * S0));
  const chains = [], open = [];
  for (let y = 0; y < h; y++) {
    const next = [];
    for (const r of rowsR[y]) { const c = (r[0] + r[1]) / 2;
      let hit = null; for (const ch of open) { const l = ch.r[ch.r.length - 1]; const lc = (l[0] + l[1]) / 2;
        if (Math.abs(lc - c) <= Math.max(1.5, 0.04 * S0) && Math.abs((l[1] - l[0]) - (r[1] - r[0])) <= 0.18 * S0 && !ch.taken) { hit = ch; break; } }
      if (hit) { hit.r.push(r); hit.taken = true; next.push(hit); } else { const ch = { y0: y, r: [r], taken: true }; chains.push(ch); next.push(ch); } }
    for (const ch of next) ch.taken = false; open.length = 0; open.push(...next);
  }
  const out = [];
  for (const ch of chains) { if (ch.r.length < 1.2 * S0) continue;
    const L = median(ch.r.map(r => r[0])), Rr = median(ch.r.map(r => r[1]));
    // the ink's own top above the chain within the stem's columns (a bar or corner on top still counts as ink)
    let top = ch.y0; for (let y = ch.y0 - 1; y >= 0; y--) { let c = 0; for (let x = R(L) + 2; x < R(Rr) - 2; x++) c += a[y * w + x]; if (c < 0.5 * (Rr - L - 4)) break; top = y; }
    // the straight part: a line fitted on the upper 60% of the chain; the chain ends where its middle leaves that line (the foot)
    const cen = ch.r.map(r => (r[0] + r[1]) / 2), n0 = Math.max(4, R(0.6 * ch.r.length));
    let sx = 0, sy = 0, sxy = 0, syy = 0; for (let i = 0; i < n0; i++) { sx += i; sy += cen[i]; sxy += i * cen[i]; syy += i * i; }
    const lean = (n0 * sxy - sx * sy) / (n0 * syy - sx * sx), c0 = (sy - lean * sx) / n0;
    let n = n0; while (n < cen.length && Math.abs(cen[n] - (c0 + lean * n)) <= 0.05 * S0) n++;
    if (n < 1.2 * S0) continue;
    const L2 = median(ch.r.slice(0, n).map(r => r[0])), R2 = median(ch.r.slice(0, n).map(r => r[1]));
    out.push({ xl: L2, xr: R2, wd: R2 - L2, top: ch.y0, inkTop: top, bot: ch.y0 + n, lean, diag: Math.abs(lean) > 0.12 });
  }
  return out.sort((p, q) => q.xl - p.xl);          // right to left, as the word reads
}
/* a stem found in the upright picture, given in the image's frame: its left and right edge on the line B and the rows */
function toImage(s, q) {
  const y0 = s.main[0], d = -s.U.dx + (s.U.P - (s.B - y0)) * s.SL;
  return { xlB: q.xl + d, xrB: q.xr + d, wd: q.wd, top: q.top + y0, inkTop: q.inkTop + y0, bot: q.bot + y0 };
}


/* ---------------------------------------------------------------- 5: the parts, by lines */
const sx = (s, q, side, y) => (side === 'left' ? q.xlB : q.xrB) + (s.B - y) * s.SL;     // a stem's edge on row y
const slantX = (s, xB, y) => xB + (s.B - y) * s.SL;
/* the logo's ink inside a region: rows y0..y1, and on each row from xl(y) to xr(y) (working px; null skips the row) */
function region(s, y0, y1, xl, xr, src) {
  const M = s.M; y0 = Math.max(0, R(y0)); y1 = Math.min(M.h, R(y1));
  const out = bm(M.w, Math.max(1, y1 - y0));
  for (let y = y0; y < y1; y++) { const a = xl(y + 0.5), b = xr(y + 0.5); if (a == null || b == null) continue;
    const xa = Math.max(0, R(a)), xb = Math.min(M.w, R(b)); const o = y * M.w, q = (y - y0) * M.w;
    for (let x = xa; x < xb; x++) out.a[q + x] = M.a[o + x]; }
  return piece(out, 0, y0, src);
}
/* only the part of a piece joined to the given point (drops strays that came in with a region) */
function joinedTo(p, x, y) {
  const L = label(p.m), i = (R(y) - p.y0) * p.m.w + R(x) - p.x0; const id = L.lab[i]; if (!id) return p;
  const m = bm(p.m.w, p.m.h); for (let j = 0; j < m.a.length; j++) m.a[j] = L.lab[j] === id ? 1 : 0; return piece(m, p.x0, p.y0, p.src);
}
/* runs of ink on one row of the logo between two x's */
function rowRuns(s, y, xa, xb) { const M = s.M, yy = R(y); if (yy < 0 || yy >= M.h) return []; xa = Math.max(0, R(xa)); xb = Math.min(M.w, R(xb));
  return runsOf(M.a, yy * M.w + xa, xb - xa).map(([a, b]) => [a + xa, b + xa]); }
const inkM = (s, x, y) => { x = R(x); y = R(y); return x >= 0 && y >= 0 && x < s.M.w && y < s.M.h && s.M.a[y * s.M.w + x] === 1; };

function findParts(s) {
  const { S, t, B, T, k } = s, st = s.stems;
  // the kind of top: a flat cut, or a flat stroke leaving it to the right (Γ) or to the left (ㄱ)
  for (const q of st) {
    const yb = q.inkTop + 0.5 * t, side = sd => { const e = sx(s, q, sd, yb); let c = 0, n = 0;
      for (let d = 1; d <= 0.6 * S; d++) { n++; if (inkM(s, sd === 'right' ? e + d : e - d, yb)) c++; } return c / n; };
    q.barR = side('right') > 0.85; q.barL = side('left') > 0.85;
    q.topKind = q.barR && !q.barL ? 'Γ' : q.barL && !q.barR ? 'ㄱ' : q.barL && q.barR ? 'T' : 'flat';
    // the kind of foot: follow the stem's own ink down from the end of its straight part to just above the line, and see which
    // way its edges went (a foot going left moves both edges left, going right moves both right)
    const path = traceFoot(s, q); q.footPath = path;
    const down = q.bot > B - 0.1 * S && inkM(s, slantX(s, (q.xlB + q.xrB) / 2, B + 0.3 * S), B + 0.3 * S);
    if (down) q.foot = 'down';
    else if (!path.length) q.foot = 'none';
    else { const e = path[path.length - 1], dL = e.L - e.l, dR = e.r - e.R;
      q.footL = dL; q.footR = dR;
      q.foot = dL > 0.4 * S && dL > dR ? 'left' : dR > 0.4 * S && dR > dL ? 'right' : 'flat'; }
    // a free right side: nothing to the right of the stem from the end of its straight part down to the line
    let free = true; for (let y = q.bot; y < B - 0.1 * S && free; y += 1) { const e = sx(s, q, 'right', y); for (let d = 2; d < 0.8 * S; d++) if (inkM(s, e + d, y)) { free = false; break; } }
    q.freeRight = free;
  }
  // flat strokes: short vertical runs of the hairline's height standing side by side
  const M = s.M, bars = [], open = new Map();
  for (let x = 0; x < M.w; x++) {
    const col = []; let a = -1;
    for (let y = s.main[0]; y <= s.main[1]; y++) { const on = y < M.h && M.a[y * M.w + x]; if (on && a < 0) a = y; else if (!on && a >= 0) { if (y - a >= 0.5 * t && y - a <= 1.8 * t) col.push([a, y]); a = -1; } }
    const nextOpen = new Map();
    for (const r of col) { let hit = null; for (const [key, b] of open) { const l = b.r[b.r.length - 1]; if (Math.abs(l[0] - r[0]) <= 1.6 && Math.abs(l[1] - r[1]) <= 1.6 && !b.used) { hit = b; break; } }
      if (hit) { hit.r.push(r); hit.used = true; nextOpen.set(hit, hit); } else { const b = { x0: x, r: [r], used: true }; bars.push(b); nextOpen.set(b, b); } }
    for (const b of nextOpen.keys()) b.used = false; open.clear(); for (const b of nextOpen.keys()) open.set(b, b);
  }
  s.bars = bars.filter(b => b.r.length >= 0.5 * S).map(b => {
    const ya = median(b.r.map(r => r[0])), yb = median(b.r.map(r => r[1])), x0 = b.x0, x1 = b.x0 + b.r.length;
    // an end is free when, past its own rounding (half a hairline), nothing touches it for a third of a stem
    const freeEnd = (x, dir) => { for (let y = ya - 0.5 * t; y < yb + 0.5 * t; y++) for (let d = R(0.6 * t); d <= 0.35 * S; d++) if (inkM(s, x + dir * d, y)) return false; return true; };
    return { x0, x1, ya, yb, th: yb - ya, freeL: freeEnd(x0, -1), freeR: freeEnd(x1 - 1, 1) };
  });
  // the white between two neighbouring stems: its deepest point (where a thin base joins them)
  // the teeth: stems with a flat top and a foot going left, joined to their left neighbour on the line
  const joined = (qr, ql) => { const L = s.lab, A = s.ar.m; const at = (x, y) => L.lab[(R(y) - s.main[0]) * A.w + R(x)];
    const a = at((qr.xlB + qr.xrB) / 2, B - 0.8 * S), b = at((ql.xlB + ql.xrB) / 2, B - 0.8 * S); return a && a === b; };
  const runs = []; let cur = [];
  for (let i = 0; i < st.length; i++) { const q = st[i], isTooth = q.topKind === 'flat' && q.foot === 'left';
    if (isTooth && cur.length && joined(st[i - 1], q) && st[i - 1].xlB - q.xrB < 1.5 * S) cur.push(q);
    else { if (cur.length >= 2) runs.push(cur); cur = isTooth ? [q] : []; } }
  if (cur.length >= 2) runs.push(cur);
  s.teethRuns = runs; s.teeth = runs.sort((a, b) => b.length - a.length)[0] || [];
  // corners: a stem whose top leaves to the right (Γ) and one whose top leaves to the left (ㄱ), sharing a flat stroke
  s.gamma = st.find(q => q.topKind === 'Γ'); s.kor = st.find(q => q.topKind === 'ㄱ');
  // a bowl: a stem (not a tall one: a bowl's side never reaches the top line) whose foot runs right into a long flat base on the line
  for (const q of st) if (q.foot === 'right') q.flat = flatBase(s, q);
  s.bowlStem = st.find(q => q.foot === 'right' && q !== s.kor && q.inkTop > T - 0.45 * S && q.flat && q.flat.x1 - q.flat.x0 > 0.5 * S && q.flat.x1 - sx(s, q, 'right', B) > 1.2 * S);
  // a tail: a stem that goes down under the line
  s.tailStem = st.find(q => q.foot === 'down');
  // a right foot (round on the left, running right on the line): the stem of the ㄱ if it has one, else any
  s.rightFoot = (s.kor && s.kor.foot === 'right') ? s.kor : st.find(q => q.foot === 'right' && q !== s.bowlStem);
  // the stem with a free right side among the teeth (the first of the run)
  s.freeTooth = s.teeth.find(q => q.freeRight) || null;
  // the bar with two free ends and the hairline's thickness: the logo's own end of a flat stroke
  s.endBar = s.bars.filter(b => b.freeL && b.freeR && b.x1 - b.x0 > 1.5 * S).sort((a, b) => Math.abs(a.th - t) - Math.abs(b.th - t))[0] || null;
  // the base stroke: the flattest stretch of hairline on the line
  s.base = s.bars.filter(b => Math.abs(b.yb - B) < 0.6 * t).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))[0] || null;
  // the letter gap: between neighbouring stems that do not touch at all (one letter ends, the next begins)
  const gaps = [], all = [];
  // (stems that cross or overlap, as in a lam-alef, are not two letters side by side: a gap is never below nothing)
  for (let i = 0; i + 1 < st.length; i++) { const qr = st[i], ql = st[i + 1], g = qr.xlB - ql.xrB, jd = joined(qr, ql);
    if (jd && g > 0.5 * S && g < 5 * S) (s.joinXs = s.joinXs || []).push((qr.xlB + ql.xrB) / 2);        // where a join on the line can be seen
    if (g > 1.6 * S || g <= 0) continue; all.push(g);
    if (!jd && !(qr.topKind === 'ㄱ' && ql.topKind === 'Γ')) gaps.push(g); }
  s.LG = gaps.length ? median(gaps) : all.length ? median(all) : 0.85 * S;
  s.steps.push({ id: 'parts', title: 'الأجزاء بخطوطها', text: 'كل قائم: نوع رأسه (مقطوع، أو يخرج منه خط أفقي إلى اليمين Γ أو إلى اليسار ㄱ) ونوع قدمه (تنعطف يساراً أو يميناً أو تنزل). الخطوط الأفقية الرفيعة وأطرافها الحرة، وصف الأسنان، والحوض، والذيل، والنقطة.',
    nums: { 'القوائم': st.length, 'الأسنان المتتالية': s.teeth.length, 'زاوية Γ': s.gamma ? 'نعم' : 'لا', 'زاوية ㄱ': s.kor ? 'نعم' : 'لا', 'حوض': s.bowlStem ? 'نعم' : 'لا', 'ذيل': s.tailStem ? 'نعم' : 'لا',
      'خط بطرفين حرّين': s.endBar ? 'نعم' : 'لا', 'المسافة بين الحروف': (s.LG / k).toFixed(1) } });
  return s;
}
/* the stem's ink followed down row by row from the end of its straight part to just above the line (the run that overlaps the
   last one most), with the straight stem's edges on each row for comparison */
function traceFoot(s, q) {
  const { B, t, S } = s; let y = Math.max(q.top, q.bot - 2);
  const c = (sx(s, q, 'left', y) + sx(s, q, 'right', y)) / 2;
  let prev = rowRuns(s, y, c - 2 * S, c + 2 * S).find(([a, b]) => a <= c && b > c); const path = [];
  if (!prev) return path;
  for (; y < B - 0.6 * t; y++) {
    let best = null, bo = 0; for (const r of rowRuns(s, y, prev[0] - S, prev[1] + S)) { const o = Math.min(r[1], prev[1]) - Math.max(r[0], prev[0]); if (o > bo) { bo = o; best = r; } }
    if (!best) break; path.push({ y, l: best[0], r: best[1], L: sx(s, q, 'left', y), R: sx(s, q, 'right', y) }); prev = best;
  }
  return path;
}
/* the flat stretch of a foot's base: walking right from the stem, the columns whose ink ends on the line (within a twelfth of the
   hairline of the lowest) and is no thicker than 1.3 hairlines; where the base starts to rise is where a bowl is cut */
function flatBase(s, q) {
  const { B, t, S, M } = s; const prof = [];
  for (let x = R(sx(s, q, 'right', B - 0.3 * S)); x < Math.min(M.w, R(sx(s, q, 'right', B) + 4 * S)); x++) {
    let bot = -1, top = -1; for (let y = R(B + 0.4 * S); y > B - 2.5 * t; y--) if (M.a[y * M.w + x]) { bot = y + 1; break; }
    if (bot < 0) break; top = bot; while (top > 0 && M.a[(top - 1) * M.w + x]) top--; prof.push({ x, top, bot });
  }
  const low = Math.max(...prof.map(p => p.bot)), ok = p => p.bot >= low - 0.08 * t - 0.5 && p.bot - p.top <= 1.3 * t;
  let i = prof.findIndex(ok); if (i < 0) return null; let j = i; while (j + 1 < prof.length && ok(prof[j + 1])) j++;
  return { x0: prof[i].x, x1: prof[j].x + 1, bot: low, prof };
}
/* the white between two neighbouring stems, low down where a thin base joins them: the columns whose white reaches deepest;
   x0..x1 is that stretch, mid its middle */
function valley(s, qr, ql) {
  if (!qr || !ql) return null; const { B, T, S } = s, d = [];
  for (let x = R(sx(s, ql, 'right', B)) + 1; x < sx(s, qr, 'left', B) - 1; x++) { let y = R(T); while (y < B + 0.5 * S && !inkM(s, x, y)) y++; d.push({ x, y }); }
  if (!d.length) return null; const deep = Math.max(...d.map(p => p.y)), at = d.filter(p => p.y >= deep - 1);
  const v = { x0: at[0].x, x1: at[at.length - 1].x + 1, mid: (at[0].x + at[at.length - 1].x + 1) / 2, y: deep, open: deep >= B + 0.5 * S };
  // a little above the bottom (half a hairline) the white is wider: there it reaches the feet on both sides
  const rr = rowRuns(s, deep - 0.5 * s.t - 1, sx(s, ql, 'left', B), sx(s, qr, 'right', B)), xm = v.mid;
  let w0 = v.x0, w1 = v.x1; for (let i = 0; i + 1 < rr.length; i++) if (rr[i][1] <= xm && rr[i + 1][0] >= xm) { w0 = rr[i][1]; w1 = rr[i + 1][0]; }
  v.w0 = w0; v.w1 = w1; return v;
}
/* the cut through the white between two teeth of a run: on each row, at the middle of the white that separates the left tooth's
   ink (followed down its foot) from the next ink on its right, when that white is narrow (the notch); in the wide white, just
   past the left tooth's edge; below where the notch closes, straight down */
function notchLine(s, qr, ql) {
  const { S, B } = s, y0 = R(Math.min(ql.inkTop, qr.inkTop) - 0.5 * S), y1 = R(B + 0.3 * S), xs = []; let last = null;
  const fp = ql.footPath || [], p0 = fp.length ? fp[0].y : Infinity;
  for (let y = y0; y < y1; y++) {
    let r = null; if (y < p0) r = sx(s, ql, 'right', y); else if (y - p0 < fp.length) r = fp[y - p0].r;
    if (r != null) { const nx = rowRuns(s, y, r, sx(s, qr, 'right', y)).find(([a]) => a > r);
      last = nx && nx[0] - r < 0.8 * S ? (r + nx[0]) / 2 : r + 0.03 * S; }
    xs.push(last);
  }
  return y => xs[clamp(R(y) - y0, 0, xs.length - 1)];
}

/* ---------------------------------------------------------------- 5b: the pieces, cut where the white separates them */
function cutParts(s) {
  const { S, t, B, T, D } = s, st = s.stems, P = {}, why = {};
  if (!st.length) { s.P = P; s.why = why; s.ySplit = B - 0.5 * (B - T); return s; }    // nothing straight to cut
  const L = (q, y) => sx(s, q, 'left', y), Rr = (q, y) => sx(s, q, 'right', y);
  const rightOf = q => st[st.indexOf(q) - 1], leftOf = q => st[st.indexOf(q) + 1];
  const mid = (y, qa, qb) => (Rr(qb, y) + L(qa, y)) / 2;             // the white's middle between qb (left) and qa (right)
  const cen = (q, y) => (L(q, y) + Rr(q, y)) / 2;
  // a cut stops in the white before the next upright; an upright found twice on the same column (a tooth whose foot goes both
  // right and down) is not a neighbour, and leaves no white to cut in
  const capL = (q, y, x) => { const n = leftOf(q); return n && Rr(n, y) < L(q, y) ? Math.max(x, mid(y, q, n)) : x; },
    capR = (q, y, x) => { const n = rightOf(q); return n && L(n, y) > Rr(q, y) ? Math.min(x, mid(y, n, q)) : x; };
  const keep = (p, q, y) => joinedTo(p, cen(q, y), y);
  // the half line: the rows where every upright is still straight; upper and lower halves of different uprights meet here
  const ys = s.ySplit = Math.min(...st.filter(q => q.foot !== 'down').map(q => q.bot)) - 0.35 * S;
  const top = q => q.inkTop - 0.37 * S;
  // the arch: Γ on the left and ㄱ on the right sharing one flat stroke, and the white window under it
  const gq = s.gamma, kq = s.kor;
  if (gq && kq && rightOf(gq) === kq) {
    const bar = s.bars.find(b => b.ya < T + 1.5 * t && b.x0 < L(kq, b.yb) + 0.2 * S && b.x1 > Rr(gq, b.yb) - 0.2 * S);
    const yb = bar ? bar.yb : T + t, yw = yb + 0.5 * t;
    const rr = rowRuns(s, yw, Rr(gq, yw) - 0.5 * S, L(kq, yw) + 0.5 * S);
    if (rr.length >= 2) s.arch = { w0: rr[0][1], w1: rr[1][0], yb, bar };
  }
  const A = s.arch;
  if (A) {
    // ع's top (Γ): the upright with the flat stroke going right, cut before the other upright's corner, and down the white's middle
    P.gammaTop = keep(region(s, top(gq), ys + 0.03 * S, y => capL(gq, y, L(gq, y) - 0.4 * S), y => y < A.yb + 0.3 * t ? A.w1 - t : mid(y, kq, gq), 'Γ'), gq, ys - 0.5 * S);
    why.gammaTop = 'قائم الزاوية Γ ورأسه وشرطته إلى اليمين، مقصوص قبل ركن القائم الآخر، ثم في منتصف البياض بينهما إلى نصف الارتفاع';
    // ح's top (ㄱ): the other upright's top and the whole flat stroke going left from it
    P.korTop = keep(region(s, top(kq), kq.inkTop + 0.83 * S, y => A.w0 + 0.5 * t, y => capR(kq, y, Rr(kq, y) + 0.3 * S), 'ㄱ'), kq, kq.inkTop + 0.6 * S);
    why.korTop = 'رأس القائم ㄱ والشرطة كلها إلى اليسار، من بداية البياض تحت الشرطة';
    // the arch whole: both uprights' upper halves and the stroke that joins them (a box head)
    P.arch = keep(region(s, top(gq), ys, y => capL(gq, y, L(gq, y) - 0.4 * S), y => capR(kq, y, Rr(kq, y) + 0.3 * S), 'قوس'), gq, ys - 0.5 * S);
    why.arch = 'القوس كله: نصفا القائمين الأعليان والشرطة بينهما';
    s.archMid = (A.w0 + A.w1) / 2; s.barRow = A.bar ? (A.bar.ya + A.bar.yb) / 2 : T + 0.5 * t;
  }
  // a right foot (round on the left, its base running right on the line), from the half line down, cut in the valley's middle
  const fq = s.rightFoot;
  if (fq) { const v = valley(s, rightOf(fq), fq);
    P.footLow = keep(region(s, ys - 0.04 * S, B + 0.13 * S, y => capL(fq, y, L(fq, ys) - 0.3 * S), y => v ? v.mid : Rr(fq, B) + 1.5 * S, 'قدم'), fq, ys + 1);
    why.footLow = 'نصف القائم الأسفل وقدمه المستديرة وخط القاعدة إلى اليمين، مقصوص في منتصف الوادي قبل الحرف التالي'; }
  // the tail: the upright going down under the line, its corner (cut where the arch's white begins) and the whole tail
  const tq = s.tailStem;
  if (tq) { P.tail = keep(region(s, top(tq), D + 0.2 * S,
      y => y <= B + 0.03 * S ? capL(tq, y, L(tq, y) - 0.1 * S) : 0,
      y => y <= B + 0.03 * S ? (tq === gq && A ? A.w0 + 0.25 * t : capR(tq, y, Rr(tq, y) + 0.3 * S)) : Rr(tq, y) + 0.5 * S, 'ذيل'), tq, ys);
    why.tail = 'القائم النازل وركنه وذيله كله، مقصوص حيث يبدأ البياض تحت الشرطة';
    // a bowl, not a tail: under the line it comes back up on the left (a س's or ن's bowl), so it is not a ر as it is
    if (P.tail && !P.tail.empty) { const y = R(B + 0.15 * S), xl = edge(P.tail, R(B - 0.3 * (B - T)), 'left');
      const r = y - P.tail.y0; if (xl != null && r >= 0 && r < P.tail.m.h) s.tailBowl = runsOf(P.tail.m.a, r * P.tail.m.w, P.tail.m.w).some(q => q[1] + P.tail.x0 < xl - 1.2 * S);
      // nor is an upright whose foot under the line turns right: the left arm of a bowl (ر's tail turns left)
      // (read on the logo's ink, the part itself being cut just past the upright)
      let xb = -Infinity; for (let y2 = R(B + 0.5 * (D - B)); y2 < D + 0.2 * S; y2++) { const e = edge(P.tail, y2, 'right'); if (e == null) continue;
        const run = rowRuns(s, y2, e - 1, s.M.w).find(q => q[0] <= e); if (run) xb = Math.max(xb, run[1]); }
      s.tailLeft = xb > Rr(tq, B) + 0.8 * S; } }
  // the teeth run: each tooth is cut from the next through the white of the notch, so the thin rise stays with the tooth it comes from
  const ts = s.teeth;
  if (ts.length >= 2) {
    const n = ts.length, tn = ts[n - 1], t1 = ts[0], N = notchLine(s, ts[n - 2], tn);
    s.notch = N; const vL = valley(s, tn, leftOf(tn));
    const lastL = y => y < tn.bot - 0.07 * S ? L(tn, y) - 0.14 * S : (vL ? vL.w0 : capL(tn, y, L(tn, y) - S));
    P.lastTooth = keep(region(s, top(tn), B + 0.1 * S, lastL, N, 'سن'), tn, ys);
    why.lastTooth = 'آخر سن بقدمها وقاعدتها إلى اليسار حتى قدم الحرف التالي، مقصوصة من السن قبلها في منتصف بياض الشق';
    const runR = y => capR(t1, y, Rr(t1, y) + 2 * S);
    P.run = keep(region(s, top(t1), B + 0.1 * S, N, runR, 'أسنان'), t1, ys);
    why.run = 'الأسنان قبل الأخيرة مع قدم كل منها، مقصوصة من الأخيرة في منتصف بياض الشق';
    P.firstTop = keep(region(s, top(t1), t1.bot + 0.01 * S, y => L(t1, y) - 0.08 * S, runR, 'سن'), t1, ys);
    why.firstTop = 'أول سن فوق نهاية جزئها المستقيم (لتُمدّ إلى أعلى)';
    P.runRest = minus(P.run, P.firstTop);
    // every tooth with its own foot as a unit (for runs of other lengths): between the notch on its left and the one on its right
    const Ns = []; for (let i = 0; i + 1 < n; i++) Ns.push(i === n - 2 ? N : notchLine(s, ts[i], ts[i + 1]));
    P.units = []; for (let i = 0; i + 1 < n; i++) P.units.push(keep(region(s, top(ts[i]), B + 0.1 * S, Ns[i], i === 0 ? runR : Ns[i - 1], 'سن'), ts[i], ys));
    P.units.push(P.lastTooth);
    why.runRest = 'بقية الأسنان: الأسنان قبل الأخيرة من دون أول سن فوق قدمها';
    P.lastUp = keep(region(s, top(tn), ys, y => L(tn, y) - 0.14 * S, y => Rr(tn, y) + 0.03 * S, 'سن'), tn, ys - 0.5 * S);
    why.lastUp = 'الجزء المستقيم من آخر سن حتى نصف الارتفاع';
  }
  // any upright's straight part, where the logo has no run of teeth: the straightest short upright (not reaching the top line),
  // from its top to just above the join on the line
  { const yJ = joinRows(s)[1], cand = st.filter(q => q.inkTop > T - 0.45 * S && q.foot !== 'down' && yJ - q.inkTop > 0.4 * (B - T))
      .sort((a, b) => (a.topKind === 'flat' ? 0 : 1) - (b.topKind === 'flat' ? 0 : 1) || (b.bot - b.inkTop) - (a.bot - a.inkTop));
    const q = cand[0]; if (q) { const p = keep(region(s, top(q), yJ, y => L(q, y) - 0.03 * S, y => Rr(q, y) + 0.03 * S, 'قائم'), q, (q.inkTop + yJ) / 2); if (!p.empty) P.anyUp = p; } }
  // the free foot: a tooth whose right side is free (nothing joins it from the right), from the half line down, cut where the
  // U under it is deepest (its bottom is still flat there)
  const ff = s.freeTooth;
  if (ff) { const v = valley(s, ff, leftOf(ff));
    P.freeFoot = keep(region(s, ys - 0.02 * S, B + 0.1 * S, y => v ? v.mid : L(ff, y) - S, y => capR(ff, y, Rr(ff, y) + 2 * S), 'قدم حرة'), ff, ys + 1);
    why.freeFoot = 'قدم السن الحرة من نصف الارتفاع إلى السطر، مقصوصة حيث البياض فوقها أعمق ما يكون'; }
  // the bowl: an upright whose foot runs right as a long flat base, cut where the base is still flat
  const bq = s.bowlStem;
  if (bq) { const f = bq.flat;
    P.bowl = keep(region(s, top(bq), B + 0.1 * S, y => capL(bq, y, L(bq, B) - 0.3 * S), y => f.x1, 'حوض'), bq, ys);
    why.bowl = 'القائم وقدمه وقاعدته المسطحة، مقصوصة قبل أن تبدأ القاعدة بالصعود';
    s.baseCol = baseColumn(s, R((f.x0 + f.x1) / 2)); }
  else if (s.base) s.baseCol = baseColumn(s, R((s.base.x0 + s.base.x1) / 2));
  // no flat base found: the join on the line between two uprights of one piece, the most common thickness among them
  if (!(s.baseCol && s.baseCol.length) && s.joinXs) { const cols = s.joinXs.map(x => baseColumn(s, R(x))).filter(c => c.length >= 0.5 * t);
    if (cols.length) { cols.sort((a, b) => a.length - b.length); s.baseCol = cols[cols.length >> 1]; } }
  // the dot, and the free ends of a flat stroke
  if (s.dots.length) { const d = s.dots[0]; P.dot = region(s, d.y0 - 2, d.y1 + 2, () => d.x0 - 2, () => d.x1 + 2, 'نقطة'); why.dot = 'نقطة الشعار كما هي'; }
  const eb = s.endBar;
  if (eb) { const y0 = eb.ya - 0.5 * t, y1 = eb.yb + 0.5 * t;
    P.endR = region(s, y0, y1, () => eb.x1 - 0.45 * S, () => eb.x1 + 0.1 * S, 'طرف'); P.endL = region(s, y0, y1, () => eb.x0 - 0.1 * S, () => eb.x0 + 0.45 * S, 'طرف');
    why.endR = why.endL = 'طرف الشرطة الحر كما هو في الشعار'; }
  s.P = P; s.why = why;
  return s;
}
/* the base stroke's own cross-section (one column), to draw a joining stroke on the line */
/* the base stroke's rows at column x: the one run of ink that lies on the line, as thick as it is (a heavy logo's join is as thick
   as its stems), and nothing else in that column */
function baseColumn(s, x) { const { M, B, t, S } = s, ink = y => y >= 0 && y < M.h && M.a[y * M.w + x];
  let yb = -1; for (let y = R(B + 0.3 * S); y >= R(B - 0.5 * t); y--) if (ink(y)) { yb = y; break; } if (yb < 0) return [];
  const col = []; for (let y = yb; y > R(B - 1.5 * S) && ink(y); y--) col.unshift(y); return col; }
/* a piece with another piece's ink taken out */
function minus(p, q) { const m = bcopy(p.m); for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] && inkAt(q, p.x0 + x, p.y0 + y)) m.a[y * m.w + x] = 0; return piece(m, p.x0, p.y0, p.src); }

/* ---------------------------------------------------------------- 5c: the Latin line's pieces (when the logo has one) */
/* a straight stem standing alone (i, l) and a letter with a loop and a descender (g), moved onto the Arabic line so the Latin
   baseline sits on B */
function latinParts(s) {
  const b = s.latin; if (!b) return s;
  const M = s.M, m = bm(M.w, b[1] - b[0]); m.a.set(M.a.subarray(b[0] * M.w, b[1] * M.w)); const L = label(m), S = s.S;
  const comps = []; for (let i = 1; i <= L.n; i++) { if (L.sz[i] < 0.15 * S * S) continue; const [xa, xb, ya, yb] = L.bx[i]; comps.push({ i, xa, xb, ya: ya + b[0], yb: yb + b[0], sz: L.sz[i] }); }
  if (!comps.length) return s;
  const base = mode(comps.map(c => c.yb), 1), xtop = mode(comps.filter(c => Math.abs(c.yb - base) < 0.1 * S).map(c => c.ya), 1), xh = base - xtop;
  s.lat = { base, xtop, xh, dy: s.B - base };
  const own = c => { const o = bm(c.xb - c.xa, c.yb - c.ya); for (let y = c.ya; y < c.yb; y++) for (let x = c.xa; x < c.xb; x++) o.a[(y - c.ya) * o.w + x - c.xa] = L.lab[(y - b[0]) * M.w + x] === c.i ? 1 : 0; return piece(o, c.xa, c.ya + s.lat.dy, 'لاتيني'); };
  // a straight stem: every row one run of about the same width, about the Arabic stem's width, as tall as the x-height
  const straight = c => { const o = own(c), w = []; for (let y = R(0.1 * o.m.h); y < R(0.9 * o.m.h); y++) { const r = runsOf(o.m.a, y * o.m.w, o.m.w); if (r.length !== 1) return false; w.push(r[0][1] - r[0][0]); }
    const md = median(w); return w.every(v => Math.abs(v - md) < 0.15 * md) && Math.abs(md - S) < 0.3 * S && Math.abs(o.m.h - xh) < 0.15 * xh; };
  const st = comps.filter(straight); if (st.length) s.P.latStem = own(st[0]);
  // a loop with a descender: goes below the baseline by a third of the x-height and holds a white hole
  const hole = c => { const o = own(c), inv = bm(o.m.w, o.m.h); for (let j = 0; j < inv.a.length; j++) inv.a[j] = o.m.a[j] ? 0 : 1; const H = label(inv);
    for (let j = 1; j <= H.n; j++) { const [xa, xb, ya, yb] = H.bx[j]; if (xa > 0 && ya > 0 && xb < o.m.w && yb < o.m.h && H.sz[j] > 0.2 * S * S) return true; } return false; };
  const g = comps.filter(c => c.yb > base + 0.3 * xh && hole(c)).sort((p, q) => q.sz - p.sz)[0]; if (g) s.P.latLoop = own(g);
  if (s.P.latStem) s.why.latStem = 'قائم لاتيني مستقيم وحده (مثل i)، منقول إلى سطر العربي';
  if (s.P.latLoop) s.why.latLoop = 'حرف لاتيني بعروة ونازل (مثل g)، منقول إلى سطر العربي';
  return s;
}

/* ---------------------------------------------------------------- 8: what may be done to a piece (never scaled, bent or turned) */
const rowHas = (m, y) => { for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x]) return true; return false; };
/* a stem made taller: what lies above yCut moves up to start at newTop, along the slant; the gap is the stem's own cross-section at
   yCut repeated along the slant (thickness and slant unchanged) */
function lengthenUp(s, p, yCut, newTop) {
  const m = p.m, w = m.w, h = m.h, rc = clamp(R(yCut) - p.y0, 0, h - 1); let tr = 0; while (tr < h && !rowHas(m, tr)) tr++;
  const dy = R(p.y0 + tr - newTop); if (dy <= 0) return p;
  // the part above moves along the slant (right on a slant leaning right, left on one leaning left)
  const sh = R(dy * s.SL), lo = Math.max(0, -sh), W = w + Math.abs(sh), out = bm(W, h + dy);
  for (let y = rc; y < h; y++) out.a.set(m.a.subarray(y * w, y * w + w), (dy + y) * W + lo);
  for (let y = 0; y < rc; y++) out.a.set(m.a.subarray(y * w, y * w + w), y * W + lo + sh);
  for (let k = 0; k < dy; k++) { const o = (rc + k) * W + lo + R((dy - k) * s.SL); for (let x = 0; x < w; x++) if (m.a[rc * w + x]) out.a[o + x] = 1; }
  return { m: out, x0: p.x0 - lo, y0: p.y0 - dy, src: p.src };
}
/* a stem made longer downward: what lies below yCut moves down dy and left along the slant; the gap is the stem's own
   cross-section at yCut sliding along the slant */
function lengthenDown(s, p, yCut, dy) {
  const m = p.m, w = m.w, h = m.h, rc = clamp(R(yCut) - p.y0, 0, h - 1); dy = R(dy); if (dy <= 0) return p;
  const sh = R(dy * s.SL), up = Math.max(0, sh), W = w + Math.abs(sh), out = bm(W, h + dy);
  for (let y = 0; y < rc; y++) out.a.set(m.a.subarray(y * w, y * w + w), y * W + up);
  for (let y = rc; y < h; y++) out.a.set(m.a.subarray(y * w, y * w + w), (y + dy) * W + up - sh);
  for (let k = 0; k < dy; k++) { const o = (rc + k) * W + up - R(k * s.SL); for (let x = 0; x < w; x++) if (m.a[rc * w + x]) out.a[o + x] = 1; }
  return { m: out, x0: p.x0 - up, y0: p.y0, src: p.src };
}
/* a flat stroke made longer: what lies right (or left) of xCut moves out by dx; the gap is the stroke's own column at xCut */
function stretch(p, xCut, dx, side) {
  const m = p.m, w = m.w, h = m.h, c = clamp(R(xCut) - p.x0, 0, w - 1), d = Math.max(0, R(dx)); if (!d) return p;
  const W = w + d, out = bm(W, h);
  for (let y = 0; y < h; y++) { const o = y * W, q = y * w;
    for (let x = 0; x < c; x++) out.a[o + x] = m.a[q + x];
    for (let x = c; x < w; x++) out.a[o + x + d] = m.a[q + x];
    for (let j = 0; j < d; j++) out.a[o + c + j] = m.a[q + c]; }
  return { m: out, x0: side === 'left' ? p.x0 - d : p.x0, y0: p.y0, src: p.src };
}
/* the logo's own end of a flat stroke put on a stroke of p: its last `keep` px within rows yTop..yBot are dropped and the end
   placed there, its outer edge where the stroke ended */
function endBar(s, p, side, yTop, yBot, keep) {
  const e = side === 'right' ? s.P.endR : s.P.endL; if (!e) return p;
  const q = { m: bcopy(p.m), x0: p.x0, y0: p.y0, src: p.src }, w = q.m.w, r0 = Math.max(0, R(yTop) - q.y0 - 1), r1 = Math.min(q.m.h, R(yBot) - q.y0 + 1);
  let cmin = Infinity, cmax = -1; for (let y = r0; y < r1; y++) for (let x = 0; x < w; x++) if (q.m.a[y * w + x]) { if (x < cmin) cmin = x; if (x > cmax) cmax = x; }
  if (cmax < 0) return p;
  const eb = box(e); let ex;
  if (side === 'right') { const xe = q.x0 + cmax + 1, c0 = Math.max(0, R(xe - keep) - q.x0); for (let y = r0; y < r1; y++) for (let x = c0; x < w; x++) q.m.a[y * w + x] = 0; ex = xe - eb[1]; }
  else { const xe = q.x0 + cmin, c1 = Math.min(w, R(xe + keep) - q.x0); for (let y = r0; y < r1; y++) for (let x = 0; x < c1; x++) q.m.a[y * w + x] = 0; ex = xe - eb[0]; }
  const ey = (yTop + yBot) / 2 - (eb[2] + eb[3]) / 2;
  return union([q, place(e, ex, ey)], p.src);
}
/* a tail ended at xEnd: what lies left of it under the line is dropped and the end closed with a round of the stroke's own width */
function cutTail(s, p, xEnd, below, xCol = -Infinity) {
  const xc = Math.max(xEnd, xCol); let q = { m: bcopy(p.m), x0: p.x0, y0: p.y0, src: p.src };
  for (let y = 0; y < q.m.h; y++) if (q.y0 + y > below) for (let x = 0; x < q.m.w; x++) if (q.x0 + x < xc) q.m.a[y * q.m.w + x] = 0;
  // the part ends before the reach (a bowl cut at its lowest point, where it starts back up): its own cross-section there carried
  // on flat to the reach, the part lengthened along its own direction
  if (xc > xEnd + 1) { const c0 = R(xc) - q.x0, ys = []; if (c0 >= 0 && c0 < q.m.w) for (let y = 0; y < q.m.h; y++) if (q.y0 + y > below && q.m.a[y * q.m.w + c0]) ys.push(y);
    if (ys.length) { const add = Math.max(0, q.x0 - R(xEnd)), W = q.m.w + add, m2 = bm(W, q.m.h);
      for (let y = 0; y < q.m.h; y++) m2.a.set(q.m.a.subarray(y * q.m.w, (y + 1) * q.m.w), y * W + add);
      q = { m: m2, x0: q.x0 - add, y0: q.y0, src: q.src }; const c1 = R(xc) - q.x0;
      for (let x = Math.max(0, R(xEnd) - q.x0); x < c1; x++) for (const y of ys) m2.a[y * W + x] = 1; } }
  const { w, h, a } = q.m;
  const c = R(xEnd) - q.x0; if (c < 0 || c >= w) return q; let lo = -1, hi = -1;
  for (let y = 0; y < h; y++) if (q.y0 + y > below && a[y * w + c]) { if (lo < 0) lo = y; hi = y; }
  if (lo < 0) return piece(q.m, q.x0, q.y0, q.src); const r = (hi - lo + 1) / 2, cy = (hi + lo) / 2;
  for (let y = 0; y < h; y++) for (let x = Math.max(0, R(c - r - 1)); x <= c; x++) if ((y - cy) ** 2 + (x - c) ** 2 <= r * r) a[y * w + x] = 1;
  return piece(q.m, q.x0, q.y0, q.src);
}
/* the logo's thin base stroke (its own cross-section) drawn from x0 to x1 on the line, dy below it if lowered */
function bar(s, x0, x1, dy = 0) {
  const col = s.baseCol || [], wd = Math.max(1, R(x1 - x0)); if (!col.length) return null;
  const y0 = col[0], m = bm(wd, col[col.length - 1] - y0 + 1); for (const y of col) for (let x = 0; x < wd; x++) m.a[(y - y0) * wd + x] = 1;
  return { m, x0: R(x0), y0: y0 + R(dy), src: 'شرطة' };
}
/* the rows where two joined letters' bodies are measured apart: above the join on the line, however thick the logo makes it */
const joinRows = s => [s.T - 0.1 * s.S, Math.min(s.B - 0.35 * s.S, s.B - ((s.baseCol && s.baseCol.length) || 0) - 0.15 * s.S)];
/* the smallest gap, row by row, between the right piece's left edge and the left piece's right edge */
function gapBetween(pr, pl, y0, y1) { let best = null;
  for (let y = R(y0); y < R(y1); y++) { const a = edge(pr, y, 'left'), b = edge(pl, y, 'right'); if (a == null || b == null) continue; if (best == null || a - b < best) best = a - b; }
  return best; }
/* move pl sideways so its body stands g px left of the pieces in prs (rows y0..y1) */
function toLeftOf(prs, pl, g, y0, y1) { let best = null; for (const pr of prs) { const d = gapBetween(pr, pl, y0, y1); if (d != null) best = best == null ? d : Math.min(best, d); }
  // no rows in common (a letter all under the line, say): by their boxes
  return best == null ? place(pl, box(union(prs))[0] - g - box(pl)[1]) : place(pl, best - g); }
const alignStem = (a, b, y, side) => edge(a, y, side) - edge(b, y, side);
/* only the rows y0..y1 of a piece */
function rows(p, y0, y1) { const m = bcopy(p.m); for (let y = 0; y < m.h; y++) if (p.y0 + y < y0 || p.y0 + y >= y1) m.a.fill(0, y * m.w, (y + 1) * m.w); return piece(m, p.x0, p.y0, p.src); }

/* ---------------------------------------------------------------- 6: the reference font */
// Persian letters read as their Arabic twins (the reference fonts are Arabic subsets)
const FA = { 'ی': 'ي', 'ک': 'ك', 'گ': 'ك', 'پ': 'ب', 'چ': 'ج', 'ژ': 'ز', 'ۀ': 'ه', 'ہ': 'ه', 'ھ': 'ه' };
const toArabic = t => [...t].filter(c => !/[ً-ْٰ]/.test(c)).map(c => FA[c] || c).join('');
const NOLEFT = 'اأإآٱدذرزوؤةء';
const ZWJ = '‍';
/* each letter's joining form: does it join the one before (on its right) and the one after (on its left) */
function forms(word) {
  const ch = [...word], out = [];
  for (let i = 0; i < ch.length; i++) { const c = ch[i]; if (c === ' ') { out.push({ ch: c, space: true, i }); continue; }
    const pv = ch[i - 1], nx = ch[i + 1];
    const jp = !!pv && pv !== ' ' && !NOLEFT.includes(pv) && c !== 'ء', jn = !!nx && nx !== ' ' && !NOLEFT.includes(c) && nx !== 'ء';
    out.push({ ch: c, i, jp, jn, form: jp ? (jn ? 'med' : 'fin') : (jn ? 'ini' : 'iso') }); }
  return out;
}
/* text drawn by the host (drawText gives the glyphs' alpha, the baseline row and the text's right end) put in the image's frame:
   baseline on B, right end at xr, sheared by the logo's slant; sc is the scale (s.k: working pixels, 1: the logo's own) */
function refPiece(s, text, family, px, xr, drawText, sc = s.k) {
  const d = drawText(text, family, px), B = s.B * sc / s.k, SL = s.SL;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let y = 0; y < d.h; y++) { const sh = R((d.base - y) * SL); for (let x = 0; x < d.w; x++) if (d.a[y * d.w + x] >= 128) { const X = R(xr - d.right + x) + sh, Y = R(B - d.base + y);
    if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; } }
  if (x1 < x0) return { m: bm(1, 1), x0: 0, y0: 0, src: 'مرجع', empty: true };
  const m = bm(x1 - x0 + 1, y1 - y0 + 1);
  for (let y = 0; y < d.h; y++) { const sh = R((d.base - y) * SL); for (let x = 0; x < d.w; x++) if (d.a[y * d.w + x] >= 128) m.a[(R(B - d.base + y) - y0) * m.w + R(xr - d.right + x) + sh - x0] = 1; }
  return { m, x0, y0, src: 'مرجع' };
}
/* distance to the nearest edge pixel, two passes (3-4 chamfer, in pixels) */
function chamferDT(e, w, h) {
  const INF = 1e9, d = new Float32Array(w * h); for (let i = 0; i < w * h; i++) d[i] = e[i] ? 0 : INF;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 3); if (y > 0) { v = Math.min(v, d[i - w] + 3); if (x > 0) v = Math.min(v, d[i - w - 1] + 4); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 4); } d[i] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + 3); if (y < h - 1) { v = Math.min(v, d[i + w] + 3); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 4); if (x > 0) v = Math.min(v, d[i + w - 1] + 4); } d[i] = v; }
  for (let i = 0; i < w * h; i++) d[i] /= 3; return d;
}
const edgesOf = (a, w, h) => { const e = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!a[i]) continue;
  if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !a[i - 1] || !a[i + 1] || !a[i - w] || !a[i + w]) e[i] = 1; } return e; };
/* the reference fonts ranked against the logo's own word: each written at the size that fits best (baseline on B, right ends
   together, the logo's slant), scored by how far their outlines are from the logo's (chamfer, in the logo's pixels) */
function rankFonts(s, logoWord, fonts, drawText) {
  const k = s.k, H1 = (s.B - s.T) / k, txt = toArabic(logoWord);
  // the frame: the logo's Arabic word with half a tooth height around it, in the logo's own pixels
  let lx0 = Infinity, lx1 = -1; const ry0 = Math.floor(s.main[0] / k), ry1 = Math.ceil(s.main[1] / k);
  for (let y = ry0; y < ry1; y++) for (let x = 0; x < s.w0; x++) if (s.ink1.a[y * s.w0 + x]) { if (x < lx0) lx0 = x; if (x > lx1) lx1 = x; }
  const fx0 = Math.max(0, R(lx0 - H1)), fx1 = Math.min(s.w0, R(lx1 + H1)), fy0 = Math.max(0, R(ry0 - 0.6 * H1)), fy1 = Math.min(s.h0, R(ry1 + 0.6 * H1)), w = fx1 - fx0, fh = fy1 - fy0;
  const logo = new Uint8Array(w * fh); for (let y = ry0; y < ry1; y++) for (let x = fx0; x < fx1; x++) if (s.ink1.a[y * s.w0 + x]) logo[(y - fy0) * w + x - fx0] = 1;
  const le = edgesOf(logo, w, fh), ldt = chamferDT(le, w, fh); let nle = 0; for (let i = 0; i < le.length; i++) nle += le[i];
  const score = (p0, dx0) => { const p = place(p0, lx1 + 1 - (p0.x0 + p0.m.w) + dx0), a = new Uint8Array(w * fh); let nIn = 0, nAll = 0;
    for (let y = 0; y < p.m.h; y++) { const Y = p.y0 + y - fy0; for (let x = 0; x < p.m.w; x++) { if (!p.m.a[y * p.m.w + x]) continue; nAll++; const X = p.x0 + x - fx0; if (Y >= 0 && Y < fh && X >= 0 && X < w) { a[Y * w + X] = 1; nIn++; } } }
    const out = 1 - nIn / Math.max(1, nAll);
    const fe = edgesOf(a, w, fh), fdt = chamferDT(fe, w, fh); let s1 = 0, n1 = 0, s2 = 0, both = 0, any = 0;
    for (let i = 0; i < a.length; i++) { if (fe[i]) { s1 += ldt[i]; n1++; } if (le[i]) s2 += fdt[i]; if (a[i] && logo[i]) both++; if (a[i] || logo[i]) any++; }
    return { chamfer: (s1 / Math.max(1, n1) + s2 / Math.max(1, nle)) / 2 + out * H1, iou: both / Math.max(1, any) }; };
  const out = [];
  for (const f of fonts) { let best = null; const tryIt = (fac, dx0) => { const px = fac * H1 / 0.48, p0 = refPiece(s, txt, f.family, px, 0, drawText, 1); if (p0.empty) return;
      const r = score(p0, dx0); if (!best || r.chamfer < best.chamfer) best = Object.assign({ family: f.family, id: f.id, name: f.name || f.id, px: px * k, fac, dx: dx0 }, r); };
    if (s.noStems) for (let fac = 0.5; fac <= 2.0001; fac += 0.1) tryIt(fac, 0); else for (let fac = 0.8; fac <= 1.3001; fac += 0.05) tryIt(fac, 0);
    if (best && s.noStems) { const f0 = best.fac; tryIt(f0 - 0.05, 0); tryIt(f0 + 0.05, 0); }
    if (best) { const f0 = best.fac; for (const fac of [f0 - 0.025, f0, f0 + 0.025]) for (const dx0 of [-3, 3]) tryIt(fac, dx0); tryIt(f0 - 0.025, 0); tryIt(f0 + 0.025, 0); }
    if (best) out.push(best); }
  out.sort((a, b) => a.chamfer - b.chamfer);
  return out;
}
/* a letter cut as "this prefix minus the one before" keeps specks where the two drawings differ by a pixel along the word: far from
   the letter they stretch its box (and so its place); pieces smaller than a fraction of a dot are dropped */
function specksOff(p, min) {
  if (p.empty) return p; const L = label(p.m); let drop = 0; for (let i = 1; i <= L.n; i++) if (L.sz[i] < min) drop++; if (!drop || drop === L.n) return p;
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1; for (let i = 1; i <= L.n; i++) if (L.sz[i] >= min) { const [a, b, c, d] = L.bx[i]; x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, c); y1 = Math.max(y1, d); }
  const m = bm(x1 - x0, y1 - y0); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const l = L.lab[y * p.m.w + x]; if (l && L.sz[l] >= min) m.a[(y - y0) * m.w + x - x0] = 1; }
  return { m, x0: p.x0 + x0, y0: p.y0 + y0, src: p.src };
}
/* the new word written in the chosen font at the logo's size and slant, split into its letters: each prefix of the word is drawn
   (a zero-width joiner keeps the last letter's joining form) and the letter is what the prefix adds */
function writeRef(s, word, font, drawText, xr = 0) {
  const txt = toArabic(word), F = forms(txt), ch = [...txt];
  const full = refPiece(s, txt, font.family, font.px, xr, drawText);
  const letters = []; let prev = null;
  for (let i = 0; i < ch.length; i++) { if (ch[i] === ' ') continue;
    const pre = ch.slice(0, i + 1).join('') + (F[i].jn ? ZWJ : ''), cur = refPiece(s, pre, font.family, font.px, xr, drawText);
    const m = prev ? minus(cur, prev) : cur; letters.push(Object.assign({}, F[i], { p: specksOff(m, 0.02 * s.S * s.S) })); prev = cur; }
  return { full, letters, font, F };
}
/* what the reference says: how long ع's arms and ح's head are beyond their uprights, how long a final س's bowl is, the gap
   between words, where dots sit; measured the same way the logo's own parts are */
function refMeasures(s, ref) {
  const { S, t, T, B } = s, out = { dots: {} }, H = B - T;
  const mainOf = p => { const L = label(p.m); let bi = 0; for (let i = 1; i <= L.n; i++) if (!bi || L.sz[i] > L.sz[bi]) bi = i;
    const m = bm(p.m.w, p.m.h), dots = []; for (let j = 0; j < m.a.length; j++) m.a[j] = L.lab[j] === bi ? 1 : 0;
    // dots: round pieces apart from the body (slivers the prefix drawing leaves behind are thin and dropped), the largest first
    for (let i = 1; i <= L.n; i++) { if (i === bi || L.sz[i] < 0.02 * S * S) continue; const [xa, xb, ya, yb] = L.bx[i], bw = xb - xa, bh = yb - ya;
      if (bw / bh < 0.5 || bw / bh > 2 || L.sz[i] / (bw * bh) < 0.45) continue; dots.push({ cx: p.x0 + (xa + xb) / 2, cy: p.y0 + (ya + yb) / 2, sz: L.sz[i] }); }
    dots.sort((a, b) => b.sz - a.sz);
    return { p: piece(m, p.x0, p.y0, p.src), dots }; };
  const runsAt = (p, y) => { const r = R(y) - p.y0; if (r < 0 || r >= p.m.h) return []; return runsOf(p.m.a, r * p.m.w, p.m.w).map(([a, b]) => [a + p.x0, b + p.x0]); };
  const topStroke = (p, side) => { const b = box(p), y0 = b[2], y1 = b[2] + 0.3 * (B - b[2]); let best = null, by = 0;
    for (let y = R(y0); y < y1; y++) { const e = edge(p, y, side); if (e == null) continue; if (best == null || (side === 'right' ? e > best : e < best)) { best = e; by = y; } }
    // the stroke's middle row: the middle of the ink at the end column's neighbourhood
    return { x: best, y: by }; };
  for (const L of ref.letters) { const r0 = mainOf(L.p), p = r0.p, want = DOTS[L.ch] ? DOTS[L.ch][0] : 0, dots = r0.dots.length >= want ? r0.dots.slice(0, want) : []; L.main = p; L.dotsAt = dots;
    // ع's arm and ح's head: from the end of the top stroke to the upright, the upright taken as the straight line on the logo's
    // slant that best follows the letter's side between the top stroke and the foot (a font's side is curved, the logo's is not)
    const beyond = (side) => { const e = topStroke(p, side); if (e.x == null) return null; const cx = side === 'right' ? e.x - 0.25 * S : e.x + 0.25 * S;
      const col = []; for (let y = R(box(p)[2]); y < box(p)[2] + 0.45 * (B - box(p)[2]); y++) if (inkAt(p, cx, y)) col.push(y); if (!col.length) return null;
      const ym = (col[0] + col[col.length - 1]) / 2, th = col.length, v = [];
      for (let y = R(ym + 1.5 * th); y < B - 0.25 * H; y++) { const rr = runsAt(p, y); if (!rr.length) continue; const x = side === 'right' ? rr[0][1] : rr[rr.length - 1][0]; v.push(x - (B - y) * s.SL); }
      if (!v.length) return null; const xB = v.reduce((a, b) => a + b, 0) / v.length, at = xB + (B - ym) * s.SL; return side === 'right' ? e.x - at : at - e.x; };
    if ('عغ'.includes(L.ch) && (L.form === 'ini' || L.form === 'med')) { const v = beyond('right'); if (v != null) out.arm = v; }
    if ('حجخ'.includes(L.ch) && (L.form === 'ini' || L.form === 'med')) { const v = beyond('left'); if (v != null) out.hat = v; }
    if ('سش'.includes(L.ch) && (L.form === 'iso' || L.form === 'fin')) { const yq = B - 0.8 * H, rr = runsAt(p, yq);
      if (rr.length) { const xT = rr[0][0] - (B - yq) * s.SL, b = box(p); out.bowl = { len: xT - b[0], depth: b[3] - B }; } }
    if (dots.length) { const yq = B - 0.6 * H, rr = runsAt(p, yq), c = box(p); let r = rr[0];
      for (const q of rr) if (Math.abs((q[0] + q[1]) / 2 - (c[0] + c[1]) / 2) < Math.abs((r[0] + r[1]) / 2 - (c[0] + c[1]) / 2)) r = q;
      if (r) { const cx = (r[0] + r[1]) / 2; out.dots[L.ch + ':' + L.form] = dots.map(d => ({ dx: d.cx - (cx - (d.cy - yq) * s.SL), dy: d.cy - B })); } } }
  // the gap between words: the last letter before each space and the first after it, on the body's rows
  const gaps = []; for (let i = 0; i + 1 < ref.letters.length; i++) { const a = ref.letters[i], b = ref.letters[i + 1]; if (b.i - a.i < 2) continue;
    const g = gapBetween(a.main, b.main, T - 1.3 * S, B - 0.45 * t); if (g != null) gaps.push(g); }
  if (gaps.length) out.WG = median(gaps);
  return out;
}

/* ---------------------------------------------------------------- 7-9: each letter by lines, and the word */
/* which lines a letter is made of, in its form */
function kindOf(L) {
  const c = L.ch, f = L.form, joined = f === 'ini' || f === 'med';
  if ('سش'.includes(c)) return { kind: 'teeth', n: 3, role: 'tooth', bowl: !joined };
  if ('بتثنيئى'.includes(c) && joined) return { kind: 'teeth', n: 1, role: 'tooth' };
  if (c === 'ل' && joined) return { kind: 'teeth', n: 1, role: 'tall' };
  if ('حجخ'.includes(c) && joined) return { kind: 'teeth', n: 1, role: 'hat' };
  if ('عغ'.includes(c) && joined) return { kind: 'ain' };
  if ('رز'.includes(c)) return { kind: 'ra' };
  if ('وؤ'.includes(c)) return { kind: 'waw' };
  if ('اأإآ'.includes(c)) return { kind: 'alef' };
  return { kind: 'other' };
}
// dots: how many, above (+1) or below (-1)
const DOTS = { 'ب': [1, -1], 'ت': [2, 1], 'ث': [3, 1], 'ن': [1, 1], 'ي': [2, -1], 'ج': [1, -1], 'خ': [1, 1], 'ش': [3, 1], 'ز': [1, 1], 'غ': [1, 1], 'ذ': [1, 1], 'ض': [1, 1], 'ظ': [1, 1], 'ف': [1, 1], 'ق': [2, 1], 'ة': [2, 1] };
const NAME = { tooth: 'سن', tall: 'سن ممدودة', hat: 'سن ورأس ㄱ' };

/* any letter by its lines (step 11's reading): each upright from the logo's upright with the same head and the same foot, the line
   from the logo's thin stroke, a bowl from the logo's bowl, a closed counter from the logo's arch closed by its thin stroke.
   Heights go to the logo's own lines; nothing is scaled, bent or turned. Returns the pieces and the reasons in words. */
function buildByLines(s, L, rl, M) {
  const { S, t, T, T2, B, D, A, P } = s, rd = rl.read, ys = s.ySplit, yc = ys - 0.25 * S, Sr = rl.Sref || S, out = [], said = [];
  if (!rd || !(P.units && P.units.length)) return { pieces: [], note: '' };
  const toImg = (x, y) => x + R((B - y) * s.SL);                       // the upright frame back to the image
  // a lower half put under an upper half: their left edges meet across the cut, on the slant
  const under = (up, lo, side = 'left') => { const a = edge(up, ys - 1.5, side), b = edge(lo, ys + 1.5, side); return a == null || b == null ? lo : place(lo, a - 3 * s.SL - b); };
  const unit = P.units[Math.min(1, P.units.length - 1)], stem = P.lastUp || unit;
  // what a counter takes care of: uprights standing inside it
  const inLoop = u => rd.loops.some(l => u.x > l[0] - Sr && u.x < l[1] + Sr && u.yTop > l[2] - 1.5 * Sr && u.yBot < B + 0.3 * Sr && u.yTop > T - 0.3 * S);
  const lack = [];
  for (const u of rd.ups) { if (inLoop(u)) continue;
    if (u.topKind === 'right' && !P.gammaTop) lack.push('رأس «Γ»'); if ((u.topKind === 'left' || u.topKind === 'both') && !P.korTop) lack.push('رأس «ㄱ»'); if (u.botKind === 'down' && !P.tail) lack.push('ذيل نازل'); }
  if (rd.loops.length && !(P.arch && s.arch)) lack.push('قوس لعين مغلقة');
  if (lack.length) return { pieces: [], note: '', lack };
  for (const u of rd.ups) {
    if (inLoop(u)) continue;
    const inkTop = u.yTop - 0.5 * Sr, short = inkTop > T2 + 0.5 * S;
    if (short && u.botKind !== 'down' && !(u.topKind === 'left' || u.topKind === 'right')) continue;    // a bowl's or a head's turn, built with it
    const goal = inkTop < T - 0.45 * S ? A : u.topKind !== 'free' ? T : inkTop < T2 - 0.35 * S ? T : null;
    // the upper half: the head the reference shows
    let upper, how;
    if (u.topKind === 'right' && P.gammaTop) {
      const cur = box(P.gammaTop)[1] - sx(s, s.gamma, 'right', s.barRow), want = Math.max(0.6 * S, u.topR - 0.5 * Sr + 0.5 * Sr - 0.5 * S);
      upper = endBar(s, stretch(P.gammaTop, s.archMid, want - cur, 'right'), 'right', T, T + 1.15 * t, 0.35 * S); how = 'رأسه «Γ» من زاوية الشعار';
    } else if ((u.topKind === 'left' || u.topKind === 'both') && P.korTop) {
      const up = lengthenUp(s, unit, yc, T); let hd = P.korTop; const cur = sx(s, s.kor, 'left', s.barRow) - box(hd)[0], want = Math.max(0.6 * S, u.topL - 0.5 * S);
      hd = endBar(s, stretch(hd, s.archMid, want - cur, 'left'), 'left', T, T + 1.15 * t, 0.35 * S); hd = place(hd, alignStem(up, hd, T + 0.7 * S, 'right'));
      upper = union([rows(up, -1e9, ys), hd], 'قائم'); how = 'رأسه «ㄱ» من رأس الياء';
      if (u.topKind === 'both' && u.topR > 0.6 * S) { const xr = edge(upper, T + 0.5 * t, 'right'); const bb = xr != null ? bar(s, xr - 0.1 * S, xr + u.topR - 0.5 * S, T + 0.5 * t - B) : null; if (bb) upper = union([upper, bb], 'قائم'); how = 'رأسه «T»'; }
    } else { upper = goal != null && goal < box(unit)[2] - 0.05 * S ? lengthenUp(s, unit, yc, goal) : unit; how = goal === A ? 'سن ممدودة إلى أعلى خط' : 'رأسه حر من سن الشعار'; }
    if (u.topKind !== 'free' && goal === A) { upper = lengthenUp(s, upper, yc, A); how += ' مرفوعاً إلى أعلى خط'; }
    upper = rows(upper, -1e9, ys);
    if (short) {   // a small letter (a hamza): only its head, where the reference has it
      let hd = rows(upper, T - 0.3 * S, T + 1.3 * S); hd = place(hd, 0, inkTop - box(hd)[2]); const l0 = edge(hd, box(hd)[2] + 0.5 * S, 'left'), r0 = edge(hd, box(hd)[2] + 0.5 * S, 'right');
      if (l0 != null) hd = place(hd, toImg(u.x, box(hd)[2] + 0.5 * S) - (l0 + r0) / 2); out.push(hd); said.push('رأس صغير فقط، في مكانه من المرجع'); continue; }
    // the lower half: the foot the reference shows
    let lower, how2;
    if (u.botKind === 'down' && P.tail) { lower = rows(P.tail, ys, 1e9); how2 = 'ينزل بذيل الراء'; }
    else if (u.botKind === 'right' && P.footLow) { lower = rows(P.footLow, ys, 1e9); how2 = 'قدمه إلى اليمين من قدم الياء'; }
    else if (u.botKind === 'free') { const sp = rows(stem, -1e9, ys); lower = rows(lengthenDown(s, sp, ys - 0.02 * S, B - ys + 0.02 * S), ys - 0.02 * S, 1e9); how2 = 'ينتهي حرّاً بقطع مستقيم'; }
    else { lower = rows(unit, ys, 1e9); how2 = 'قدماه من سن الشعار'; }
    lower = under(upper, lower);
    let pc = union([upper, lower], 'قائم');
    // put its middle where the reference's upright stands
    const y0 = ys - 0.5 * S, l = edge(pc, y0, 'left'), r = edge(pc, y0, 'right');
    if (l != null && r != null) pc = place(pc, toImg(u.x, y0) - (l + r) / 2);
    out.push(pc); said.push(`قائم: ${how}، ${how2}`);
  }
  // a closed counter: the logo's arch (two half uprights and the bar between) made as wide as the counter, closed on the line
  for (const lp of rd.loops) { if (!P.arch || !s.arch) break;
    const wIn = lp[1] - lp[0], cur = s.arch.w1 - s.arch.w0; let ar = stretch(P.arch, s.archMid, wIn - cur, 'right');
    ar = rows(ar, -1e9, ys); const lo = rows(unit, ys, 1e9), aL = under(ar, lo, 'left'), aR = under(ar, lo, 'right');
    let bx = union([ar, aL, aR], 'عين'); const cIn = (lp[0] + lp[1]) / 2, mid = (edge(bx, ys - 0.5 * S, 'left') + edge(bx, ys - 0.5 * S, 'right')) / 2;
    bx = place(bx, toImg(cIn, ys - 0.5 * S) - mid); out.push(bx); said.push('عين مغلقة: قوس الشعار بعرضها، مغلقة بخط السطر'); }
  // the line: the logo's thin stroke under the whole letter
  if (rd.base && out.length) { const u0 = union(out), xl = Math.min(rd.base[0] - 0.5 * Sr, edge(u0, B - 0.5 * t, 'left') ?? 1e9), xr = Math.max(rd.base[1] + 0.5 * Sr, edge(u0, B - 0.5 * t, 'right') ?? -1e9);
    const bb = bar(s, xl, xr); if (bb) { out.push(bb); said.push('خط السطر الرفيع من الشعار'); } }
  // a bowl under the line: the logo's bowl lowered to the lowest line, its right end where the reference's is
  if (rd.bowl && P.bowl) { const dr = D - B; let bw = place(P.bowl, 0, dr); bw = place(bw, rd.bowl.x1 + 0.5 * Sr - box(bw)[1]); out.push(bw);
    const u0 = union(out.filter(p => p !== bw)), xr = edge(u0, B - 0.5 * t, 'left'); if (xr != null && xr > box(bw)[1]) { const bb = bar(s, box(bw)[1] - 0.05 * S, xr + 0.1 * S, dr); if (bb) out.push(bb); }
    said.push('حوض الشعار منزلاً إلى خط النزول'); }
  return { pieces: out, note: said.join('؛ ') };
}

/* the word built from the logo's pieces, letter by letter from the right; ref (optional) is what the reference font says; opt.waw
   chooses و ('box' from the arch, or 'loop' from the Latin line) */
function compose(s, word, ref, opt = {}) {
  const { S, t, T, B, D, A, P } = s, F = forms(toArabic(word)), M = ref || {}, refOf = L => ref && ref.letters ? ref.letters.find(r => r.i === L.i) : null;
  const LG = s.LG, WG = M.WG != null ? M.WG : 2.2 * S, ys = s.ySplit, yc = ys - 0.25 * S, yb = B - 0.45 * t;
  const placed = [], notes = [], built = [];        // built: per letter { L, pieces, note, fromLogo }
  const gapRows = joined => joined ? joinRows(s) : [T - 1.3 * S, B - 0.45 * t];
  const leftEdgeAt = (ps, y) => { let v = null; for (const p of ps) { const e = edge(p, y, 'left'); if (e != null && (v == null || e < v)) v = e; } return v; };
  const rightEdgeAt = (ps, y) => { let v = null; for (const p of ps) { const e = edge(p, y, 'right'); if (e != null && (v == null || e > v)) v = e; } return v; };
  const moveAll = (ps, dx) => ps.map(p => place(p, dx));
  // put a letter's pieces g px left of the previous letter (as one block)
  const putLeft = (prevPs, ps, g, rowsJ) => { if (!prevPs) return ps; const u = union(ps), [y0, y1] = gapRows(rowsJ); const v = toLeftOf(prevPs, u, g, y0, y1); return moveAll(ps, v.x0 - u.x0); };
  let prev = null, x = 0;
  const N = s.teeth.length, ts = s.teeth, flat = D - B < 0.5 * S;
  // a ح where the logo has no ㄱ part but has a letter with that head: built from that letter, not from a tooth
  const hatOwn = Lx => kindOf(Lx).role === 'hat' && !P.korTop && !!s.hook;
  // ر's tail from the logo where something in it goes under the line: the descending part as it is; or, where that part is a bowl,
  // its right half; or, where no upright goes down into a hanging bowl, the logo's upright over the bowl's right arm, then halved
  // the logo's straight upright to lengthen: the last tooth's straight part, or a tooth of the run
  const upright0 = () => P.lastUp && !P.lastUp.empty ? P.lastUp : P.units && P.units.length ? P.units[Math.min(1, P.units.length - 1)] : P.anyUp || null;
  const raTail = Lx => { const rl = refOf(Lx);
    if (P.tail && !s.tailBowl && !s.tailLeft) return { p: P.tail, how: 'الحرف النازل من الشعار كما هو، بركنه وذيله' };
    if (P.tail && s.tailBowl && rl) return { p: bowlTail(s, rl, M), how: 'الجزء النازل من الشعار حوض يعود صاعداً، فأُخذ نصفه الأيمن: القائم ونزوله، مقطوعاً حيث ينتهي ذيل الراء في المرجع' };
    if ((P.tail && !s.tailLeft) || flat || !rl || !upright0()) return null;
    if (s.underTail === undefined) s.underTail = underTail(s, upright0());
    return s.underTail ? { p: bowlTail(s, rl, M, s.underTail), how: 'لا ذيل في الشعار ينزل من قائمه إلى اليسار، والنازل حوض: قائم الشعار ممدوداً إلى السطر فوق ذراع الحوض الأيمن، ونصف الحوض الأيمن مقطوعاً حيث ينتهي ذيل الراء في المرجع' } : null; };
  let Dt = D;                                                     // the lowest line, deeper where a tail was made under a flat logo
  for (let i = 0; i < F.length; i++) {
    const L = F[i]; if (L.space) continue;
    const newWord = i > 0 && F[i - 1].space, kd = kindOf(L);
    let ps = [], note = '', fromLogo = true, letters = [L], readNow = null;
    let own = s.logoLetters ? ownLetter(s, L) : null;
    // the logo's own ر is the descending part already cut from it: the part as the method cut it
    if (own && own.own && kd.kind === 'ra' && P.tail && inside(P.tail, own.q.p) > 0.9) own = null;
    if (own) { ps = [Object.assign({}, own.p, { src: 'حرف الشعار' })]; note = own.note; built.push({ L, pieces: ps, note, fromLogo: true, ownDots: own.own }); }
    else if (kd.kind === 'teeth' && N >= 2 && !hatOwn(L)) {
      // a run of joined letters made of teeth: the logo's run, cut into units at its notches
      letters = [L]; let j = i; while (F[j].jn && F[j + 1] && kindOf(F[j + 1]).kind === 'teeth' && !hatOwn(F[j + 1])) { j++; letters.push(F[j]); }
      const ups = []; letters.forEach((Lx, li) => { const k2 = kindOf(Lx); for (let u = 0; u < k2.n; u++) ups.push({ li, role: k2.role, bowl: k2.bowl, lastOf: u === k2.n - 1 }); });
      const endsFree = !letters[letters.length - 1].jn, n = ups.length;
      ups.forEach((u, q) => { u.unit = q === n - 1 ? (endsFree ? 'free' : N - 1) : q === 0 ? 0 : (N >= 3 ? 1 + ((q - 1) % (N - 2)) : 0); });
      let lastXl = null, lastUnit = null; const per = letters.map(() => []);
      for (const u of ups) {
        const tq = u.unit === 'free' ? ts[N - 1] : ts[u.unit];
        let off = 0; if (lastXl != null) { const pitch = ts[lastUnit].xlB - ts[lastUnit + 1 < N ? lastUnit + 1 : lastUnit].xlB || (ts[0].xlB - ts[1].xlB); off = (lastXl - pitch) - tq.xlB; }
        lastXl = tq.xlB + off; lastUnit = u.unit === 'free' ? N - 1 : u.unit;
        let parts = [];
        if (u.unit === 'free') {
          // the last tooth free: its straight part and the free tooth's foot under it, lengthened down to the lowest line
          let up = P.lastUp, ft = P.freeFoot, low = up;
          if (ft) low = union([up, place(ft, alignStem(up, ft, R(ys - 0.01 * S), 'left'))], 'سن');
          if (u.bowl && P.bowl) { const dr = D - B; low = lengthenDown(s, low, ys - 0.005 * S, dr); parts.push(place(low, off));
            // the bowl: the logo's bowl lowered as much, its right end before the foot by the reference's bowl length, joined by the base
            const footL = edge(place(low, off), D - 0.09 * S, 'left');
            let bw = place(P.bowl, 0, dr); const want = M.bowl ? footL + 0.5 * S - M.bowl.len : null;
            const gapB = want != null ? Math.max(0.6 * S, footL - (want + box(bw)[1] - box(bw)[0])) : 0.6 * S;   // the logo's bowl is kept whole; a shorter reference bowl never pushes it against the foot
            bw = place(bw, footL - gapB - box(bw)[1]); parts.push(bw);
            const bb = bar(s, box(bw)[1] - 0.04 * S, footL + 0.09 * S, dr); if (bb) parts.push(bb);
          } else parts.push(place(low, off));
        } else {
          const unit = P.units[u.unit];
          if (u.role === 'tall') { // ل: the tooth above its straight bottom lengthened up to the highest line
            const topP = rows(unit, -1e9, tq.bot + 0.01 * S), cut = region(s, 0, s.M.h, y => sx(s, tq, 'left', y) - 0.08 * S, y => 1e9, '');
            const top = joinedTo(piece(andMask(topP, cut).m, topP.x0, topP.y0, 'سن'), (tq.xlB + tq.xrB) / 2 + (B - ys) * s.SL, ys);
            parts.push(place(lengthenUp(s, top, yc, A), off), place(minus(unit, top), off));
          } else if (u.role === 'hat' && P.korTop) { // ح: the tooth raised to the stems' line, the ㄱ head on its right edge
            const up = lengthenUp(s, unit, yc, T); let hd = P.korTop;
            const cur = sx(s, s.kor, 'left', s.barRow) - box(hd)[0], want = M.hat != null ? M.hat : 1.6 * S;
            hd = stretch(hd, s.archMid, want - cur, 'left'); hd = endBar(s, hd, 'left', T, T + 1.15 * t, 0.35 * S);
            hd = place(hd, alignStem(up, hd, T + 0.7 * S, 'right'));
            parts.push(place(hd, off), place(up, off));
          } else parts.push(place(unit, off));
        }
        per[u.li].push(...parts);
      }
      letters.forEach((Lx, li) => (kindOf(Lx).role === 'hat' && !P.korTop) ? built.push({ L: Lx, pieces: per[li], note: 'ناقص: ليس في الشعار رأس «ㄱ»، فبقي سناً بلا رأس', fromLogo: false }) : built.push({ L: Lx, pieces: per[li], note: kindOf(Lx).bowl ? 'أسنان الشعار، والأخيرة بقدم السن الحرة ممدودة إلى خط النزول، ثم الحوض منزلاً بالقدر نفسه وموصولاً بخط القاعدة' :
        ({ tooth: 'سن من صف أسنان الشعار كما هي', tall: 'سن ممدودة إلى أعلى خط في الشعار', hat: 'سن مرفوعة إلى خط القوائم وعليها رأس ㄱ وشرطته إلى اليسار' })[kindOf(Lx).role] + (kindOf(Lx).n === 3 ? ' (ثلاث أسنان)' : ''), fromLogo: true }));
      ps = letters.flatMap((_, li) => per[li]);
      i = j;
    } else if (kd.kind === 'ain' && P.gammaTop && P.footLow) {
      const cur = box(P.gammaTop)[1] - sx(s, s.gamma, 'right', s.barRow), want = M.arm != null ? M.arm : 1.2 * S;
      let top = stretch(P.gammaTop, s.archMid, want - cur, 'right');
      let low = place(P.footLow, alignStem(top, P.footLow, ys - 0.01 * S, 'left'));
      low = stretch(low, box(low)[1] - 0.1 * S, Math.max(0, box(top)[1] - box(low)[1]), 'right');
      top = endBar(s, top, 'right', T, T + 1.15 * t, 0.35 * S); low = endBar(s, low, 'right', B - 1.02 * t, B + 0.07 * t, 0.35 * S);
      ps = [union([top, low], 'ع')]; note = 'قائم على اليسار وشرطة إلى اليمين من رأسه (Γ)، وتحته قدم مستديرة وقاعدة تمتد إلى اليمين؛ الذراعان بطول المرجع وبطرف الشرطة الحر من الشعار';
    } else if (kd.kind === 'ain' && L.form === 'ini' && s.hook) {
      ps = [Object.assign(mirror(s, headTo(s, s.hook.p, M.arm)), { src: 'ع' })]; note = 'حرف الشعار ذو الرأس «ㄱ» (' + s.hook.q.ch + ') مقلوباً فصار رأسه «Γ»، ورأسه بطول ذراع العين في المرجع: العين والحاء خطان، عرضي وأفقي، والأفقي في العين من اليسار وفي الحاء من اليمين';
    } else if (kd.kind === 'teeth' && hatOwn(L)) {
      ps = [Object.assign({}, headTo(s, s.hook.p, M.hat), { src: 'ㄱ' })]; note = 'حرف الشعار ذو الرأس «ㄱ» (' + s.hook.q.ch + '): قائم وخط أفقي من رأسه إلى اليسار، والرأس بطول رأس الحاء في المرجع';
    } else if ((kd.kind === 'ra' || (kd.kind === 'waw' && s.loopL)) && raTail(L)) {
      const rt = raTail(L);
      if (kd.kind === 'ra') { ps = [rt.p]; note = rt.how; }
      else { ps = [wawFrom(s, s.loopL.p, rt.p)]; note = 'العين المغلقة من حرف الشعار (' + s.loopL.q.ch + ')، ومن يمينها ذيل الراء كما بُني من الشعار: ' + rt.how; }
      Dt = Math.max(Dt, box(ps[0])[3]);
    } else if ((kd.kind === 'ra' || (kd.kind === 'waw' && s.loopL)) && !P.tail && flat && upright0() && refOf(L)) {
      const head = kd.kind === 'waw' ? s.loopL.p : null, stem = upright0();
      const tl = flatTail(s, head, refOf(L), M, stem); ps = [tl]; Dt = Math.max(Dt, box(tl)[3]);
      note = (kd.kind === 'waw' ? 'العين المغلقة من حرف الشعار (' + s.loopL.q.ch + ')، ومن يمينها ' : 'قائم مستقيم من الشعار ') + 'ينزل تحت السطر مائلاً إلى اليسار بعمق ذيل المرجع وميله: لا شيء في الشعار ينزل تحت السطر، فصُنع الذيل من قائم الشعار نفسه';
    } else if (kd.kind === 'waw' && (opt.waw === 'loop' ? P.latLoop : P.arch)) {
      if (opt.waw === 'loop') { ps = [P.latLoop]; note = 'العروة والنازل من السطر اللاتيني'; }
      else { const ar = P.arch; let low = place(P.footLow, alignStem(ar, P.footLow, ys - 0.01 * S, 'left'));
        const rl0 = rows(P.tail, ys - 0.02 * S, 1e9), rl = place(rl0, alignStem(ar, rl0, ys - 0.01 * S, 'right'));
        const gap = edge(rl, yb, 'left') - edge(low, yb, 'right'); if (gap > -1) low = stretch(low, edge(low, B - 0.5 * t, 'right') - 0.13 * S, gap + 0.09 * S, 'right');
        ps = [union([ar, low, rl], 'و')]; note = 'صندوق: القوس كله، تحت قائمه الأيسر القدم المستديرة والقاعدة تغلقه، وتحت قائمه الأيمن نزول الحرف النازل وذيله'; }
    } else if (kd.kind === 'alef' && (P.latStem || P.lastUp)) {
      if (P.latStem) { ps = [lengthenUp(s, P.latStem, yc, A)]; note = 'قائم مستقيم ممدود على ميله إلى أعلى خط في الشعار'; }
      else { const st0 = lengthenDown(s, P.lastUp, box(P.lastUp)[3] - 1, B - box(P.lastUp)[3]); ps = [lengthenUp(s, st0, yc, A)]; note = 'الجزء المستقيم من سن ممدوداً على ميله من السطر إلى أعلى خط في الشعار'; }
    } else {
      // not made from the logo yet: the reference letter, marked
      const rl = refOf(L), g = rl && rl.read ? buildByLines(s, L, rl, M) : null;
      const nb = !(g && g.pieces.length) && rl && rl.read ? nearestByLines(s, rl) : null;
      if (g && g.pieces.length) { ps = g.pieces; note = 'بخطوطه كما يقرؤها المرجع: ' + g.note; }
      else if (nb) { ps = [Object.assign({}, unjoined(s, nb.q), { src: 'حرف الشعار' })]; note = 'من حرف الشعار المبني بالخطوط نفسها (' + nb.q.ch + '): ' + nb.q.said + (s.D - s.B < 0.5 * s.S ? '؛ والشعار لا ينزل شيء فيه تحت السطر، فيبقى على السطر مثله' : ''); }
      else { fromLogo = false; ps = rl ? [Object.assign({}, rl.p, { src: 'مرجع' })] : []; note = 'لم يُبنَ من قطع الشعار' + (g && g.lack ? ' (ليس في الشعار ' + [...new Set(g.lack)].join(' ولا ') + ')' : '') + ': حرف الخط المرجعي كما هو'; }
    }
    // the reading check: a letter made from the logo's parts that reads as another letter is not used; the reference's letter is
    if (letters.length === 1 && (own || fromLogo) && ps.length && opt.read !== false) { const rc = readsAs(s, L, ps, own ? 0.6 : 0.8), rl = refOf(L);
      if (rc && !rc.ok && rl) { ps = [Object.assign({}, rl.p, { src: 'مرجع' })]; fromLogo = false;
        note = 'بُني من الشعار فقُرئ «' + rc.as + '» لا «' + L.ch + '» (بُعده عن «' + L.ch + '» ' + rc.own + ' قائم وعن «' + rc.as + '» ' + rc.best + ')، فأُخذ حرف الخط المرجعي. وكان: ' + note;
        if (own) { const e = built[built.length - 1]; e.pieces = ps; e.fromLogo = false; e.note = note; e.ownDots = false; } }
      if (rc && own) built[built.length - 1].read = rc; else readNow = rc; }
    if (!own && (kd.kind !== 'teeth' || N < 2 || hatOwn(L))) built.push(Object.assign({ L, pieces: ps, note, fromLogo }, readNow ? { read: readNow } : {}));
    // place: the logo's letter gap, or the reference's word gap after a space
    const joinedPrev = letters[0].jp;
    // joined to the letter before: the white the reference leaves between these two, in the logo's proportion for joined letters
    let g = newWord ? WG : LG; const rP = prev && refOf(prev.L), rC = refOf(letters[0]);
    if (prev && joinedPrev && M.jratio && rP && rC && rP.main && rC.main) {
      const [y0, y1] = gapRows(true), gr = gapBetween(rP.main, rC.main, y0, y1); if (gr != null && gr > 0) g = gr * M.jratio; }
    if (prev) ps.splice(0, ps.length, ...putLeft(prev.ps, ps, g, joinedPrev));
    // where the reference keeps the two letters side by side (their bodies above the line do not overlap), a short letter does not
    // slide under the one before's head: their bodies above the line do not overlap either
    if (prev && rP && rC && rP.main && rC.main) { const [y0, y1] = gapRows(joinedPrev), SL = s.SL || 0;
      // the leftmost and rightmost ink of the pieces in those rows, along the logo's slant
      const band = pcs => { let l = Infinity, r = -Infinity; for (const p of pcs) for (let y = R(y0); y < R(y1); y++) { const el = edge(p, y, 'left'), er = edge(p, y, 'right'); if (el == null) continue;
        const sh = (B - y) * SL; l = Math.min(l, el - sh); r = Math.max(r, er - sh); } return l <= r ? [l, r] : null; };
      const a = band([rP.main]), b = band([rC.main]), pa = band(prev.ps.filter(p => p.src !== 'شرطة')), pb = band(ps.filter(p => p.src !== 'شرطة'));
      if (a && b && pa && pb && a[0] >= b[1] && pb[1] > pa[0]) ps.splice(0, ps.length, ...moveAll(ps, pa[0] - pb[1])); }
    else { const dx = -box(union(ps))[1]; ps.splice(0, ps.length, ...moveAll(ps, dx)); }
    // write the moved pieces back into the built entries
    { let q = 0; for (const b of built.slice(-letters.length)) { b.pieces = ps.slice(q, q + b.pieces.length); q += b.pieces.length; } }
    // joined on the line: the logo's base stroke across the gap
    if (prev && joinedPrev) { const xl = rightEdgeAt(ps, yb), xr = leftEdgeAt(prev.ps, yb);
      if (xl != null && xr != null && xl < xr + 1) { const bb = bar(s, xl - 0.13 * S, xr + 0.17 * S); if (bb) { built[built.length - letters.length].pieces.push(bb); ps.push(bb); } } }
    // a tail of the letter before, cut short where this letter comes down
    if (prev && prev.tail) { let xe = null; for (let y = R(B + 0.43 * S); y <= Dt + 0.01 * S; y++) { const e = rightEdgeAt(ps, y); if (e != null) xe = xe == null ? e + 0.26 * S : Math.max(xe, e + 0.26 * S); }
      const tp = prev.tailEntry.pieces[0]; if (xe != null && box(tp)[0] < xe) prev.tailEntry.pieces[0] = cutTail(s, tp, xe, B); }
    const last = built[built.length - 1];
    prev = { ps, tail: kindOf(letters[letters.length - 1]).kind === 'ra', tailEntry: last, L: letters[letters.length - 1] };
  }
  // dots, on the letter's own tooth: where the reference puts them (or under/over its axis)
  for (const b of built) { const d = DOTS[b.L.ch]; if (!d || !P.dot || !b.fromLogo || b.ownDots) continue;
    const body = union(b.pieces.filter(p => p.src !== 'شرطة')); const bx = box(body), yq = B - 0.6 * (B - T);
    const rr = []; { const r = R(yq) - body.y0; if (r >= 0 && r < body.m.h) for (const [a, c] of runsOf(body.m.a, r * body.m.w, body.m.w)) rr.push([a + body.x0, c + body.x0]); }
    if (!rr.length) continue; let r = rr[0]; for (const q of rr) if (Math.abs((q[0] + q[1]) / 2 - (bx[0] + bx[1]) / 2) < Math.abs((r[0] + r[1]) / 2 - (bx[0] + bx[1]) / 2)) r = q;
    const cx = (r[0] + r[1]) / 2, ref1 = M.dots && M.dots[b.L.ch + ':' + b.L.form], db = box(P.dot), dw = db[1] - db[0];
    const list = ref1 && ref1.length === d[0] ? ref1 : (() => { const cy = d[1] < 0 ? B + 0.77 * S : T - 1.0 * S, o = []; for (let q = 0; q < d[0]; q++) o.push({ dx: (q - (d[0] - 1) / 2) * 1.15 * dw, dy: cy - B - (d[0] === 3 && q === 1 ? 0.9 * dw : 0) }); return o; })();
    for (const dd of list) { const cy = B + dd.dy, ax = cx - (cy - yq) * s.SL + dd.dx; b.pieces.push(place(P.dot, ax - (db[0] + db[1]) / 2, cy - (db[2] + db[3]) / 2)); } }
  return { built, F, LG, WG, notes };
}
/* ---------------------------------------------------------------- the reading check: does the letter read as itself?
   A letter built from the logo's parts is set against the reference's letters in the same form (each letter's body, without its
   dots: letters that differ only by dots are one shape). The distance is the outlines' mean distance (chamfer), the reference
   letter put on the built one's middle and line, a little wider or narrower and a little to either side, in stems. If another
   letter is clearly nearer than its own, the built letter reads as that one, as a reader's eye would take it. The logo's own
   letter, taken as it is, is the designer's and is set aside only when another is much nearer (it was cut wrong). */
const RASM = { 'ا': 'ا', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ب': 'ب', 'ت': 'ب', 'ث': 'ب', 'ج': 'ج', 'ح': 'ج', 'خ': 'ج', 'د': 'د', 'ذ': 'د', 'ر': 'ر', 'ز': 'ر',
  'س': 'س', 'ش': 'س', 'ص': 'ص', 'ض': 'ص', 'ط': 'ط', 'ظ': 'ط', 'ع': 'ع', 'غ': 'ع', 'ف': 'ف', 'ك': 'ك', 'ل': 'ل', 'م': 'م', 'ه': 'ه', 'ة': 'ه', 'و': 'و', 'ؤ': 'و', 'ى': 'ي' };
const rasmOf = (c, f) => { const j = f === 'ini' || f === 'med'; if ('نيئ'.includes(c)) return j ? 'ب' : (c === 'ن' ? 'ن' : 'ي'); if (c === 'ق') return j ? 'ف' : 'ق'; return RASM[c] || c; };
const RASM_LIST = { joined: [...'بجسصطعفكلمه'], free: [...'ابجدرسصطعفقكلمنهوي'] };
function shapeGrid(ps, g, x0, y0, W, H, sx = 1, xc = 0) {
  const a = new Uint8Array(W * H);
  for (const p of ps) for (let y = 0; y < p.m.h; y++) for (let x = 0; x < p.m.w; x++) if (p.m.a[y * p.m.w + x]) {
    const X = Math.floor((xc + (p.x0 + x - xc) * sx - x0) / g), Y = Math.floor((p.y0 + y - y0) / g); if (X >= 0 && Y >= 0 && X < W && Y < H) a[Y * W + X] = 1; }
  return a;
}
function readsAs(s, L, ps, strict = 0.8) {
  if (!s.drawText || !s.font || !ps.length) return null;
  const S = s.S, g = Math.max(1, S / 6), want = rasmOf(L.ch, L.form), joined = L.form === 'ini' || L.form === 'med';
  const A = bodyOf(union(ps.filter(p => !p.empty))); if (A.empty) return null; const ab = box(A), aw = ab[1] - ab[0], acx = (ab[0] + ab[1]) / 2;
  const cache = s._rasm || (s._rasm = {}), refBody = c => { const k = c + ':' + L.form; if (cache[k] !== undefined) return cache[k];
    const t = L.form === 'ini' ? c + ZWJ : L.form === 'med' ? ZWJ + c + ZWJ : L.form === 'fin' ? ZWJ + c : c;
    const rp = refPiece(s, t, s.font.family, s.font.px, 0, s.drawText); return (cache[k] = rp.empty ? null : bodyOf(rp)); };
  // the grid: around the built letter, wide enough for a reference letter half as wide again
  const mx = Math.max(aw, 3 * S), x0 = ab[0] - mx, y0 = Math.min(ab[2], s.A != null ? s.A : s.T) - 2 * S, W = Math.ceil((ab[1] - ab[0] + 2 * mx) / g), H = Math.ceil((Math.max(ab[3], s.D) + 2 * S - y0) / g);
  const ga = shapeGrid([A], g, x0, y0, W, H), ea = edgesOf(ga, W, H), da = chamferDT(ea, W, H); const pa = []; for (let i = 0; i < ea.length; i++) if (ea[i]) pa.push(i);
  const dist = c => { const rb = refBody(c); if (!rb) return Infinity; const bb = box(rb), bw = bb[1] - bb[0]; let best = Infinity;
    for (const f of [0.75, 0.9, 1, 1.15, 1.35]) { const sx = f * Math.max(0.6, Math.min(1.6, aw / Math.max(1, bw))), xc = (bb[0] + bb[1]) / 2;
      const moved = place(rb, acx - xc), gb = shapeGrid([moved], g, x0, y0, W, H, sx, acx), eb = edgesOf(gb, W, H), db = chamferDT(eb, W, H);
      const pb = []; for (let i = 0; i < eb.length; i++) if (eb[i]) pb.push(i); if (!pb.length) continue;
      for (let d = -5; d <= 5; d++) { let s1 = 0, s2 = 0; for (const i of pb) { const x = i % W + d; s1 += x >= 0 && x < W ? da[i + d] : 50; }
        for (const i of pa) { const x = i % W - d; s2 += x >= 0 && x < W ? db[i - d] : 50; } const v = (s1 / pb.length + s2 / pa.length) / 2; if (v < best) best = v; } }
    return best / 6; };   // in stems
  const own = dist(L.ch); let as = null, dBest = Infinity;
  for (const c of joined ? RASM_LIST.joined : RASM_LIST.free) { if (rasmOf(c, L.form) === want) continue; const d = dist(c); if (d < dBest) { dBest = d; as = c; } }
  // read as another letter only where that one is clearly nearer than its own (the logo's own letter, taken as it is, much nearer)
  // and a letter whose outline is nearly a stem away from its own everywhere does not read as it, whatever is nearer
  const ok = !(dBest < strict * own) && own < 0.9;
  return { ok, as, own: +own.toFixed(2), best: +dBest.toFixed(2) };
}
/* how much of a piece's ink lies on another's */
function inside(p, q) { let n = 0, k = 0; for (let y = 0; y < p.m.h; y++) for (let x = 0; x < p.m.w; x++) if (p.m.a[y * p.m.w + x]) { n++; if (inkAt(q, p.x0 + x, p.y0 + y)) k++; } return n ? k / n : 0; }
const andMask = (p, q) => { const m = bcopy(p.m); for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] && !inkAt(q, p.x0 + x, p.y0 + y)) m.a[y * m.w + x] = 0; return { m, x0: p.x0, y0: p.y0, src: p.src }; };

/* ---------------------------------------------------------------- 11: the word as outlines (SVG), for Illustrator */
/* The word's black picture is traced into closed outlines along the pixels' edges; the corners (the logo's cut ends) are kept sharp
   and the runs between them are fitted with as few cubic curves as hold the edge (Schneider's fitting, as in the brush engine). */
const V2 = { add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]], mul: (a, k) => [a[0] * k, a[1] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1],
  len: a => Math.hypot(a[0], a[1]), nrm: a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; } };
function bzAt(b, t) { const m = 1 - t, A = m * m * m, B = 3 * m * m * t, C = 3 * m * t * t, D = t * t * t; return [A * b[0][0] + B * b[1][0] + C * b[2][0] + D * b[3][0], A * b[0][1] + B * b[1][1] + C * b[2][1] + D * b[3][1]]; }
function bz1(b, t) { const m = 1 - t, A = 3 * m * m, B = 6 * m * t, C = 3 * t * t; return [A * (b[1][0] - b[0][0]) + B * (b[2][0] - b[1][0]) + C * (b[3][0] - b[2][0]), A * (b[1][1] - b[0][1]) + B * (b[2][1] - b[1][1]) + C * (b[3][1] - b[2][1])]; }
function bz2(b, t) { const m = 1 - t; return [6 * m * (b[2][0] - 2 * b[1][0] + b[0][0]) + 6 * t * (b[3][0] - 2 * b[2][0] + b[1][0]), 6 * m * (b[2][1] - 2 * b[1][1] + b[0][1]) + 6 * t * (b[3][1] - 2 * b[2][1] + b[1][1])]; }
function chordU(d, f, l) { const u = [0]; for (let i = f + 1; i <= l; i++) u.push(u[u.length - 1] + V2.len(V2.sub(d[i], d[i - 1]))); const L = u[u.length - 1] || 1; return u.map(v => v / L); }
function genBez(d, f, l, u, t1, t2) {
  const p0 = d[f], p3 = d[l]; let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < u.length; i++) { const t = u[i], m = 1 - t, b0 = m * m * m, b1 = 3 * m * m * t, b2 = 3 * m * t * t, b3 = t * t * t;
    const a0 = V2.mul(t1, b1), a1 = V2.mul(t2, b2); c00 += V2.dot(a0, a0); c01 += V2.dot(a0, a1); c11 += V2.dot(a1, a1);
    const tmp = V2.sub(d[f + i], V2.add(V2.mul(p0, b0 + b1), V2.mul(p3, b2 + b3))); x0 += V2.dot(a0, tmp); x1 += V2.dot(a1, tmp); }
  const det = c00 * c11 - c01 * c01; let al = det ? (x0 * c11 - x1 * c01) / det : 0, ar = det ? (c00 * x1 - c01 * x0) / det : 0;
  const seg = V2.len(V2.sub(p3, p0)), eps = 1e-6 * seg; if (al < eps || ar < eps || al > seg * 2 || ar > seg * 2) al = ar = seg / 3;
  return [p0, V2.add(p0, V2.mul(t1, al)), V2.add(p3, V2.mul(t2, ar)), p3];
}
function maxErr(d, f, l, b, u) { let mx = 0, sp = Math.floor((f + l) / 2); for (let i = 1; i < u.length - 1; i++) { const p = bzAt(b, u[i]), e = (p[0] - d[f + i][0]) ** 2 + (p[1] - d[f + i][1]) ** 2; if (e >= mx) { mx = e; sp = f + i; } } return [mx, sp]; }
function reparam(b, d, f, u) { return u.map((t, i) => { const p = bzAt(b, t), q1 = bz1(b, t), q2 = bz2(b, t), df = V2.sub(p, d[f + i]); const den = V2.dot(q1, q1) + V2.dot(df, q2); return den ? clamp(t - V2.dot(df, q1) / den, 0, 1) : t; }); }
function fitCubic(d, f, l, t1, t2, e2, dep) {
  if (l - f === 1) { const L = V2.len(V2.sub(d[l], d[f])) / 3; return [[d[f], V2.add(d[f], V2.mul(t1, L)), V2.add(d[l], V2.mul(t2, L)), d[l]]]; }
  let u = chordU(d, f, l), b = genBez(d, f, l, u, t1, t2), [mx, sp] = maxErr(d, f, l, b, u);
  if (mx < e2 || dep > 14) return [b];
  if (mx < e2 * 16) for (let k = 0; k < 10; k++) { u = reparam(b, d, f, u); b = genBez(d, f, l, u, t1, t2); [mx, sp] = maxErr(d, f, l, b, u); if (mx < e2) return [b]; }
  sp = clamp(sp, f + 1, l - 1); const tc = V2.nrm(V2.sub(d[sp - 1], d[sp + 1]));
  return fitCubic(d, f, sp, t1, tc, e2, dep + 1).concat(fitCubic(d, sp, l, V2.mul(tc, -1), t2, e2, dep + 1));
}
function fitCurve(d, tol) { const n = d.length; if (n < 2) return []; const t1 = V2.nrm(V2.sub(d[Math.min(3, n - 1)], d[0])), t2 = V2.nrm(V2.sub(d[Math.max(0, n - 4)], d[n - 1]));
  const bz = fitCubic(d, 0, n - 1, t1, t2, tol * tol, 0), pts = [bz[0][0]]; for (const b of bz) pts.push(b[1], b[2], b[3]); return pts; }
/* the closed edges of the ink, each a list of pixel corners going round with the ink on one side */
function traceLoops(F, W, H) {
  const W1 = W + 1, heads = new Int32Array(W1 * (H + 1) * 2).fill(-1), E = [], at = (x, y) => x >= 0 && y >= 0 && x < W && y < H ? F[y * W + x] : 0;
  const add = (x0, y0, x1, y1, dir) => { const k = y0 * W1 + x0, id = E.length; E.push([x0, y0, x1, y1, dir, 0]); if (heads[k * 2] < 0) heads[k * 2] = id; else heads[k * 2 + 1] = id; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!F[y * W + x]) continue;
    if (!at(x, y - 1)) add(x, y, x + 1, y, 0); if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1, 1); if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1, 2); if (!at(x - 1, y)) add(x, y + 1, x, y, 3); }
  const loops = [];
  for (let i = 0; i < E.length; i++) { if (E[i][5]) continue; const L = []; let e = i;
    while (e >= 0 && !E[e][5]) { const c = E[e]; c[5] = 1; L.push([c[0], c[1]]); const k = c[3] * W1 + c[2], a = heads[k * 2], b = heads[k * 2 + 1];
      let nx = -1; for (const pref of [(c[4] + 1) % 4, c[4], (c[4] + 3) % 4]) for (const o of [a, b]) if (nx < 0 && o >= 0 && !E[o][5] && E[o][4] === pref) nx = o; e = nx; }
    if (L.length >= 4) loops.push(L); }
  return loops;
}
/* one loop as a path: smoothed (corners kept), cut at its corners, each run fitted with curves; points mapped by tr */
function loopPath(L, tol, tr) {
  const n = L.length, f = v => (Math.round(v * 100) / 100).toString(); let P = L.map((p, i) => { const q = L[(i + 1) % n]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; }); const raw = P.map(p => p.slice());
  for (let it = 0; it < 2; it++) P = P.map((p, i) => { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  const out = (pts, cmd) => cmd + pts.map(p => { const q = tr(p); return f(q[0]) + ' ' + f(q[1]); }).join(' ');
  if (n < 12) return out([P[0]], 'M') + P.slice(1).map(p => out([p], 'L')).join('') + 'Z';
  const k = 4, ang = P.map((p, i) => { const a = P[(i - k + n) % n], b = P[(i + k) % n], u = V2.nrm(V2.sub(p, a)), v = V2.nrm(V2.sub(b, p)); return Math.acos(clamp(V2.dot(u, v), -1, 1)); });
  const C = []; for (let i = 0; i < n; i++) { if (ang[i] < 50 * Math.PI / 180) continue; let mx = true; for (let j = -k; j <= k; j++) if (j && ang[(i + j + n) % n] > ang[i] + (j > 0 ? 0 : 1e-9)) { mx = false; break; } if (mx) C.push(i); }
  for (const i of C) P[i] = raw[i];
  const st = C.length ? C : [ang.indexOf(Math.max(...ang))]; let d = '';
  st.forEach((s0, j) => { const s1 = st[(j + 1) % st.length], seg = []; for (let i = s0; ; i = (i + 1) % n) { seg.push(P[i]); if (i === s1 && seg.length > 1) break; if (seg.length > n + 1) break; }
    if (st.length === 1) seg.push(P[s0]); if (!j) d += out([seg[0]], 'M');
    if (seg.length < 4) d += seg.slice(1).map(p => out([p], 'L')).join(''); else { const b = fitCurve(seg, tol); for (let q = 1; q + 2 < b.length; q += 3) d += out([b[q], b[q + 1], b[q + 2]], 'C'); } });
  return d + 'Z';
}
/* the new word as an SVG document in the logo's own pixels */
function toSVG(s, out) {
  const R = render(s, out), k = s.k, loops = traceLoops(R.black.a, R.W, R.H), tr = p => [p[0] / k, p[1] / k];
  const d = loops.map(L => loopPath(L, Math.max(0.6, 0.25 * k), tr)).join('');
  const W = Math.ceil(R.W / k), H = Math.ceil(R.H / k);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n<path fill="#000" fill-rule="evenodd" d="${d}"/>\n</svg>\n`, d, W, H, loops: loops.length };
}

/* ---------------------------------------------------------------- 10: the word as a picture */
/* all pieces on one bitmap (working px), with a margin; colour keys per piece; the black one closed by a small square so the
   meeting edges of pieces leave no hairline cracks */
function render(s, out, opt = {}) {
  const all = out.built.flatMap(b => b.pieces.map(p => ({ p, b })));
  const u = union(all.map(a => a.p)), mg = R(0.6 * s.S), x0 = u.x0 - mg, y0 = Math.min(u.y0, R(s.A - 0.3 * s.S)) - mg, x1 = u.x0 + u.m.w + mg, y1 = Math.max(u.y0 + u.m.h, R(s.D + 0.3 * s.S)) + mg;
  const W = x1 - x0, H = y1 - y0, black = bm(W, H), who = new Int16Array(W * H).fill(-1);
  all.forEach((a, ai) => { const p = a.p; for (let y = 0; y < p.m.h; y++) for (let x = 0; x < p.m.w; x++) if (p.m.a[y * p.m.w + x]) { const i = (p.y0 + y - y0) * W + p.x0 + x - x0; black.a[i] = 1; who[i] = ai; } });
  const r = Math.max(1, R(0.2 * s.k)), cl = close(black, r);
  return { x0, y0, W, H, black: cl, raw: black, who, all };
}
function close(m, r) { const dil = morph(m, r, 1); return morph(dil, r, 0); }
function morph(m, r, on) { const { w, h } = m, o = bm(w, h), t2 = bm(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = on ? 0 : 1; for (let d = -r; d <= r; d++) { const X = x + d; const a = X >= 0 && X < w ? m.a[y * w + X] : 0; if (on ? a : !a) { v = on ? 1 : 0; break; } } t2.a[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = on ? 0 : 1; for (let d = -r; d <= r; d++) { const Y = y + d; const a = Y >= 0 && Y < h ? t2.a[Y * w + x] : 0; if (on ? a : !a) { v = on ? 1 : 0; break; } } o.a[y * w + x] = v; }
  return o; }

/* step 11 for the whole word: the reference's own stroke width, then each letter read by its lines and said in words */
function readRef(s, ref) {
  const U = upright(ref.full, s.B, s.SL), d = dist(U.m), sk = thin(U.m), th = [];
  for (let i = 0; i < sk.a.length; i++) if (sk.a[i]) th.push(2 * d[i]); th.sort((a, b) => a - b);
  const Sref = th.length ? th[R(0.7 * (th.length - 1))] : s.S;
  for (const L of ref.letters) { L.Sref = Sref; try { L.read = readLetter(s, L.p, Sref); } catch (e) { L.read = null; } L.said = sayLetter(L.read, s); }
  s.readStep = ({ id: 'reading', title: 'قراءة كل حرف بخطوطه', text: 'كل حرف من الخط المرجعي يُقرأ كما يقرؤه المصمم: كم قائماً فيه، وما على رأس كل قائم (خط أفقي إلى اليمين «Γ» أو إلى اليسار «ㄱ» أو لا شيء)، وما في قدمه (السطر إلى أي جهة، أو ذيل ينزل)، وهل تحته حوض أو فيه عين مغلقة، وكم نقطة. منها يُعرف أي أجزاء الشعار يُبنى منها.',
    nums: Object.fromEntries(ref.letters.map(L => [L.ch + ' (' + ({ iso: 'منفرد', ini: 'أول', med: 'وسط', fin: 'آخر' })[L.form] + ')', L.said])) });
}
/* ---------------------------------------------------------------- the logo's own letters */
/* The logo's own letters, parted the way a designer parts them. The logo's word is written with the reference; its joined groups
   (letters written without lifting the pen) are laid along the logo's ink, the reference's width stretched to the logo's. Each of
   the logo's ink pieces goes to the group it lies over; inside a group, two joined letters are parted where the ink between
   them is thinnest (the joining stroke on the line), near where the reference parts them, along the logo's slant. Dots and small
   marks go to the letter under or over them. Each letter is then read by its lines with the same reading as the reference's. */
const FAMILY = ['ا أ إ آ', 'ب ت ث ن ي ئ ى', 'ج ح خ', 'د ذ', 'ر ز', 'س ش', 'ص ض', 'ط ظ', 'ع غ', 'ف ق', 'و ؤ', 'ه ة'].map(f => f.split(' '));
const famOf = c => (FAMILY.find(f => f.includes(c)) || [c]);
function logoLetters(s, text, font, drawText) {
  const A = s.ar.m, y0 = s.ar.y0, W = A.w, H = A.h, { S, t, T, B } = s, SL = s.SL || 0;
  const lr = writeRef(s, text, font, drawText, 0), n = lr.letters.length; if (!n) return [];
  const U = (x, y) => x + (y + y0 - B) * SL;                     // the column along the logo's slant
  // the logo's ink pieces: bodies, and marks (dots, hamzas: short and narrow)
  const Lb = label(A), C = [];
  for (let i = 1; i <= Lb.n; i++) { if (Lb.sz[i] < 0.03 * S * S) continue; const [xa, xb, ya, yb] = Lb.bx[i];
    C[i] = { i, u0: Infinity, u1: -Infinity, mark: yb - ya < 0.7 * (B - T) && xb - xa < 2 * S, n: Lb.sz[i], cu: 0 }; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = C[Lb.lab[y * W + x]]; if (!c) continue; const u = U(x, y); if (u < c.u0) c.u0 = u; if (u > c.u1) c.u1 = u; c.cu += u; }
  const comps = C.filter(Boolean), bodies = comps.filter(c => !c.mark); if (!bodies.length) return [];
  // the reference letters' bodies and the logo's: the reference's width laid on the logo's
  const rb = lr.letters.map(L => { const b = box(bodyOf(L.p)); return [b[0], b[1]]; });
  const X0 = Math.min(...rb.map(r => r[0])), X1 = Math.max(...rb.map(r => r[1])), U0 = Math.min(...bodies.map(c => c.u0)), U1 = Math.max(...bodies.map(c => c.u1));
  const map = x => U0 + (x - X0) * (U1 - U0) / Math.max(1, X1 - X0);
  // joined groups, right to left
  const groups = []; lr.letters.forEach((L, k) => { if (!k || !lr.letters[k - 1].jn) groups.push([]); groups[groups.length - 1].push(k); });
  const gr = groups.map(g => [map(Math.min(...g.map(k => rb[k][0]))), map(Math.max(...g.map(k => rb[k][1])))]);
  const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  const own = new Int16Array(Lb.n + 1).fill(-1);                 // body -> group (first of the groups it spans)
  const span = bodies.map(c => { let best = -1, bo = -1; gr.forEach((g, j) => { const o = ov(c.u0, c.u1, g[0], g[1]); if (o > bo) { bo = o; best = j; } });
    if (bo <= 0) { let bd = Infinity; gr.forEach((g, j) => { const d = Math.min(Math.abs(c.u0 - g[1]), Math.abs(c.u1 - g[0])); if (d < bd) { bd = d; best = j; } }); }
    // a body over most of two or more groups (letters the designer joined) is parted with them
    const js = gr.map((g, j) => j).filter(j => j === best || ov(c.u0, c.u1, gr[j][0], gr[j][1]) > 0.5 * (gr[j][1] - gr[j][0]));
    return { c, js }; });
  const lab = new Int16Array(W * H).fill(-1);                    // pixel -> letter
  // the groups of bodies that go together, each with its letters
  const sets = []; for (const sp of span) { const ks = [].concat(...sp.js.map(j => groups[j])); let st = sets.find(q => ks.some(k => q.ks.includes(k)));
    if (!st) { st = { ks: [], cs: [] }; sets.push(st); } for (const k of ks) if (!st.ks.includes(k)) st.ks.push(k); st.cs.push(sp.c); }
  for (const st of sets) { st.ks.sort((a, b) => a - b); const ids = new Set(st.cs.map(c => c.i));
    if (st.ks.length === 1) { for (let i = 0; i < W * H; i++) if (ids.has(Lb.lab[i])) lab[i] = st.ks[0]; continue; }
    // the reference's letters laid on this group's own ink, and where they part
    const g0 = Math.min(...st.cs.map(c => c.u0)), g1 = Math.max(...st.cs.map(c => c.u1));
    const r0 = Math.min(...st.ks.map(k => rb[k][0])), r1 = Math.max(...st.ks.map(k => rb[k][1])), mp = x => g0 + (x - r0) * (g1 - g0) / Math.max(1, r1 - r0);
    // each column along the slant: how much ink, in how many strokes, and whether its one stroke lies on the line (a join);
    // a column with two strokes crosses a closed counter or a head over a foot, and is never cut
    const nc = Math.ceil(g1 - g0) + 2, prof = new Float32Array(nc), runs = new Uint8Array(nc), onLine = new Uint8Array(nc);
    for (let j = 0; j < nc; j++) { const u = R(g0) + j; let on = false, lo = -1, hi = -1;
      for (let y = 0; y < H; y++) { const x = R(u - (y + y0 - B) * SL); const ink = x >= 0 && x < W && ids.has(Lb.lab[y * W + x]);
        if (ink) { prof[j]++; lo = y; if (hi < 0) hi = y; if (!on) runs[j]++; } on = ink; }
      onLine[j] = runs[j] === 1 && hi + y0 > B - 1.2 * S && lo + y0 > B - 0.6 * S && lo + y0 < B + 0.5 * S ? 1 : 0; }
    const cuts = [];                                             // right to left: the column between letter q and q+1
    for (let q = 0; q + 1 < st.ks.length; q++) { const a = st.ks[q], b = st.ks[q + 1], want = mp((rb[a][0] + rb[b][1]) / 2);
      const wa = mp(rb[a][1]) - mp(rb[a][0]), wb = mp(rb[b][1]) - mp(rb[b][0]), win = 0.45 * Math.max(t, Math.min(wa, wb));
      const ok = j => j >= 0 && j < nc && (onLine[j] || !prof[j]); let any = false;
      for (let u = R(want - win); u <= R(want + win); u++) if (ok(u - R(g0))) { any = true; break; }
      const can = j => j >= 0 && j < nc && (!any || ok(j));
      let lo = Infinity; for (let u = R(want - win); u <= R(want + win); u++) { const j = u - R(g0); if (can(j)) lo = Math.min(lo, prof[j]); }
      let best = want, bd = Infinity; for (let u = R(want - win); u <= R(want + win); u++) { const j = u - R(g0); if (!can(j) || prof[j] > lo + 0.6 * t) continue;
        const d = Math.abs(u - want); if (d < bd) { bd = d; best = u; } }
      if (cuts.length && best >= cuts[cuts.length - 1]) best = cuts[cuts.length - 1] - 1; cuts.push(best); }
    const which = u => { let q = 0; while (q < cuts.length && u < cuts[q]) q++; return st.ks[q]; };
    // the group's ink cut at those columns; each piece left goes to the letter most of it lies in
    const m = bm(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!ids.has(Lb.lab[i])) continue; const u = U(x, y);
      if (!cuts.some(c => Math.abs(u - c) < 0.75)) m.a[i] = 1; }
    const Lc = label(m), votes = new Map();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const l = Lc.lab[y * W + x]; if (!l) continue; const k = which(U(x, y)), key = l * 64 + k; votes.set(key, (votes.get(key) || 0) + 1); }
    const to = new Int16Array(Lc.n + 1).fill(-1), tv = new Int32Array(Lc.n + 1); for (const [key, v] of votes) { const l = Math.floor(key / 64), k = key % 64; if (v > tv[l]) { tv[l] = v; to[l] = k; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!ids.has(Lb.lab[i])) continue; const l = Lc.lab[i]; lab[i] = l ? to[l] : which(U(x, y)); } }
  // marks: to the letter whose body they lie over or under (the nearest along the slant)
  const lu = lr.letters.map(() => [Infinity, -Infinity]); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = lab[y * W + x]; if (k < 0) continue; const u = U(x, y); if (u < lu[k][0]) lu[k][0] = u; if (u > lu[k][1]) lu[k][1] = u; }
  for (const c of comps) { if (!c.mark) continue; const cu = c.cu / c.n; let best = -1, bd = Infinity;
    lu.forEach((r, k) => { if (r[0] > r[1]) return; const d = cu < r[0] ? r[0] - cu : cu > r[1] ? cu - r[1] : -Math.min(cu - r[0], r[1] - cu) / (r[1] - r[0] + 1); if (d < bd) { bd = d; best = k; } });
    if (best >= 0) for (let i = 0; i < W * H; i++) if (Lb.lab[i] === c.i) lab[i] = best; }
  // a lam-alef: the two letters are one crossed shape, neither is the ordinary ل or ا
  const ALEF = 'اأإآ', lig = li => { const L = lr.letters[li], nx = lr.letters[li + 1], pv = lr.letters[li - 1];
    return (L.ch === 'ل' && nx && nx.i === L.i + 1 && ALEF.includes(nx.ch)) || (ALEF.includes(L.ch) && pv && pv.i === L.i - 1 && pv.ch === 'ل'); };
  return lr.letters.map((L, li) => { const m = bm(W, H); for (let i = 0; i < W * H; i++) m.a[i] = A.a[i] && lab[i] === li ? 1 : 0;
    const p = piece(m, 0, y0, 'حرف الشعار'); let rd = null; if (!p.empty) try { rd = readLetter(s, p, s.S); } catch (e) { rd = null; }
    return { ch: L.ch, form: L.form, i: L.i, p, read: rd, said: rd ? sayLetter(rd, s) : 'لم أجده في الشعار', lig: lig(li) }; });
}
/* the logo's letters that can be used alone (not the two halves of a lam-alef) */
const usable = s => (s.logoLetters || []).filter(q => !q.lig);
/* the letter's body alone (its biggest piece): dots and hamzas are left for the new letter's own */
function bodyOf(p) { const L = label(p.m); let bi = 0; for (let i = 1; i <= L.n; i++) if (!bi || L.sz[i] > L.sz[bi]) bi = i;
  const m = bm(p.m.w, p.m.h); for (let j = 0; j < m.a.length; j++) m.a[j] = L.lab[j] === bi ? 1 : 0; return piece(m, p.x0, p.y0, p.src); }
/* how far apart two readings are: the uprights (how many, their heads, their feet, tall or short), closed counters, a bowl.
   In a logo where nothing goes below the line, a tail going down is the same as a foot on the line. */
function readingGap(s, a, b) {
  if (!a || !b) return Infinity; const ua = a.ups.slice().sort((p, q) => q.x - p.x), ub = b.ups.slice().sort((p, q) => q.x - p.x), flat = s.D - s.B < 0.5 * s.S;
  const tall = u => u.yTop < s.T - 0.45 * s.S ? 2 : u.yTop < s.T2 + 0.9 * s.S ? 1 : 0;
  let d = 3 * Math.abs(ua.length - ub.length);
  for (let i = 0; i < Math.min(ua.length, ub.length); i++) { const p = ua[i], q = ub[i];
    if (p.topKind !== q.topKind) d += 2; if (p.botKind !== q.botKind) d += flat && (p.botKind === 'down' || q.botKind === 'down') ? 0.5 : 1; if (tall(p) !== tall(q)) d += 1; }
  return d + 2 * Math.abs(a.loops.length - b.loops.length) + (!!a.bowl !== !!b.bowl && !(flat && !b.bowl) ? 2 : 0);
}
/* a letter from the logo's own letters: the same letter in the same form whole; or the same letter shape (ب ت ث ن…) without its
   dots; or an isolated one from the logo's final one, its joining stroke on the right cut off */
function ownLetter(s, L) {
  const LL = usable(s), fam = famOf(L.ch), same = LL.filter(q => q.ch === L.ch), kin = LL.filter(q => fam.includes(q.ch));
  const pick = (arr, f) => arr.find(q => q.form === f);
  let q = pick(same, L.form); if (q) return { p: L.jp ? trimJoin(s, q.p) : q.p, note: 'الحرف نفسه من الشعار كما هو' + (L.jp ? '، وقُطع خط وصله من اليمين ليصله خط وصل الكلمة الجديدة' : ''), own: true, q };
  q = pick(kin, L.form); if (q) return { p: L.jp ? trimJoin(s, bodyOf(q.p)) : bodyOf(q.p), note: 'الحرف من الشعار بشكله نفسه (' + q.ch + ')، بنقاطه هو', q };
  const alt = { iso: 'fin', fin: 'iso', ini: 'med', med: 'ini' }[L.form]; q = pick(same, alt) || pick(kin, alt);
  if (q) { let p = q.ch === L.ch ? q.p : bodyOf(q.p);
    // a final from an isolated or the other way, a middle from an initial or the other way: the joining stroke on the right is
    // cut where the new letter has none (the new word's own join is laid across later where it has one)
    if (q.form === 'fin' || q.form === 'med') p = trimJoin(s, p);
    return { p, note: 'الحرف من الشعار (' + q.ch + ' ' + ({ iso: 'منفرد', fin: 'آخر', ini: 'أول', med: 'وسط' })[q.form] + ')' + (q.form === 'fin' || q.form === 'med' ? '، وقُطع خط وصله من اليمين' : ''), own: q.ch === L.ch, q }; }
  return null;
}
/* the joining stroke on a letter's side: the thin ink beyond its last tall column on that side (along the logo's slant), cut off;
   the new word's own joining stroke takes its place */
function trimSide(s, p, side) { const { B, t } = s, SL = s.SL || 0, m = bcopy(p.m), U = (x, y) => R(x + (p.y0 + y - B) * SL);
  const cnt = new Map(); for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x]) { const u = U(x, y); cnt.set(u, (cnt.get(u) || 0) + 1); }
  // a column of the body is taller than the join on the line (in a logo of one thickness the join is as thick as a stem's width)
  const th = Math.max(1.6 * t, 1.25 * ((s.baseCol && s.baseCol.length) || 0));
  let uc = null; for (const [u, n] of cnt) if (n > th && (uc == null || (side === 'right' ? u > uc : u < uc))) uc = u;
  if (uc != null) for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (side === 'right' ? U(x, y) > uc : U(x, y) < uc) m.a[y * m.w + x] = 0;
  return piece(m, p.x0, p.y0, p.src); }
const trimJoin = (s, p) => trimSide(s, p, 'right');
/* a logo letter's body without the joins it had in the logo (the new word joins it its own way) */
const unjoined = (s, q) => { let p = bodyOf(q.p); if (q.form === 'fin' || q.form === 'med') p = trimSide(s, p, 'right'); if (q.form === 'ini' || q.form === 'med') p = trimSide(s, p, 'left'); return p; };
/* a piece turned over left to right, on the logo's slant */
function mirror(s, p) { const u = upright(p, s.B, s.SL), m = bm(u.m.w, u.m.h);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) m.a[y * m.w + x] = u.m.a[y * m.w + m.w - 1 - x];
  const sp = slanted({ m, x0: u.x0, y0: u.y0, src: p.src }, s.B, s.SL); return piece(sp.m, sp.x0, sp.y0, p.src); }
/* the head of a letter of one upright whose top stroke leaves it to the left (ㄱ, as in د) made as long beyond the upright as `want`:
   the head's rows only, carried on along their own direction at the head's middle (the upright and what is under the head stay) */
function headTo(s, p, want) {
  if (want == null) return p; const u = upright(p, s.B, s.SL), m = u.m, w = m.w, h = m.h, S = s.S;
  const left = r => { for (let x = 0; x < w; x++) if (m.a[r * w + x]) return x; return -1; };
  let top = 0; while (top < h && left(top) < 0) top++; const H = s.B - (u.y0 + top); if (top >= h || H < S) return p;
  const xu = left(clamp(R(top + 0.55 * H), 0, h - 1)); if (xu < 0) return p;
  let r1 = top, hl = Infinity; while (r1 < h && r1 < top + 0.5 * H) { const l = left(r1); if (l < 0 || l > xu - 0.3 * S) break; hl = Math.min(hl, l); r1++; }
  if (r1 === top || !isFinite(hl)) return p; const d = R(want - (xu - hl)); if (d < 0.1 * S) return p;
  const c = clamp(R((hl + xu) / 2), 0, w - 1), W = w + d, out = bm(W, h);
  for (let y = 0; y < h; y++) { const o = y * W, q = y * w;
    if (y < top || y >= r1) { for (let x = 0; x < w; x++) out.a[o + x + d] = m.a[q + x]; continue; }
    for (let x = 0; x < c; x++) out.a[o + x] = m.a[q + x];
    for (let x = c; x < w; x++) out.a[o + x + d] = m.a[q + x];
    for (let j = 0; j < d; j++) out.a[o + c + j] = m.a[q + c]; }
  const sp = slanted({ m: out, x0: u.x0 - d, y0: u.y0, src: p.src }, s.B, s.SL); return piece(sp.m, sp.x0, sp.y0, p.src);
}
/* a piece made d columns narrower at xCut (its left part moved right) */
function shorten(p, xCut, d) { d = R(d); if (d <= 0) return p; const m = p.m, c = clamp(R(xCut) - p.x0, 0, m.w - 1), W = Math.max(1, m.w - d), out = bm(W, m.h);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < W; x++) { const q = x < c - d ? x : x + d; if (q >= 0 && q < m.w) out.a[y * W + x] = m.a[y * m.w + q]; }
  return piece(out, p.x0 + d, p.y0, p.src); }
/* shapes the new word may need that the logo has only inside its letters:
   the head bending left (ㄱ): a letter of one upright whose top stroke leaves it to the left (as in د);
   a closed counter alone: a letter that is only a loop (as ـمـ) */
function logoShapes(s) {
  const LL = usable(s), { S, T, B } = s, SL = s.SL || 0;
  // (a short upright: ح's head is on the stems' line, so a tall letter with a hooked top, as some fonts' ا, is not it)
  // and the head a real flat stroke: it reaches left of the upright by a stem's width at least (not a serif or a round end).
  const headLen = q => { const p = bodyOf(q.p), u = q.read.ups[0], sh = y => (B - y) * SL; let l = Infinity;
    for (let y = R(u.yTop); y < u.yTop + 0.7 * S; y++) { const e = edge(p, y, 'left'); if (e != null) l = Math.min(l, e - sh(y)); }
    const yb = u.yTop + 1.6 * S, e = edge(p, yb, 'left'); return e == null || l === Infinity ? 0 : e - sh(yb) - l; };
  // د first, whose head is that ㄱ by its very shape; another letter only with a head that long
  const hks = LL.filter(q => q.read && q.read.ups.length === 1 && !q.read.loops.length && q.read.ups[0].topKind === 'left' && q.read.ups[0].yTop > T - 0.45 * S);
  const hk = hks.find(q => 'دذ'.includes(q.ch)) || hks.find(q => headLen(q) >= S);
  s.hook = hk ? { p: unjoined(s, hk), q: hk } : null;
  // a closed counter alone: a letter with one counter and no upright, or whose only uprights are the counter's own sides (none
  // rises more than a stroke above the counter, none stands outside it)
  const sidesOnly = q => { const h = q.read.loops[0]; return q.read.ups.every(u => u.yTop > h[2] - 1.5 * S && u.x > h[0] - 1.5 * S && u.x < h[1] + 1.5 * S); };
  const lp = LL.find(q => q.read && q.read.loops.length === 1 && !q.read.ups.length) || LL.find(q => q.read && q.read.loops.length === 1 && sidesOnly(q));
  s.loopL = lp ? { p: unjoined(s, lp), q: lp } : null;
}
/* a tail where nothing in the logo goes under the line: the logo's straight upright comes down from the letter's head on its right
   and goes on under the line slanting left, as deep as the reference's tail goes and at its slope (how far left it reaches for
   how deep it goes), by the logo's proportion */
function flatTail(s, head, rl, M, stem) {
  const { S, T, B } = s, ratio = M.ratio || 1, rb = box(rl.p);
  // the reference's tail: how deep it goes, and how far left of its upright it reaches (from its lowest rows)
  const tl = rows(rl.p, B + 0.3 * (rb[3] - B), 1e9), tb = box(tl), uR = edge(rl.p, B - 0.3 * (B - T), 'right');
  const depth = Math.max(1.2 * S, (rb[3] - B) * ratio), yE = B + depth, reach = uR != null && !tl.empty ? Math.max(0.5 * S, (uR - S - tb[0]) * ratio) : depth, a = clamp(reach / depth, 0.4, 1.6);
  const ym = B - 0.5 * (B - T); let up = rows(stem, -1e9, s.ySplit); up = lengthenDown(s, up, box(up)[3] - 1, yE - box(up)[3] + 1); if (head) up = rows(up, ym, 1e9);
  const xr = head ? edge(head, B - 0.3 * (B - T), 'right') : null; if (xr != null) up = place(up, xr - edge(up, B - 0.3 * (B - T), 'right'));
  // under the line the stroke slants: made wider by as much, so it keeps the upright's thickness across it
  let lo = rows(up, B, 1e9); const lb = box(lo); lo = stretch(lo, (lb[0] + lb[1]) / 2, S * (Math.sqrt(1 + a * a) - 1), 'left'); lo = slanted(lo, B, a);
  return union([head, rows(up, -1e9, B), lo].filter(Boolean), 'ذيل');
}
/* ر from a logo whose part under the line is a bowl: the bowl's right half, the upright and its way down, cut where the
   reference's ر ends (its reach left of its upright, in the logo's proportion), and never before the bowl's lowest point */
function bowlTail(s, rl, M, tail = s.P.tail) {
  const { S, T, B } = s, ratio = M.ratio || 1, P = { tail }, rb = box(rl.p);
  const tl = rows(rl.p, B + 0.3 * (rb[3] - B), 1e9), tb = box(tl), uR = edge(rl.p, B - 0.3 * (B - T), 'right');
  const xR = edge(P.tail, R(B - 0.3 * (B - T)), 'right'), reach = uR != null && !tl.empty ? Math.max(0.5 * S, (uR - S - tb[0]) * ratio) : 1.5 * S;
  // the bowl's lowest point: the middle of the columns whose ink goes deepest
  const pb = box(P.tail); let deep = -1, xs = []; for (let x = R(pb[0]); x <= R(pb[1]); x++) { let lo = -1; for (let y = R(pb[3]); y > B; y--) if (inkAt(P.tail, x, y)) { lo = y; break; }
    if (lo > deep + 1) { deep = lo; xs = [x]; } else if (lo >= deep - 1 && lo >= 0) xs.push(x); }
  const xLow = xs.length ? (xs[0] + xs[xs.length - 1]) / 2 : pb[0];
  return Object.assign(cutTail(s, P.tail, xR - S - reach, B + 0.03 * S, xLow), { src: 'ذيل' });
}
/* the logo's part under the line when no upright of the logo goes down into it (a س's bowl hanging from the line): the deepest
   piece of ink under the line, and over its right arm the logo's straight upright, lengthened down to the line */
function underTail(s, stem) {
  const { S, B, M } = s, SL = s.SL || 0, yc = R(B + 0.03 * S), m = bm(M.w, M.h);
  for (let y = yc + 1; y < M.h; y++) m.a.set(M.a.subarray(y * M.w, (y + 1) * M.w), y * M.w);
  const Lb = label(m); let bi = 0; for (let i = 1; i <= Lb.n; i++) if (Lb.sz[i] > 0.3 * S * S && (!bi || Lb.bx[i][3] > Lb.bx[bi][3])) bi = i;
  if (!bi || Lb.bx[bi][3] - B < 0.5 * S) return null;
  for (let j = 0; j < m.a.length; j++) m.a[j] = Lb.lab[j] === bi ? 1 : 0;
  const C = piece(m, 0, 0, 'ذيل'), yA = R(B + 0.2 * S), r = yA - C.y0; if (r < 0 || r >= C.m.h) return null;
  const rr = runsOf(C.m.a, r * C.m.w, C.m.w); if (!rr.length) return null; const xr = rr[rr.length - 1][1] + C.x0;
  // the upright's straight part: above the half line, or (a tooth whose top is already under it) above the join on the line
  let up = rows(stem, -1e9, box(stem)[2] < s.ySplit - 0.5 * S ? s.ySplit : joinRows(s)[1]); if (up.empty) return null;
  up = lengthenDown(s, up, box(up)[3] - 1, yc + 2 - box(up)[3]);
  const yq = B - 0.1 * S; up = place(up, xr + (yA - yq) * SL - edge(up, yq, 'right'));
  return union([up, C], 'ذيل');
}
/* و from the logo: its closed counter, and on its right ر's tail from the counter's middle down, the tail's upright on the counter's
   right side */
function wawFrom(s, head, tail) {
  const { T, B } = s, ym = B - 0.5 * (B - T), yq = B - 0.3 * (B - T); let tl = rows(tail, ym, 1e9);
  let a = edge(head, yq, 'right'), b = edge(tl, yq, 'right');
  // a tail with no ink at that row (it starts lower): its top's right edge under the head's right edge
  if (a == null || b == null) { const bt = box(tl), bh = box(head), y = Math.min(bt[1] + 0.1 * s.S, bh[3] - 0.1 * s.S); a = edge(head, y, 'right'); b = edge(tl, Math.max(y, bt[1] + 0.1 * s.S), 'right'); if (a == null) a = bh[2]; if (b == null) b = bt[2]; }
  tl = place(tl, a - b);
  return union([head, tl], 'و');
}
/* the logo letter whose reading is nearest the reference letter's (the designer's "which of the logo's letters is built like it") */
function nearestByLines(s, rl) {
  let best = null; for (const q of usable(s)) { const d = readingGap(s, rl.read, q.read); if (!best || d < best.d) best = { q, d }; }
  return best && best.d <= 2 ? best : null;
}

/* ---------------------------------------------------------------- the whole method, step by step */
/* o: { logoText, word, fonts: [{family, id, name}], drawText, waw } — every step is recorded in s.steps */
function write(gray, w, h, o = {}) {
  const t0 = Date.now(), s = read(gray, w, h, o); findParts(s); cutParts(s); latinParts(s);
  const k = s.k, f1 = v => +(v / k).toFixed(1);
  s.steps.push({ id: 'cut', title: 'القطع', text: 'كل جزء يُقصّ من الشعار حيث يفصله البياض عن غيره، لا بخط عشوائي: بين سنّين في منتصف بياض الشق، وبين قائمين تحت شرطة في منتصف البياض بينهما، وقاعدة الحوض حيث ما زالت مسطحة. ما يأتي معها من حبر غير متصل يُترك.',
    nums: { 'عدد القطع': Object.keys(s.P).filter(n => s.P[n] && s.P[n].m).length, 'نصف الارتفاع': f1(s.ySplit), 'السطر اللاتيني': s.lat ? 'نعم، يُنزل ' + f1(-s.lat.dy) : 'لا' } });
  if (s.noStems) throw new Error(NOT_LINES + ' لم أجد فيه قوائم مستقيمة واقفة.');
  s.missing = [!s.gamma && 'قائماً بشرطة إلى اليمين «Γ»', !s.kor && 'قائماً بشرطة إلى اليسار «ㄱ»', !s.tailStem && 'ذيلاً نازلاً', !s.teeth.length && 'أسناناً'].filter(Boolean);
  if (s.missing.length) s.steps.push({ id: 'missing', title: 'ما لم أجده في الشعار', text: 'لم أجد في هذا الشعار ' + s.missing.join(' ولا ') + '. الحروف التي تحتاج هذه الأجزاء تظهر بالأحمر من الخط المرجعي، ولا تُخفى، والباقي يُبنى من قطع الشعار.', nums: {} });
  let ref = null, M = {};
  if (o.drawText && o.fonts && o.fonts.length && o.word) {
    const ranked = o.logoText ? rankFonts(s, o.logoText, o.fonts, o.drawText) : [];
    const font = (o.font && ranked.find(r => r.id === o.font)) || ranked[0] || Object.assign({ px: (s.B - s.T) / 0.48 }, o.fonts[0]);
    ref = writeRef(s, o.word, font, o.drawText); M = refMeasures(s, ref); s.ranked = ranked; s.ref = ref; s.meas = M; s.font = font; s.drawText = o.drawText;
    readRef(s, ref); M.letters = ref.letters;
    if (o.logoText) { try { s.logoLetters = logoLetters(s, o.logoText, font, o.drawText); logoShapes(s); } catch (e) { s.logoLetters = []; }
      if (s.logoLetters.length) s.logoStep = { id: 'logoletters', title: 'حروف الشعار نفسه مقروءة بخطوطها', text: 'تُكتب كلمة الشعار بالخط المرجعي، وتُمدّ على عرض الشعار. كل قطعة من حبر الشعار تذهب إلى مجموعة الحروف المتصلة التي فوقها، وداخل المجموعة يُفصل الحرفان حيث يكون الحبر بينهما أرفع: خط الوصل على السطر، على ميل الشعار، قرب موضع الفصل في المرجع، ولا يُقطع أبداً عمود يمر بعين مغلقة. النقاط والهمزات تذهب إلى الحرف الذي تحتها أو فوقها. ثم يُقرأ كل حرف بخطوطه بالقراءة نفسها التي تُقرأ بها حروف المرجع. الحرف الذي في الشعار يؤخذ كاملاً ويُقطع منه خط وصله، والرأس «ㄱ» يؤخذ من حرف فيه (كالدال) للحاء، ومقلوباً «Γ» للعين، والعين المغلقة وحدها (كالميم) للواو.',
        nums: Object.fromEntries(s.logoLetters.map(q => [q.ch + ' (' + ({ iso: 'منفرد', ini: 'أول', med: 'وسط', fin: 'آخر' })[q.form] + ')', q.said])) }; }
    // the proportion, as the designer gives it: by the spacing between one letter and the next. The logo's own word is written
    // with the reference at the same size; the white between its letters that do not join, set against the logo's own letter gap,
    // says how much tighter (or looser) the logo is than the reference. The lengths the reference gives the letters' parts (ع's arm,
    // ح's head, the bowl) are taken in that proportion; the space between words stays the reference's.
    let ratio = 1, rg = null;
    if (o.logoText) { const lr = writeRef(s, o.logoText, font, o.drawText), lm = refMeasures(s, lr), g = [], LL = s.logoLetters || [];
      // the logo's letter gap, read again between its own letters that do not join (where they were found): an upright's
      // neighbour may be in the same letter, or cross it, as in a lam-alef
      const yN = [s.T - 1.3 * s.S, s.B - 0.45 * s.t], vls = [];
      if (LL.length === lr.letters.length) for (let i = 0; i + 1 < lr.letters.length; i++) { const a = lr.letters[i], b = lr.letters[i + 1], qa = LL[i], qb = LL[i + 1];
        if (a.jn || b.i - a.i > 1 || qa.lig || qb.lig || qa.p.empty || qb.p.empty) continue;
        const vl = gapBetween(bodyOf(qa.p), bodyOf(qb.p), yN[0], yN[1]); if (vl != null && vl > 0) vls.push(vl); }
      // the uprights are read on the line and are the finer measure where both agree; where they do not, the letters are right
      if (vls.length && Math.abs(median(vls) - s.LG) > 0.2 * s.S) { s.LGstems = s.LG; s.LG = median(vls); }
      // the space between words, where the logo has two: its own white between the last letter of one word and the first of the next
      const wls = []; if (LL.length === lr.letters.length) for (let i = 0; i + 1 < lr.letters.length; i++) { const a = lr.letters[i], b = lr.letters[i + 1], qa = LL[i], qb = LL[i + 1];
        if (b.i - a.i < 2 || qa.p.empty || qb.p.empty) continue; const v = gapBetween(bodyOf(qa.p), bodyOf(qb.p), yN[0], yN[1]); if (v != null && v > s.LG) wls.push(v); }
      // in proportion, as every other gap: the logo's space against the reference's between the same two letters of the logo's
      // word, times the reference's space in the new word (the letters on either side of a space are not the same ones)
      if (wls.length && lm.WG > 0 && M.WG != null) { M.WGref = M.WG; M.WGratio = clamp(median(wls) / lm.WG, 0.4, 2.5); M.WG *= M.WGratio; s.WGlogo = true; }
      for (let i = 0; i + 1 < lr.letters.length; i++) { const a = lr.letters[i], b = lr.letters[i + 1]; if (a.jn || b.i - a.i > 1) continue;
        const v = gapBetween(a.main, b.main, s.T - 1.3 * s.S, s.B - 0.45 * s.t); if (v != null && v > 0) g.push(v); }
      if (g.length && s.LG > 0) { rg = median(g); ratio = s.LG / rg; }
      // and the letters that join: the white above the join between their bodies, in the logo against the reference, pair by pair
      const jr = [], yJ = joinRows(s);
      if (LL.length === lr.letters.length) for (let i = 0; i + 1 < lr.letters.length; i++) { const a = lr.letters[i], b = lr.letters[i + 1], qa = LL[i], qb = LL[i + 1];
        if (!a.jn || b.i - a.i > 1 || qa.lig || qb.lig || qa.p.empty || qb.p.empty || !a.main || !b.main) continue;
        const vr = gapBetween(a.main, b.main, yJ[0], yJ[1]), vl = gapBetween(bodyOf(qa.p), bodyOf(qb.p), yJ[0], yJ[1]);
        if (vr != null && vl != null && vr > 0.2 * s.S && vl > 0) jr.push(vl / vr); }
      if (jr.length) M.jratio = median(jr);
    }
    M.ratio = ratio; M.refGap = rg; M.armRef = M.arm; M.hatRef = M.hat;
    if (M.arm != null) M.arm *= ratio; if (M.hat != null) M.hat *= ratio; if (M.bowl) M.bowl = Object.assign({}, M.bowl, { len: M.bowl.len * ratio });
    const nums = { 'الخط الأقرب': font.name || font.id, 'بُعده عن خطوط الشعار': ranked[0] ? ranked[0].chamfer.toFixed(2) + ' نقطة' : '—', 'الحجم': f1(font.px) };
    nums['المسافة بين حرفين في الشعار'] = f1(s.LG); nums['وفي المرجع'] = M.refGap != null ? f1(M.refGap) : 'لم تُقس (اكتب كلمة الشعار)'; nums['النسبة'] = M.ratio.toFixed(2);
    if (M.arm != null) nums['ذراع العين بعد القائم'] = f1(M.armRef) + ' × ' + M.ratio.toFixed(2) + ' = ' + f1(M.arm); if (M.hat != null) nums['رأس الحاء بعد القائم'] = f1(M.hatRef) + ' × ' + M.ratio.toFixed(2) + ' = ' + f1(M.hat); if (M.WG != null) nums['بين الكلمتين'] = s.WGlogo ? f1(M.WGref) + ' × ' + M.WGratio.toFixed(2) + ' (بنسبة الشعار) = ' + f1(M.WG) : f1(M.WG);
    if (M.bowl) nums['طول الحوض'] = f1(M.bowl.len);
    s.steps.push({ id: 'ref', title: 'الخط المرجعي', text: 'تُكتب كلمة الشعار نفسها بكل خط مرجعي على سطر الشعار وميله، بالحجم الذي يطابقها أكثر، ويُختار الأقرب إلى خطوطها. ثم تُكتب الكلمة الجديدة به وتُفصل حروفها. المرجع لا يُرسم به: يقول أي أجزاء في كل حرف وأين تقع وكم طولها. والطول يؤخذ بنسبة الشعار إلى المرجع في المسافة بين الحرف والآخر: يُقاس البياض بين حرفين غير متصلين في كلمة الشعار مكتوبةً بالمرجع، ويُقسم عليه بياض الشعار نفسه.', nums }); if (s.readStep) s.steps.push(s.readStep); if (s.logoStep) s.steps.push(s.logoStep);
  }
  s.steps.push({ id: 'spacing', title: 'المسافات', text: 'بين الحروف مسافة الشعار نفسه: البياض بين قائمين متجاورين لا يتصلان. وبين الكلمتين مسافة الخط المرجعي بالحجم نفسه، بنسبة مسافة الشعار بين كلمتيه إلى مسافة المرجع بين الحرفين أنفسهما إن كان في الشعار كلمتان.',
    nums: Object.assign({ 'بين الحروف (من الشعار)': f1(s.LG) }, s.WGlogo ? { 'بين الكلمتين (بنسبة الشعار)': f1(M.WG) } : { 'بين الكلمتين (من المرجع)': f1(M.WG != null ? M.WG : 2.2 * s.S) }) });
  const variants = {};
  for (const v of ['box', 'loop']) { if (!(v === 'box' ? s.P.arch && s.P.footLow && s.P.tail : s.P.latLoop)) continue; const out = compose(s, o.word || '', M, { waw: v }); variants[v] = { out, pic: render(s, out) }; }
  if (!Object.keys(variants).length) { const out = compose(s, o.word || '', M, { waw: 'none' }); variants.parts = { out, pic: render(s, out) }; }
  // of two ways to make a letter (و from the arch, or from a Latin loop), the one closer to the reference's letter: the two set on
  // the same line with their right ends together, their overlap over their union
  const overlap = (a, b) => { const dx = box(b)[1] - box(a)[1]; let both = 0, na = 0, nb = 0;
    for (let y = 0; y < a.m.h; y++) for (let x = 0; x < a.m.w; x++) if (a.m.a[y * a.m.w + x]) { na++; if (inkAt(b, a.x0 + x + dx, a.y0 + y)) both++; }
    for (let i = 0; i < b.m.a.length; i++) nb += b.m.a[i]; return both / Math.max(1, na + nb - both); };
  let pick = null, best = -1;
  for (const [v, V] of Object.entries(variants)) { const wb = V.out.built.find(x => 'وؤ'.includes(x.L.ch)), rl = wb && ref ? ref.letters.find(r => r.i === wb.L.i) : null;
    if (!wb || !rl || !wb.pieces.length) continue; V.close = overlap(union(wb.pieces), rl.main || rl.p); if (V.close > best) { best = V.close; pick = v; } }
  s.variants = variants; s.pick = o.waw && variants[o.waw] ? o.waw : pick || Object.keys(variants)[0];
  if (pick && Object.keys(variants).length > 1) s.steps.push({ id: 'choose', title: 'اختيار الأقرب إلى المرجع', text: 'حين يمكن بناء حرف من جزأين مختلفين في الشعار، يُبنى بالاثنين ويُختار الأقرب إلى حرف الخط المرجعي: يوضع كل منهما على السطر وطرفاهما الأيمنان معاً، ويُقاس ما يتطابق منهما.',
    nums: Object.fromEntries(Object.entries(variants).filter(([, V]) => V.close != null).map(([v, V]) => [({ box: 'و من القوس', loop: 'و من عروة g' })[v] || v, R(100 * V.close) + '٪'])) });
  const cur = variants[s.pick];
  if (cur) { const b = cur.out.built, own = b.filter(x => x.fromLogo).length;
    s.steps.push({ id: 'letters', title: 'كل حرف بخطوطه', text: 'من اليمين: كل حرف من الأجزاء التي تتطلبها خطوطه، ممدودة على ميلها أو على خطها فقط، دون تكبير أو ثني أو تدوير.', nums: { 'من قطع الشعار': own + ' من ' + b.length } });
    s.steps.push({ id: 'word', title: 'الكلمة', text: 'تُوضع الحروف بمسافات الشعار، ويُوصل المتصل منها على السطر بخط القاعدة الرفيع، ويُقصّ الذيل حيث ينزل الحرف التالي ويُختم بطرف مستدير، ثم النقاط.', nums: { 'العرض': f1(cur.pic.W), 'الوقت': ((Date.now() - t0) / 1000).toFixed(1) + ' ث' } }); }
  return s;
}

/* ---------------------------------------------------------------- 11: each reference letter read by lines */
/* The ink's middle line, cut into straight strokes where it turns: the same reading for any letter of any font. */
const HY = Math.hypot;
const sh = (B, SL, y) => R((B - y) * SL);

/* ---------- frames */
function upright(p, B, SL) { return shear(p, B, SL, -1); }
function slanted(p, B, SL) { return shear(p, B, SL, 1); }
function shear(p, B, SL, sg) {
  let x0 = Infinity, x1 = -Infinity;
  for (let y = 0; y < p.m.h; y++) { const d = sg * sh(B, SL, p.y0 + y); x0 = Math.min(x0, p.x0 + d); x1 = Math.max(x1, p.x0 + p.m.w + d); }
  const m = bm(x1 - x0, p.m.h);
  for (let y = 0; y < p.m.h; y++) { const o = p.x0 + sg * sh(B, SL, p.y0 + y) - x0; m.a.set(p.m.a.subarray(y * p.m.w, (y + 1) * p.m.w), y * m.w + o); }
  return { m, x0, y0: p.y0, src: p.src };
}

/* ---------- distance to the white (3-4 chamfer, /3 = pixels) */
function dist(m) {
  const { w, h, a } = m, d = new Float32Array(w * h), BIG = 1e9;
  for (let i = 0; i < w * h; i++) d[i] = a[i] ? BIG : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : d[y * w + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4); }
  for (let i = 0; i < w * h; i++) d[i] /= 3;
  return d;
}

/* ---------- the middle line of the ink (Zhang-Suen thinning) */
function thin(m) {
  const w = m.w + 2, h = m.h + 2, a = new Uint8Array(w * h);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) a[(y + 1) * w + x + 1] = m.a[y * m.w + x];
  let live = []; for (let i = 0; i < w * h; i++) if (a[i]) live.push(i);
  for (let changed = true; changed;) { changed = false;
    for (let pass = 0; pass < 2; pass++) { const del = [];
      for (const i of live) { if (!a[i]) continue;
        const p2 = a[i - w], p3 = a[i - w + 1], p4 = a[i + 1], p5 = a[i + w + 1], p6 = a[i + w], p7 = a[i + w - 1], p8 = a[i - 1], p9 = a[i - w - 1];
        const n = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9; if (n < 2 || n > 6) continue;
        const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
        if (A !== 1) continue;
        if (pass === 0 ? (p2 && p4 && p6) || (p4 && p6 && p8) : (p2 && p4 && p8) || (p2 && p6 && p8)) continue;
        del.push(i); }
      for (const i of del) a[i] = 0; if (del.length) changed = true; }
    live = live.filter(i => a[i]); }
  const o = bm(m.w, m.h); for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) o.a[y * m.w + x] = a[(y + 1) * w + x + 1];
  return o;
}

const N8 = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];   // 4-neighbours first
const RING = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
/* the graph of the middle line: nodes where it ends or branches, edges as pixel paths between them */
function graph(sk) {
  const { w, h, a } = sk, on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && a[y * w + x] === 1;
  const cross = (x, y) => { let c = 0; for (let k = 0; k < 8; k++) { const [dx, dy] = RING[k], [ex, ey] = RING[(k + 1) % 8]; if (!on(x + dx, y + dy) && on(x + ex, y + ey)) c++; } return c; };
  const nb = (x, y) => { let c = 0; for (const [dx, dy] of N8) c += on(x + dx, y + dy); return c; };
  const isNode = new Int32Array(w * h).fill(-1), nodes = [];
  // node pixels: an end (one neighbour) or a branch (three or more crossings); touching node pixels are one node
  const np = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x]) { const n = nb(x, y), c = cross(x, y); if (n <= 1 || c >= 3) np.push(y * w + x); }
  const npSet = new Set(np);
  for (const i of np) { if (isNode[i] >= 0) continue; const id = nodes.length, st = [i], px = []; isNode[i] = id;
    while (st.length) { const j = st.pop(); px.push(j); const x = j % w, y = (j - x) / w;
      for (const [dx, dy] of N8) { const k = (y + dy) * w + x + dx; if (on(x + dx, y + dy) && npSet.has(k) && isNode[k] < 0) { isNode[k] = id; st.push(k); } } }
    let sx = 0, sy = 0; for (const j of px) { sx += j % w; sy += (j - j % w) / w; }
    nodes.push({ id, x: sx / px.length, y: sy / px.length, px, end: px.length === 1 && nb(px[0] % w, (px[0] - px[0] % w) / w) <= 1 }); }
  const seen = new Uint8Array(w * h), edges = [];
  const walk = (startNode, i0, i1) => { const path = [i0, i1]; seen[i1] = 1; let prev = i0, cur = i1;
    for (;;) { if (isNode[cur] >= 0) return { a: startNode, b: isNode[cur], path };
      const x = cur % w, y = (cur - x) / w; let next = -1;
      for (const [dx, dy] of N8) { if (!on(x + dx, y + dy)) continue; const k = (y + dy) * w + x + dx; if (k === prev) continue;
        if (isNode[k] >= 0 && !(isNode[k] === startNode && path.length < 4)) { next = k; break; } }
      if (next < 0) for (const [dx, dy] of N8) { if (!on(x + dx, y + dy)) continue; const k = (y + dy) * w + x + dx; if (k !== prev && isNode[k] < 0 && !seen[k]) { next = k; break; } }
      if (next < 0) return { a: startNode, b: -1, path };
      path.push(next); if (isNode[next] < 0) seen[next] = 1; prev = cur; cur = next; } };
  const trace = () => { for (const nd of nodes) for (const i of nd.px) { const x = i % w, y = (i - x) / w;
    for (const [dx, dy] of N8) { if (!on(x + dx, y + dy)) continue; const k = (y + dy) * w + x + dx;
      if (isNode[k] === nd.id) continue;
      if (isNode[k] >= 0) { if (nd.id < isNode[k] && !edges.some(e => (e.a === nd.id && e.b === isNode[k] || e.b === nd.id && e.a === isNode[k]) && e.path.length <= 2)) edges.push({ a: nd.id, b: isNode[k], path: [i, k] }); continue; }
      if (seen[k]) continue; const e = walk(nd.id, i, k); if (e.b < 0) { e.b = nodes.length; const j = e.path[e.path.length - 1]; nodes.push({ id: e.b, x: j % w, y: (j - j % w) / w, px: [j], end: true }); isNode[j] = e.b; } edges.push(e); } } };
  trace();
  // a closed ring with no node on it: one of its pixels is made a node
  for (let i = 0; i < w * h; i++) if (a[i] && isNode[i] < 0 && !seen[i]) { const id = nodes.length; nodes.push({ id, x: i % w, y: (i - i % w) / w, px: [i], end: false, ring: true }); isNode[i] = id; trace(); }
  for (const e of edges) { let L = 0; for (let q = 1; q < e.path.length; q++) { const p0 = e.path[q - 1], p1 = e.path[q]; L += HY(p1 % w - p0 % w, (p1 - p1 % w) / w - (p0 - p0 % w) / w); } e.len = L; }
  return { w, h, nodes, edges, isNode };
}
/* short twigs the thinning leaves at corners (shorter than the stroke is thick there) are cut off, then the graph made again */
function prune(sk, d, f = 1.0) {
  for (let it = 0; it < 4; it++) { const g = graph(sk); let cut = 0;
    const deg = new Array(g.nodes.length).fill(0); for (const e of g.edges) { deg[e.a]++; deg[e.b]++; }
    for (const e of g.edges) { const [en, jn] = deg[e.a] === 1 ? [e.a, e.b] : deg[e.b] === 1 ? [e.b, e.a] : [-1, -1]; if (en < 0 || deg[jn] < 3) continue;
      const j = g.nodes[jn], dj = d[R(j.y) * sk.w + R(j.x)] || 0; if (e.len < f * dj + 2) { for (const i of e.path) if (g.isNode[i] !== jn) sk.a[i] = 0; cut++; } }
    if (!cut) return g; }
  return graph(sk);
}

/* ---------- straight strokes: each edge cut where it turns (Douglas-Peucker), corners where the direction changes */
function dp(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const rec = (i, j) => { if (j - i < 2) return; const [x0, y0] = pts[i], [x1, y1] = pts[j], L = HY(x1 - x0, y1 - y0) || 1; let best = -1, bi = -1;
    for (let k = i + 1; k < j; k++) { const [x, y] = pts[k], dd = Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / L; if (dd > best) { best = dd; bi = k; } }
    if (best > tol) { keep[bi] = 1; rec(i, bi); rec(bi, j); } };
  rec(0, pts.length - 1); const o = []; for (let i = 0; i < pts.length; i++) if (keep[i]) o.push(i); return o;
}
const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
const cls = u => { const a = Math.abs(Math.atan2(u[1], u[0])) * 180 / Math.PI; return a < 25 || a > 155 ? 'H' : a > 65 && a < 115 ? 'V' : 'D'; };

/* the whole reading: strokes (segments between corners) and corners (vertices with their legs) */
function readStrokes(p, o) {          // p: a piece in the upright frame; o: { S (stroke width), tol }
  const m = p.m, d = dist(m), sk = thin(m), g = prune(sk, d), W = m.w;
  const xy = i => [i % W + p.x0, (i - i % W) / W + p.y0];
  const tol = o.tol || Math.max(2, 0.12 * o.S);
  const verts = g.nodes.map(n => ({ x: n.x + p.x0, y: n.y + p.y0, kind: n.end ? 'end' : 'join', legs: [], node: n.id }));
  const segs = [], own = new Int32Array(m.w * m.h).fill(-1), arc = new Float32Array(m.w * m.h);
  for (const e of g.edges) {
    const pts = e.path.map(xy), idx = dp(pts, tol);
    // corners where the direction really turns (small turns are the same stroke)
    const keep = [idx[0]]; for (let q = 1; q < idx.length - 1; q++) { const a0 = pts[keep[keep.length - 1]], a1 = pts[idx[q]], a2 = pts[idx[q + 1]];
      const u = [a1[0] - a0[0], a1[1] - a0[1]], v = [a2[0] - a1[0], a2[1] - a1[1]], lu = HY(...u) || 1, lv = HY(...v) || 1;
      if (ang([u[0] / lu, u[1] / lu], [v[0] / lv, v[1] / lv]) > 28 * Math.PI / 180) keep.push(idx[q]); }
    keep.push(idx[idx.length - 1]);
    let va = e.a;
    for (let q = 1; q < keep.length; q++) {
      const i0 = keep[q - 1], i1 = keep[q], last = q === keep.length - 1;
      let vb; if (last) vb = e.b; else { vb = verts.length; verts.push({ x: pts[i1][0], y: pts[i1][1], kind: 'bend', legs: [] }); }
      const A = verts[va], Bv = verts[vb], dx = Bv.x - A.x, dy = Bv.y - A.y, L = HY(dx, dy) || 1, u = [dx / L, dy / L];
      const si = segs.length, s = { a: va, b: vb, u, len: L, cls: cls(u), th: 0 };
      // the stroke's own thickness: twice the distance to the white along its middle
      const ths = []; let ac = 0;
      for (let k = i0; k <= i1; k++) { const pi = e.path[k]; if (k > i0) { const pp = e.path[k - 1]; ac += HY(pi % W - pp % W, (pi - pi % W) / W - (pp - pp % W) / W); }
        if (g.isNode[pi] < 0 || k === i0 && q > 1) { own[pi] = si; arc[pi] = ac; } ths.push(2 * d[pi]); }
      ths.sort((x, y) => x - y); s.th = ths[R(ths.length / 2)] || 0;
      segs.push(s); verts[va].legs.push({ s: si, u, len: L, end: 'a' }); verts[vb].legs.push({ s: si, u: [-u[0], -u[1]], len: L, end: 'b' });
      va = vb; }
  }
  // node pixels belong to their node
  const vOwn = new Int32Array(m.w * m.h).fill(-1); g.nodes.forEach((n, ni) => { for (const i of n.px) vOwn[i] = ni; });
  verts.forEach(v => { v.zone = null; });
  return { p, verts, segs, d, sk, own, arc, vOwn, W: m.w, Hh: m.h };
}

const side = u => (Math.abs(u[0]) >= 0.45 ? (u[0] > 0 ? 'right' : 'left') : null);
function readLetter(s, refPiece, Sref) {
  const up = upright(refPiece, s.B, s.SL), B = s.B;
  // dots apart (small, filled, round)
  const Lb = label(up.m), body = bm(up.m.w, up.m.h), dots = [], dotIds = new Set();
  for (let i = 1; i <= Lb.n; i++) { const [xa, xb, ya, yb] = Lb.bx[i], bw = xb - xa, bh = yb - ya;
    if (bw < 1.6 * Sref && bh < 1.6 * Sref && Math.abs(bw - bh) < 0.4 * Math.max(bw, bh) && Lb.sz[i] > 0.72 * bw * bh) { dots.push([up.x0 + (xa + xb) / 2, up.y0 + (ya + yb) / 2]); dotIds.add(i); } }
  for (let i = 0; i < body.a.length; i++) { const l = Lb.lab[i]; if (l && !dotIds.has(l)) body.a[i] = 1; }
  const bp = piece(body, up.x0, up.y0, 'مرجع'); if (bp.empty) return null;
  const G = readStrokes(bp, { S: Sref });
  const V = G.verts, near = 0.6 * Sref;
  // uprights: chains of upright strokes (an upright stroke continues through a bend that keeps it upright)
  const isUp = sg => sg.cls === 'V' || (sg.cls === 'D' && Math.abs(sg.u[1]) > 0.8);
  const used = new Set(), ups = [];
  G.segs.forEach((sg, si) => { if (used.has(si) || !isUp(sg)) return; const chain = [si]; used.add(si);
    for (const dir of [0, 1]) { let v = dir ? sg.b : sg.a; for (;;) { const nx = V[v].legs.find(l => !used.has(l.s) && isUp(G.segs[l.s])); if (!nx || V[v].legs.length > 2 && V[v].kind !== 'bend') break;
      used.add(nx.s); chain.push(nx.s); const o = G.segs[nx.s]; v = o.a === v ? o.b : o.a; } }
    const vs = [...new Set(chain.flatMap(k => [G.segs[k].a, G.segs[k].b]))], ys = vs.map(v => V[v].y);
    const top = vs[ys.indexOf(Math.min(...ys))], bot = vs[ys.indexOf(Math.max(...ys))];
    const len = V[bot].y - V[top].y; if (len < 0.9 * Sref) return;
    ups.push({ segs: chain, top, bot, x: (V[top].x + V[bot].x) / 2, yTop: V[top].y, yBot: V[bot].y }); });
  // what leaves an upright's end, and how far it goes: followed along strokes that are not upright until a free end or an upright
  const follow = (v0, l0) => { let v = v0, l = l0, far = V[v0], low = V[v0].y, steps = 0;
    for (;;) { const sg = G.segs[l.s], w = sg.a === v ? sg.b : sg.a; far = V[w]; low = Math.max(low, V[w].y); if (++steps > 12) break;
      const nx = V[w].legs.find(q => q.s !== l.s && !isUp(G.segs[q.s])); if (!nx || V[w].legs.length > 2) break; v = w; l = nx; }
    return { x: far.x, y: far.y, low }; };
  const around = v => { const set = new Set([v]); for (const l of V[v].legs) { const sg = G.segs[l.s]; if (sg.len < near) set.add(sg.a === v ? sg.b : sg.a); } return [...set]; };
  for (const u of ups) {
    for (const end of ['top', 'bot']) { const out = [];
      for (const v of around(u[end])) for (const l of V[v].legs) { if (u.segs.includes(l.s) || isUp(G.segs[l.s])) continue; const sd = side(l.u), f = follow(v, l);
        if (end === 'bot' && f.low > B + 0.5 * Sref && (!sd || f.low - V[v].y > 0.6 * Math.abs(f.x - V[v].x))) out.push({ kind: 'down', x: f.x, y: f.low });
        else if (sd) out.push({ kind: sd, x: f.x, y: f.y }); }
      const r = out.filter(o => o.kind === 'right'), lf = out.filter(o => o.kind === 'left'), dn = out.filter(o => o.kind === 'down');
      u[end + 'Kind'] = dn.length ? 'down' : r.length && lf.length ? 'both' : r.length ? 'right' : lf.length ? 'left' : 'free';
      u[end + 'R'] = r.length ? Math.max(...r.map(o => o.x)) - u.x : 0; u[end + 'L'] = lf.length ? u.x - Math.min(...lf.map(o => o.x)) : 0;
      if (dn.length) u.tail = dn.reduce((a, b) => (b.y > a.y ? b : a)); } }
  ups.sort((a, b) => b.x - a.x);
  // flat strokes on the line, and how far they reach
  const baseVs = V.filter(v => Math.abs(v.y - (B - 0.25 * Sref)) < 0.9 * Sref), base = baseVs.length ? [Math.min(...baseVs.map(v => v.x)), Math.max(...baseVs.map(v => v.x))] : null;
  // a bowl: a stroke under the line that rises again at its left (its lowest point and its reach)
  const lowVs = V.filter(v => v.y > B + 0.4 * Sref); let bowl = null;
  if (lowVs.length) { const lx = Math.min(...lowVs.map(v => v.x)), rx = Math.max(...lowVs.map(v => v.x)), ly = Math.max(...lowVs.map(v => v.y));
    const leftUp = V.some(v => v.x <= lx + 0.3 * Sref && v.y < B - 0.2 * Sref && v.x < rx - 0.8 * Sref);
    if (!ups.some(u => u.botKind === 'down' && Math.abs(u.tail.x - lx) < Sref) || leftUp) bowl = { x0: lx, x1: rx, y: ly, rises: leftUp }; }
  // closed counters: white not reaching the picture's side
  const inv = bm(bp.m.w + 2, bp.m.h + 2); for (let y = 0; y < inv.h; y++) for (let x = 0; x < inv.w; x++) { const X = x - 1, Y = y - 1; inv.a[y * inv.w + x] = X < 0 || Y < 0 || X >= bp.m.w || Y >= bp.m.h || !bp.m.a[Y * bp.m.w + X] ? 1 : 0; }
  const Lw = label(inv), loops = []; for (let i = 1; i <= Lw.n; i++) { const [xa, xb, ya, yb] = Lw.bx[i]; if (xa > 0 && ya > 0 && xb < inv.w && yb < inv.h && Lw.sz[i] > 0.15 * Sref * Sref) loops.push([bp.x0 + xa - 1, bp.x0 + xb - 1, bp.y0 + ya - 1, bp.y0 + yb - 1]); }
  return { ups, base, bowl, loops, dots, G, up, bp };
}
/* the reading said in words, as the designer says it */
const KT = { free: '', right: 'وخط أفقي من رأسه إلى اليمين «Γ»', left: 'وخط أفقي من رأسه إلى اليسار «ㄱ»', both: 'وخط أفقي فوقه إلى الجهتين «T»' };
const KB = { free: 'ينتهي حرّاً', right: 'قدمه على السطر إلى اليمين', left: 'قدمه على السطر إلى اليسار', both: 'قدمه على السطر إلى الجهتين', down: 'ينزل تحت السطر ذيلاً' };
function sayLetter(r, s) { if (!r) return '—'; const o = [];
  const H = y => y < s.A + 0.6 * s.S ? 'إلى أعلى خط' : y < s.T + 0.5 * s.S ? 'إلى خط القوائم' : y < s.T2 + 0.9 * s.S ? 'إلى رؤوس الأسنان' : 'قصير';
  r.ups.forEach((u, i) => o.push(`قائم ${r.ups.length > 1 ? (['أول', 'ثانٍ', 'ثالث', 'رابع'][i] || i + 1) + ' ' : ''}${H(u.yTop)} ${KT[u.topKind]}، ${KB[u.botKind]}`.replace(/\s+/g, ' ')));
  if (r.bowl) o.push('حوض تحت السطر'); if (r.loops.length) o.push(r.loops.length === 1 ? 'عين مغلقة' : r.loops.length + ' عيون مغلقة'); if (r.dots.length) o.push(r.dots.length + ' نقاط'.replace('1 نقاط', 'نقطة'));
  if (!r.ups.length && r.base) o.push('خط على السطر'); return o.join('؛ ') || 'لا قوائم';
}

return { write, toSVG, read, logoLetters, ownLetter, readingGap, findParts, cutParts, compose, render, kindOf, readLetter, readRef, buildByLines, sayLetter, readStrokes, upright, slanted, forms, toArabic, refPiece, rankFonts, writeRef, refMeasures, latinParts, lengthenUp, lengthenDown, stretch, endBar, cutTail, bar, gapBetween, toLeftOf, rows, _: { dist, thin, valley, notchLine, flatBase, minus, region, joinedTo, rowRuns, sx, slantX, findStems, bm, piece, union, place, box, edge, label, unslant, upscale, otsu, mode, median, runsOf, inkAt } };
})();
if (typeof module !== 'undefined') module.exports = LINES;
