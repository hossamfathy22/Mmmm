// node tools/methods-sheet.mjs out.html "text" — the same skeleton in every method
import { writeFileSync } from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
globalThis.ClipperLib = require('../js/vendor/clipper.js');
const { composeLogo } = await import('../js/composer.js');
const { makeDNA } = await import('../js/dna.js');
const { makeStyle, renderAll, uniteRendered, METHODS } = await import('../js/methods.js');
const { fitRing, segmentsToPathData } = await import('../js/fit.js');
const text = process.argv[3] || 'هلا بشر';
const S = +(process.env.S || 16);
let svg = '', y = 0;
const variants = [
  ['calligraphic', {}],
  ['pressure', {}],
  ['marker', {}],
  ['monoline', { mono: { cut: 30 } }],
  ['monoline', { mono: { serif: true, cap: 'butt' } }],
  ['geometric', { geo: { snap: 45 } }],
  ['faceted', {}],
  ['outline', { outline: { ball: 0.45 } }],
  ['latin', { pen: { angle: 10, roundness: 0.25 } }],
];
const dna = makeDNA({ dotStyle: 'nib' });
let col = 0;
for (const [m, over] of variants) {
  const st = makeStyle({ method: m, ...over });
  const d2 = m === 'geometric' ? makeDNA({ dotStyle: 'diamond' }) : dna;
  const logo = composeLogo(text, d2, {});
  const t0 = Date.now();
  const rendered = renderAll(logo.strokes, st);
  const rings = uniteRendered(rendered);
  let d = '', nodes = 0;
  const ox = 30 + (col % 2) * 690, oy = y + (d2.alef + 2.5) * S;
  for (const r of rings) {
    const segs = fitRing(r.pts, { error: 0.02 });
    nodes += segs.length;
    d += segmentsToPathData(segs, (p) => ({ x: ox + p.x * S, y: oy - p.y * S }));
  }
  const ms = Date.now() - t0;
  svg += `<path d="${d}" fill="${m === 'outline' ? 'none' : '#111'}" stroke="${m === 'outline' ? '#111' : 'none'}" fill-rule="evenodd"/>`;
  svg += `<text x="${ox}" y="${oy + (d2.bowl + 2.4) * S}" font-size="13" fill="#c00">${m} ${JSON.stringify(over)} — ${rings.length} rings, ${nodes} segs, ${ms}ms</text>`;
  col++;
  if (col % 2 === 0) y += (d2.alef + d2.bowl + 6) * S;
}
y += (dna.alef + dna.bowl + 6) * S;
writeFileSync(process.argv[2], `<!doctype html><body style="margin:0;background:#fff"><svg width="1400" height="${y}">${svg}</svg></body>`);
