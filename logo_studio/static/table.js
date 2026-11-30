// The Naskh letter table editor: each letter's strokes over the chart's own letter. Drag an anchor; add or remove one;
// set each part's role; reverse a stroke; add, remove or reorder strokes; move where the letter before joins it and
// where it joins the letter after. Saving lays the strokes onto the middle of the chart letter's ink and checks them
// (core/table_build.py); the old description is kept beside, to go back to.
const $ = s => document.querySelector(s);
const ALPHABET = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
const FORMS = [['isolated', 'منفرد'], ['final', 'أخير'], ['medial', 'وسط'], ['initial', 'أول']];
const ROLE_AR = { v: 'قائم', h: 'أفقي', d: 'مائل', tooth: 'سن', bowl: 'حوض على الخط', bowl_low: 'حوض تحت الخط', loop: 'رأس مغلق',
  open_head: 'رأس مفتوح', jaw: 'فكّ العين', cup: 'كأس', neck: 'عنق الياء', tail: 'ذيل', join: 'وصلة' };
const ROLE_COL = { v: '#dc7828', h: '#dc7828', d: '#c8a01e', tooth: '#969600', bowl: '#2850c8', bowl_low: '#a032a0', loop: '#289628',
  open_head: '#3caa3c', jaw: '#5a8200', cup: '#7828aa', neck: '#0078b4', tail: '#a03c78', join: '#969696' };
const S = { data: null, key: null, W: null, segs: [], si: 0, ai: null, mode: 'move', dirty: false, ink: null, drag: null, newPts: null };
const NS = 'http://www.w3.org/2000/svg';

async function api(url, opt) {
  $('#busy').hidden = false;
  try {
    const r = await fetch(url, opt);
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* not json */ }
    if (!r.ok) throw new Error((j && j.detail) || t || r.statusText);
    return j;
  } finally { $('#busy').hidden = true; }
}
const clone = o => JSON.parse(JSON.stringify(o));
const hint = t => { $('#hint').textContent = t || ''; };

async function load(keepKey) {
  S.data = await api('/api/table');
  drawLetters(); drawChartCard(); drawLegend();
  const k = keepKey || S.key || Object.keys(S.data.spec)[0];
  if (k) await open(k, true);
}

function keysAll() {
  const ks = new Set([...Object.keys(S.data.spec), ...(S.data.in_chart || [])]);
  return ks;
}

function drawLetters() {
  const ks = keysAll(); const box = $('#letters'); box.innerHTML = '';
  const h = document.createElement('div'); h.className = 'muted'; h.style.fontSize = '12px'; h.style.marginBottom = '6px';
  h.textContent = 'أخضر: يجتاز الفحص · أحمر: يحتاج نظرك · رمادي: لم يُوصف بعد'; box.appendChild(h);
  for (const ch of ALPHABET) {
    const row = document.createElement('div'); row.className = 'lrow';
    const b = document.createElement('b'); b.textContent = ch; row.appendChild(b);
    for (const [f, ar] of FORMS) {
      const k = ch + '/' + f; const btn = document.createElement('button'); btn.textContent = ar;
      if (!ks.has(k)) { btn.disabled = true; btn.className = 'none'; btn.style.visibility = 'hidden'; }
      else if (!S.data.spec[k]) btn.className = 'none';
      else { const st = S.data.status[k]; btn.className = st === true ? 'ok' : (st === false ? 'bad' : ''); }
      if (k === S.key) btn.classList.add('on');
      btn.onclick = () => open(k);
      row.appendChild(btn);
    }
    box.appendChild(row);
  }
}

function drawChartCard() {
  const c = $('#chartCard');
  if (S.data.chart) { c.innerHTML = '<h3>جدول الحروف</h3><p class="muted" style="margin:0">محمّل على هذا الجهاز. الضربات توضع على حبر حروفه وتُفحص.</p>'; return; }
  c.innerHTML = `<h3>جدول الحروف</h3><p style="margin:0 0 6px">لم يُحمّل الجدول بعد (جدول الحروف العربية للدكتور مأمون سكّال، PDF). بدونه تُعدَّل النقاط ولا تُفحص.
    يبقى الملف على هذا الجهاز فقط.</p><input type="file" id="chartFile" accept="application/pdf">`;
  $('#chartFile').onchange = async e => {
    const fd = new FormData(); fd.append('file', e.target.files[0]);
    try { await api('/api/table/chart', { method: 'POST', body: fd }); await load(); } catch (err) { alert(err.message); }
  };
}

