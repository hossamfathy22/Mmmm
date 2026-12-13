// ============================================================================
// glyphlearn.js — تعلّم أشكال الحروف من الشعار المرفوع
//
// المستخدم يكتب نص الشعار كما في الصورة ← يُركّب النص بقانون الشعار ليعرف المحرك
// ترتيب الحروف وأشكالها (أول/وسط/آخر/منفرد) ونسب عروضها ← كل جزء متصل في الصورة يُقابَل
// بجزء الكلمة الذي يناظره (إن تطابق العدد) ← تُوزَّع حدود الحروف على عرض الجزء ثم يُصحَّح
// كل حدّ إلى أرفق عمود حبر قريب عند السطر (الوصلات رفيعة، أجسام الحروف سميكة) ← الجرّة
// التي يقع معظمها في حرف واحد تُنسب إليه كاملة، وإلا قُطعت عند الحدود ← تُنقل إلى نظام
// الحرف: الدخول (0,0) والخروج (−adv,0) ← تُحفظ في مكتبة اليد بمفتاح skel:form، فيكتب
// المحرك أي نص بحروف الشعار نفسها، وما لم يرد في الشعار يُرسم بشكل المحرك بقانون الشعار.
// ============================================================================
import { composeLine } from './composer.js';
import { shapeLine } from './shaping.js';
import { glyphGeometry } from './letters.js';
import { sampleSkeleton, rdp, DEG } from './geom.js';
import { fitOpen, segmentsToNodes } from './fit.js';

export const FORM_AR = { iso: 'منفرد', init: 'أول', med: 'وسط', fin: 'آخر' };
const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lenOf = (pts) => pts.reduce((L, q, k) => L + (k ? D(q, pts[k - 1]) : 0), 0);

/** polyline → editable nodes (fitted Béziers); keeps the measured width when present */
function toNodes(pts) {
  let out;
  const simp = rdp(pts, 0.01);
  if (simp.length < 3) out = simp.map((p) => ({ x: p.x, y: p.y }));
  else {
    const segs = fitOpen(simp, 0.025);
    out = segs.length ? segmentsToNodes(segs) : simp.map((p) => ({ x: p.x, y: p.y }));
  }
  if (pts.some((p) => p.w > 0)) out.forEach((nd) => { let b = pts[0], bd = Infinity; for (const p of pts) { const d = D(p, nd); if (d < bd) { bd = d; b = p; } } if (b.w > 0) nd.w = +b.w.toFixed(3); });
  return out;
}
/** move one end node (and its handle) to a target point */
function snapEnd(nodes, atStart, to) {
  const i = atStart ? 0 : nodes.length - 1;
  const nd = nodes[i], dx = to.x - nd.x, dy = to.y - nd.y;
  const o = { ...nd, x: to.x, y: to.y };
  if (nd.hi) o.hi = { x: nd.hi.x + dx, y: nd.hi.y + dy };
  if (nd.ho) o.ho = { x: nd.ho.x + dx, y: nd.ho.y + dy };
  nodes[i] = o;
}

/**
 * @param {object} o
 *   text      — the logo's text as written in the image (one line)
 *   strokes   — image pen strokes in design units (baseline y=0), linked copies resolved; may carry comp
 *   dna       — the logo's law (alef height, slant …)
 *   colInk(x) — optional: ink amount of the image column at design x near the baseline (to place the cuts)
 * @returns {{variants, glyphs, cuts, mode, warnings}}
 */
