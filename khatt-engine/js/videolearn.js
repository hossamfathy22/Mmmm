// ============================================================================
// videolearn.js — التعلّم من فيديو الرسم داخل المتصفح (نسخة JS من tools/extract_strokes.py)
//
// في فيديو تسجيل الشاشة يظهر الحبر تدريجياً على مسار القلم. بطرح كل إطار من سابقه نحصل
// على «الحبر الجديد»؛ مركز كل قطعة جديدة بالترتيب الزمني = عينة من مسار القلم مع الاتجاه.
// كمية الحبر الجديد مقسومة على امتداده في اتجاه الحركة = عرض الجرّة في ذلك الاتجاه،
// ومطابقة  w(φ) = d·√(sin²(φ−θ) + r²cos²(φ−θ))  تعطي زاوية السن θ والاستدارة r والعرض d.
// ============================================================================
import { fitOpen, segmentsToNodes } from './fit.js';
import { rdp } from './geom.js';

// ------------------------------------------------------------------ masks
function dilate(m, W, H, r) {
  if (r <= 0) return m.slice();
  const t = new Uint8Array(W * H), o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let k = -r; k <= r && !v; k++) { const xx = x + k; if (xx >= 0 && xx < W && m[row + xx]) v = 1; }
      t[row + x] = v;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let k = -r; k <= r && !v; k++) { const yy = y + k; if (yy >= 0 && yy < H && t[yy * W + x]) v = 1; }
      o[y * W + x] = v;
    }
  }
  return o;
}
function erode(m, W, H, r) {
  const inv = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) inv[i] = m[i] ? 0 : 1;
  const d = dilate(inv, W, H, r);
  for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1;
  return d;
}
const opening = (m, W, H, r = 1) => dilate(erode(m, W, H, r), W, H, r);

export function inkMask(rgba, W, H, ink, tol) {
  const m = new Uint8Array(W * H);
  const t2 = tol * tol;
  for (let i = 0, j = 0; i < m.length; i++, j += 4) {
    const dr = rgba[j] - ink[0], dg = rgba[j + 1] - ink[1], db = rgba[j + 2] - ink[2];
    m[i] = dr * dr + dg * dg + db * db < t2 ? 1 : 0;
  }
  return opening(m, W, H, 1);
}

function components(mask, W, H, minArea) {
  const lab = new Int32Array(W * H);
  const comps = [];
  let cur = 0;
  const stack = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || lab[i]) continue;
    cur++;
    lab[i] = cur;
    stack.push(i);
    const pts = [];
    while (stack.length) {
      const k = stack.pop();
      pts.push(k);
      const x = k % W, y = (k / W) | 0;
      if (x > 0 && mask[k - 1] && !lab[k - 1]) { lab[k - 1] = cur; stack.push(k - 1); }
      if (x < W - 1 && mask[k + 1] && !lab[k + 1]) { lab[k + 1] = cur; stack.push(k + 1); }
      if (y > 0 && mask[k - W] && !lab[k - W]) { lab[k - W] = cur; stack.push(k - W); }
      if (y < H - 1 && mask[k + W] && !lab[k + W]) { lab[k + W] = cur; stack.push(k + W); }
    }
    if (pts.length >= minArea) {
      let sx = 0, sy = 0;
      for (const k of pts) { sx += k % W; sy += (k / W) | 0; }
      comps.push({ area: pts.length, cx: sx / pts.length, cy: sy / pts.length, pts });
    }
  }
  return comps;
}

/** Stateful analyser: feed frames one by one (keeps memory small for long videos) */
export class InkTracker {
  constructor(W, H, { ink = [0, 0, 0], tol = 80, minArea = 12, jump = 0.18, estimator = 'auto' } = {}) {
    Object.assign(this, { W, H, ink, tol, minArea, jump, estimator });
    this.acc = null;
    this.events = [];
    this.frame = 0;
  }
  push(rgba, t) {
    const { W, H } = this;
    const m = inkMask(rgba, W, H, this.ink, this.tol);
    if (!this.acc) { this.acc = m; this.frame++; return; }
    const grown = dilate(this.acc, W, H, 2);
    let nw = new Uint8Array(W * H);
    for (let i = 0; i < nw.length; i++) nw[i] = m[i] && !grown[i] ? 1 : 0;
    nw = opening(nw, W, H, 1);
    const comps = components(nw, W, H, this.minArea);
    if (comps.length) {
      comps.sort((a, b) => b.area - a.area);
      const c = comps[0];
      this.events.push({ frame: this.frame, t, x: c.cx, y: c.cy, area: c.area, pts: c.pts });
    }
    for (let i = 0; i < m.length; i++) if (m[i]) this.acc[i] = 1;
    this.frame++;
  }
  result() {
    const { W, H } = this;
    const diag = Math.hypot(W, H);
    const strokes = [];
    let cur = [];
    for (const e of this.events) {
      if (cur.length) {
        const p = cur[cur.length - 1];
        if (Math.hypot(e.x - p.x, e.y - p.y) > this.jump * diag || e.frame - p.frame > 4) { strokes.push(cur); cur = []; }
      }
      cur.push(e);
    }
    if (cur.length) strokes.push(cur);
    const samples = [], samplesA = [];
    for (const s of strokes) {
      for (let j = 1; j < s.length; j++) {
        const dx = s[j].x - s[j - 1].x, dy = s[j].y - s[j - 1].y;
        const d = Math.hypot(dx, dy);
        if (d > 3 && s[j].area > 40) {
          const phi = Math.atan2(-dy, dx);
          const ux = dx / d, uy = dy / d;
          // the swept band of a convex nib is exactly w(φ) wide across the travel direction:
          // measure the chunk's extent along the normal (robust), cross-checked by area / length
          let mn = Infinity, mx = -Infinity, nn = Infinity, nx = -Infinity;
          for (const k of s[j].pts) {
            const px = k % W, py = (k / W) | 0;
            const pr = px * ux + py * uy, pn = -px * uy + py * ux;
            if (pr < mn) mn = pr; if (pr > mx) mx = pr;
            if (pn < nn) nn = pn; if (pn > nx) nx = pn;
          }
          const L = mx - mn + 1, Wn = nx - nn + 1;
          if (L > 2) { samples.push([phi, Wn]); samplesA.push([phi, s[j].area / L]); }
        }
      }
    }
    return {
      size: [W, H],
      strokes: strokes.filter((s) => s.length >= 2).map((s) => s.map((e) => ({ t: e.t, x: e.x, y: e.y, area: e.area }))),
      samples,
      nib: pickFit(fitNib(samples), fitNib(samplesA), this.estimator),
    };
  }
}

