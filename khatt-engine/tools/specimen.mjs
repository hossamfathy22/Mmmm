// node tools/specimen.mjs out.html — renders all letter forms (quick visual check)
import { writeFileSync } from 'fs';
import { composeLine } from '../js/composer.js';
import { makeDNA } from '../js/dna.js';
import { sweepStroke, polysToPathData } from '../js/nib.js';

const dna = makeDNA(JSON.parse(process.argv[3] || '{}'));
const pen = { shape: 'ellipse', size: 1, angle: 70, roundness: 0.12, profile: { type: 'none' } };
const samples = (process.argv[4] || '').split('|').filter(Boolean);
const rows = samples.length ? samples : [
  'ا ب ت ث ج ح خ د ذ ر ز',
  'س ش ص ض ط ظ ع غ ف ق',
  'ك ل م ن ه و ي ى ء ة لا',
  'ببب سسس صصص ططط ععع ججج',
  'ففف ققق ككك للل ممم ههه',
  'بنيت لنا يب يد ير يو يا بلا',
  'شاي هلا بشر مكة صنعاء عدن',
];
let svg = '';
const S = +(process.env.S || 9); // px per unit
let y = (dna.alef + 2) * S;
for (const r of rows) {
  const c = composeLine(r, dna);
  let d = '', skel = '';
  c.strokes.forEach((s, i) => {
    const { pieces } = sweepStroke(s.n, pen, { strokeIndex: i });
    d += polysToPathData(pieces, (p) => ({ x: 20 + p.x * S, y: y - p.y * S }));
    skel += `<polyline fill="none" stroke="${s.kind === 'main' ? '#e33' : '#36f'}" stroke-width="0.6" points="${s.n.map((p) => `${(20 + p.x * S).toFixed(1)},${(y - p.y * S).toFixed(1)}`).join(' ')}"/>`;
  });
  svg += `<line x1="0" x2="2000" y1="${y}" y2="${y}" stroke="#cde" stroke-width="0.5"/>`;
  svg += `<path d="${d}" fill="#111" fill-rule="nonzero"/>` + (process.env.SKEL ? skel : '');
  y += (dna.alef + dna.bowl + 4.5) * S;
}
const html = `<!doctype html><html><body style="margin:0;background:#fff"><svg xmlns="http://www.w3.org/2000/svg" width="1400" height="${y}">${svg}</svg></body></html>`;
writeFileSync(process.argv[2] || 'specimen.html', html);
