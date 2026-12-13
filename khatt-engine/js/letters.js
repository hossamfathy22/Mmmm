// ============================================================================
// letters.js — قاعدة معرفة الحروف: الهيكل (المسار)، اتجاه الجرّة، ترتيبها، ونقاط الاتصال
// Parametric skeletons for every Arabic letter family × 4 forms (منفرد/أول/وسط/آخر).
//
// Conventions (y up, unit = nuqta = nib width, baseline y = 0):
//   • a glyph occupies x ∈ [-adv, 0]; we write right → left
//   • joining forms: the MAIN stroke of 'med'/'fin' starts at the entry (0,0);
//     the MAIN stroke of 'init'/'med' ends at the exit (-adv, 0) — horizontal
//     baseline joins, so the composer can chain the main strokes of a connected
//     word-part into ONE continuous pen stroke (as the designer does in the videos)
//   • node list order = the direction the pen travels (الجرّة)
//   • 'c' = sharp corner (pen turns), stroke.hd = stroke starts on a free stem top
//     (gets a barb/شظية when terminal = 'barb')
//   • sub strokes are drawn after the main one (order field)
//
// Ductus observed in the videos (frame-by-frame) is noted next to each family.
// ============================================================================

const P = (x, y, o) => (o ? { x, y, ...o } : { x, y });
const C = (x, y, o) => ({ x, y, c: 1, ...(o || {}) });

// --------------------------------------------------------------- bowls
// Noon-type bowl (ن ل س ص ق) — starts just below the point (x0, 0)
function bowlN(x0, W, d, depthK = 1) {
  const B = d.bowl * depthK, T = d.tooth;
  return [
    P(x0 - 0.02, -0.28 * B),
    P(x0 - W * 0.22, -B * 0.86),
    P(x0 - W * 0.55, -B),
    P(x0 - W * 0.86, -B * 0.74),
    P(x0 - W - 0.02, -B * 0.22),
    P(x0 - W + 0.02, T * 0.38),
    P(x0 - W + 0.16, T * 0.78),
  ];
}
// Jeem-type bowl (ج ح خ ع غ) — big C open to the right, tail ends far right
function bowlJ(x0, y0, d) {
  const B = d.bowl;
  return [
    P(x0 - 0.9, y0 - 0.75),
    P(x0 - 1.75, -B * 0.55),
    P(x0 - 1.45, -B * 1.08),
    P(x0 - 0.2, -B * 1.28),
    P(x0 + 1.15, -B * 1.18),
    P(x0 + 2.0, -B * 0.88),
  ];
}
// long flat body ending with an upturn (ب ف ك منفردة)
function bodyLong(x0, L, d) {
  const T = d.tooth;
  return [
    P(x0 - L * 0.12, -0.04),
    P(x0 - L * 0.55, -0.13),
    P(x0 - L * 0.93, 0.02),
    P(x0 - L - 0.32, T * 0.82),
  ];
}
// three teeth of seen/sheen; x0 = position of the first tooth's top
function teeth(x0, d, startFromTop) {
  const Ts = d.tooth * 0.92;
  const pts = [];
  for (let k = 0; k < 3; k++) {
    const x = x0 - k * 0.78;
    if (k > 0 || !startFromTop) pts.push(C(x, Ts));
    else pts.push(P(x, Ts));
    pts.push(P(x - 0.12, 0.16));
    pts.push(P(x - 0.42, 0.02));
  }
  return pts;
}
// small loop (فـ قـ مـ ـمـ) sitting on the baseline, drawn clockwise from its left foot
function headLoop(xr, w, h) {
  return [
    P(xr - w - 0.05, 0.05),
    P(xr - w - 0.18, h * 0.55),
    P(xr - w * 0.58, h),
    P(xr - 0.08, h * 0.66),
    C(xr - 0.38, 0.06),
  ];
}
// eye of sad/tah: base → left side up → top → right end → back along base
function eye(xr, w, h, d) {
  const o = d.loopOpen;
  return [
    P(xr - w + 0.25, 0.0),
    P(xr - w - 0.05, h * 0.45),
    P(xr - w + 0.55, h * (0.98 + o * 0.1)),
    P(xr - w * 0.35, h * 1.02),
    P(xr + 0.05, h * 0.55),
    P(xr - 0.35, 0.05),
    P(xr - w * 0.55, 0.0),
  ];
}
const exitPts = (x, d, adv) => [P(x, 0.0), P(-adv, 0)];

// =============================================================== families
// Each returns {adv, strokes:[{n, main, hd, name}], dots:{above:{x,y}, below:{x,y}, inside}, top, bottom}
const F = {};

// ألف — FontLab (أوسان): من أعلى إلى أسفل. الأخير يُرسم من السطر صاعداً (فيديو شاي/هلا)
F.alef = {
  iso: (d) => {
    const A = d.alef, f = d.alefFoot;
    return { adv: 1.5, strokes: [{ n: [P(-0.45, A), P(-0.62, A * 0.55), P(-0.78, 0.35), P(-0.95 - f, 0.0)], main: 1, hd: 1, name: 'قائم الألف' }], top: P(-0.55, A + 0.8), bottom: P(-0.9, -0.9) };
  },
  fin: (d) => {
    const A = d.alef;
    return { adv: 1.3, strokes: [{ n: [P(0, 0), P(-0.45, 0.02), P(-0.78, 0.45), P(-0.86, A * 0.55), P(-0.9, A)], main: 1, name: 'ألف صاعدة' }], top: P(-0.9, A + 0.8), bottom: P(-0.7, -0.9) };
  },
};
F.alef.init = F.alef.iso; F.alef.med = F.alef.fin;