/** two width estimators (normal extent / area÷length): keep the more self-consistent fit */
function pickFit(a, b, pref) {
  if (pref === 'normal' && a && !b) return { ...a, estimator: 'normal' };
  if (!a) return b ? { ...b, estimator: 'area' } : null;
  if (!b) return { ...a, estimator: 'normal' };
  if (pref === 'area') return { ...b, estimator: 'area' };
  if (pref === 'normal-only') return { ...a, estimator: 'normal' };
  return a.errPx / a.widthPx <= b.errPx / b.widthPx ? { ...a, estimator: 'normal', alt: b } : { ...b, estimator: 'area', alt: a };
}

/** Grid search fit of the broad-nib law */
export function fitNib(samples) {
  if (samples.length < 4) return null;
  let best = null;
  for (let th = 0; th < 180; th++) {
    const t = th * Math.PI / 180;
    for (let ri = 0; ri <= 25; ri++) {
      const r = ri * 0.02;
      const base = samples.map(([phi]) => Math.sqrt(Math.sin(phi - t) ** 2 + r * r * Math.cos(phi - t) ** 2));
      let num = 0, den = 0;
      base.forEach((b, i) => { num += b * samples[i][1]; den += b * b; });
      const d = num / Math.max(1e-9, den);
      const errs = base.map((b, i) => Math.abs(samples[i][1] - d * b)).sort((a, b) => a - b);
      const err = errs[errs.length >> 1];
      if (!best || err < best.err) best = { err, th, r, d };
    }
  }
  return { angle: best.th, roundness: +best.r.toFixed(3), widthPx: +best.d.toFixed(2), errPx: +best.err.toFixed(2), n: samples.length };
}

/** Guess the ink colour: pixels that changed between first & last frames → median colour in last */
export function autoInk(first, last) {
  const rs = [], gs = [], bs = [];
  for (let j = 0; j < last.length; j += 16) {
    const d = Math.abs(first[j] - last[j]) + Math.abs(first[j + 1] - last[j + 1]) + Math.abs(first[j + 2] - last[j + 2]);
    if (d > 120) { rs.push(last[j]); gs.push(last[j + 1]); bs.push(last[j + 2]); }
  }
  if (!rs.length) return [0, 0, 0];
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  return [med(rs), med(gs), med(bs)];
}

/** Convert learned trajectories (pixels, y-down) into editor strokes (nib units, y-up) */
export function trajectoriesToStrokes(result, { nibPx, origin } = {}) {
  const d = nibPx || result.nib?.widthPx || 20;
  const [W, H] = result.size;
  const o = origin || { x: W, y: H * 0.6 };
  return result.strokes.map((s, k) => {
    const pts = s.map((e) => ({ x: (e.x - o.x) / d, y: (o.y - e.y) / d }));
    const simp = rdp(pts, 0.05);
    let nodes;
    if (simp.length >= 4) nodes = segmentsToNodes(fitOpen(simp, 0.12));
    else nodes = simp.map((p) => ({ x: p.x, y: p.y }));
    return { n: nodes, kind: 'user', name: `جرّة متعلّمة ${k + 1}`, learned: { t0: s[0].t, t1: s[s.length - 1].t } };
  });
}

/**
 * Run the tracker over an HTMLVideoElement (browser).
 * opts: {t0,t1,fps,crop:{x,y,w,h} fractions, width (analysis width px), ink, tol}
 */
export async function learnFromVideo(video, opts, onProgress) {
  const { t0 = 0, t1 = video.duration, fps = 10, crop = { x: 0, y: 0, w: 1, h: 1 }, width = 360 } = opts;
  const vw = video.videoWidth, vh = video.videoHeight;
  const sx = crop.x * vw, sy = crop.y * vh, sw = crop.w * vw, sh = crop.h * vh;
  const W = Math.round(width), H = Math.round(width * sh / sw);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const grab = async (t) => {
    await new Promise((res) => { const h = () => { video.removeEventListener('seeked', h); res(); }; video.addEventListener('seeked', h); video.currentTime = Math.min(t, video.duration - 0.001); });
    g.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
    return g.getImageData(0, 0, W, H).data;
  };
  let ink = opts.ink;
  if (!ink) { const a = await grab(t0), b = await grab(t1); ink = autoInk(a, b); }
  const tr = new InkTracker(W, H, { ink, tol: opts.tol ?? 80 });
  const n = Math.max(2, Math.ceil((t1 - t0) * fps));
  for (let i = 0; i <= n; i++) {
    const t = t0 + (i / n) * (t1 - t0);
    tr.push(await grab(t), t);
    onProgress && onProgress(i / n);
  }
  const res = tr.result();
  res.ink = ink;
  res.crop = crop;
  return res;
}
