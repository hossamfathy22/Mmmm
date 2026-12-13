// node tools/forms.mjs out.html "letters" '{dna}' — big 4-form grid with skeleton overlay
import { writeFileSync } from 'fs';
import { composeLine } from '../js/composer.js';
import { makeDNA } from '../js/dna.js';
import { sweepStroke, polysToPathData } from '../js/nib.js';
const letters = [...(process.argv[3] || 'بجسصعفكلمهي')].filter((c) => c.trim());
const dna = makeDNA(JSON.parse(process.argv[4] || '{}'));
const pen = { shape: 'ellipse', size: 1, angle: 70, roundness: 0.12, ...(JSON.parse(process.argv[5] || '{}')) };
const S = +(process.env.S || 20);
let svg = '', y = 0;
const rowH = (dna.alef + dna.bowl * 1.4 + 3.5) * S;
for (const L of letters) {
  y += rowH;
  const base = y - (dna.bowl * 1.4 + 1.5) * S;
  const forms = [L, L + 'ـ', 'ـ' + L + 'ـ', 'ـ' + L];
  let xoff = 1300;
  forms.forEach((t) => {
    const c = composeLine(t, dna);
    const X = (p) => xoff - (c.width - p.x) * S;
    let d = '', sk = '';
    c.strokes.forEach((s, i) => {
      const { pieces } = sweepStroke(s.n, pen, { strokeIndex: i });
      d += polysToPathData(pieces, (p) => ({ x: X(p), y: base - p.y * S }));
      sk += `<polyline fill="none" stroke="${s.kind === 'main' ? '#f22' : '#08f'}" stroke-width="1" points="${s.n.map((p) => `${X(p).toFixed(1)},${(base - p.y * S).toFixed(1)}`).join(' ')}"/>`;
      s.n.forEach((p, k) => { sk += `<circle cx="${X(p).toFixed(1)}" cy="${(base - p.y * S).toFixed(1)}" r="${k === 0 ? 3 : 1.6}" fill="${k === 0 ? '#0a0' : (p.c ? '#f80' : '#f22')}"/>`; });
    });
    svg += `<path d="${d}" fill="#222" opacity="0.82"/>${sk}`;
    xoff -= c.width * S + 70;
  });
  svg += `<line x1="0" x2="1400" y1="${base}" y2="${base}" stroke="#9cf" stroke-width="0.7"/><line x1="0" x2="1400" y1="${base - dna.alef * S}" y2="${base - dna.alef * S}" stroke="#fc9" stroke-width="0.7"/>`;
}
writeFileSync(process.argv[2], `<!doctype html><body style="margin:0;background:#fff"><svg width="1400" height="${y + 20}">${svg}</svg></body>`);