// ب ت ث (+ ن ي في الأول والوسط)
F.beh = {
  iso: (d) => {
    const T = d.tooth, L = d.body;
    return {
      adv: L + 0.55,
      strokes: [{ n: [P(-0.28, T), P(-0.42, 0.32), P(-0.95, 0.02), ...bodyLong(-0.95, L - 0.9, d)], main: 1, hd: 1, name: 'جسم الباء' }],
      dots: { above: P(-L * 0.5, T * 0.95), below: P(-L * 0.5, -1.05) }, top: P(-L * 0.5, T + 1.4), bottom: P(-L * 0.5, -1.9),
    };
  },
  init: (d) => {
    const T = d.tooth, adv = 0.75 + d.join;
    return {
      adv,
      strokes: [{ n: [P(-0.25, T), P(-0.33, 0.3), P(-0.72, 0.02), ...exitPts(-0.95, d, adv).slice(1)], main: 1, hd: 1, name: 'سن أول' }],
      dots: { above: P(-0.3, T + 0.95), below: P(-0.45, -0.95) }, top: P(-0.3, T + 1.9), bottom: P(-0.45, -1.8),
    };
  },
  med: (d) => {
    const T = d.tooth, adv = 0.85 + d.join;
    return {
      adv,
      strokes: [{ n: [P(0, 0), P(-0.32, 0.03), C(-0.48, T), P(-0.55, 0.28), P(-0.86, 0.02), P(-adv, 0)], main: 1, name: 'سن وسط' }],
      dots: { above: P(-0.5, T + 0.95), below: P(-0.6, -0.95) }, top: P(-0.5, T + 1.9), bottom: P(-0.6, -1.8),
    };
  },
  fin: (d) => {
    const T = d.tooth, L = d.body;
    return {
      adv: L + 0.6,
      strokes: [{ n: [P(0, 0), P(-0.3, 0.03), C(-0.46, T), P(-0.56, 0.28), P(-1.05, 0.02), ...bodyLong(-1.05, L - 0.85, d)], main: 1, name: 'باء أخيرة' }],
      dots: { above: P(-L * 0.52, T * 0.95), below: P(-L * 0.52, -1.05) }, top: P(-L * 0.52, T + 1.4), bottom: P(-L * 0.52, -1.9),
    };
  },
};

// ن (المنفرد والأخير) — حوض عميق
F.noon = {
  iso: (d) => {
    const T = d.tooth, W = d.bowl * 1.32;
    return { adv: W + 0.6, strokes: [{ n: [P(-0.32, T * 1.02), P(-0.34, 0.2), ...bowlN(-0.36, W, d)], main: 1, hd: 1, name: 'نون' }], dots: { above: P(-0.36 - W * 0.5, 0.75) }, top: P(-0.36 - W * 0.5, 1.9), bottom: P(-W * 0.5, -d.bowl - 1) };
  },
  fin: (d) => {
    const T = d.tooth, W = d.bowl * 1.32;
    return { adv: W + 0.75, strokes: [{ n: [P(0, 0), P(-0.28, 0.03), C(-0.46, T), P(-0.5, 0.2), ...bowlN(-0.5, W, d)], main: 1, name: 'نون أخيرة' }], dots: { above: P(-0.5 - W * 0.5, 0.75) }, top: P(-0.5 - W * 0.5, 1.9), bottom: P(-W * 0.5, -d.bowl - 1) };
  },
};

// ي ى — الراجعة (فيديو هلا بشر: رأس نازل يساراً ثم يرجع يميناً، والنقطتان شرطة مائلة)
F.yeh = {
  iso: (d) => {
    const T = d.tooth, B = d.bowl;
    if (d.yehStyle === 'flat') {
      return { adv: 4.6, strokes: [{ n: [P(-1.0, T * 1.3), P(-0.32, T * 1.0), P(-0.52, 0.25), P(-1.5, -0.25), P(-3.0, -0.55), P(-4.1, -0.25), P(-4.55, 0.45)], main: 1, name: 'ياء مرسلة' }], dots: { below: P(-2.4, -1.5) }, top: P(-1.0, T * 1.3 + 1.0), bottom: P(-2.4, -2.4) };
    }
    return {
      adv: 2.6,
      strokes: [{ n: [P(-1.15, T * 1.28), P(-0.38, T * 0.98), P(-0.6, 0.22), P(-1.55, -0.18), P(-2.45, -B * 0.42), P(-1.75, -B * 0.92), P(0.1, -B * 0.92), P(1.35, -B * 0.55)], main: 1, name: 'ياء راجعة' }],
      dots: { below: P(-0.55, -B * 0.42) }, top: P(-0.9, T * 1.28 + 1.0), bottom: P(-0.4, -B - 1),
    };
  },
  fin: (d) => {
    const T = d.tooth, B = d.bowl;
    if (d.yehStyle === 'flat') {
      return { adv: 4.8, strokes: [{ n: [P(0, 0), P(-0.3, 0.04), C(-0.62, T * 0.95), P(-0.72, 0.2), P(-1.7, -0.3), P(-3.2, -0.55), P(-4.3, -0.25), P(-4.75, 0.45)], main: 1, name: 'ياء مرسلة أخيرة' }], dots: { below: P(-2.6, -1.5) }, top: P(-0.6, T + 1.0), bottom: P(-2.6, -2.4) };
    }
    return {
      adv: 2.7,
      strokes: [{ n: [P(0, 0), P(-0.3, 0.04), C(-0.75, T * 0.95), P(-0.82, 0.25), P(-1.65, -0.2), P(-2.55, -B * 0.42), P(-1.85, -B * 0.92), P(0.0, -B * 0.92), P(1.3, -B * 0.55)], main: 1, name: 'ياء راجعة أخيرة' }],
      dots: { below: P(-0.7, -B * 0.42) }, top: P(-0.75, T + 1.0), bottom: P(-0.5, -B - 1),
    };
  },
};