function drawLegend() {
  $('#legend').innerHTML = '<h3>الألوان</h3>' + Object.keys(ROLE_AR).map(r => `<span><i style="background:${ROLE_COL[r]}"></i>${ROLE_AR[r]}</span>`).join('') +
    '<p class="muted" style="margin:6px 0 0;font-size:12px">الخط المتصل: الضربة كما وُضعت على الحبر عند آخر حفظ. المتقطع ونقاطه: ما تعدّله. الدائرة الخضراء: بداية القلم، والسهم اتجاهه.</p>';
}

async function open(key, quiet) {
  if (S.dirty && !quiet && !confirm('لم تحفظ تعديلات هذا الحرف. أتتركها؟')) return;
  S.key = key; S.dirty = false; S.ai = null; S.si = 0; S.mode = 'move'; S.newPts = null;
  const sp = S.data.spec[key];
  S.W = sp ? clone(sp) : null;
  S.segs = S.W && S.W.strokes ? S.W.strokes.map(segsOf) : [];
  S.ink = null;
  if (S.data.chart && S.data.in_chart.includes(key)) {
    const [l, f] = key.split('/');
    try { S.ink = await api(`/api/table/ink/${encodeURIComponent(l)}/${f}`); } catch (e) { S.ink = null; }
  }
  drawLetters(); render();
}

function segsOf(s) {        // one role per part between two anchors
  const out = []; for (const [r, a, b] of s.roles) for (let j = a; j < b; j++) out.push(r); return out;
}
function rolesOf(segs) {    // parts with the same role one after another make one range
  const out = []; segs.forEach((r, j) => { if (out.length && out[out.length - 1][0] === r) out[out.length - 1][2] = j + 1; else out.push([r, j, j + 1]); }); return out;
}
function strokesOfW() { return S.W.same_as ? (S.data.spec[S.W.same_as] || {}).strokes || [] : S.W.strokes; }

