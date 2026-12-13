// ============================================================================
// analyzer.js — محلل الانسجام: هل كل الحروف تتبع قانون الحرف الأول؟
// Measures stems (height in dots, slant), joins on the baseline, dot sizes,
// part spacing and the nib law, and proposes one-click corrections.
// ============================================================================
import { DEG, sampleSkeleton } from './geom.js';
import { nibWidthForDirection } from './nib.js';

export function analyzeHarmony(strokes, dna, style) {
  const report = { items: [], stems: [], score: 100 };
  const stems = [];
  strokes.forEach((s) => {
    if (s.kind === 'dot' || s.kind === 'mark' || s.n.length < 2) return;
    // find long near-vertical runs (stems)
    const sm = sampleSkeleton(s.n, { step: 0.1 });
    let run = [];
    const flush = () => {
      if (run.length > 4) {
        const a = run[0], b = run[run.length - 1];
        const top = a.y > b.y ? a : b, bot = a.y > b.y ? b : a;
        const h = top.y - bot.y;
        if (h > dna.alef * 0.55) stems.push({ id: s.id, h, slant: Math.atan2(top.x - bot.x, h) / DEG, top, bot });
      }
      run = [];
    };
    sm.forEach((q) => { if (Math.abs(q.ty) > 0.9) run.push(q); else flush(); });
    flush();
  });
  report.stems = stems;
  if (stems.length) {
    const first = stems[0];
    const meanSlant = stems.reduce((a, s) => a + s.slant, 0) / stems.length;
    const maxDev = Math.max(...stems.map((s) => Math.abs(s.slant - meanSlant)));
    const hs = stems.map((s) => s.h);
    report.items.push({ ok: true, label: 'الحرف الأول (المرجع)', value: `ارتفاع ${first.h.toFixed(2)} نقطة، ميل ${first.slant.toFixed(1)}°` });
    report.items.push({ ok: maxDev < 2.5, label: 'توازي القوائم', value: `انحراف أقصى ${maxDev.toFixed(1)}° عن المتوسط ${meanSlant.toFixed(1)}°`, fix: maxDev >= 2.5 ? { type: 'slant', value: meanSlant } : null });
    const hv = Math.max(...hs) - Math.min(...hs);
    report.items.push({ ok: hv < 0.6, label: 'تساوي ارتفاع القوائم', value: `من ${Math.min(...hs).toFixed(2)} إلى ${Math.max(...hs).toFixed(2)} نقطة` });
    if (maxDev >= 2.5) report.score -= 15;
    if (hv >= 0.6) report.score -= 10;
  }
  // joins & baseline: entry/exit points of main strokes that touch the baseline must sit exactly on it
  let off = 0, cnt = 0;
  strokes.forEach((s) => {
    if (s.kind !== 'main' || s.n.length < 2) return;
    [s.n[0], s.n[s.n.length - 1]].forEach((p) => { if (Math.abs(p.y) < 0.3) { off = Math.max(off, Math.abs(p.y)); cnt++; } });
  });
  report.items.push({ ok: off < 0.02, label: 'استقامة السطر (نقاط الدخول والخروج)', value: `${cnt} نقطة على السطر، أقصى إزاحة ${off.toFixed(3)}` });
  // dots
  const dots = strokes.filter((s) => s.kind === 'dot');
  if (dots.length > 1) {
    const L = dots.map((d) => d.n.length > 1 ? Math.hypot(d.n[1].x - d.n[0].x, d.n[1].y - d.n[0].y) : 0);
    const dv = Math.max(...L) - Math.min(...L);
    report.items.push({ ok: dv < 0.05 || dots.some((d) => d.name && d.name.includes('شرطة')), label: 'تطابق النقاط (نسخ لا رسم)', value: `${dots.length} نقطة، فرق ${dv.toFixed(3)}` });
  }
  // the nib law
  if (style?.pen && style.method === 'calligraphic') {
    const p = style.pen;
    const thick = nibWidthForDirection((p.angle - 90) * DEG, p.size, p.angle * DEG, p.roundness);
    const thin = nibWidthForDirection(p.angle * DEG, p.size, p.angle * DEG, p.roundness);
    const vert = nibWidthForDirection(90 * DEG, p.size, p.angle * DEG, p.roundness);
    const horz = nibWidthForDirection(0, p.size, p.angle * DEG, p.roundness);
    report.items.push({ ok: true, label: 'قانون السن', value: `أسمك جرّة باتجاه ${(p.angle - 90).toFixed(0)}° = ${thick.toFixed(2)}، أرفعها ${thin.toFixed(2)}، الأفقي ${horz.toFixed(2)}، العمودي ${vert.toFixed(2)}` });
  }
  report.score = Math.max(0, report.score);
  return report;
}
