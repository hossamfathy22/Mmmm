// ============================================================================
// presets.js — إعدادات الفرش كما ظهرت في الفيديوهات حرفياً (Illustrator / FontLab)
// angle = زاوية المحور الأكبر لبيضاوي السن (عكس عقارب الساعة كما في Illustrator)
// roundness = الاستدارة (نسبة السمك الأدنى إلى الأعلى) ، nibPt = الحجم بالنقاط
// ============================================================================

export const BRUSH_PRESETS = [
  { id: 'shay', name: 'شاي / شات', src: 'فيديو 13 — Illustrator', method: 'calligraphic', nibPt: 10, pen: { shape: 'ellipse', angle: 74, roundness: 0.10, angleMode: 'fixed', sizeMode: 'fixed' }, note: 'Angle 74° Fixed, Roundness 10% Fixed, Size 10pt. السين جرّة واحدة، الألف تصعد من الكشيدة.' },
  { id: 'hala', name: 'هلا بشر / على حشيش', src: 'فيديو 14 — Illustrator', method: 'calligraphic', nibPt: 15, pen: { shape: 'ellipse', angle: 68, roundness: 0.12 }, note: 'Angle 68°, Roundness 12%, Size 15pt. نقاط الشين منسوخة من نقطة الباء (Alt-drag).' },
  { id: 'makka', name: 'مكة', src: 'فيديو 8 — Illustrator', method: 'calligraphic', nibPt: 15, pen: { shape: 'ellipse', angle: 40, roundness: 0.15 }, note: 'Angle 40°, Roundness 15%, Size 15pt. خطوط مائلة متوازية منسوخة بإزاحة ثابتة (−10.83mm) وأدلة مائلة.' },
  { id: 'sanaa', name: 'صنعاء / عدن', src: 'فيديو 10 — Illustrator', method: 'calligraphic', nibPt: 15, pen: { shape: 'ellipse', angle: 0, roundness: 0.18 }, note: 'Angle 0°, Roundness 18%, Size 15pt — القوائم سميكة والأفقيات رفيعة (تباين معكوس).' },
  { id: 'azna', name: 'عزنا بطبعنا', src: 'فيديو 12 — Illustrator + Procreate', method: 'calligraphic', nibPt: 15, pen: { shape: 'ellipse', angle: 85, roundness: 0.08 }, note: 'Angle 85°, Roundness 8%, Size 15pt. نسخة كوفية هندسية: سطور متراكبة بمسافة 9.7572mm وتطويل بالكشيدة.' },
  { id: 'owsan', name: 'أوسان (FontLab)', src: 'فيديو 3/9 — FontLab', method: 'calligraphic', nibPt: 12, pen: { shape: 'ellipse', angle: 35, roundness: 0.3 }, note: 'فرشاة FontLab بيضاوية بعرض 120.4 للجسم و 72.22 للخطوط و 46.3 للهمزة. ثم تنظيف النقاط عند القيم القصوى (Smart corner).' },
  { id: 'power', name: 'سباح (Power Nib)', src: 'فيديو 11 — FontLab', method: 'calligraphic', nibPt: 12, pen: { shape: 'ellipse', angle: 60, roundness: 0.12, angleMode: 'follow', followOffset: 75 }, note: 'زاوية السن تتغير عند كل نقطة (المراوح الوردية في FontLab). عدّل زاوية كل نقطة بأداة «زاوية السن».' },
  { id: 'maghzal', name: 'مغزل (ضغط)', src: 'فيديو 1 — Width profile', method: 'pressure', nibPt: 14, pen: { shape: 'round', roundness: 1, profile: { type: 'taper-both', start: 1.4, end: 1.8, min: 0.03 } }, note: 'فرشاة ضغط رفيعة الطرفين، جرّات مقطّعة، النقطة منسوخة.' },
  { id: 'habash', name: 'حبشتكلات (ماركر)', src: 'فيديو 5 — Art brush', method: 'marker', nibPt: 16, pen: { shape: 'ellipse', angle: 45, roundness: 0.5 }, layout: { vertical: false }, note: 'SG Marker Pen Brushes — أسلوب جرافيتي ثم تدوير عمودي.' },
  { id: 'villaria', name: 'فيلارية (أحادي + سيريف)', src: 'فيديو 6', method: 'monoline', nibPt: 12, mono: { width: 0.7, cap: 'butt', join: 'miter', serif: true, serifOver: 0.36, cut: 0 }, dna: { dotStyle: 'square', dot3: 'hat' }, note: 'سمك ثابت، سيريف مسطح بزيادة متساوية 3.6431mm من الجانبين، نقاط مستطيلة، نقطة على شكل ^، أدلة عمودية عند كل قائم.' },
  { id: 'villariaCut', name: 'أحادي بقصّات مائلة', src: 'فيديو 6', method: 'monoline', nibPt: 12, mono: { width: 0.75, cut: 35, join: 'miter' }, dna: { dotStyle: 'square' }, note: 'قصّات نهايات مائلة بزاوية ثابتة لكل الحروف.' },
  { id: 'kufi', name: 'كوفي هندسي', src: 'فيديو 12', method: 'geometric', nibPt: 12, geo: { snap: 45, width: 0.85, radius: 0, chamfer: true }, dna: { dotStyle: 'diamond' }, note: 'زوايا 45° و 90°، شطف، نقاط معينات.' },
  { id: 'jalmood', name: 'جلمود (مضلّع)', src: 'فيديو 7', method: 'faceted', nibPt: 15, pen: { shape: 'ellipse', angle: 70, roundness: 0.2 }, facet: { eps: 0.25, gap: 0.04, round: 0.03 }, note: 'أوجه حادة، فراغات بين القطع، تدوير خفيف للزوايا.' },
  { id: 'calla', name: 'Calla (محيط + كرات)', src: 'فيديو 2', method: 'outline', nibPt: 12, pen: { shape: 'ellipse', angle: 60, roundness: 0.2 }, outline: { ball: 0.45, mode: 'fill' }, note: 'رسم المحيط بالقلم ثم Fill و Pathfinder Unite، تماثل، نهايات كروية.' },
  { id: 'prada', name: 'تعريب لاتيني (سيريف)', src: 'فيديو 4', method: 'latin', nibPt: 12, pen: { shape: 'rect', angle: 8, roundness: 0.22 }, note: 'نسخ السيريف والأقواس والأقطار من الحروف اللاتينية، نقاط مستطيلة. (لا نعيد إنتاج شعارات تجارية — المبدأ فقط).' },
];

export function presetById(id) { return BRUSH_PRESETS.find((p) => p.id === id); }

/** Illustrator brush settings → engine pen (exact mapping) */
export function illustratorToPen({ angle = 0, roundness = 100, sizePt = 10, angleMode = 'fixed', angleVar = 0, roundMode = 'fixed', sizeMode = 'fixed', sizeVarPt = 0 } = {}) {
  return {
    pen: { shape: 'ellipse', size: 1, angle, roundness: roundness / 100, angleMode, angleVar, sizeMode, sizeVar: sizeVarPt / (sizePt || 1) },
    nibPt: sizePt,
  };
}