// ---------- drawing
function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
const P2 = p => `${p[0]},${-p[1]}`;
function view() {
  let xs = [], ys = [];
  if (S.ink) { const b = S.ink.bounds; xs.push(b[0], b[2]); ys.push(b[1], b[3]); }
  if (S.W && !S.W.same_as) for (const s of S.W.strokes) for (const a of s.anchors) { xs.push(a[0]); ys.push(a[1]); }
  const g = S.data.glyphs[S.key]; if (g) for (const s of g.strokes) for (const a of s.P) { xs.push(a[0]); ys.push(a[1]); }
  if (!xs.length) { xs = [-1, 0]; ys = [-0.3, 1]; }
  const x0 = Math.min(...xs, -0.3) - 0.15, x1 = Math.max(...xs, 0) + 0.15, y0 = Math.min(...ys, -0.1) - 0.15, y1 = Math.max(...ys, 0.5) + 0.15;
  return [x0, -y1, x1 - x0, y1 - y0];
}
function render() {
  const sv = $('#cv'); sv.innerHTML = '';
  if (!S.key) return;
  const vb = view(); sv.setAttribute('viewBox', vb.join(' ')); const u = vb[2] / 900;      // about one screen pixel
  const grid = el('g', {}, sv);
  for (let y = Math.ceil(-vb[1] - vb[3]); y <= -vb[1] + 1e-9; y += 0.1) {
    const yy = Math.round(y * 10) / 10;
    el('line', { x1: vb[0], x2: vb[0] + vb[2], y1: -yy, y2: -yy, stroke: Math.abs(yy) < 1e-6 ? '#7cc47f' : '#eee', 'stroke-width': u * (Math.abs(yy) < 1e-6 ? 2 : 1) }, grid);
  }
  for (let x = 0; x >= vb[0]; x -= 0.1) el('line', { x1: x, x2: x, y1: vb[1], y2: vb[1] + vb[3], stroke: '#f3eeee', 'stroke-width': u }, grid);
  if (S.ink) el('path', { d: S.ink.d.replace(/(-?\d+\.\d+) (-?\d+\.\d+)/g, (m, x, y) => `${x} ${-y}`), fill: '#dcdcdc', 'fill-rule': 'evenodd' }, sv);
  // the stroke as laid on the ink at the last save
  const g = S.data.glyphs[S.key];
  if (g) for (const s of g.strokes) for (const [r, a, b] of s.roles) {
    const pts = s.P.slice(s.anchors[a], s.anchors[b] + 1).map(P2).join(' ');
    el('polyline', { points: pts, fill: 'none', stroke: ROLE_COL[r] || '#000', 'stroke-width': u * 5, 'stroke-linecap': 'round', opacity: S.dirty ? 0.25 : 0.85 }, sv);
  }
  if (g) for (const [k, c] of [['entry', '#e08a14'], ['exit', '#1e64dc']]) if (g[k] && !(S.W && S.W[k])) mark(sv, g[k], c, u, null);
  if (!S.W) { hint('هذا الحرف لم يُوصف بعد: «ابدأ وصفه» ثم ارسم ضربته الأولى بالنقر.'); side(); return; }
  if (S.W.same_as) { hint(`يأخذ وصف «${S.W.same_as.replace('/', ' ')}». افصله لتعدّله وحده، أو عدّل الوصف المشترك.`); side(); return; }
  // what is being edited: anchors, dashed parts by role, direction, start
  S.W.strokes.forEach((s, si) => {
    const sel = si === S.si;
    for (let j = 0; j < s.anchors.length - 1; j++) {
      el('line', { x1: s.anchors[j][0], y1: -s.anchors[j][1], x2: s.anchors[j + 1][0], y2: -s.anchors[j + 1][1], stroke: ROLE_COL[S.segs[si][j]] || '#000',
        'stroke-width': u * (sel ? 3 : 2), 'stroke-dasharray': `${u * 7} ${u * 5}`, opacity: sel ? 1 : 0.55 }, sv);
    }
    const a0 = s.anchors[0]; el('circle', { cx: a0[0], cy: -a0[1], r: u * 11, fill: 'none', stroke: '#1e9e3e', 'stroke-width': u * 2.5 }, sv);
    if (s.anchors.length > 1) {                                                   // the pen's way: an arrow in the first part
      const [p, q] = [s.anchors[0], s.anchors[1]]; const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; const ang = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
      const L = u * 12; const tip = [mx + Math.cos(ang) * L, -my + Math.sin(ang) * L];
      const w1 = [mx + Math.cos(ang + 2.6) * L, -my + Math.sin(ang + 2.6) * L], w2 = [mx + Math.cos(ang - 2.6) * L, -my + Math.sin(ang - 2.6) * L];
      el('polygon', { points: [tip, w1, w2].map(t => t.join(',')).join(' '), fill: '#1e9e3e', opacity: sel ? 1 : 0.5 }, sv);
    }
    s.anchors.forEach((a, ai) => {
      const c = el('circle', { cx: a[0], cy: -a[1], r: u * (sel ? 7 : 5), fill: sel && ai === S.ai ? '#d22' : '#333', stroke: '#fff', 'stroke-width': u * 1.5,
        style: 'cursor:grab' }, sv);
      c.addEventListener('pointerdown', ev => { ev.stopPropagation(); S.si = si; S.ai = ai; S.drag = { kind: 'anchor', si, ai }; sv.setPointerCapture(ev.pointerId); render(); side(); });
      if (sel) { const t = el('text', { x: a[0] + u * 9, y: -a[1] - u * 9, 'font-size': u * 13, fill: '#555' }, sv); t.textContent = ai; }
    });
  });
  for (const [k, c] of [['entry', '#e08a14'], ['exit', '#1e64dc']]) if (S.W[k]) mark(sv, S.W[k], c, u, k);
  if (S.newPts) {
    el('polyline', { points: S.newPts.map(P2).join(' '), fill: 'none', stroke: '#d22', 'stroke-width': u * 3, 'stroke-dasharray': `${u * 4} ${u * 4}` }, sv);
    S.newPts.forEach(p => el('circle', { cx: p[0], cy: -p[1], r: u * 5, fill: '#d22' }, sv));
  }
  hint({ move: 'اسحب أي نقطة. انقر نقطة لتحديدها (Delete يحذفها).', add: 'انقر على الشاشة: تُضاف نقطة إلى الضربة المحددة في أقرب جزء منها.',
    new: 'انقر النقاط بترتيب الكتابة، ثم «إنهاء الضربة».' }[S.mode]);
  side();
}
function mark(sv, p, col, u, kind) {
  const L = u * 10; const pts = [[p[0] - L, -p[1] - L * 1.4], [p[0] + L, -p[1] - L * 1.4], [p[0], -p[1]]].map(t => t.join(',')).join(' ');
  const m = el('polygon', { points: pts, fill: col, stroke: '#fff', 'stroke-width': u, style: kind ? 'cursor:grab' : '' }, sv);
  if (kind) m.addEventListener('pointerdown', ev => { ev.stopPropagation(); S.drag = { kind }; $('#cv').setPointerCapture(ev.pointerId); });
}
function toTable(ev) {
  const sv = $('#cv'); const pt = sv.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
  const q = pt.matrixTransform(sv.getScreenCTM().inverse()); return [Math.round(q.x * 1000) / 1000, Math.round(-q.y * 1000) / 1000];
}
function setup() {
  const sv = $('#cv');
  sv.addEventListener('pointermove', ev => {
    if (!S.drag) return; const p = toTable(ev);
    if (S.drag.kind === 'anchor') S.W.strokes[S.drag.si].anchors[S.drag.ai] = p; else S.W[S.drag.kind] = p;
    S.dirty = true; render();
  });
  sv.addEventListener('pointerup', () => { S.drag = null; });
  sv.addEventListener('pointerdown', ev => {
    if (!S.W || S.W.same_as) return; const p = toTable(ev);
    if (S.mode === 'new') { S.newPts = (S.newPts || []).concat([p]); render(); return; }
    if (S.mode === 'add' && S.W.strokes[S.si]) { insertAnchor(S.si, p); S.dirty = true; render(); }
  });
  document.addEventListener('keydown', ev => {
    if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'SELECT') return;
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && S.ai != null) { ev.preventDefault(); delAnchor(); }
    if (ev.key === 'Escape') { S.mode = 'move'; S.newPts = null; render(); }
  });
  window.addEventListener('beforeunload', ev => { if (S.dirty) { ev.preventDefault(); ev.returnValue = ''; } });
}

