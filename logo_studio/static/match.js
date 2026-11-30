// Matching points: the table's letter set over the logo's letter by the engine; the designer moves the points that
// are wrong. Each point is an anchor of the table letter's strokes (stroke.anchor), shown with the same number on the
// table letter (inset) and on the logo letter.
const $ = s => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const ROLE_AR = { v: 'قائم', h: 'أفقي', d: 'مائل', tooth: 'سن', bowl: 'حوض على الخط', bowl_low: 'حوض تحت الخط', loop: 'رأس مغلق',
  open_head: 'رأس مفتوح', jaw: 'فكّ العين', cup: 'كأس', neck: 'عنق الياء', tail: 'ذيل', join: 'وصلة' };
const ROLE_COL = { v: '#dc7828', h: '#dc7828', d: '#c8a01e', tooth: '#969600', bowl: '#2850c8', bowl_low: '#a032a0', loop: '#289628',
  open_head: '#3caa3c', jaw: '#5a8200', cup: '#7828aa', neck: '#0078b4', tail: '#a03c78', join: '#969696' };
const FORM_AR = { isolated: 'منفرد', initial: 'أول', medial: 'وسط', final: 'أخير' };
const pid = new URLSearchParams(location.search).get('pid');
const S = { v: null, i: 0, pts: null, dirty: false, drag: null, hover: null };

async function api(url, opt) {
  $('#busy').hidden = false;
  try {
    const r = await fetch(url, opt); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* not json */ }
    if (!r.ok) throw new Error((j && j.detail) || t || r.statusText);
    return j;
  } finally { $('#busy').hidden = true; }
}
const post = (u, b) => api(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) });
function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
const clone = o => JSON.parse(JSON.stringify(o));
const label = q => `${q.stroke + 1}.${q.anchor}`;

async function load(view) {
  if (!pid) {                                                                  // no project chosen: choose one here
    const ps = await api('/api/projects');
    $('#main').innerHTML = `<div style="padding:20px"><h3>اختر مشروع الشعار</h3>${ps.length ? ps.map(q => `<p><a href="match.html?pid=${encodeURIComponent(q.id)}">${q.id}</a>
      <span class="muted">(الخطوة ${q.step || 1}، ${q.parts} جزء)</span></p>`).join('') : '<p>لا مشروع بعد. أنشئ مشروع الشعار في الاستوديو، أو شغّل: <code>python -m logo_studio.demo</code></p>'}
      <p class="muted">نقاط المطابقة تحتاج خريطة الحروف (الخطوة ٥) في المشروع.</p></div>`;
    return;
  }
  $('#back').href = 'index.html#' + pid;
  try { S.v = view || await api(`/api/projects/${pid}/matches`); } catch (e) { $('#main').innerHTML = `<p style="padding:20px" class="bad">${e.message}</p>`; return; }
  pick(Math.min(S.i, S.v.letters.length - 1), true);
}
function pick(i, quiet) {
  if (S.dirty && !quiet && !confirm('لم تحفظ نقاط هذا الحرف. أتتركها؟')) return;
  S.i = i; const L = S.v.letters[i]; S.pts = L.points ? clone(L.points) : null; S.dirty = false; render();
}
function status(L) { if (!L.points) return 'none'; return L.points.some(q => q.by === 'user') ? 'user' : 'auto'; }

function render() {
  const box = $('#list'); box.innerHTML = '<div class="muted" style="font-size:12px">حروف الشعار بترتيب القراءة. أصفر: اقتراح المحرك · أخضر: صحّحته أنت</div>';
  S.v.letters.forEach((L, i) => {
    const b = document.createElement('button'); b.className = status(L) + (i === S.i ? ' on' : '');
    b.innerHTML = `<b>${L.name || '?'}</b>${FORM_AR[L.form] || ''}${L.in_table ? '' : ' — ليس في الجدول'}`;
    b.onclick = () => pick(i); box.appendChild(b);
  });
  drawWord(); drawMain(); drawInset(); actions();
}