// ر ز — من أعلى نازلاً مع ذيل يرفع (taper)
F.reh = {
  iso: (d) => {
    const T = d.tooth, D = d.descender;
    return { adv: 1.25, strokes: [{ n: [P(-0.22, T * 0.88), P(-0.42, 0.12), P(-1.15, -D * 0.52), P(-2.3, -D * 0.84)], main: 1, hd: 1, name: 'راء' }], dots: { above: P(-0.35, T + 0.75) }, top: P(-0.3, T + 1.6), bottom: P(-1.2, -D - 0.7) };
  },
  fin: (d) => {
    const T = d.tooth, D = d.descender;
    return { adv: 1.15, strokes: [{ n: [P(0, 0), P(-0.28, 0.07), C(-0.5, T * 0.62), P(-0.62, -0.05), P(-1.3, -D * 0.52), P(-2.45, -D * 0.84)], main: 1, name: 'راء أخيرة' }], dots: { above: P(-0.5, T + 0.6) }, top: P(-0.5, T + 1.5), bottom: P(-1.2, -D - 0.7) };
  },
};

// و ؤ — رأس (دورة) ثم ذيل (FontLab: العين ثم الذيل)
F.waw = {
  iso: (d) => {
    const D = d.descender, H = d.headScale;
    return { adv: 1.7, strokes: [{ n: [P(-0.95, 0.38 * H), P(-1.48, 0.98 * H), P(-0.82, 1.62 * H), P(-0.18, 1.08 * H), P(-0.36, 0.0), P(-0.95, -D * 0.33), P(-1.65, -D * 0.64), P(-2.6, -D * 0.86)], main: 1, name: 'واو' }], top: P(-0.8, 1.62 * H + 0.9), bottom: P(-1.4, -D - 0.6) };
  },
  fin: (d) => {
    const D = d.descender, H = d.headScale;
    return { adv: 1.75, strokes: [{ n: [P(0, 0), P(-0.75, 0.02), P(-1.42, 0.62 * H), P(-1.12, 1.5 * H), P(-0.52, 1.5 * H), P(-0.24, 0.9 * H), P(-0.46, -0.1), P(-1.05, -D * 0.33), P(-1.8, -D * 0.64), P(-2.8, -D * 0.86)], main: 1, name: 'واو أخيرة' }], top: P(-0.8, 1.5 * H + 0.9), bottom: P(-1.5, -D - 0.6) };
  },
};

// د ذ — قطري من أعلى اليسار إلى أسفل اليمين ثم قاعدة إلى اليسار (فيديو هلا: نفس حركة ألف لا)
F.dal = {
  iso: (d) => {
    const T = d.tooth;
    return { adv: 2.15, strokes: [{ n: [P(-1.0, T * 1.75), P(-0.58, T * 0.95), C(-0.15, 0.12), P(-0.95, 0.0), P(-1.95, 0.08)], main: 1, hd: 1, name: 'دال' }], dots: { above: P(-1.0, T * 1.75 + 0.9) }, top: P(-1.0, T * 1.75 + 1.8), bottom: P(-1.0, -0.9) };
  },
  fin: (d) => {
    const T = d.tooth;
    return {
      adv: 2.1,
      strokes: [
        { n: [P(0, 0), P(-0.9, 0.0), P(-1.95, 0.08)], main: 1, name: 'قاعدة الدال' },
        { n: [P(-0.95, T * 1.75), P(-0.52, T * 0.9), P(-0.12, 0.12)], hd: 1, name: 'قطر الدال', order: 2 },
      ],
      dots: { above: P(-0.95, T * 1.75 + 0.9) }, top: P(-0.95, T * 1.75 + 1.8), bottom: P(-1.0, -0.9),
    };
  },
};

// س ش — (فيديو شاي: جرّة واحدة: سن ← انحناءة ← سن ← كشيدة طويلة)
F.seen = {
  _core: (d, form) => {
    const T = d.tooth, W = d.bowl * 1.32;
    const flat = d.seenStyle !== 'teeth';
    const start = form === 'init' || form === 'iso';
    let n = [];
    if (flat) {
      n = start ? [P(-0.25, T * 0.55), P(-0.45, 0.05), P(-2.2, 0.0)] : [P(0, 0), P(-2.2, 0.0)];
    } else {
      n = start ? teeth(-0.25, d, true) : [P(0, 0), P(-0.28, 0.03), ...teeth(-0.45, d, false)];
    }
    const lastX = start ? -0.25 - 2 * 0.78 - 0.42 : -0.45 - 2 * 0.78 - 0.42;
    const xEnd = flat ? -2.2 : lastX;
    let adv, extra = [];
    if (form === 'init' || form === 'med') {
      adv = -xEnd + d.join;
      n = n.concat([P(-adv, 0)]);
    } else {
      n = n.concat(bowlN(xEnd - 0.1, W, d));
      adv = -xEnd + W + 0.35;
    }
    const strokes = [{ n, main: 1, hd: start && !flat ? 1 : 0, name: flat ? 'سين مبسوطة' : 'أسنان السين' }];
    if (d.seenStyle === 'flatbar') extra.push({ n: [P(-0.1, T * 1.35), P(xEnd + 0.2, T * 1.35)], name: 'شرطة السين', order: 2 });
    const midX = start ? -0.25 - 0.78 : -0.45 - 0.78;
    return { adv, strokes: strokes.concat(extra), dots: { above: P(midX - 0.1, T + 0.95) }, top: P(midX, T + 2.2), bottom: P(midX, -1) };
  },
};
['iso', 'init', 'med', 'fin'].forEach((f) => { F.seen[f] = (d) => F.seen._core(d, f); });