// ---------- editing
function insertAnchor(si, p) {
  const A = S.W.strokes[si].anchors; let best = 0, bd = 1e9;
  for (let j = 0; j < A.length - 1; j++) {
    const [a, b] = [A[j], A[j + 1]]; const dx = b[0] - a[0], dy = b[1] - a[1]; const L2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); const qx = a[0] + t * dx, qy = a[1] + t * dy;
    const d = Math.hypot(p[0] - qx, p[1] - qy); if (d < bd) { bd = d; best = j; }
  }
  A.splice(best + 1, 0, p); S.segs[si].splice(best + 1, 0, S.segs[si][best]); S.ai = best + 1;
}
function delAnchor() {
  const s = S.W.strokes[S.si]; if (!s || S.ai == null) return;
  if (s.anchors.length <= 2) { alert('الضربة نقطتان على الأقل: احذف الضربة كلها إن أردت.'); return; }
  s.anchors.splice(S.ai, 1); S.segs[S.si].splice(Math.min(S.ai, S.segs[S.si].length - 1), 1); S.ai = null; S.dirty = true; render();
}
function side() {
  const gc = $('#glyphCard'), sc = $('#strokeCard'), jc = $('#joinCard');
  const [l, f] = S.key.split('/'); const chk = S.data.check[S.key]; const st = S.data.status[S.key];
  let h = `<h3><span style="font-size:22px">${l}</span> ${FORMS.find(x => x[0] === f)[1]}</h3>`;
  if (chk && chk.inside != null) h += `<div class="chk">الخط داخل الحبر <b class="${chk.inside >= 0.9 ? 'good' : 'bad'}">${Math.round(100 * chk.inside)}%</b> ·
    الحبر قريب من الخط <b class="${chk.cover >= 0.75 ? 'good' : 'bad'}">${Math.round(100 * chk.cover)}%</b> · النقاط <b class="${chk.dots_ok ? 'good' : 'bad'}">${chk.dots[0]} ${chk.dots[1] === 'above' ? 'فوق' : (chk.dots[1] === 'below' ? 'تحت' : '')}</b>
    ${st === true ? ' — <b class="good">يجتاز</b>' : (st === false ? ' — <b class="bad">يحتاج نظرك</b>' : '')}</div>`;
  else if (chk && chk.error) h += `<p class="bad">${chk.error}</p>`;
  if (!S.W) h += `<div class="row"><button class="btn" id="bStart">ابدأ وصفه</button></div>`;
  else if (S.W.same_as) h += `<div class="row"><button class="btn" id="bDetach">افصله وعدّله وحده</button><button class="btn" id="bGoSrc">عدّل الوصف المشترك</button></div>`;
  else h += `<div class="row"><button class="btn ${S.dirty ? 'on' : ''}" id="bSave">احفظ وضَعه على الحبر</button><button class="btn" id="bRevert">تراجع عن التعديل</button></div>
    ${S.dirty ? '<p class="muted" style="margin:4px 0 0;font-size:12px">تعديلات لم تُحفظ.</p>' : ''}`;
  gc.innerHTML = h;
  if ($('#bStart')) $('#bStart').onclick = () => { S.W = { strokes: [] }; S.segs = []; S.mode = 'new'; S.newPts = []; S.dirty = true; render(); };
  if ($('#bDetach')) $('#bDetach').onclick = () => { const src = S.data.spec[S.W.same_as]; S.W = clone(src); delete S.W.same_as; S.segs = S.W.strokes.map(segsOf); S.dirty = true; render(); };
  if ($('#bGoSrc')) $('#bGoSrc').onclick = () => open(S.W.same_as);
  if ($('#bSave')) $('#bSave').onclick = save;
  if ($('#bRevert')) $('#bRevert').onclick = () => { S.dirty = false; open(S.key, true); };
  if (!S.W || S.W.same_as) { sc.innerHTML = ''; jc.innerHTML = ''; return; }
  // strokes and the parts of the selected one
  let s = `<h3>الضربات (بترتيب الكتابة)</h3>`;
  S.W.strokes.forEach((k, i) => { s += `<div class="stk ${i === S.si ? 'on' : ''}" data-si="${i}">${i + 1}. ${rolesOf(S.segs[i]).map(r => ROLE_AR[r[0]] || r[0]).join(' ← ')}</div>`; });
  s += `<div class="row"><button class="btn ${S.mode === 'move' ? 'on' : ''}" data-mode="move">تحريك</button><button class="btn ${S.mode === 'add' ? 'on' : ''}" data-mode="add">أضف نقطة</button>
    <button class="btn" id="bDelA" ${S.ai == null ? 'disabled' : ''}>احذف النقطة</button></div>
    <div class="row"><button class="btn" id="bRev">اعكس اتجاه الضربة</button><button class="btn" id="bUp">قبلها</button><button class="btn" id="bDown">بعدها</button><button class="btn" id="bDelS">احذف الضربة</button></div>
    <div class="row">${S.mode === 'new' ? `<button class="btn on" id="bEndNew">إنهاء الضربة</button><button class="btn" id="bCancelNew">إلغاء</button>` : `<button class="btn" id="bNew">ضربة جديدة</button>`}</div>`;
  const cur = S.W.strokes[S.si];
  if (cur) {
    s += `<h3 style="margin-top:10px">أجزاء الضربة ${S.si + 1}</h3>`;
    S.segs[S.si].forEach((r, j) => {
      s += `<div class="seg">من ${j} إلى ${j + 1}<select data-seg="${j}">${Object.keys(ROLE_AR).map(k => `<option value="${k}" ${k === r ? 'selected' : ''}>${ROLE_AR[k]}</option>`).join('')}</select></div>`;
    });
  }
  sc.innerHTML = s;
  sc.querySelectorAll('[data-si]').forEach(e => e.onclick = () => { S.si = +e.dataset.si; S.ai = null; render(); });
  sc.querySelectorAll('[data-mode]').forEach(e => e.onclick = () => { S.mode = e.dataset.mode; S.newPts = null; render(); });
  sc.querySelectorAll('[data-seg]').forEach(e => e.onchange = () => { S.segs[S.si][+e.dataset.seg] = e.value; S.dirty = true; render(); });
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('#bDelA', delAnchor);
  on('#bRev', () => { if (!cur) return; cur.anchors.reverse(); S.segs[S.si].reverse(); S.ai = null; S.dirty = true; render(); });
  on('#bUp', () => { if (S.si > 0) { swap(S.si, S.si - 1); S.si--; S.dirty = true; render(); } });
  on('#bDown', () => { if (S.si < S.W.strokes.length - 1) { swap(S.si, S.si + 1); S.si++; S.dirty = true; render(); } });
  on('#bDelS', () => { if (!cur || !confirm('تُحذف الضربة كلها؟')) return; S.W.strokes.splice(S.si, 1); S.segs.splice(S.si, 1); S.si = Math.max(0, S.si - 1); S.dirty = true; render(); });
  on('#bNew', () => { S.mode = 'new'; S.newPts = []; render(); });
  on('#bCancelNew', () => { S.mode = 'move'; S.newPts = null; render(); });
  on('#bEndNew', () => {
    if (!S.newPts || S.newPts.length < 2) { alert('الضربة نقطتان على الأقل.'); return; }
    S.W.strokes.push({ anchors: S.newPts, roles: [] }); S.segs.push(S.newPts.slice(1).map(() => 'join')); S.si = S.W.strokes.length - 1;
    S.newPts = null; S.mode = 'move'; S.dirty = true; render();
  });
  // joins
  jc.innerHTML = `<h3>الاتصال</h3>
    <label class="row"><input type="checkbox" id="cEntry" ${S.W.entry ? 'checked' : ''}> دخول الحرف السابق (المثلث البرتقالي)</label>
    <label class="row"><input type="checkbox" id="cExit" ${S.W.exit ? 'checked' : ''}> الخروج إلى الحرف التالي (المثلث الأزرق)</label>
    <p class="muted" style="margin:4px 0 0;font-size:12px">الحرف الأوسط له الاثنان، والأول خروج فقط، والأخير دخول فقط، والمنفرد لا شيء. اسحب المثلث إلى مكانه.</p>`;
  const tog = (id, k, def) => { $(id).onchange = e => { if (e.target.checked) S.W[k] = def(); else delete S.W[k]; S.dirty = true; render(); }; };
  const firstA = () => (S.W.strokes[0] || { anchors: [[0, 0.1]] }).anchors[0].slice(), lastA = () => { const ss = S.W.strokes[S.W.strokes.length - 1] || { anchors: [[-0.3, 0.05]] }; return ss.anchors[ss.anchors.length - 1].slice(); };
  tog('#cEntry', 'entry', firstA); tog('#cExit', 'exit', lastA);
}
function swap(i, j) { [S.W.strokes[i], S.W.strokes[j]] = [S.W.strokes[j], S.W.strokes[i]]; [S.segs[i], S.segs[j]] = [S.segs[j], S.segs[i]]; }

async function save() {
  const W = clone(S.W);
  W.strokes = W.strokes.map((s, i) => ({ anchors: s.anchors, roles: rolesOf(S.segs[i]) }));
  const [l, f] = S.key.split('/');
  try {
    const r = await api(`/api/table/glyph/${encodeURIComponent(l)}/${f}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ glyph: W }) });
    S.data.spec[S.key] = clone(W); S.data.glyphs[S.key] = r.glyph; S.data.check[S.key] = r.check; S.data.status[S.key] = r.status;
    S.dirty = false; await load(S.key);
  } catch (e) { alert(e.message); }
}

setup(); load();
