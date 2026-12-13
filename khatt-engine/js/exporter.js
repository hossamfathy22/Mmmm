// ============================================================================
// exporter.js — التصدير: SVG موحّد ومنعّم (جاهز لـ Illustrator)، جرّات حيّة، PNG، JSON
// "Expand → Unite → clean nodes" exactly like the end of each video.
// 1 design unit = 1 nib width = nibPt points.
// ============================================================================
import { renderAll, uniteRendered } from './methods.js';
import { fitRing, segmentsToPathData } from './fit.js';
import { toBeziers, bboxOf } from './geom.js';

function boundsOfRings(rings) {
  const pts = rings.flatMap((r) => r.pts);
  return pts.length ? bboxOf(pts) : { x0: 0, y0: 0, x1: 1, y1: 1, w: 1, h: 1 };
}

/** United + fitted outline path data in design units (y-up) */
export function outlineGeometry(strokes, style, { smooth } = {}) {
  const rendered = renderAll(strokes, style);
  const rings = uniteRendered(rendered);
  const fitted = rings.map((r) => ({ hole: r.hole, segs: fitRing(r.pts, { error: smooth ?? style.smooth ?? 0.02 }) }));
  return { rings, fitted, bbox: boundsOfRings(rings) };
}

export function exportSVG(strokes, style, { nibPt = 12, color = '#000000', background = null, margin = 1.5, mode = 'fill', smooth, title = 'logo' } = {}) {
  const { fitted, bbox } = outlineGeometry(strokes, style, { smooth });
  const s = nibPt; // pt per unit
  const W = (bbox.w + margin * 2) * s, H = (bbox.h + margin * 2) * s;
  const T = (p) => ({ x: (p.x - bbox.x0 + margin) * s, y: (bbox.y1 - p.y + margin) * s });
  let d = '';
  let nodes = 0;
  fitted.forEach((f) => { d += segmentsToPathData(f.segs, T, 3); nodes += f.segs.length; });
  const fill = mode === 'outline' ? `fill="none" stroke="${color}" stroke-width="${(style.outline?.stroke ?? 0.08) * s}"` : `fill="${color}" fill-rule="evenodd"`;
  const bg = background ? `<rect width="100%" height="100%" fill="${background}"/>` : '';
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W.toFixed(2)}pt" height="${H.toFixed(2)}pt" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}">\n<title>${escapeXml(title)}</title>\n${bg}<path ${fill} d="${d}"/>\n</svg>\n`;
  return { svg, nodes, width: W, height: H };
}

/** Skeleton strokes as open paths (live strokes — re-apply a calligraphic brush in Illustrator) */
export function exportSkeletonSVG(strokes, { nibPt = 12, margin = 1.5, color = '#000' } = {}) {
  const pts = strokes.flatMap((s) => s.n);
  const b = bboxOf(pts);
  const s = nibPt;
  const W = (b.w + margin * 2) * s, H = (b.h + margin * 2) * s;
  const T = (p) => `${((p.x - b.x0 + margin) * s).toFixed(2)} ${((b.y1 - p.y + margin) * s).toFixed(2)}`;
  let body = '';
  strokes.forEach((st) => {
    if (st.n.length === 1) { body += `<circle cx="${T(st.n[0]).split(' ')[0]}" cy="${T(st.n[0]).split(' ')[1]}" r="${s * 0.4}" fill="${color}"/>\n`; return; }
    const segs = toBeziers(st.n, !!st.closed);
    let d = `M${T(segs[0].p0)}`;
    segs.forEach((g) => { d += ` C${T(g.p1)} ${T(g.p2)} ${T(g.p3)}`; });
    if (st.closed) d += 'Z';
    body += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round" data-name="${escapeXml(st.name || '')}"/>\n`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W.toFixed(2)}pt" height="${H.toFixed(2)}pt" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}">\n<!-- هياكل الجرّات: طبّق عليها فرشاة Calligraphic في Illustrator بنفس الإعدادات -->\n${body}</svg>\n`;
}

/** Rasterise to PNG (browser) */
export async function exportPNG(strokes, style, { pxPerUnit = 40, color = '#000', background = '#ffffff', margin = 1.5 } = {}) {
  const { fitted, bbox } = outlineGeometry(strokes, style);
  const W = Math.ceil((bbox.w + margin * 2) * pxPerUnit), H = Math.ceil((bbox.h + margin * 2) * pxPerUnit);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (background) { g.fillStyle = background; g.fillRect(0, 0, W, H); }
  const T = (p) => ({ x: (p.x - bbox.x0 + margin) * pxPerUnit, y: (bbox.y1 - p.y + margin) * pxPerUnit });
  let d = '';
  fitted.forEach((f) => { d += segmentsToPathData(f.segs, T, 2); });
  g.fillStyle = color;
  g.fill(new Path2D(d), 'evenodd');
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

let DL = null; // claude.ai artifact "downloads" capability, when the page runs as an artifact
try { if (globalThis.claude?.use) globalThis.claude.use('downloads').then((d) => { DL = d; }).catch(() => {}); } catch { /* not an artifact */ }

/** Save a file: the artifact downloads capability when available, a normal browser download otherwise */
export async function download(name, data, type = 'text/plain') {
  if (DL) {
    try { await DL.save({ filename: name, data }); return 'saved'; }
    catch (e) { if (e?.code === 'declined' || e?.code === 'rate_limited') return e.code; }
  }
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return 'browser';
}

function escapeXml(s) { return String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])); }
