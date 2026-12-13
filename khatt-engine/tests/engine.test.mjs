// node --test tests/ — اختبارات المحرك
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
globalThis.ClipperLib = require('../js/vendor/clipper.js');

const { shapeLine } = await import('../js/shaping.js');
const { composeLine, composeLogo } = await import('../js/composer.js');
const { makeDNA, dnaFromFirstStem } = await import('../js/dna.js');
const { sweepStroke, nibWidthForDirection } = await import('../js/nib.js');
const { unionPolys, ringArea } = await import('../js/boolean.js');
const { fitRing } = await import('../js/fit.js');
const { makeStyle, renderAll, uniteRendered, quantizePolyline, METHODS } = await import('../js/methods.js');
const { InkTracker, fitNib } = await import('../js/videolearn.js');
const { FAMILIES, glyphGeometry } = await import('../js/letters.js');
const { exportSVG } = await import('../js/exporter.js');
const { bezPoint, DEG } = await import('../js/geom.js');

const forms = (t) => shapeLine(t).flat(2).map((g) => g.form);

test('joining forms (التحليل)', () => {
  assert.deepEqual(forms('بشر'), ['init', 'med', 'fin']);
  assert.deepEqual(forms('دار'), ['iso', 'iso', 'iso']);
  assert.deepEqual(forms('شاي'), ['init', 'fin', 'iso']);
  assert.deepEqual(forms('مكة'), ['init', 'med', 'fin']);
  const la = shapeLine('هلا')[0].flat();
  assert.equal(la.length, 2);
  assert.equal(la[1].fam, 'lamalef');
  assert.equal(la[1].form, 'fin');
});