function drawWord() {      // the whole logo, the selected letter darker
  const sv = $('#word'); sv.innerHTML = ''; const bs = S.v.letters.map(L => L.bounds);
  const x0 = Math.min(...bs.map(b => b[0])) - 10, y0 = Math.min(...bs.map(b => b[1])) - 10, x1 = Math.max(...bs.map(b => b[2])) + 10, y1 = Math.max(...bs.map(b => b[3])) + 10;
  sv.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  S.v.letters.forEach((L, i) => {
    const p = el('path', { d: L.ink, fill: i === S.i ? '#333' : '#c8c8c8', 'fill-rule': 'evenodd', style: 'cursor:pointer' }, sv);
    p.addEventListener('click', () => pick(i));
  });
}

function drawMain() {
  const sv = $('#cv'); sv.innerHTML = ''; const L = S.v.letters[S.i]; const U = S.v.U;
  const b = L.bounds; const m = 0.5 * U;
  const vb = [b[0] - m, b[1] - m, b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m]; sv.setAttribute('viewBox', vb.join(' '));
  const u = Math.max(vb[2], vb[3]) / 700;
  el('line', { x1: vb[0], x2: vb[0] + vb[2], y1: S.v.baseline, y2: S.v.baseline, stroke: '#7cc47f', 'stroke-width': u * 1.5 }, sv);
  S.v.letters.forEach((K, i) => { if (i !== S.i) el('path', { d: K.ink, fill: '#eee', 'fill-rule': 'evenodd' }, sv); });
  el('path', { d: L.ink, fill: '#d2d2d2', 'fill-rule': 'evenodd' }, sv);
  if (!L.in_table) { $('#hint').textContent = 'هذا الحرف بهذا الشكل ليس في جدول الحروف بعد: أضفه من محرر الجدول.'; return; }
  if (!S.pts) { $('#hint').textContent = 'لم يُقترح شيء لهذا الحرف بعد: «اقترح النقاط».'; return; }
  for (const st of L.placed || []) for (const [r, pts] of st) {
    el('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: ROLE_COL[r] || '#000', 'stroke-width': u * 3, 'stroke-dasharray': `${u * 8} ${u * 6}`, opacity: 0.8 }, sv);
  }
  // the points, joined in their stroke's order
  const by = {}; S.pts.forEach(q => { (by[q.stroke] = by[q.stroke] || []).push(q); });
  for (const k in by) el('polyline', { points: by[k].sort((a, b) => a.anchor - b.anchor).map(q => q.logo.join(',')).join(' '), fill: 'none', stroke: '#555', 'stroke-width': u * 1.2 }, sv);
  S.pts.forEach((q, n) => {
    const hot = S.hover === n;
    const c = el('circle', { cx: q.logo[0], cy: q.logo[1], r: u * (hot ? 11 : 8), fill: q.by === 'user' ? '#1e8e3e' : '#e0a030', stroke: hot ? '#d22' : '#fff', 'stroke-width': u * 2, style: 'cursor:grab' }, sv);
    c.addEventListener('pointerdown', ev => { ev.stopPropagation(); S.drag = n; sv.setPointerCapture(ev.pointerId); });
    c.addEventListener('pointerenter', () => { S.hover = n; drawInset(); });
    c.addEventListener('pointerleave', () => { S.hover = null; drawInset(); });
    const t = el('text', { x: q.logo[0] + u * 10, y: q.logo[1] - u * 10, 'font-size': u * 15, fill: '#222', 'font-weight': hot ? 'bold' : 'normal' }, sv); t.textContent = label(q);
  });
  $('#hint').textContent = 'اسحب كل نقطة إلى مكانها في حرف الشعار. الرقم «ضربة.نقطة» هو نفسه في حرف الجدول على اليسار.' + (L.score != null ? ` (تطابق الاقتراح ${Math.round(100 * L.score)}%)` : '');
}
function toLogo(ev) { const sv = $('#cv'); const pt = sv.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const q = pt.matrixTransform(sv.getScreenCTM().inverse()); return [Math.round(q.x * 100) / 100, Math.round(q.y * 100) / 100]; }

function drawInset() {
  const sv = $('#inset'); sv.innerHTML = ''; const L = S.v.letters[S.i];
  if (!L.in_table || !L.table) return;
  let xs = [], ys = []; L.table.forEach(s => s.P.forEach(p => { xs.push(p[0]); ys.push(p[1]); }));
  const x0 = Math.min(...xs) - 0.12, x1 = Math.max(...xs) + 0.12, y0 = Math.min(...ys, 0) - 0.12, y1 = Math.max(...ys) + 0.12;
  sv.setAttribute('viewBox', `${x0} ${-y1} ${x1 - x0} ${y1 - y0}`); const u = Math.max(x1 - x0, y1 - y0) / 300;
  el('line', { x1: x0, x2: x1, y1: 0, y2: 0, stroke: '#7cc47f', 'stroke-width': u }, sv);
  L.table.forEach((s, si) => {
    for (const [r, a, b] of s.roles) el('polyline', { points: s.P.slice(s.anchors[a], s.anchors[b] + 1).map(p => `${p[0]},${-p[1]}`).join(' '), fill: 'none', stroke: ROLE_COL[r] || '#000', 'stroke-width': u * 4, 'stroke-linecap': 'round' }, sv);
    s.anchors.forEach((idx, ai) => {
      const p = s.P[idx]; const n = S.pts ? S.pts.findIndex(q => q.stroke === si && q.anchor === ai) : -1; const hot = n >= 0 && n === S.hover;
      el('circle', { cx: p[0], cy: -p[1], r: u * (hot ? 7 : 4.5), fill: hot ? '#d22' : '#333' }, sv);
      const t = el('text', { x: p[0] + u * 6, y: -p[1] - u * 6, 'font-size': u * 11, fill: hot ? '#d22' : '#444' }, sv); t.textContent = `${si + 1}.${ai}`;
    });
  });
}

function actions() {
  const L = S.v.letters[S.i]; const c = $('#actions');
  c.innerHTML = `<h3><span style="font-size:22px">${L.name || '?'}</span> ${FORM_AR[L.form] || ''}</h3>
    <div class="row"><button class="btn ${S.dirty ? 'on' : ''}" id="bSave" ${S.pts ? '' : 'disabled'}>احفظ النقاط</button><button class="btn" id="bRevert" ${S.dirty ? '' : 'disabled'}>تراجع</button></div>
    <div class="row"><button class="btn" id="bOne" ${L.in_table ? '' : 'disabled'}>اقترح النقاط لهذا الحرف${L.points ? ' من جديد' : ''}</button></div>
    <div class="row"><button class="btn" id="bAll">اقترح لكل الحروف التي لم تصححها</button></div>
    ${S.dirty ? '<p class="muted" style="margin:4px 0 0;font-size:12px">تعديلات لم تُحفظ.</p>' : ''}
    ${L.points && L.points.some(q => q.by === 'user') ? '<p class="muted" style="margin:4px 0 0;font-size:12px">اقتراح جديد لهذا الحرف يمحو تصحيحاتك فيه.</p>' : ''}`;
  $('#bSave').onclick = async () => { try { const v = await post(`/api/projects/${pid}/matches/${S.i}`, { points: S.pts }); S.dirty = false; load(v); } catch (e) { alert(e.message); } };
  $('#bRevert').onclick = () => pick(S.i, true);
  $('#bOne').onclick = async () => {
    if (L.points && L.points.some(q => q.by === 'user') && !confirm('يمحو تصحيحاتك في هذا الحرف. أتتابع؟')) return;
    try { const v = await post(`/api/projects/${pid}/matches/propose`, { index: S.i }); S.dirty = false; load(v); } catch (e) { alert(e.message); }
  };
  $('#bAll').onclick = async () => {
    try {
      let v = S.v; for (const K of S.v.letters) { if (!K.in_table || (K.points && K.points.some(q => q.by === 'user'))) continue; v = await post(`/api/projects/${pid}/matches/propose`, { index: K.index }); }
      S.dirty = false; load(v);
    } catch (e) { alert(e.message); }
  };
}

function setup() {
  const sv = $('#cv');
  sv.addEventListener('pointermove', ev => { if (S.drag == null) return; S.pts[S.drag].logo = toLogo(ev); S.pts[S.drag].by = 'user'; S.dirty = true; drawMain(); actions(); });
  sv.addEventListener('pointerup', () => { S.drag = null; });
  window.addEventListener('beforeunload', ev => { if (S.dirty) { ev.preventDefault(); ev.returnValue = ''; } });
}
setup(); load();