// ص ض ط ظ — العين: قاعدة ← صعود الجانب الأيسر ← القمة ← الطرف الأيمن ← عودة على القاعدة
F.sad = {
  _core: (d, form, tah) => {
    const T = d.tooth, H = d.headScale, W = d.bowl * 1.45;
    const ew = 2.7 * H, eh = 1.45 * H;
    const start = form === 'init' || form === 'iso';
    const xr = start ? -0.15 : -0.6;
    let n = start ? [P(xr - 0.6, 0.04)] : [P(0, 0), P(-0.4, 0.02)];
    n = n.concat(eye(xr, ew, eh, d));
    let x = xr - ew;
    if (!tah) { // the tooth of sad
      n.push(P(x - 0.05, 0.02));
      n.push(C(x - 0.3, T * 0.85));
      n.push(P(x - 0.42, 0.16));
      n.push(P(x - 0.72, 0.02));
      x -= 0.72;
    } else {
      n.push(P(x - 0.1, 0.0));
      x -= 0.1;
    }
    let adv;
    if (form === 'init' || form === 'med') { adv = -x + d.join; n.push(P(-adv, 0)); }
    else if (tah) { adv = -x + 0.5; n.push(P(-adv + 0.1, 0.06)); }
    else { n = n.concat(bowlN(x - 0.05, W, d)); adv = -x + W + 0.35; }
    const strokes = [{ n, main: 1, name: tah ? 'عين الطاء' : 'عين الصاد' }];
    if (tah) strokes.push({ n: [P(xr - ew + 0.72, d.alef), P(xr - ew + 0.62, d.alef * 0.5), P(xr - ew + 0.55, 0.2)], hd: 1, name: 'قائم الطاء', order: 2 });
    const cx = xr - ew * 0.5 + (tah ? 0.4 : 0);
    return { adv, strokes, dots: { above: P(cx, eh + 0.95) }, top: P(cx, eh + 1.9), bottom: P(cx, -1) };
  },
};
['iso', 'init', 'med', 'fin'].forEach((f) => { F.sad[f] = (d) => F.sad._core(d, f, false); });
F.tah = {}; ['iso', 'init', 'med', 'fin'].forEach((f) => { F.tah[f] = (d) => F.sad._core(d, f, true); });

// ع غ
F.ain = {
  _head: (d) => { // open "c" head of initial/isolated ain
    const H = d.headScale;
    return [P(-0.2, 1.3 * H), P(-0.72, 1.6 * H), P(-1.32, 1.22 * H), P(-1.22, 0.58 * H), C(-0.5, 0.28)];
  },
  _loop: (d) => { // closed triangle of medial/final ain
    const H = d.headScale;
    return [P(0, 0), P(-0.35, 0.1), C(-0.18, 1.35 * H), C(-1.12, 1.42 * H), P(-0.66, 0.24)];
  },
  iso: (d) => ({ adv: 1.8, strokes: [{ n: [...F.ain._head(d), ...bowlJ(-0.6, 0.15, d)], main: 1, hd: 1, name: 'عين' }], dots: { above: P(-0.75, 1.6 * d.headScale + 0.9) }, top: P(-0.75, 2.6 * d.headScale + 0.6), bottom: P(-0.6, -d.bowl * 1.3 - 0.8) }),
  init: (d) => { const adv = 1.25 + d.join; return { adv, strokes: [{ n: [...F.ain._head(d), P(-0.95, 0.02), P(-adv, 0)], main: 1, hd: 1, name: 'عين أولى' }], dots: { above: P(-0.75, 1.6 * d.headScale + 0.9) }, top: P(-0.75, 2.6 * d.headScale + 0.6), bottom: P(-0.9, -1) }; },
  med: (d) => { const adv = 1.0 + d.join; return { adv, strokes: [{ n: [...F.ain._loop(d), P(-0.95, 0.02), P(-adv, 0)], main: 1, name: 'عين وسطى' }], dots: { above: P(-0.65, 1.42 * d.headScale + 0.9) }, top: P(-0.65, 2.4 * d.headScale + 0.6), bottom: P(-0.8, -1) }; },
  fin: (d) => ({ adv: 1.6, strokes: [{ n: [...F.ain._loop(d), ...bowlJ(-0.55, 0.1, d)], main: 1, name: 'عين أخيرة' }], dots: { above: P(-0.65, 1.42 * d.headScale + 0.9) }, top: P(-0.65, 2.4 * d.headScale + 0.6), bottom: P(-0.6, -d.bowl * 1.3 - 0.8) }),
};

