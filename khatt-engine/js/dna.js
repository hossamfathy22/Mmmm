// ============================================================================
// dna.js — "الحمض النووي" للأسلوب: القانون الذي يربط كل الحروف بالحرف الأول
// Style DNA: every measurement of every letter is derived from a handful of
// numbers measured in "nuqta" (one nib width). Change the alef height or the
// slant once and every letter follows — the harmony law extracted from the videos:
//   • the first letter (usually alef / the first stem) fixes the height (in dots)
//     and the slant angle; parallel slant guides are then duplicated at equal spacing
//   • teeth, bowls, descenders and the kashida are proportional to that height
//   • one nib (angle + roundness + size) for all strokes of the word
// ============================================================================

export const DEFAULT_DNA = {
  name: 'نسخ حديث (افتراضي)',
  alef: 6, // ارتفاع الألف بالنقاط
  tooth: 1.75, // ارتفاع السن (ب ت ث س)
  bowl: 2.6, // عمق الأحواض تحت السطر (ن ق ل ي)
  descender: 3.2, // نزول ر و م
  body: 5.6, // طول جسم الباء المنفردة
  kashida: 0.0, // تطويل إضافي بين الحروف المتصلة
  join: 0.55, // طول وصلة الخروج الأساسية
  slant: 0, // ميل القوائم (درجات)
  headScale: 1, // مقياس الرؤوس (ف ق م و ه)
  loopOpen: 0.25, // فتحة العيون (ص ط ف) 0 = مغلقة تماما
  seenStyle: 'teeth', // teeth | flat
  yehStyle: 'returning', // returning (راجعة) | flat (مرسلة)
  kafStyle: 'naskh', // naskh | flat (ک مبسوطة)
  alefFoot: 0.25, // ميل/قدم الألف السفلي
  terminal: 'natural', // natural | taper | flat | barb | round
  dotStyle: 'nib', // nib (معين بالقلم) | round | square | diamond | bar
  dot3: 'triangle', // triangle | hat (شرطة + علامة) | bar
  dot2: 'pair', // pair | dash (شرطة مائلة واحدة)
  dotSize: 1, // حجم النقطة بالنسبة لعرض القلم
  dotAngle: -50, // اتجاه دفع القلم عند النقطة (درجات)
  dotGap: 0.35, // المسافة بين النقاط
  partGap: 0.9, // المسافة بين أجزاء الكلمة غير المتصلة
  wordGap: 2.6, // المسافة بين الكلمات
  lineGap: 3.0, // المسافة بين السطور (بالنقاط، فوق ارتفاع الألف)
};

/** Presets that reproduce the proportions seen in the videos */
export const DNA_PRESETS = {
  naskh: { ...DEFAULT_DNA },
  logoModern: { ...DEFAULT_DNA, name: 'شعار حديث (شاي/هلا)', alef: 5.2, tooth: 1.3, bowl: 2.2, descender: 2.8, body: 5.0, join: 0.7, slant: 0, terminal: 'taper' },
  thuluthTall: { ...DEFAULT_DNA, name: 'ثلثي ممشوق', alef: 8, tooth: 1.8, bowl: 3.2, descender: 3.8, body: 6.4, slant: 6, terminal: 'barb' },
  ruqaa: { ...DEFAULT_DNA, name: 'رقعة سريعة', alef: 4, tooth: 0.7, bowl: 2.0, descender: 2.4, body: 4.6, slant: 10, seenStyle: 'flat', yehStyle: 'flat', dot2: 'dash', dot3: 'hat' },
  wideLogo: { ...DEFAULT_DNA, name: 'عريض مبسوط', alef: 4.6, tooth: 1.1, bowl: 2.0, descender: 2.4, body: 7.0, join: 1.2, kashida: 0.6 },
  kufiGrid: { ...DEFAULT_DNA, name: 'كوفي هندسي', alef: 6, tooth: 2, bowl: 2, descender: 2, body: 6, join: 1.0, seenStyle: 'teeth', yehStyle: 'flat', dotStyle: 'diamond' },
};

export function makeDNA(over = {}) {
  return { ...DEFAULT_DNA, ...over };
}

/**
 * القانون: calibrate DNA from the first stroke the designer draws.
 * stem: {top:{x,y}, bottom:{x,y}} in nib units → alef height & slant.
 * The other proportions scale with the alef (classical ratios kept).
 */
export function dnaFromFirstStem(stem, base = DEFAULT_DNA) {
  const dx = stem.top.x - stem.bottom.x, dy = stem.top.y - stem.bottom.y;
  const h = Math.max(1, Math.hypot(dx, dy));
  const slant = Math.atan2(dx, dy) * 180 / Math.PI; // + = leaning right (top to the right)
  const k = h / base.alef;
  return {
    ...base,
    alef: +h.toFixed(2),
    slant: +slant.toFixed(1),
    tooth: +(base.tooth * Math.sqrt(k)).toFixed(2),
    bowl: +(base.bowl * k).toFixed(2),
    descender: +(base.descender * k).toFixed(2),
    body: +(base.body * Math.sqrt(k)).toFixed(2),
  };
}
