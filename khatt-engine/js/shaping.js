// ============================================================================
// shaping.js — تحليل الاتصال في الكتابة العربية (منفرد/أول/وسط/آخر) والتراكيب
// Arabic joining analysis → sequence of glyph requests {family, form, dots, marks}
// "الرسم + الإعجام": every letter = a base skeleton family (rasm) + dots (i'jam)
// ============================================================================

// family: skeleton family; dots: {n, side:'above'|'below'}; join: 'D' dual | 'R' right-only | 'U' none
export const LETTER_TABLE = {
  'ا': { fam: 'alef', join: 'R' },
  'أ': { fam: 'alef', join: 'R', mark: 'hamzaAbove' },
  'إ': { fam: 'alef', join: 'R', mark: 'hamzaBelow' },
  'آ': { fam: 'alef', join: 'R', mark: 'madda' },
  'ٱ': { fam: 'alef', join: 'R', mark: 'wasla' },
  'ب': { fam: 'beh', join: 'D', dots: { n: 1, side: 'below' } },
  'ت': { fam: 'beh', join: 'D', dots: { n: 2, side: 'above' } },
  'ث': { fam: 'beh', join: 'D', dots: { n: 3, side: 'above' } },
  'ٮ': { fam: 'beh', join: 'D' },
  'ج': { fam: 'jeem', join: 'D', dots: { n: 1, side: 'inside' } },
  'ح': { fam: 'jeem', join: 'D' },
  'خ': { fam: 'jeem', join: 'D', dots: { n: 1, side: 'above' } },
  'د': { fam: 'dal', join: 'R' },
  'ذ': { fam: 'dal', join: 'R', dots: { n: 1, side: 'above' } },
  'ر': { fam: 'reh', join: 'R' },
  'ز': { fam: 'reh', join: 'R', dots: { n: 1, side: 'above' } },
  'س': { fam: 'seen', join: 'D' },
  'ش': { fam: 'seen', join: 'D', dots: { n: 3, side: 'above' } },
  'ص': { fam: 'sad', join: 'D' },
  'ض': { fam: 'sad', join: 'D', dots: { n: 1, side: 'above' } },
  'ط': { fam: 'tah', join: 'D' },
  'ظ': { fam: 'tah', join: 'D', dots: { n: 1, side: 'above' } },
  'ع': { fam: 'ain', join: 'D' },
  'غ': { fam: 'ain', join: 'D', dots: { n: 1, side: 'above' } },
  'ف': { fam: 'feh', join: 'D', dots: { n: 1, side: 'above' } },
  'ڡ': { fam: 'feh', join: 'D' },
  'ق': { fam: 'qaf', join: 'D', dots: { n: 2, side: 'above' } },
  'ك': { fam: 'kaf', join: 'D' },
  'ک': { fam: 'kaf', join: 'D', persian: true },
  'ل': { fam: 'lam', join: 'D' },
  'م': { fam: 'meem', join: 'D' },
  'ن': { fam: 'noon', join: 'D', dots: { n: 1, side: 'above' } },
  'ه': { fam: 'heh', join: 'D' },
  'ة': { fam: 'heh', join: 'R', dots: { n: 2, side: 'above' }, tehMarbuta: true },
  'و': { fam: 'waw', join: 'R' },
  'ؤ': { fam: 'waw', join: 'R', mark: 'hamzaAbove' },
  'ي': { fam: 'yeh', join: 'D', dots: { n: 2, side: 'below' } },
  'ى': { fam: 'yeh', join: 'D' },
  'ئ': { fam: 'yeh', join: 'D', mark: 'hamzaAbove' },
  'ی': { fam: 'yeh', join: 'D' },
  'ء': { fam: 'hamza', join: 'U' },
  'ـ': { fam: 'tatweel', join: 'C' },
  'ﻻ': { fam: 'lamalef', join: 'R' },
};

// in initial/medial forms noon & yeh take the beh tooth (same rasm)
const TOOTH_FAMILIES = new Set(['noon', 'yeh']);
// harakat (tashkeel) we keep as marks
const HARAKAT = { 'َ': 'fatha', 'ُ': 'damma', 'ِ': 'kasra', 'ّ': 'shadda', 'ْ': 'sukun', 'ً': 'fathatan', 'ٍ': 'kasratan', 'ٌ': 'dammatan' };

/**
 * Analyse text → array of words; each word → array of "parts" (connected groups);
 * each glyph: { ch, fam, form: 'iso'|'init'|'med'|'fin', dots, mark, harakat:[], index }
 */
export function shapeText(text) {
  const lines = text.split(/\n/);
  return lines.map((line) => shapeLine(line));
}

export function shapeLine(line) {
  const words = [];
  let cur = [];
  const chars = [...line.normalize('NFC')];
  const items = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (HARAKAT[ch]) { if (items.length) items[items.length - 1].harakat.push(HARAKAT[ch]); continue; }
    if (ch === ' ') { items.push({ space: true }); continue; }
    const info = LETTER_TABLE[ch];
    if (!info) { items.push({ unknown: true, ch }); continue; }
    items.push({ ch, ...info, harakat: [] });
  }
  // lam-alef ligature
  const merged = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.fam === 'lam' && items[i + 1] && items[i + 1].fam === 'alef') {
      const al = items[i + 1];
      merged.push({ ch: 'لا', fam: 'lamalef', join: 'R', mark: al.mark, harakat: it.harakat.concat(al.harakat), parts: [it, al] });
      i++;
    } else merged.push(it);
  }
  // joining forms
  for (let i = 0; i < merged.length; i++) {
    const it = merged[i];
    if (it.space || it.unknown) continue;
    const prev = merged[i - 1], next = merged[i + 1];
    const prevJoins = prev && !prev.space && !prev.unknown && (prev.join === 'D' || prev.join === 'C');
    const nextJoins = next && !next.space && !next.unknown && next.join !== 'U';
    const canLeft = it.join === 'D' || it.join === 'C';
    const canRight = it.join !== 'U';
    const r = prevJoins && canRight; // joined to the previous (right side)
    const l = nextJoins && canLeft; // joined to the next (left side)
    it.form = r && l ? 'med' : r ? 'fin' : l ? 'init' : 'iso';
    // family substitution for tooth forms
    it.skel = it.fam;
    if ((it.form === 'init' || it.form === 'med') && TOOTH_FAMILIES.has(it.fam)) it.skel = 'beh';
    if (it.fam === 'qaf' && (it.form === 'init' || it.form === 'med')) it.skel = 'feh';
  }
  // group into words & connected parts
  for (const it of merged) {
    if (it.space) { if (cur.length) words.push(cur); cur = []; continue; }
    cur.push(it);
  }
  if (cur.length) words.push(cur);
  return words.map((w) => {
    const parts = [];
    let part = [];
    w.forEach((g) => {
      if (g.unknown) return;
      part.push(g);
      if (g.form === 'fin' || g.form === 'iso') { parts.push(part); part = []; }
    });
    if (part.length) parts.push(part);
    return parts;
  });
}

export const FORM_NAMES = { iso: 'منفرد', init: 'أول', med: 'وسط', fin: 'آخر' };