// ج ح خ — القبعة (من اليمين لليسار) ثم قطر نازل لليمين ثم الحوض أو الخروج
F.jeem = {
  _hat: (d) => { const h = 1.9 * d.headScale; return [P(-0.12, h), C(-1.95, h - 0.18)]; },
  iso: (d) => { const h = 1.9 * d.headScale; return { adv: 2.2, strokes: [{ n: [...F.jeem._hat(d), P(-0.62, 0.48), ...bowlJ(-0.55, 0.3, d)], main: 1, hd: 1, name: 'جيم' }], dots: { above: P(-1.0, h + 0.9), inside: P(-0.45, -d.bowl * 0.62) }, top: P(-1.0, h + 1.8), bottom: P(-0.4, -d.bowl * 1.3 - 0.8) }; },
  init: (d) => { const h = 1.9 * d.headScale, adv = 1.25 + d.join; return { adv, strokes: [{ n: [...F.jeem._hat(d), P(-0.5, 0.38), P(-0.95, 0.02), P(-adv, 0)], main: 1, hd: 1, name: 'جيم أولى' }], dots: { above: P(-1.0, h + 0.9), inside: P(-1.0, -0.9) }, top: P(-1.0, h + 1.8), bottom: P(-1.0, -1.8) }; },
  med: (d) => { const h = 1.9 * d.headScale, adv = 1.2 + d.join; return { adv, strokes: [{ n: [P(0, 0), P(-0.25, 0.32), C(-0.12, h), C(-1.95, h - 0.18), P(-0.55, 0.38), P(-0.98, 0.02), P(-adv, 0)], main: 1, name: 'جيم وسطى' }], dots: { above: P(-1.0, h + 0.9), inside: P(-1.0, -0.9) }, top: P(-1.0, h + 1.8), bottom: P(-1.0, -1.8) }; },
  fin: (d) => { const h = 1.9 * d.headScale; return { adv: 2.2, strokes: [{ n: [P(0, 0), P(-0.25, 0.32), C(-0.12, h), C(-1.95, h - 0.18), P(-0.66, 0.5), ...bowlJ(-0.6, 0.3, d)], main: 1, name: 'جيم أخيرة' }], dots: { above: P(-1.0, h + 0.9), inside: P(-0.5, -d.bowl * 0.62) }, top: P(-1.0, h + 1.8), bottom: P(-0.4, -d.bowl * 1.3 - 0.8) }; },
};

// ف ق — الرأس دورة مع عقارب الساعة من القدم اليسرى
F.feh = {
  _core: (d, form, qaf) => {
    const H = d.headScale, w = 1.5 * H, h = 1.6 * H;
    const start = form === 'init' || form === 'iso';
    const xr = start ? -0.12 : -0.5;
    let n = start ? [P(xr - w * 0.45, 0.05)] : [P(0, 0), P(xr + 0.15, 0.02)];
    n = n.concat(headLoop(xr, w, h));
    let x = xr - w - 0.15;
    let adv;
    if (form === 'init' || form === 'med') { n.push(P(x, 0.0)); adv = -x + d.join; n.push(P(-adv, 0)); }
    else if (qaf) { const W = d.bowl * 1.3; n.push(P(x + 0.1, 0.0)); n = n.concat(bowlN(x + 0.05, W, d, 1.05)); adv = -x + W + 0.3; }
    else { n.push(P(x, 0.0)); const L = d.body - 0.4; n = n.concat(bodyLong(x, L, d)); adv = -x + L + 0.5; }
    const cx = xr - w * 0.55;
    return { adv, strokes: [{ n, main: 1, name: qaf ? 'قاف' : 'فاء' }], dots: { above: P(cx, h + 1.2) }, top: P(cx, h + 1.9), bottom: P(cx, -1) };
  },
};
['iso', 'init', 'med', 'fin'].forEach((f) => { F.feh[f] = (d) => F.feh._core(d, f, false); });
F.qaf = { iso: (d) => F.feh._core(d, 'iso', true), fin: (d) => F.feh._core(d, 'fin', true) };
F.qaf.init = F.feh.init; F.qaf.med = F.feh.med;

// ك — النسخ: القائم ثم القاعدة ثم الرفع، مع علامة الكاف. الأول/الوسط: السقف المائل
F.kaf = {
  iso: (d) => {
    const A = d.alef, T = d.tooth, L = d.body;
    if (d.kafStyle === 'flat') {
      return {
        adv: L + 0.6,
        strokes: [
          { n: [P(-0.3, T * 1.25), P(-0.42, 0.3), P(-0.95, 0.02), ...bodyLong(-0.95, L - 0.9, d)], main: 1, hd: 1, name: 'جسم الكاف' },
          { n: [P(-L * 0.62, A * 0.82), P(-0.45, T * 1.5)], hd: 1, name: 'سقف الكاف', order: 2 },
        ],
        top: P(-L * 0.4, A + 0.5), bottom: P(-L * 0.5, -1),
      };
    }
    return {
      adv: L + 0.6,
      strokes: [
        { n: [P(-0.4, A * 0.84), P(-0.3, A * 0.4), P(-0.32, 0.35), P(-0.75, 0.02), ...bodyLong(-0.75, L - 0.7, d)], main: 1, hd: 1, name: 'كاف' },
        { n: kafMark(-L * 0.5, T * 1.45), name: 'همزة الكاف', order: 2, mark: 1 },
      ],
      top: P(-L * 0.5, A * 0.84 + 0.6), bottom: P(-L * 0.5, -1),
    };
  },
  fin: (d) => {
    const A = d.alef, T = d.tooth, L = d.body;
    const flat = d.kafStyle === 'flat';
    return {
      adv: L + 0.9,
      strokes: [
        { n: [P(0, 0), P(-0.8, 0.0), ...bodyLong(-0.8, L - 0.55, d)], main: 1, name: 'قاعدة الكاف' },
        flat ? { n: [P(-L * 0.66, A * 0.82), P(-0.62, T * 1.4), P(-0.55, 0.15)], hd: 1, name: 'سقف الكاف', order: 2 }
          : { n: [P(-0.68, A * 0.84), P(-0.58, A * 0.4), P(-0.55, 0.1)], hd: 1, name: 'قائم الكاف', order: 2 },
        ...(flat ? [] : [{ n: kafMark(-L * 0.52, T * 1.45), name: 'همزة الكاف', order: 3, mark: 1 }]),
      ],
      top: P(-L * 0.5, A * 0.84 + 0.6), bottom: P(-L * 0.5, -1),
    };
  },
  init: (d) => {
    const A = d.alef, T = d.tooth, adv = 0.85 + d.join;
    return {
      adv,
      strokes: [{ n: [P(-3.0, A * 0.68), C(-0.32, T * 1.2), P(-0.3, 0.35), P(-0.72, 0.02), P(-adv, 0)], main: 1, hd: 1, name: 'كاف أولى' }],
      top: P(-1.4, A + 0.5), bottom: P(-0.5, -1),
    };
  },
  med: (d) => {
    const A = d.alef, T = d.tooth, adv = 0.75 + d.join;
    return {
      adv,
      strokes: [
        { n: [P(0, 0), P(-0.6, 0.0), P(-adv, 0)], main: 1, name: 'قاعدة الكاف' },
        { n: [P(-2.95, A * 0.68), C(-0.3, T * 1.2), P(-0.25, 0.12)], hd: 1, name: 'سقف الكاف', order: 2 },
      ],
      top: P(-1.4, A + 0.5), bottom: P(-0.5, -1),
    };
  },
};
function kafMark(x, y) { // small hamza-like sign inside the isolated kaf
  return [P(x + 0.32, y + 0.42), P(x - 0.22, y + 0.3), C(x + 0.12, y), P(x - 0.34, y - 0.22)];
}