test('every family × form produces valid geometry with baseline joins', () => {
  const dna = makeDNA();
  for (const [fam, f] of Object.entries(FAMILIES)) {
    for (const form of ['iso', 'init', 'med', 'fin']) {
      if (!f[form]) continue;
      const g = glyphGeometry(fam, form, dna, { builtin: true });
      assert.ok(g.adv > 0, `${fam}:${form} adv`);
      const main = g.strokes.find((s) => s.main);
      assert.ok(main, `${fam}:${form} has a main stroke`);
      g.strokes.forEach((s) => s.n.forEach((p) => assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${fam}:${form} finite`)));
      const joinable = !['alef', 'reh', 'waw', 'dal', 'hamza', 'lamalef'].includes(fam) || form === 'fin' || form === 'med';
      if (!joinable) continue;
      if ((form === 'med' || form === 'fin') && fam !== 'hamza') assert.deepEqual([main.n[0].x, main.n[0].y], [0, 0], `${fam}:${form} entry at (0,0)`);
      if ((form === 'init' || form === 'med') && !['alef', 'reh', 'waw', 'dal', 'hamza', 'lamalef'].includes(fam)) {
        const e = main.n[main.n.length - 1];
        assert.ok(Math.abs(e.x + g.adv) < 1e-9 && Math.abs(e.y) < 1e-9, `${fam}:${form} exit at (-adv,0)`);
      }
    }
  }
});

test('connected part = one continuous pen stroke (الجرّة الواحدة)', () => {
  const c = composeLine('بشر', makeDNA());
  const mains = c.strokes.filter((s) => s.kind === 'main');
  assert.equal(mains.length, 1);
  const dots = c.strokes.filter((s) => s.kind === 'dot');
  assert.equal(dots.length, 4); // ب (1) + ش (3)
  // no jumps along the chain
  const n = mains[0].n;
  for (let i = 1; i < n.length; i++) assert.ok(Math.hypot(n[i].x - n[i - 1].x, n[i].y - n[i - 1].y) < 4, 'continuous');
});

test('kashida justification makes lines equal width', () => {
  const dna = makeDNA();
  const L = composeLogo('بسم\nبسمله', dna, { align: 'justify' });
  const xs = (i) => L.strokes.filter((s) => s.line === i && s.kind === 'main').flatMap((s) => s.n.map((p) => p.x));
  const w0 = Math.max(...xs(0)) - Math.min(...xs(0)), w1 = Math.max(...xs(1)) - Math.min(...xs(1));
  assert.ok(Math.abs(w0 - w1) < 1.2, `${w0} vs ${w1}`);
});

test('first-letter law: alef height & slant drive the DNA', () => {
  const d = dnaFromFirstStem({ top: { x: 1, y: 8 }, bottom: { x: 0, y: 0 } });
  assert.ok(Math.abs(d.alef - Math.hypot(1, 8)) < 0.01);
  assert.ok(Math.abs(d.slant - Math.atan2(1, 8) / DEG) < 0.1);
  assert.ok(d.bowl > makeDNA().bowl);
});

test('broad-nib law: swept width matches w(φ)', () => {
  const pen = { shape: 'ellipse', size: 1, angle: 70, roundness: 0.1 };
  for (const phiDeg of [0, 30, 90, 135]) {
    const phi = phiDeg * DEG;
    const nodes = [{ x: 0, y: 0 }, { x: Math.cos(phi) * 10, y: Math.sin(phi) * 10 }];
    const { pieces } = sweepStroke(nodes, pen, {});
    const rings = unionPolys(pieces, { clean: 0 });
    const area = rings.reduce((a, r) => a + Math.abs(ringArea(r.pts)), 0);
    const expected = nibWidthForDirection(phi, 1, 70 * DEG, 0.1);
    // area ≈ width × length (+ nib end caps)
    assert.ok(Math.abs(area / 10 - expected) < 0.1, `φ=${phiDeg}: ${area / 10} vs ${expected}`);
  }
});

test('all methods render & unite without errors', () => {
  const dna = makeDNA();
  const logo = composeLogo('هلا بشر', dna, {});
  for (const m of Object.keys(METHODS)) {
    const rings = uniteRendered(renderAll(logo.strokes, makeStyle({ method: m })));
    assert.ok(rings.length > 0, m);
    assert.ok(rings.reduce((a, r) => a + ringArea(r.pts), 0) > 5, `${m} area`);
  }
});

test('Schneider fitting: a circle becomes few smooth curves', () => {
  const ring = [];
  for (let i = 0; i < 400; i++) { const t = (i / 400) * Math.PI * 2; ring.push({ x: Math.cos(t) * 5, y: Math.sin(t) * 5 }); }
  const segs = fitRing(ring, { error: 0.01 });
  assert.ok(segs.length <= 12, `segments ${segs.length}`);
  for (const s of segs) for (let k = 0; k <= 10; k++) { const p = bezPoint(s[0], s[1], s[2], s[3], k / 10); assert.ok(Math.abs(Math.hypot(p.x, p.y) - 5) < 0.05); }
});

test('kufi quantisation snaps to 45°', () => {
  const pts = []; for (let i = 0; i <= 40; i++) pts.push({ x: i * 0.2, y: Math.sin(i / 8) * 2 });
  const q = quantizePolyline(pts, 45, 0.2);
  for (let i = 1; i < q.length; i++) {
    const a = Math.atan2(q[i].y - q[i - 1].y, q[i].x - q[i - 1].x) / DEG;
    assert.ok(Math.abs(a / 45 - Math.round(a / 45)) < 1e-6, `angle ${a}`);
  }
});

test('SVG export is united, fitted and in pt', () => {
  const logo = composeLogo('شاي', makeDNA(), {});
  const { svg, nodes } = exportSVG(logo.strokes, makeStyle(), { nibPt: 10 });
  assert.match(svg, /^<\?xml/);
  assert.match(svg, /width="[\d.]+pt"/);
  assert.ok(nodes > 10 && nodes < 400, `nodes ${nodes}`);
});

test('video learning recovers the nib angle from synthetic frames', () => {
  // draw a synthetic word with a known nib (60°, 15%) progressively, then learn it back
  const W = 240, H = 140, theta = 60;
  const pen = { shape: 'ellipse', size: 12, angle: theta, roundness: 0.15 };
  const paths = [
    [{ x: 200, y: 40 }, { x: 150, y: 70 }, { x: 90, y: 110 }, { x: 40, y: 100 }],
    [{ x: 60, y: 30 }, { x: 120, y: 30 }, { x: 180, y: 90 }],
    [{ x: 30, y: 60 }, { x: 70, y: 20 }, { x: 110, y: 60 }, { x: 150, y: 20 }],
  ];
  const canvas = new Uint8ClampedArray(W * H * 4).fill(255);
  const tr = new InkTracker(W, H, { ink: [0, 0, 0], tol: 60, minArea: 6 });
  tr.push(canvas.slice(), 0);
  let t = 0;
  const fill = (poly) => {
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    poly.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.ceil(x1)); x++) {
        let pos = 0, neg = 0;
        for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x); if (c > 0) pos++; else if (c < 0) neg++; }
        const inside = !(pos && neg);
        if (inside) { const k = (y * W + x) * 4; canvas[k] = canvas[k + 1] = canvas[k + 2] = 0; }
      }
    }
  };
  for (const path of paths) {
    // y-up for the sweep: flip
    const nodes = path.map((p) => ({ x: p.x, y: H - p.y }));
    const { pieces } = sweepStroke(nodes, pen, { step: 1 });
    const per = 10;
    for (let i = 0; i < pieces.length; i += per) {
      pieces.slice(i, i + per).forEach((pc) => fill(pc.map((p) => ({ x: p.x, y: H - p.y }))));
      tr.push(canvas.slice(), (t += 0.04));
    }
    for (let k = 0; k < 6; k++) tr.push(canvas.slice(), (t += 0.04)); // pen lifted
  }
  const r = tr.result();
  assert.ok(r.strokes.length >= 3, `strokes ${r.strokes.length}`);
  assert.ok(r.nib, 'nib estimated');
  const dA = Math.abs(((r.nib.angle - theta + 90) % 180 + 180) % 180 - 90);
  assert.ok(dA <= 12, `angle ${r.nib.angle} vs ${theta}`);
  assert.ok(Math.abs(r.nib.widthPx - 12) < 3, `width ${r.nib.widthPx}`);
  void fitNib;
});