export function learnGlyphs(o) {
  const raw = (o.text || '').trim();
  if (!raw) throw new Error('اكتب نص الشعار كما هو في الصورة');
  const warnings = [];
  const lines = raw.split(/\n/).filter((l) => l.trim());
  if (lines.length > 1) warnings.push('يُتعلّم السطر الأول فقط — للشعار متعدد الأسطر ارفع كل سطر وحده');
  const text = lines[0].replace(/\s+/g, ' ').trim();
  const dna = o.dna;
  const tan = Math.tan((dna.slant || 0) * DEG);
  const unshear = (q) => ({ ...q, x: q.x - q.y * tan });

  // ---- the template: same text with the logo's law (no shear — the image is un-sheared instead)
  const tpl = composeLine(text, dna, { harakat: false });
  const flat = [];
  shapeLine(text).forEach((w) => w.forEach((part) => { const pi = flat.length ? flat[flat.length - 1].part + 1 : 0; part.forEach((g) => flat.push({ ...g, part: pi })); }));
  const tg = tpl.glyphs.map((g, i) => ({ ...g, sh: flat[i] || {}, part: flat[i]?.part ?? 0 }));
  if (!tg.length) throw new Error('لم أتعرف على حروف عربية في النص');

  // ---- image pieces
  const body = o.strokes.filter((s) => s.kind !== 'dot' && s.kind !== 'shape' && !s.hidden && s.n?.length > 1);
  if (!body.length) throw new Error('لا توجد جرّات من الصورة — اختر الناتج «جرّات بالقلم» ثم «حلّل وابنِ»');
  const polys = body.map((s) => ({ s, comp: s.comp, p: sampleSkeleton(s.n, { step: 0.04, closed: !!s.closed }).map((q) => unshear({ x: q.x, y: q.y, w: q.w })) }));
  const dots = o.strokes.filter((s) => s.kind === 'dot' && !s.hidden && s.n?.length).map((s) => unshear({ x: s.n.reduce((a, q) => a + q.x, 0) / s.n.length, y: s.n.reduce((a, q) => a + q.y, 0) / s.n.length }));
  const ext = (ps) => { let a = Infinity, b = -Infinity; ps.forEach(({ p }) => p.forEach((q) => { if (q.x < a) a = q.x; if (q.x > b) b = q.x; })); return [a, b]; };
  const extY = (ps) => { let a = Infinity, b = -Infinity; ps.forEach(({ p }) => p.forEach((q) => { if (q.y < a) a = q.y; if (q.y > b) b = q.y; })); return [a, b]; };

  // ---- groups: one per connected part when the image parts match the text parts, else the whole line
  const nParts = tg[tg.length - 1].part + 1;
  const byComp = new Map();
  polys.forEach((pp) => { const k = pp.comp ?? 'all'; if (!byComp.has(k)) byComp.set(k, []); byComp.get(k).push(pp); });
  let comps = [...byComp.values()].map((ps) => { const [x0, x1] = ext(ps), [y0, y1] = extY(ps); return { ps, x0, x1, y0, y1, len: ps.reduce((L, pp) => L + lenOf(pp.p), 0) }; });
  const groups = [];
  let mode = 'line';
  if (comps.length > nParts) {
    // the longest pieces are the word parts; a small detached piece (a hamza, a kaf's stroke…) joins the part it
    // sits over; anything big or far (another line, an ornament) is left out
    comps.sort((a, b) => b.len - a.len);
    const main = comps.slice(0, nParts), rest = comps.slice(nParts);
    const minLen = Math.min(...main.map((c) => c.len));
    let dropped = 0;
    rest.forEach((c) => {
      const near = main.map((k) => ({ k, ov: Math.min(c.x1, k.x1) - Math.max(c.x0, k.x0), oy: Math.min(c.y1, k.y1 + 2) - Math.max(c.y0, k.y0 - 2) })).filter((m) => m.ov > -0.5 && m.oy > 0).sort((a, b) => b.ov - a.ov)[0];
      if (!near || c.len > 0.35 * minLen) { dropped++; return; }
      const m = near.k; m.ps.push(...c.ps); m.x0 = Math.min(m.x0, c.x0); m.x1 = Math.max(m.x1, c.x1);
    });
    if (dropped) warnings.push(`تجاهلت ${dropped} قطعة لا تنتمي إلى هذا النص (سطر آخر أو زخرفة)`);
    comps = main;
  }
  if (comps.length === nParts && nParts > 1) {
    mode = 'parts';
    comps.sort((a, b) => b.x1 - a.x1);
    for (let pi = 0; pi < nParts; pi++) groups.push({ gi: tg.map((g, i) => (g.part === pi ? i : -1)).filter((i) => i >= 0), ps: comps[pi].ps, x0: comps[pi].x0, x1: comps[pi].x1 });
  } else {
    if (nParts > 1) warnings.push(`عدد أجزاء الصورة (${comps.length}) لا يطابق أجزاء النص (${nParts}) — قُسّم الشعار بالنسب`);
    const ps = comps.flatMap((c) => c.ps);
    const [x0, x1] = ext(ps);
    groups.push({ gi: tg.map((_, i) => i), ps, x0, x1 });
  }

  // ---- cuts per group
  const cuts = new Array(tg.length + 1);
  const range = []; // per glyph [xl, xr]
  const pieces = tg.map(() => []);
  for (const G of groups) {
    const gs = G.gi.map((i) => tg[i]);
    const tx1 = Math.max(...gs.map((g) => g.x)), tx0 = Math.min(...gs.map((g) => g.x - g.adv));
    const k = (G.x1 - G.x0) / Math.max(1e-6, tx1 - tx0);
    const map = (x) => G.x0 + (x - tx0) * k;
    const cs = [G.x1 + 0.05];
    for (let j = 0; j < gs.length - 1; j++) {
      const a = gs[j], b = gs[j + 1];
      const t = map(((a.x - a.adv) + b.x) / 2);
      const win = 0.38 * Math.min(a.adv, b.adv) * k;
      let best = t;
      if (o.colInk && win > 0.05) {
        let bestV = Infinity;
        const ref = o.colInk(t) + 1;
        for (let x = t - win; x <= t + win; x += 0.04) {
          const v = o.colInk(x) + 0.2 * ref * Math.abs(x - t) / win; // mild pull towards the proportional cut
          if (v < bestV) { bestV = v; best = x; }
        }
      }
      cs.push(Math.max(G.x0 + 0.2, Math.min(cs[cs.length - 1] - 0.2, best)));
    }
    cs.push(G.x0 - 0.05);
    G.gi.forEach((i, j) => { range[i] = [cs[j + 1], cs[j]]; });
    const local = (x) => { for (let j = 0; j < gs.length; j++) if (x <= cs[j] && x >= cs[j + 1]) return j; return x > cs[0] ? 0 : gs.length - 1; };
    G.cs = cs; G.gs = gs; G.local = local;
  }

  // ---- strokes → letters. Arabic letters join only on the baseline, so a stroke is cut only where it crosses a
  // letter boundary near the baseline; elsewhere (a tail sweeping under the next letter, a head overhanging it) it
  // stays whole and belongs to the letter holding most of it.
  const crossAt = (G, p) => { // every boundary crossing of a polyline: {m, j (cut index), X}
    const out = [];
    let cur = G.local(p[0].x);
    for (let m = 1; m < p.length; m++) {
      const j = G.local(p[m].x);
      while (j !== cur) {
        const step = j < cur ? -1 : 1, ci = step < 0 ? cur : cur + 1, c = G.cs[ci];
        const A = p[m - 1], B = p[m], t = Math.min(1, Math.max(0, (c - A.x) / ((B.x - A.x) || 1e-9)));
        out.push({ m, ci, X: { x: c, y: A.y + (B.y - A.y) * t, w: A.w } });
        cur += step;
      }
    }
    return out;
  };
  const work = []; // strokes that span letters
  for (const G of groups) {
    for (const { s, p } of G.ps) {
      const counts = new Array(G.gs.length).fill(0);
      p.forEach((q) => counts[G.local(q.x)]++);
      const top = counts.indexOf(Math.max(...counts));
      if (counts[top] >= 0.75 * p.length) { pieces[G.gi[top]].push({ s, pts: p }); continue; }
      work.push({ G, s, p, xs: crossAt(G, p) });
    }
  }
  // the join height: at each boundary the crossing nearest the common join line
  const byCut = new Map();
  work.forEach((w) => w.xs.forEach((x) => { const k = w.G.gi[0] + ':' + x.ci; if (!byCut.has(k)) byCut.set(k, []); byCut.get(k).push(x.X.y); }));
  const med = (L) => { const q = L.slice().sort((a, b) => a - b); return q.length ? q[q.length >> 1] : null; };
  const singles = [...byCut.values()].filter((L) => L.length === 1).map((L) => L[0]);
  const ref = med(singles) ?? 0;
  const yb = med([...byCut.values()].map((L) => L.reduce((b, y) => (Math.abs(y - ref) < Math.abs(b - ref) ? y : b)))) ?? 0;
  const tolJ = 1.3;
  for (const { G, s, p, xs } of work) {
    const joins = xs.filter((x) => Math.abs(x.X.y - yb) <= tolJ);
    let from = 0, start = null;
    const emit = (end, endPt) => {
      const run = [...(start ? [start] : []), ...p.slice(from, end), ...(endPt ? [endPt] : [])];
      if (run.length < 2) return;
      const counts = new Array(G.gs.length).fill(0);
      run.forEach((q) => counts[G.local(q.x)]++);
      pieces[G.gi[counts.indexOf(Math.max(...counts))]].push({ s, pts: run, cut: true });
    };
    for (const x of joins) { emit(x.m, x.X); from = x.m; start = x.X; }
    emit(p.length, null);
  }

  // ---- the joins sit on the baseline: move it to y = 0
  const y0 = byCut.size ? yb : 0;
  if (Math.abs(y0) > 0.05) { pieces.forEach((L) => L.forEach((pc) => { pc.pts = pc.pts.map((q) => ({ ...q, y: q.y - y0 })); })); dots.forEach((d) => { d.y -= y0; }); }

  // ---- each glyph → a hand variant
  const variants = {};
  const glyphs = [];
  tg.forEach((g, i) => {
    const [xl, xr] = range[i];
    const adv = +(xr - xl).toFixed(3);
    const key = `${g.skel}:${g.form}`;
    const info = { ch: g.ch, form: g.form, formAr: FORM_AR[g.form], key, x0: xl, x1: xr };
    glyphs.push(info);
    const ps = pieces[i].filter((pc) => lenOf(pc.pts) > 0.3);
    if (!ps.length) { info.skip = 'لم أجد له جرّات'; return; }
    if (variants[key]) { info.dup = true; return; } // the first occurrence wins
    const loc = ps.map((pc) => pc.pts.map((q) => ({ x: q.x - xr, y: q.y, w: q.w })));
    const entry = { x: 0, y: 0 }, exit = { x: -adv, y: 0 };
    const needIn = g.form === 'med' || g.form === 'fin', needOut = g.form === 'init' || g.form === 'med';
    // the main stroke: the piece (and direction) that best links the joins; isolated → the longest
    let best = null;
    loc.forEach((pts, k) => {
      for (const flip of [false, true]) {
        const P = flip ? pts.slice().reverse() : pts;
        const a = P[0], b = P[P.length - 1];
        let cost;
        if (needIn || needOut) cost = (needIn ? D(a, entry) : 0) + (needOut ? D(b, exit) : 0) - 0.05 * lenOf(P);
        else cost = -lenOf(P) + (flip ? (a.x < b.x ? -0.01 : 0.01) : 0); // isolated: prefer drawing right → left
        if (!best || cost < best.cost) best = { k, cost, P };
      }
    });
    const strokes = loc.map((pts, k) => {
      const isMain = k === best.k;
      let nodes = toNodes(isMain ? best.P : pts);
      if (isMain) {
        if (needIn) { if (D(nodes[0], entry) > 1.2) nodes = [{ x: 0, y: 0, ...(nodes[0].w ? { w: nodes[0].w } : {}) }, ...nodes]; else snapEnd(nodes, true, entry); }
        if (needOut) { const L = nodes[nodes.length - 1]; if (D(L, exit) > 1.2) nodes = [...nodes, { x: -adv, y: 0, ...(L.w ? { w: L.w } : {}) }]; else snapEnd(nodes, false, exit); }
      }
      return { n: nodes, main: isMain ? 1 : 0, name: `${g.ch} (${FORM_AR[g.form]}) من الشعار`, order: isMain ? 0 : k + 1 };
    });
    // anchors: top/bottom from the geometry; dots from the image dots over this letter, else the built-in ones stretched
    let top = { x: -adv / 2, y: -Infinity }, bottom = { x: -adv / 2, y: Infinity };
    strokes.forEach((s) => s.n.forEach((q) => { if (q.y > top.y) top = { x: q.x, y: q.y }; if (q.y < bottom.y) bottom = { x: q.x, y: q.y }; }));
    top = { x: top.x, y: top.y + 0.9 }; bottom = { x: bottom.x, y: bottom.y - 0.9 };
    const bi = glyphGeometry(g.skel, g.form, dna, { builtin: true });
    const kx = adv / Math.max(0.05, bi.adv);
    const dotsA = bi.dots ? Object.fromEntries(Object.entries(bi.dots).map(([kk, p]) => [kk, { x: p.x * kx, y: p.y }])) : undefined;
    // keep the stretched built-in anchors clear of the learned strokes (a deeper bowl, a taller tooth)
    if (dotsA) {
      const pts = strokes.flatMap((st) => sampleSkeleton(st.n, { step: 0.1 }));
      for (const [kk, a] of Object.entries(dotsA)) {
        const near = pts.filter((q) => Math.abs(q.x - a.x) < 0.9);
        if (!near.length) continue;
        if (kk === 'above') { const yMax = Math.max(...near.filter((q) => q.y < a.y + 1.5).map((q) => q.y), -Infinity); if (yMax > a.y - 1.1) a.y = yMax + 1.1; }
        if (kk === 'below') { const yMin = Math.min(...near.filter((q) => q.y > a.y - 1.5).map((q) => q.y), Infinity); if (yMin < a.y + 1.1) a.y = yMin - 1.1; }
      }
    }
    if (g.sh.dots && dotsA) {
      const mine = dots.filter((d) => d.x <= xr && d.x >= xl);
      const side = g.sh.dots.side;
      const L = mine.filter((d) => (side === 'above' ? d.y > 0.5 : d.y < 0.5));
      if (L.length) {
        // the composer's anchor is the centre of the dot row nearest the letter (the third dot goes beyond it)
        const ys = L.map((d) => d.y);
        const y = side === 'above' ? Math.min(...ys) : side === 'below' ? Math.max(...ys) : ys.reduce((a, b) => a + b, 0) / ys.length;
        const row = L.filter((d) => Math.abs(d.y - y) < 0.45);
        const x = row.reduce((a, d) => a + d.x, 0) / row.length - xr;
        const kk = side === 'inside' ? (dotsA.inside ? 'inside' : 'below') : side;
        dotsA[kk] = { x, y };
      }
    }
    variants[key] = { adv, alef: dna.alef, strokes, dots: dotsA, top, bottom, src: 'logo', ch: g.ch, date: new Date().toISOString() };
    info.learned = true;
  });
  const learned = glyphs.filter((g) => g.learned || g.dup).length;
  if (learned < tg.length) warnings.push(`تُعلّم ${learned} من ${tg.length} حرفاً`);
  return { variants, glyphs, cuts: range, mode, warnings, baseline: y0 };
}

/** which letters of a new text will be written with the logo's own letterforms */
export function coverage(text, variants) {
  const out = { logo: [], engine: [] };
  shapeLine(text.replace(/\n/g, ' ')).forEach((w) => w.forEach((part) => part.forEach((g) => {
    const v = variants[`${g.skel}:${g.form}`];
    (v && v.src === 'logo' ? out.logo : out.engine).push(`${g.ch}${g.form === 'iso' ? '' : '(' + FORM_AR[g.form] + ')'}`);
  })));
  return out;
}