// ل — الأول: من أعلى لأسفل. الوسط/الأخير: يصعد من السطر (فيديو هلا: اللام يصعد من أسفل لأعلى)
F.lam = {
  iso: (d) => { const A = d.alef, W = d.bowl * 1.25; return { adv: W + 0.9, strokes: [{ n: [P(-0.42, A), P(-0.48, A * 0.45), P(-0.5, 0.15), ...bowlN(-0.52, W, d)], main: 1, hd: 1, name: 'لام' }], top: P(-0.5, A + 0.8), bottom: P(-W * 0.5, -d.bowl - 1) }; },
  init: (d) => { const A = d.alef, adv = 0.8 + d.join; return { adv, strokes: [{ n: [P(-0.4, A), P(-0.44, A * 0.45), P(-0.5, 0.38), P(-0.82, 0.02), P(-adv, 0)], main: 1, hd: 1, name: 'لام أولى' }], top: P(-0.4, A + 0.8), bottom: P(-0.6, -1) }; },
  med: (d) => { const A = d.alef, adv = 0.95 + d.join; return { adv, strokes: [{ n: [P(0, 0), P(-0.28, 0.04), P(-0.44, 0.65), C(-0.52, A), P(-0.6, A * 0.45), P(-0.64, 0.3), P(-0.92, 0.02), P(-adv, 0)], main: 1, name: 'لام وسطى' }], top: P(-0.5, A + 0.8), bottom: P(-0.7, -1) }; },
  fin: (d) => { const A = d.alef, W = d.bowl * 1.25; return { adv: W + 1.0, strokes: [{ n: [P(0, 0), P(-0.28, 0.04), P(-0.44, 0.65), C(-0.52, A), P(-0.58, A * 0.45), P(-0.6, 0.15), ...bowlN(-0.62, W, d)], main: 1, name: 'لام أخيرة' }], top: P(-0.5, A + 0.8), bottom: P(-W * 0.5, -d.bowl - 1) }; },
};

// م
F.meem = {
  _loop: (xr, d) => headLoop(xr, 1.25 * d.headScale, 1.2 * d.headScale),
  iso: (d) => { const D = d.descender, w = 1.25 * d.headScale; return { adv: w + 0.75, strokes: [{ n: [P(-0.55, 0.05), ...F.meem._loop(-0.1, d), P(-w - 0.3, 0.0), P(-w - 0.42, -D * 0.45), P(-w - 0.38, -D)], main: 1, name: 'ميم' }], top: P(-w * 0.5, 2.2), bottom: P(-w, -D - 0.7) }; },
  init: (d) => { const w = 1.25 * d.headScale, adv = w + 0.25 + d.join; return { adv, strokes: [{ n: [P(-0.55, 0.05), ...F.meem._loop(-0.1, d), P(-w - 0.3, 0.0), P(-adv, 0)], main: 1, name: 'ميم أولى' }], top: P(-w * 0.5, 2.2), bottom: P(-w * 0.5, -1) }; },
  med: (d) => { const w = 1.25 * d.headScale, adv = w + 0.6 + d.join; return { adv, strokes: [{ n: [P(0, 0), ...F.meem._loop(-0.4, d), P(-w - 0.65, 0.0), P(-adv, 0)], main: 1, name: 'ميم وسطى' }], top: P(-w * 0.5 - 0.4, 2.2), bottom: P(-w * 0.5, -1) }; },
  fin: (d) => { const D = d.descender, w = 1.25 * d.headScale; return { adv: w + 1.0, strokes: [{ n: [P(0, 0), ...F.meem._loop(-0.4, d), P(-w - 0.62, 0.0), P(-w - 0.75, -D * 0.45), P(-w - 0.7, -D)], main: 1, name: 'ميم أخيرة' }], top: P(-w * 0.5 - 0.4, 2.2), bottom: P(-w - 0.4, -D - 0.7) }; },
};

