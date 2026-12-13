// ============================================================================
// guides.js — الأدلة الهندسية التي يبني عليها المصمم الشعار
//   • خطوط المقاييس: السطر، السن، الألف، الحوض، النزول
//   • سلّم النقاط (قياس الألف بعدد النقاط — القاعدة الكلاسيكية)
//   • أدلة الميل المتوازية المنسوخة بمسافات متساوية (فيديو مكة)
//   • أدلة عمودية عند كل قائم (فيديو فيلارية) ، شبكة كوفية
// ============================================================================
import { DEG } from './geom.js';

export function metricGuides(dna, lineH = 0, lines = 1) {
  const out = [];
  for (let i = 0; i < lines; i++) {
    const y0 = -i * lineH;
    out.push({ y: y0, label: 'السطر', kind: 'base' });
    out.push({ y: y0 + dna.tooth, label: 'السن', kind: 'minor' });
    out.push({ y: y0 + dna.alef, label: 'الألف', kind: 'major' });
    out.push({ y: y0 - dna.bowl, label: 'الحوض', kind: 'minor' });
    out.push({ y: y0 - dna.descender, label: 'النزول', kind: 'minor' });
  }
  return out;
}

/** rhombic dot ladder at x (measures the alef in dots) */
export function dotLadder(dna, x, y0 = 0) {
  const n = Math.round(dna.alef);
  const dots = [];
  for (let k = 0; k < n; k++) dots.push({ x: x + (k % 2 ? 0.35 : -0.35), y: y0 + k + 0.5 });
  return dots;
}

/** parallel slant guides covering [x0,x1], spacing in units, angle from vertical (deg) */
export function slantGuides(x0, x1, yb, yt, angleFromVertical, spacing) {
  const out = [];
  const k = Math.tan(angleFromVertical * DEG);
  const sp = Math.max(0.5, spacing);
  for (let x = x0 - (yt - yb) * Math.abs(k) - sp; x <= x1 + sp; x += sp) {
    out.push({ a: { x, y: yb }, b: { x: x + (yt - yb) * k, y: yt } });
  }
  return out;
}

/** vertical guides at each stem (strokes flagged hd = free stem top) */
export function stemGuides(strokes) {
  const xs = [];
  strokes.forEach((s) => {
    if (s.hd && s.n.length) {
      const top = s.n.reduce((m, p) => (p.y > m.y ? p : m), s.n[0]);
      if (top.y > 2) xs.push(top.x);
    }
  });
  return xs;
}