// ه ة — الأولى (فيديو هلا): جرّة 1 = القطر الخارجي + الحوض، جرّة 2 = العين الداخلية نازلة إلى الخروج
F.heh = {
  iso: (d) => { const H = d.headScale; return { adv: 1.85 * H, strokes: [{ n: [P(-0.6, 1.5 * H), P(-1.35, 1.25 * H), P(-1.62 * H, 0.5 * H), P(-0.98 * H, 0.0), P(-0.28, 0.42 * H), P(-0.42, 1.1 * H), P(-0.95 * H, 1.0 * H)], main: 1, name: 'هاء' }], dots: { above: P(-0.9 * H, 1.5 * H + 0.9) }, top: P(-0.9 * H, 1.5 * H + 1.8), bottom: P(-0.9, -1) }; },
  init: (d) => {
    // measured on the "هلا" logo (v14): big crossed loop ≈ 0.62 × alef high
    const k = d.headScale * (d.alef * 0.62) / 3.9, adv = 3.25 * k + d.join;
    const Q = (x, y, o) => P(x * k, y * k, o);
    return {
      adv,
      strokes: [
        { n: [Q(-3.5, 3.85), Q(-2.3, 3.25), Q(-0.95, 2.5), Q(-0.18, 1.35), Q(-0.72, 0.18), Q(-1.75, 0.1), Q(-2.55, 0.62)], hd: 1, name: 'قطر الهاء وحوضها', order: 1 },
        { n: [Q(-1.55, 4.05), Q(-2.65, 3.05), Q(-3.12, 1.65), Q(-3.08, 0.45), Q(-3.4, 0.03), P(-adv, 0)], main: 1, name: 'عين الهاء النازلة', order: 2 },
      ],
      dots: { above: Q(-2.2, 4.1 + 0.9 / k) }, top: Q(-2.2, 4.1 + 1.8 / k), bottom: Q(-1.8, -1 / k),
    };
  },
  med: (d) => {
    const H = d.headScale, adv = 1.15 * H + d.join;
    return {
      adv,
      strokes: [{ n: [P(0, 0), P(-0.3, 0.04), P(-0.62 * H, 0.75 * H), C(-0.42 * H, 1.45 * H), P(-0.2, 0.7 * H), P(-0.5 * H, -0.2), P(-0.85 * H, -0.95 * H), C(-1.12 * H, -0.25), P(-0.85 * H, 0.03), P(-adv, 0)], main: 1, name: 'هاء وسطى' }],
      dots: { above: P(-0.5 * H, 1.45 * H + 0.9) }, top: P(-0.5 * H, 1.45 * H + 1.8), bottom: P(-0.9, -1.8),
    };
  },
  fin: (d) => { const H = d.headScale; return { adv: 1.7 * H, strokes: [{ n: [P(0, 0), P(-0.35, 0.05), C(-0.88 * H, 1.42 * H), P(-1.5 * H, 0.62 * H), P(-1.12 * H, 0.03), P(-0.48 * H, 0.28)], main: 1, name: 'هاء أخيرة' }], dots: { above: P(-1.0 * H, 1.42 * H + 0.9) }, top: P(-1.0 * H, 1.42 * H + 1.8), bottom: P(-0.9, -1) }; },
};

// ء
F.hamza = {
  iso: (d) => ({ adv: 1.5, strokes: [{ n: hamzaShape(-0.75, 0.75, 1), name: 'همزة', main: 1 }], top: P(-0.75, 2.2), bottom: P(-0.75, -0.9) }),
};
F.hamza.fin = F.hamza.init = F.hamza.med = F.hamza.iso;
export function hamzaShape(cx, cy, s) {
  return [P(cx + 0.5 * s, cy + 0.4 * s), P(cx + 0.05 * s, cy + 0.65 * s), P(cx - 0.3 * s, cy + 0.25 * s), P(cx + 0.12 * s, cy - 0.08 * s), C(cx + 0.55 * s, cy - 0.02 * s), P(cx - 0.55 * s, cy - 0.7 * s)];
}

// لا — (فيديو هلا: اللام يصعد من أسفل لأعلى، والألف قطر من أعلى اليسار لأسفل اليمين + قاعدة لليسار)
F.lamalef = {
  iso: (d) => {
    const A = d.alef;
    return {
      adv: 2.6,
      strokes: [
        { n: [P(-0.35, A), P(-0.42, A * 0.5), P(-0.6, 0.6), P(-1.05, 0.06)], main: 1, hd: 1, name: 'لام لا' },
        { n: [P(-2.45, A * 0.96), P(-1.6, A * 0.45), C(-1.0, 0.1), P(-1.75, 0.0), P(-2.5, 0.06)], hd: 1, name: 'ألف لا', order: 2 },
      ],
      top: P(-1.4, A + 0.8), bottom: P(-1.3, -0.9),
    };
  },
  fin: (d) => {
    const A = d.alef;
    return {
      adv: 2.7,
      strokes: [
        { n: [P(0, 0), P(-0.3, 0.04), P(-0.48, 0.7), P(-0.55, A * 0.55), P(-0.55, A)], main: 1, name: 'لام لا صاعدة' },
        { n: [P(-2.55, A * 0.96), P(-1.62, A * 0.45), C(-0.78, 0.1), P(-1.65, 0.0), P(-2.5, 0.06)], hd: 1, name: 'ألف لا', order: 2 },
      ],
      top: P(-1.5, A + 0.8), bottom: P(-1.3, -0.9),
    };
  },
};
F.lamalef.init = F.lamalef.iso; F.lamalef.med = F.lamalef.fin;

F.tatweel = {
  med: (d) => { const adv = 1.6 + d.kashida; return { adv, strokes: [{ n: [P(0, 0), P(-adv, 0)], main: 1, name: 'كشيدة' }], top: P(-adv / 2, 1.5), bottom: P(-adv / 2, -1) }; },
};
F.tatweel.iso = F.tatweel.init = F.tatweel.fin = F.tatweel.med;

export const FAMILIES = F;

// ---------------------------------------------------------------- user hand
// Variants drawn by the user ("مكتبة اليد") override the built-in skeletons.
// key 'skel:form' → {adv, alef, strokes:[{n, main, hd, name, order}]}; scaled by alef ratio.
let VARIANTS = {};
export function setVariants(map) { VARIANTS = map || {}; }
export function getVariants() { return VARIANTS; }

/** Get glyph geometry for a skeleton family & form, with DNA applied. Returns a deep copy. */
export function glyphGeometry(skel, form, dna, { builtin = false } = {}) {
  const v = !builtin && VARIANTS[`${skel}:${form}`];
  if (v) {
    const k = v.alef ? dna.alef / v.alef : 1;
    const sc = (p) => ({ ...p, x: p.x * k, y: p.y * k, ...(p.hi ? { hi: { x: p.hi.x * k, y: p.hi.y * k } } : {}), ...(p.ho ? { ho: { x: p.ho.x * k, y: p.ho.y * k } } : {}) });
    const g = { adv: v.adv * k, strokes: v.strokes.map((s, i) => ({ order: s.main ? 0 : (s.order ?? i + 1), ...s, n: s.n.map(sc) })), dots: v.dots && JSON.parse(JSON.stringify(v.dots)), top: v.top && sc(v.top), bottom: v.bottom && sc(v.bottom), variant: true };
    if (g.dots) for (const key of Object.keys(g.dots)) g.dots[key] = sc(g.dots[key]);
    return g;
  }
  const fam = F[skel] || F.beh;
  const fn = fam[form] || fam.iso || Object.values(fam).find((x) => typeof x === 'function');
  const g = fn(dna);
  g.strokes = g.strokes.map((s, i) => ({ order: s.main ? 0 : (s.order ?? i + 1), ...s, n: s.n.map((p) => ({ ...p })) }));
  return g;
}

/** Families and the letters that use them (for the letter-by-letter study panel) */
export const FAMILY_INFO = {
  alef: { letters: 'ا أ إ آ', ductus: 'المنفرد: من أعلى إلى أسفل بميل خفيف. الأخير: الوصلة تصعد من السطر إلى أعلى بجرّة واحدة.' },
  beh: { letters: 'ب ت ث (ن ي في الأول والوسط)', ductus: 'تبدأ من رأس السن نازلة، ثم الجسم أفقياً إلى اليسار، وتنتهي برفعة. في الوسط يصعد القلم للسن ويعود.' },
  noon: { letters: 'ن', ductus: 'من رأس السن نازلاً إلى حوض مستدير عميق ثم صعود إلى اليسار.' },
  yeh: { letters: 'ي ى ئ', ductus: 'الراجعة: الرأس ينزل يساراً ثم يرجع يميناً تحت السطر. النقطتان أحياناً شرطة مائلة واحدة.' },
  reh: { letters: 'ر ز', ductus: 'من أعلى نازلاً إلى اليسار تحت السطر مع ترقيق الذيل.' },
  waw: { letters: 'و ؤ', ductus: 'الرأس دورة (مع عقارب الساعة) ثم الذيل مثل الراء.' },
  dal: { letters: 'د ذ', ductus: 'قطر من أعلى اليسار إلى أسفل اليمين ثم قاعدة إلى اليسار. في الأخير القطر جرّة مستقلة.' },
  seen: { letters: 'س ش', ductus: 'جرّة واحدة: سن نازل ← انحناءة ← سن ← سن ← الحوض أو الكشيدة. الشين: ثلاث نقاط مثلث أو قبعة (شرطة + علامة).' },
  sad: { letters: 'ص ض', ductus: 'القاعدة ثم الصعود في العين مع عقارب الساعة والعودة على القاعدة ثم السن ثم الحوض.' },
  tah: { letters: 'ط ظ', ductus: 'العين مثل الصاد بدون سن، ثم القائم جرّة مستقلة من أعلى إلى أسفل.' },
  ain: { letters: 'ع غ', ductus: 'الأولى: رأس مفتوح كحرف c. الوسط/الأخير: مثلث مغلق. المنفردة والأخيرة: حوض كبير مفتوح لليمين.' },
  jeem: { letters: 'ج ح خ', ductus: 'القبعة من اليمين إلى اليسار، زاوية حادة، قطر نازل لليمين، ثم الحوض أو الخروج.' },
  feh: { letters: 'ف (ق في الأول والوسط)', ductus: 'الرأس دورة مع عقارب الساعة تبدأ من قدمها اليسرى ثم العودة على السطر.' },
  qaf: { letters: 'ق', ductus: 'رأس الفاء ثم حوض أعمق من حوض النون.' },
  kaf: { letters: 'ك', ductus: 'المنفرد: القائم ثم القاعدة ثم الرفع وعلامة الكاف. الأول: السقف المائل من أعلى اليسار نزولاً ثم القاعدة.' },
  lam: { letters: 'ل', ductus: 'الأول: من أعلى إلى أسفل. الوسط والأخير: يصعد من السطر إلى القمة ثم يعود.' },
  meem: { letters: 'م', ductus: 'دورة صغيرة على السطر، والأخير ينزل بذيل عمودي.' },
  heh: { letters: 'ه ة', ductus: 'الأولى: القطر الخارجي والحوض جرّة، والعين الداخلية جرّة ثانية تنزل إلى الخروج.' },
  hamza: { letters: 'ء', ductus: 'رأس صغير ثم شرطة نازلة لليسار.' },
  lamalef: { letters: 'لا', ductus: 'اللام يصعد من أسفل لأعلى (أو ينزل في المنفرد)، والألف قطر من أعلى اليسار لأسفل اليمين ثم قاعدة لليسار.' },
};
