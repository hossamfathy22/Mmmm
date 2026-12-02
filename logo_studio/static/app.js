// Logo Studio — the eight steps we followed on Women Tech, for any logo.
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const S = {                       // everything the page knows about the open project
  id: null, state: null, step: 1, tool: null, cats: {}, cat: 'h_mid',
  marks: [], measure: null, ref: null, glyphs: [], design: { strokes: [], connections: [], erase: [], hide: [], copies: [] },
  sel: { target: null, match: null }, active: null, vb: null,
};
const STEP_NAMES = { 1: 'الشعار والمنحنيات', 2: 'الوحدة وخط القاعدة', 3: 'تعليم الضربات', 4: 'القياس والتوحيد', 5: 'القياسات الكاملة', 6: 'الاختبار', 7: 'الخط المرجعي', 8: 'بناء الحرف', 9: 'التصدير' };

// ---------- server
async function api(path, opts = {}) {
  $('#busy').hidden = false;
  try {
    const r = await fetch(path, opts);
    if (!r.ok) { let m = r.statusText; try { m = (await r.json()).detail || m; } catch (e) {} throw new Error(m); }
    return await r.json();
  } finally { $('#busy').hidden = true; }
}
const post = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
function fail(e) { alert('خطأ: ' + e.message); }

// ---------- viewer (pan / zoom / pick points in logo coordinates)
const view = $('#view');
function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function clear(id) { const g = $(id); while (g.firstChild) g.removeChild(g.firstChild); return g; }
function setVB(x, y, w, h) { S.vb = [x, y, w, h]; view.setAttribute('viewBox', `${x} ${y} ${w} ${h}`); }
function fit(w, h) { const pad = Math.max(w, h) * 0.04; setVB(-pad, -pad, w + 2 * pad, h + 2 * pad); }
function pt(ev) { const p = view.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; const q = p.matrixTransform(view.getScreenCTM().inverse()); return [q.x, q.y]; }
const U = () => (S.state && S.state.U) || 10;
view.addEventListener('wheel', ev => {
  ev.preventDefault(); if (!S.vb) return;
  const [mx, my] = pt(ev); const k = ev.deltaY > 0 ? 1.15 : 1 / 1.15; const [x, y, w, h] = S.vb;
  setVB(mx - (mx - x) * k, my - (my - y) * k, w * k, h * k);
}, { passive: false });
let drag = null;
view.addEventListener('pointerdown', ev => {
  const p = pt(ev);
  if (ev.button === 1 || ev.button === 2 || ev.shiftKey || !S.tool) { drag = { pan: true, sx: ev.clientX, sy: ev.clientY, vb: S.vb.slice() }; view.setPointerCapture(ev.pointerId); return; }
  drag = { p0: p, p1: p }; view.setPointerCapture(ev.pointerId);
  if (TOOLS[S.tool] && TOOLS[S.tool].down) TOOLS[S.tool].down(p);
});
view.addEventListener('pointermove', ev => {
  if (!drag) return;
  if (drag.pan) { const r = view.getBoundingClientRect(); const [x, y, w, h] = drag.vb; const s = w / r.width; setVB(x - (ev.clientX - drag.sx) * s, y - (ev.clientY - drag.sy) * s, w, h); return; }
  drag.p1 = pt(ev); if (TOOLS[S.tool] && TOOLS[S.tool].move) TOOLS[S.tool].move(drag.p0, drag.p1);
});
view.addEventListener('pointerup', ev => {
  if (!drag) return; const d = drag; drag = null;
  if (d.pan) return;
  if (TOOLS[S.tool] && TOOLS[S.tool].up) TOOLS[S.tool].up(d.p0, pt(ev));
});
view.addEventListener('contextmenu', e => e.preventDefault());

function tempLine(a, b, color, w) { const g = clear('#L-temp'); el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', opacity: .7 }, g); }
function tempRect(a, b, color) { const g = clear('#L-temp'); el('rect', { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]), fill: color, 'fill-opacity': .15, stroke: color, 'stroke-width': U() * 0.02 }, g); }

// ---------- tools: what a click / drag does in each step
const TOOLS = {
  crop: { move: (a, b) => tempRect(a, b, '#1f6fe0'), up: (a, b) => { S.box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; tempRect(a, b, '#1f6fe0'); hint('تم تحديد منطقة الشعار. اضغط «حوّل إلى منحنيات».'); } },
  unit: { move: (a, b) => tempLine(a, b, '#d62828', U() * 0.03), up: (a, b) => { const u = Math.abs(b[1] - a[1]); if (u > 1) { $('#inU').value = u.toFixed(2); hint('الوحدة = ' + u.toFixed(2) + ' بكسل. احفظ.'); } } },
  baseline: { up: (a, b) => {
      const ins = document.querySelectorAll('[data-rowbase]');
      const r = S.rowPick != null ? S.rowPick : (ins.length === 1 ? ins[0].dataset.rowbase : null);
      if (r == null) { hint('في الشعار أكثر من سطر: اضغط «انقر عليه في الشعار» بجانب السطر الذي تريده أولاً.'); return; }
      document.querySelector(`[data-rowbase="${r}"]`).value = b[1].toFixed(2); S.rowPick = null; drawSettings(+$('#inU').value, rowBases()); hint('احفظ.'); } },
  mark: { move: (a, b) => tempLine(a, b, (S.cats[S.cat] || { color: '#888' }).color, U() * 0.08), up: (a, b) => {
      clear('#L-temp'); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < U() * 0.05) return;
      const id = String(1 + Math.max(0, ...S.marks.map(m => +m.id || 0)));
      S.marks.push({ id, cat: S.cat, p0: a, p1: b }); drawMarks(); renderMarkList(); } },
  height: { up: (a, b) => { const h = (S.state.baseline - b[1]) / U(); $('#inMH').value = h.toFixed(3); hint('ارتفاع النقطة فوق خط القاعدة = ' + h.toFixed(3) + ' وحدة'); } },
  rightx: { up: (a, b) => { $('#inRX').value = b[0].toFixed(2); hint('سيقع الطرف الأيمن للحرف عند x = ' + b[0].toFixed(1)); } },
  extend: { up: (a, b) => { const st = S.design.strokes[S.active.i]; const key = S.active.where === 'before' ? 'extend_before' : 'extend_after'; (st[key] = st[key] || []).push(b); drawDesign(); renderStrokes(); } },
  conn: { up: (a, b) => { const c = S.design.connections[S.active.i]; c.points.push(b); drawDesign(); renderConnections(); } },
  letter: { down: p => { S.curPath = [p]; },
    move: (a, b) => { const P = S.curPath; if (!P) return; const q = P[P.length - 1]; if (Math.hypot(b[0] - q[0], b[1] - q[1]) > U() * 0.03) P.push(b);
      const g = clear('#L-temp'); polyline(P, { stroke: S.letterPaths.length % 2 ? '#1f6fe0' : '#e0b400', 'stroke-width': U() * .06, 'stroke-linecap': 'round', opacity: .8 }, g); },
    up: () => { const P = S.curPath; S.curPath = null; clear('#L-temp'); if (P && P.length > 3) { S.letterPaths.push(P); drawLetterPaths(); renderLetterList(); } } },
  erase: { move: (a, b) => tempRect(a, b, '#c62828'), up: (a, b) => { clear('#L-temp'); const part = $('#erasePart').value; S.design.erase.push({ part, rect: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] }); drawDesign(); renderErase(); } },
};
function setTool(t, label) {
  S.tool = t; document.querySelectorAll('#toolbar button[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  hint(label || ''); clear('#L-temp');
}
function hint(t) { $('#hint').textContent = t || ''; }

// ---------- drawing layers
function drawPicture() {
  const g = clear('#L-pic'); clear('#L-logo');
  const [W, H] = S.state.picture || [1000, 1000];
  el('image', { href: `/api/projects/${S.id}/picture`, x: 0, y: 0, width: W, height: H }, g);
  if (!S.vb) fit(W, H);
}
async function drawLogo(highlight) {
  clear('#L-pic');
  const parts = S.parts || (S.parts = await api(`/api/projects/${S.id}/parts`));
  const g = clear('#L-logo');
  for (const p of parts) {
    const path = el('path', { d: p.d, fill: (S.step === 8 && S.design.hide.includes(p.name)) ? '#e6e6e6' : '#222', 'fill-rule': 'evenodd', 'data-part': p.name }, g);
    el('title', {}, path).textContent = p.name;
  }
}
function drawSettings(u, bases) {
  // bases: [[row, y], ...] - every row's baseline drawn and named, so the designer sees which field is which line
  const g = clear('#L-over'); if (!S.state.size) return; const [W] = S.state.size;
  if (!Array.isArray(bases)) bases = [['0', bases]];
  bases.forEach(([r, base], i) => {
    el('line', { x1: -5, y1: base, x2: W + 5, y2: base, stroke: '#1e8e3e', 'stroke-width': u * 0.02, 'stroke-dasharray': `${u * .1} ${u * .05}` }, g);
    const l = el('text', { x: W - u * 1.6, y: base - u * .06, 'font-size': u * 0.25, fill: '#1e8e3e' }, g); l.textContent = 'السطر ' + (+r + 1);
    if (i === 0) {
      el('rect', { x: 2, y: base - u, width: u * 0.12, height: u, fill: '#d62828', opacity: .6 }, g);
      const t = el('text', { x: 2 + u * .18, y: base - u / 2, 'font-size': u * 0.35, fill: '#d62828' }, g); t.textContent = '1 U';
    }
  });
}
function rowBases() { return [...document.querySelectorAll('[data-rowbase]')].map(i => [i.dataset.rowbase, +i.value]); }
function drawMarks(results) {
  const g = clear('#L-over');
  for (const m of S.marks) {
    const c = (S.cats[m.cat] || {}).color || '#888';
    el('line', { x1: m.p0[0], y1: m.p0[1], x2: m.p1[0], y2: m.p1[1], stroke: c, 'stroke-width': U() * 0.08, 'stroke-linecap': 'round', opacity: .65 }, g);
    const t = el('text', { x: m.p1[0] + U() * .05, y: m.p1[1] - U() * .05, 'font-size': U() * .22, fill: '#000' }, g); t.textContent = m.id;
    const r = results && results[m.id];
    if (r && r.seg) { const s = r.seg; el('line', { x1: s[0][0], y1: s[0][1], x2: s[s.length - 1][0], y2: s[s.length - 1][1], stroke: '#000', 'stroke-width': U() * 0.02 }, g);
      const tt = el('text', { x: r.at[0] + U() * .08, y: r.at[1] + U() * .3, 'font-size': U() * .2, fill: '#c62828' }, g); tt.textContent = r.width.toFixed(3); }
  }
}
function polyline(P, attrs, g) { return el('polyline', Object.assign({ points: P.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' '), fill: 'none' }, attrs), g); }
function drawReference() {
  const g = clear('#L-ref'); if (!S.ref) return;
  el('path', { d: S.ref.word_path, fill: '#c62828', 'fill-opacity': .12, stroke: '#c62828', 'stroke-width': U() * .01 }, g);
  el('path', { d: S.ref.glyph_path, fill: '#c62828', 'fill-opacity': .25, stroke: '#c62828', 'stroke-width': U() * .02 }, g);
  const colors = ['#1f6fe0', '#1e8e3e', '#a347c2', '#e09100', '#0097a7', '#6d4c41', '#d81b60', '#5e35b1'];
  for (const e of S.ref.edges) {
    const col = colors[e.id % colors.length];
    polyline(e.P, { stroke: col, 'stroke-width': U() * .04 }, g);
    const m = e.P[Math.floor(e.P.length / 2)];
    const t = el('text', { x: m[0], y: m[1] - U() * .08, 'font-size': U() * .28, fill: col, 'font-weight': 'bold' }, g); t.textContent = e.id;
  }
}
function drawDesign() {
  const g = clear('#L-over');
  S.design.strokes.forEach((st, i) => { ['extend_before', 'extend_after'].forEach(k => (st[k] || []).forEach(p => el('circle', { cx: p[0], cy: p[1], r: U() * .05, fill: '#1f6fe0' }, g))); });
  S.design.connections.forEach((c, i) => { if (c.points.length) polyline(c.points, { stroke: '#1e8e3e', 'stroke-width': U() * .03, 'stroke-dasharray': `${U() * .06}` }, g); c.points.forEach(p => el('circle', { cx: p[0], cy: p[1], r: U() * .05, fill: '#1e8e3e' }, g)); });
  S.design.erase.forEach(e => { const r = e.rect; el('rect', { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1], fill: '#c62828', 'fill-opacity': .08, stroke: '#c62828', 'stroke-width': U() * .02 }, g); });
}
function drawResult(show) {
  const g = clear('#L-result'); const r = S.state.result; if (!r || !show) { $('#L-logo').style.opacity = 1; return; }
  $('#L-logo').style.opacity = .12;
  el('path', { d: r.path, fill: '#111', 'fill-rule': 'evenodd' }, g);
}

// ---------- steps
function setStep(n) {
  S.step = n; document.querySelectorAll('#steps button[data-step]').forEach(b => { b.classList.toggle('on', +b.dataset.step === n); b.classList.toggle('done', S.state && +b.dataset.step < (S.state.step || 1)); });
  setTool(null); const tb = $('#toolbar'); tb.innerHTML = ''; $('#panel').innerHTML = '';
  clear('#L-over'); clear('#L-temp'); clear('#L-ref'); clear('#L-result'); $('#L-logo').style.opacity = 1;
  if (!S.id && n !== 1) { $('#panel').innerHTML = '<p>ابدأ برفع شعار في الخطوة الأولى.</p>'; return; }
  STEPS[n]();
}
function tool(label, t, help) { const b = document.createElement('button'); b.textContent = label; b.dataset.tool = t; b.onclick = () => setTool(S.tool === t ? null : t, help); $('#toolbar').appendChild(b); return b; }
function btn(label, fn, primary, parent) { const b = document.createElement('button'); b.className = 'btn' + (primary ? ' primary' : ''); b.textContent = label; b.onclick = fn; (parent || $('#toolbar')).appendChild(b); return b; }
const fmt = v => (v === null || v === undefined || Number.isNaN(v)) ? '—' : (+v).toFixed(3);

const STEPS = {
  1() {
    const p = $('#panel');
    p.innerHTML = `<h2>١. الشعار والمنحنيات</h2>
      <p>ارفع صورة الشعار. حدّد بالسحب منطقة الشعار إن كانت الصورة فيها أشياء أخرى، ثم حوّله إلى منحنيات بيزيه. الحافة تقع في منتصف المسافة بين لون الخلفية ولون الحرف، والزوايا الحادة فقط حيث ينكسر المحيط فعلاً.</p>
      <div class="row"><input type="file" id="file" accept="image/*"> <span class="muted">PNG أو JPG، والأكبر أدق.</span></div>
      <div id="rep"></div>`;
    $('#file').onchange = async ev => {
      const f = ev.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f);
      try { const st = await api('/api/projects', { method: 'POST', body: fd }); await openProject(st.id, 1); } catch (e) { fail(e); }
    };
    if (!S.id) return;
    tool('حدّد منطقة الشعار', 'crop', 'اسحب مستطيلاً حول الشعار.');
    btn('حوّل إلى منحنيات', async () => {
      try { const r = await post(`/api/projects/${S.id}/vectorize`, { box: S.box || null }); S.parts = null; await reload(); S.vb = null; fit(...S.state.size); await drawLogo(); showReport(); setStep(1); } catch (e) { fail(e); }
    }, true);
    if (S.state.parts) { if (!S.vb || S.vbFor !== 'logo') { fit(...S.state.size); S.vbFor = 'logo'; } drawLogo(); btn('اعرض الصورة الأصلية', () => { S.vb = null; S.vbFor = 'pic'; drawPicture(); }); showReport(); }
    else { drawPicture(); }
  },
  2() {
    drawLogo(); const st = S.state;
    $('#panel').innerHTML = `<h2>٢. الوحدة وخط القاعدة</h2>
      <p>كل الأرقام تُكتب بوحدة واحدة. في Women Tech كانت الوحدة ارتفاع الحرف اللاتيني الصغير. اختر ما يناسب هذا الشعار: ارسم خطاً عمودياً بطول الوحدة، أو اكتب الرقم. ثم حدّد خط القاعدة الذي تجلس عليه الحروف العربية.</p>
      <div class="row">الوحدة (بكسل): <input type="number" step="0.01" id="inU" value="${(st.U || 0).toFixed(2)}"></div>
      <p class="muted">البكسل الواحد في الصورة = <b id="pxU">${(1 / (st.U || 1)).toFixed(3)}</b> من الوحدة. أي فرق أصغر من ذلك ليس حقيقياً.</p>
      <h3>خط القاعدة لكل سطر</h3><p class="muted">لكل سطر في الشعار خط قاعدته (السطر ١ هو الأعلى)، وكل خطوة تقيس بخط قاعدة السطر الذي تعمل عليه. اقترحه البرنامج من أسفل الحبر في كل سطر؛ الخطوط مرسومة على الشعار بأسمائها. صحّح خط السطر الذي فيه الحروف العربية.</p>
      <h3>طرق جديدة تحت التجربة</h3><p class="muted">كل طريقة جديدة تبدأ مطفأة. شغّلها لهذا المشروع لتقارنها بالطريقة المعتمدة على الشعار نفسه؛ لا تصير افتراضية إلا بعد اعتمادك.</p><div id="optBox"></div>
      <div id="rowBases">${(Object.keys(st.row_baselines || {}).length ? Object.entries(st.row_baselines) : [['0', st.baseline || 0]]).sort((a, b) => +a[0] - +b[0]).map(([r, y]) => `<div class="row">السطر ${+r + 1}: <input type="number" step="0.01" data-rowbase="${r}" value="${(+y).toFixed(2)}"> <button class="btn" data-rowpick="${r}">انقر عليه في الشعار</button></div>`).join('')}</div>`;
    tool('ارسم الوحدة', 'unit', 'اسحب من أعلى الحرف إلى أسفله.');
    tool('حدّد خط القاعدة', 'baseline', 'انقر على خط القاعدة.');
    document.querySelectorAll('[data-rowpick]').forEach(b => b.onclick = () => { S.rowPick = b.dataset.rowpick; setTool('baseline', 'انقر على خط قاعدة السطر ' + (+S.rowPick + 1) + '.'); });
    api('/api/options').then(os => { $('#optBox').innerHTML = os.map(o => `<label class="row"><input type="checkbox" data-opt="${o.key}" ${((st.options || {})[o.key] ?? o.default) ? 'checked' : ''}> ${o.name}</label>`).join('') || '<p class="muted">لا شيء الآن.</p>'; });
    btn('احفظ', async () => { try {
      const rb = {}; document.querySelectorAll('[data-rowbase]').forEach(i => rb[i.dataset.rowbase] = +i.value);
      const opts = {}; document.querySelectorAll('[data-opt]').forEach(i => opts[i.dataset.opt] = i.checked);
      const r = await post(`/api/projects/${S.id}/settings`, { U: +$('#inU').value, baseline: rb['0'] != null ? rb['0'] : st.baseline, row_baselines: rb, options: opts });
      S.state.options = r.options; S.state.U = r.U; S.state.baseline = r.baseline; S.state.row_baselines = r.row_baselines; $('#pxU').textContent = (1 / r.U).toFixed(3); drawSettings(r.U, rowBases()); hint('حُفظت.'); } catch (e) { fail(e); } }, true);
    $('#inU').oninput = () => drawSettings(+$('#inU').value, rowBases());
    document.querySelectorAll('[data-rowbase]').forEach(i => i.oninput = () => drawSettings(+$('#inU').value, rowBases()));
    drawSettings(st.U, rowBases());
  },
  3() {
    drawLogo(); drawMarks();
    const p = $('#panel');
    p.innerHTML = `<h2>٣. تعليم الضربات</h2>
      <p>أنت تقرر ما الضربة وأين تبدأ وأين تنتهي. ارسم خطاً قصيراً عبر الضربة في كل موضع، واختر نوع المكان قبل الرسم. البرنامج يقيس فقط.</p>
      <div id="palette" class="row"></div>
      <p class="muted">التكبير بعجلة الفأرة، والتحريك بالزر الأيمن أو بـ Shift مع السحب.</p>
      <div id="markList"></div>`;
    const pal = $('#palette');
    { const b = document.createElement('span'); b.className = 'chip' + (S.cat === '' ? ' on' : ''); b.innerHTML = `<span class="sw" style="background:#888"></span>بلا نوع: يقترحه المحرك`; b.onclick = () => { S.cat = ''; pal.querySelectorAll('.chip').forEach(c => c.classList.remove('on')); b.classList.add('on'); setTool('mark', 'ارسم خطاً عبر الضربة أو على حافة الطرف؛ المحرك يقترح نوعه.'); }; pal.appendChild(b); }
    for (const k in S.cats) { const b = document.createElement('span'); b.className = 'chip' + (k === S.cat ? ' on' : ''); b.innerHTML = `<span class="sw" style="background:${S.cats[k].color}"></span>${S.cats[k].ar}`; b.onclick = () => { S.cat = k; pal.querySelectorAll('.chip').forEach(c => c.classList.remove('on')); b.classList.add('on'); setTool('mark', 'ارسم خطاً عبر الضربة: ' + S.cats[k].ar); }; pal.appendChild(b); }
    tool('علّم', 'mark', 'ارسم خطاً عبر الضربة.');
    btn('تراجع', () => { S.marks.pop(); drawMarks(); renderMarkList(); });
    renderMarkList(); setTool('mark', 'اختر النوع ثم ارسم خطاً عبر الضربة.');
  },
  4() {
    drawLogo(); drawMarks(S.measure && S.measure.results);
    $('#panel').innerHTML = `<h2>٤. القياس والتوحيد</h2>
      <p>عند كل علامة: النقطة التي يعبر فيها خطك منتصف الضربة، والعرض هناك عمودياً على الضربة. ثم تُقرأ كل ضربة كاملة بين علاماتها. بعدها كل نوع مكان يُوحَّد بالمتوسط، وكل الشعيرات برقم واحد إن أردت.</p>
      <div class="row"><label><input type="checkbox" id="hair1" ${(!S.measure || S.measure.hairline_one !== false) ? 'checked' : ''}> وحّد كل الشعيرات برقم واحد</label></div>
      <div id="mres"></div>`;
    btn('قِس عند علاماتي', () => runMeasure(), true);
    if (S.measure) renderMeasure();
  },
  5() {
    drawLogo();
    $('#panel').innerHTML = `<h2>٥. القياسات الكاملة</h2>
      <p>كل ما يمكن قياسه في الشعار، آلياً، على المنحنيات: كل ضربة مستقيمة بزاويتها وطولها وعرضها على طولها كله، والانعطافات، وكل زاوية في المحيط بانفراجها ونصف قطر تدويرها (خارجية أو داخلية)، وأطراف الضربات بزاوية قطعها، ومستويات الارتفاع، والفراغات الداخلية، والمسافات بين الحروف. ثم يُوحَّد كل نوع بمتوسطه، والقيم التي تأتي عائلات (مثل تدوير صغير وتدوير كبير) تُعرض كل عائلة وحدها.</p>
      <div class="row">الأجزاء: ${(S.parts || []).map(p => `<label class="chip"><input type="checkbox" data-fp="${p.name}" ${(!S.state.full || (S.state.full.parts || []).includes(p.name)) ? 'checked' : ''}> ${p.name}</label>`).join('')}</div>
      <div id="fres"></div>`;
    btn('قِس كل شيء', async () => { try { const parts = [...document.querySelectorAll('[data-fp]')].filter(i => i.checked).map(i => i.dataset.fp);
      S.state.full = await post(`/api/projects/${S.id}/full`, { parts }); renderFull(); } catch (e) { fail(e); } }, true);
    if (!S.parts) api(`/api/projects/${S.id}/parts`).then(p => { S.parts = p; setStep(5); });
    if (S.state.full) renderFull();
    // the letter map
    const lm = S.state.letters || {};
    S.letterPaths = S.letterPaths || (lm.paths || []).map(P => P);
    $('#panel').insertAdjacentHTML('beforeend', `<h2>خريطة الحروف</h2>
      <p>ارسم مساراً واحداً داخل كل حرف (اسحب بالفأرة)، بترتيب القراءة من اليمين إلى اليسار. يعرف البرنامج منها حبر كل حرف، وشكله (منفصل، أول، وسط، آخر)، وأين يتصل بما حوله وعلى أي ارتفاع وبأي عرض واتجاه. النقاط: اختر لكل جزء منها حرفه.</p>
      <div class="row">أو دع البرنامج يقترحها: نص كلمة الشعار <input type="text" id="lpText" value="${(lm.names || []).join('') || ((S.state.word || {}).logo_text || '')}" style="width:120px">
        <button class="btn" id="bLPropose">اقترح الخريطة</button> <span class="muted">(من الخط المرجعي في الخطوة ٧؛ صحّح ما أخطأ فيه ثم اعتمدها)</span></div>
      <div id="lpStatus">${lm.paths ? (lm.confirmed === false ? '<p class="bad">الخريطة مقترحة ولم تُعتمد: لن يُبنى منها حرف حتى تصحّحها وتعتمدها.</p>' : '<p class="good">الخريطة معتمدة.</p>') : ''}</div>
      <div id="lpaths"></div><div id="ldots"></div><div class="row"><button class="btn" id="bLetters">ارسم خريطة الحروف</button> <button class="btn" id="bLConfirm">اعتمد الخريطة كما هي</button> <button class="btn" id="bLClear">امسح المسارات</button></div><div id="lres"></div>`);
    const lpStatus = () => { const m = S.state.letters || {}; $('#lpStatus').innerHTML = m.paths ? (m.confirmed === false ? '<p class="bad">الخريطة مقترحة ولم تُعتمد: لن يُبنى منها حرف حتى تصحّحها وتعتمدها.</p>' : '<p class="good">الخريطة معتمدة.</p>') : ''; };
    $('#bLPropose').onclick = async () => { try { hint('يقترح الخريطة…');
      S.state.letters = await post(`/api/projects/${S.id}/letters_propose`, { logo_text: $('#lpText').value }); hint('');
      S.letterPaths = S.state.letters.paths.map(P => P); drawLetterPaths(); renderLetterList(); renderLetters(); lpStatus(); } catch (e) { fail(e); } };
    $('#bLConfirm').onclick = async () => { try { S.state.letters = await post(`/api/projects/${S.id}/letters_confirm`, {}); lpStatus(); } catch (e) { fail(e); } };
    tool('ارسم مسار حرف', 'letter', 'اسحب داخل الحرف من بدايته إلى نهايته. حرف واحد في كل سحبة.');
    $('#bLClear').onclick = () => { S.letterPaths = []; drawLetterPaths(); renderLetterList(); };
    $('#bLetters').onclick = async () => { try {
      const names = [...document.querySelectorAll('[data-lname]')].map(i => i.value);
      const dots = {}; document.querySelectorAll('[data-ldot]').forEach(sel => { if (sel.value !== '') dots[sel.dataset.ldot] = +sel.value; });
      S.state.letters = await post(`/api/projects/${S.id}/letters`, { paths: S.letterPaths, names, dots }); renderLetters(); lpStatus(); } catch (e) { fail(e); } };
    drawLetterPaths(); renderLetterList(); if (S.state.letters) renderLetters();
  },
  6() {
    drawLogo();
    const g = S.measure && S.measure.gate; const f = S.state.full; const w = S.state.word;
    $('#panel').innerHTML = `<h2>٦. الاختبار</h2><p>قبل رسم أي حرف جديد يُرسم الشعار نفسه من أرقامه وحدها ويُقارن بالأصل. إن لم يطابق، فالأرقام أو التعليم يحتاجان مراجعة.</p><div id="gres"></div>`;
    let h = '';
    if (f && f.redraw && f.style !== 'curved') { const l = f.redraw[f.redraw.length - 1], l2 = f.redraw[1];
      h += `<h3>الرسم من قياسات المحيط (الخطوة ٥)</h3><p>بأرقام كل عنصر: <b class="${l2.iou >= .97 ? 'good' : 'bad'}">${(100 * l2.iou).toFixed(1)}%</b>، بعد التوحيد: <b class="${l.iou >= .97 ? 'good' : 'bad'}">${(100 * l.iou).toFixed(1)}%</b> (أكبر انحراف ${(+l.max_off).toFixed(3)} وحدة).</p>`; }
    if (f && f.curves_check && f.style === 'curved') { const l1 = f.curves_check[0], l5 = f.curves_check[f.curves_check.length - 1];
      h += `<h3>الرسم من خطوط الوسط والسُّمك (الخطوة ٥)</h3><p>بالسُّمك المقيس: <b class="${l1.iou >= .88 ? 'good' : 'bad'}">${(100 * l1.iou).toFixed(1)}%</b>، بقواعد السُّمك: <b class="${l5.iou >= .8 ? 'good' : 'bad'}">${(100 * l5.iou).toFixed(1)}%</b>.</p>`; }
    if (w && w.gate != null) h += `<h3>كلمة الشعار من الخط المرجعي بأرقام الشعار (الخطوة ٨)</h3><p><b class="${w.gate >= .6 ? 'good' : 'bad'}">${Math.round(100 * w.gate)}%</b> ${w.gate < .6 ? '— المرجع ليس فيه بنية الشعار.' : ''}</p>`;
    if (g) {
      const kind = { H: 'عرضي', V: 'عمودي' };
      h += `<h3>الضربات المعلَّمة (الخطوتان ٣ و٤)</h3><p>متوسط التطابق: <b class="${g.mean_iou >= .85 ? 'good' : 'bad'}">${(100 * g.mean_iou).toFixed(1)}%</b> <span class="muted">(في Women Tech: 81% لكل ضربة وحدها، و87% للنون كاملة)</span></p>
      <table><tr><th>الضربة</th><th>النوع</th><th>التطابق</th><th>الأصل: بداية / أتخن / نهاية</th><th>المعاد: بداية / أتخن / نهاية</th></tr>`;
      for (const s of g.strokes) h += `<tr><td>${s.start} → ${s.end}</td><td>${kind[s.kind]}</td><td class="${s.iou >= .85 ? 'good' : 'bad'}">${(100 * s.iou).toFixed(1)}%</td><td class="num">${s.real.map(fmt).join(' / ')}</td><td class="num">${s.rebuilt.map(fmt).join(' / ')}</td></tr>`;
      h += '</table>';
      const gg = clear('#L-over'); for (const s of S.measure.spans) polyline(s.P, { stroke: s.kind === 'H' ? '#1f6fe0' : s.kind === 'V' ? '#e09100' : '#a347c2', 'stroke-width': U() * .04 }, gg);
    }
    $('#gres').innerHTML = h || '<p>لا اختبار بعد: قِس الشعار في الخطوة ٥ (أو علّم الضربات وقِسها في الخطوتين ٣ و٤).</p>';
  },
  7() {
    drawLogo(); drawReference();
    const r = S.ref || {};
    $('#panel').innerHTML = `<h2>٧. الخط المرجعي</h2>
      <p>الخط المرجعي من عائلة الشعار نفسها (نسخ، رقعة…)، ويعطي <b>الشكل والحجم والمكان فقط</b>. اكتب كلمة فيها الحرف الجديد، واختر الحرف الجديد، واختر حرفاً موجوداً في الشعار نضبط عليه الحجم.</p>
      <h3>اختيار الخط المرجعي: كل حرف على حدة</h3>
      <p class="muted">ارفع عدة خطوط مرشّحة. تُكتب كلمة الشعار بكل خط، ثم يُخفى كل حرف من حروف الشعار ويُتوقَّع من الحروف الأخرى، ويُقاس بُعده عن حرف الشعار الحقيقي. الحرف القريب: بُعده أقل من نصف عرض ضربة الشعار. لكل حرف خطه الأفضل؛ وما لا يقرب في أي خط هو توقيع الشعار.</p>
      <div class="row">نص كلمة الشعار: <input type="text" id="rkText" value="${((S.state.letters || {}).names || []).join('') || ((S.state.word || {}).logo_text || '')}" style="width:140px">
        الكلمة الجديدة: <input type="text" id="rkWord" value="${(S.state.word || {}).text || ''}" style="width:120px">
        الخطوط: <input type="file" id="rkFonts" accept=".ttf,.otf" multiple> <button class="btn" id="bRank">قارن</button></div>
      <p class="muted">الخطوط تُرتَّب بحروف الشعار التي هي حروف الكلمة الجديدة أو أقاربها (رأس الفاء رأس الواو، الطاء فيها ألف...)؛ حروف الشعار الأخرى لا تقول شيئاً عن هذه الكلمة.</p><div id="rkRes"></div>
      <div class="row">ملف الخط: <input type="file" id="font" accept=".ttf,.otf"> ${S.state.font ? '<span class="good">✓ محمّل</span>' : ''}</div>
      <div class="row">الكلمة: <input type="text" id="word" value="${r.text || ''}" style="width:200px"> <button class="btn" id="bShape">شكّل</button></div>
      <div id="glyphs"></div>
      <div class="row">ارتفاع الحرف المطابق في الشعار (وحدة): <input type="number" step="0.001" id="inMH" value="${r.match_height_u || ''}">
        الطرف الأيمن للحرف الجديد (x): <input type="number" step="0.1" id="inRX" value="${r.right_x || ''}"></div>
      <div id="edges"></div>`;
    $('#font').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); try { await api(`/api/projects/${S.id}/font`, { method: 'POST', body: fd }); S.state.font = f.name; hint('حُمّل الخط.'); } catch (e) { fail(e); } };
    $('#bRank').onclick = async () => { try {
      const fs = $('#rkFonts').files; if (!fs.length) { hint('اختر خطاً أو أكثر'); return; }
      const fd = new FormData(); fd.append('logo_text', $('#rkText').value); fd.append('word', $('#rkWord').value); for (const f of fs) fd.append('files', f);
      hint('يقارن الخطوط حرفاً حرفاً…'); const r = await api(`/api/projects/${S.id}/rank_fonts`, { method: 'POST', body: fd }); hint('');
      const ok = r.fonts.filter(f => f.mean != null); if (!ok.length) { $('#rkRes').innerHTML = '<p class="bad">لم يُقرأ أي خط.</p>'; return; }
      const chars = ok[0].letters.map(l => l.char), best = r.best_per_letter.map(b => b.font);
      const rel = ok[0].letters.map(l => l.relevant !== false), hasWord = ok[0].word_mean !== undefined;
      let h = `<table><tr><th>الخط</th>${chars.map((c, j) => `<th style="${rel[j] ? '' : 'opacity:.4'}">${c}</th>`).join('')}${hasWord ? '<th>لحروف الكلمة</th>' : ''}<th>كل الحروف</th></tr>`;
      for (const f of ok) h += f.too_heavy ? `<tr><td style="direction:ltr">${f.font}</td><td colspan="${chars.length + (hasWord ? 2 : 1)}" class="bad">أثقل من الشعار ${(f.weight / f.logo_weight).toFixed(1)}× (السُّمك إلى الارتفاع ${f.weight} والشعار ${f.logo_weight}): حروفه تتلاصق فلا تحمل خطوط وسطه بنيته؛ لا يُقارن</td></tr>` : `<tr><td style="direction:ltr">${f.font}</td>${f.letters.map((l, j) => `<td class="num ${l.close ? 'good' : 'bad'}" style="${best[j] === f.font ? 'font-weight:bold;text-decoration:underline;' : ''}${rel[j] ? '' : 'opacity:.4'}">${(+l.distance).toFixed(3)}</td>`).join('')}${hasWord ? `<td class="num"><b>${f.word_mean == null ? '—' : (+f.word_mean).toFixed(3)}</b></td>` : ''}<td class="num">${(+f.mean).toFixed(3)}</td></tr>`;
      h += `</table><p class="muted">البُعد بوحدة الشعار (عرض ضربته ${(+ok[0].stroke).toFixed(3)}). الأخضر قريب، والمسطّر أفضل خط لذلك الحرف.</p>`;
      if (hasWord && ok[0].unjudged && ok[0].unjudged.length) h += `<p><b>لا قريب لها في الشعار:</b> ${ok[0].unjudged.join('، ')} — شكلها من المرجع وحده، ولا يحكم الشعار عليه؛ تحتاج نظرك.</p>`;
      const sig = r.best_per_letter.filter(b => !(b.distance <= 0.5 * ok[0].stroke)).map(b => b.char);
      if (sig.length) h += `<p><b>لا يقرب أي خط من:</b> ${sig.join('، ')} — هذه حروف توقيع الشعار.</p>`;
      $('#rkRes').innerHTML = h; } catch (e) { fail(e); } };
    $('#bShape').onclick = async () => { try { S.glyphs = await post(`/api/projects/${S.id}/shape`, { text: $('#word').value }); renderGlyphs(); } catch (e) { fail(e); } };
    tool('اقرأ ارتفاعاً من الشعار', 'height', 'انقر على قمة الحرف المطابق في الشعار.');
    tool('حدّد الطرف الأيمن', 'rightx', 'انقر حيث يجب أن يقع الطرف الأيمن للحرف الجديد.');
    btn('ضع الحرف', async () => {
      try { S.ref = await post(`/api/projects/${S.id}/reference`, { text: $('#word').value, match_index: S.sel.match, match_height_u: +$('#inMH').value, target_index: S.sel.target, right_x: +$('#inRX').value });
        S.state.reference = S.ref; drawReference(); renderEdges(); } catch (e) { fail(e); }
    }, true);
    if (r.glyphs) { S.glyphs = r.glyphs; S.sel.target = r.target_index; S.sel.match = r.match_index; renderGlyphs(); renderEdges(); }
  },
  8() {
    drawLogo(); drawReference(); drawDesign();
    $('#panel').innerHTML = `<h2>٨. بناء الحرف</h2>
      <p>قرّر أنت تقسيم الحرف: كل ضربة مجموعة من خطوط المرجع المرقّمة. اذكر نوعها، وماذا يلتقي بطرفيها: شعيرة أم جذع تخين. السُّمك يأتي كله من الأرقام الموحّدة: العرضي أتخن عند أخفض نقطة فيه، والعمودي يرقّ من أعلاه إلى أسفله. ما يصل الحرف بحرف آخر ارسمه وصلةً مستقلة.</p>
      <h3>الضربات</h3><div id="strokes"></div>
      <h3>الوصلات بالحروف المجاورة</h3><div id="conns"></div>
      <h3>ما يُحذف من الشعار</h3><div id="erase"></div>
      <h3>أجزاء تُخفى، ونقاط تُنسخ</h3><div id="hide"></div><div id="copies"></div>
      <div id="checks"></div>`;
    btn('ابنِ الحرف', () => runBuild(), true);
    btn('أظهر / أخفِ النتيجة', () => { S.showResult = !S.showResult; drawResult(S.showResult); });
    renderStrokes(); renderConnections(); renderErase(); renderHide(); renderCopies(); if (S.state.result) { renderChecks(); drawResult(true); S.showResult = true; }
    // a whole new word: the reference's structure, the logo's numbers; then the new stage (measure again, apply again)
    const w = S.state.word || {};
    $('#panel').insertAdjacentHTML('beforeend', `<h2>كلمة جديدة كاملة</h2>
      <p>الهيكل من الخط المرجعي (الخطوة ٧)، وكل رقم من الشعار: اتجاهات الحواف ومستويات الارتفاع والعرض وأطراف الضربات وأنصاف أقطار الزوايا. الاتصالات والنقاط من خريطة الحروف (الخطوة ٥).</p>
      <div class="row">الكلمة: <input type="text" id="nwText" value="${w.text || ''}" style="width:180px">
        <label><input type="checkbox" id="nwMain" ${(!S.state.word || (w.minor && !w.minor.length)) ? 'checked' : ''}> كل الضربات بالاتجاهات الرئيسة للشعار فقط (الأفقي والقائم)</label>
        <button class="btn" id="bWord">ارسم الكلمة</button>
        ${(S.state.full || {}).style === 'curved' ? '<button class="btn" id="bCompose">ابنِ من قطع الشعار نفسه</button> <label><input type="checkbox" id="nwPress"> أبقِ ضغط كل قطعة</label>' : ''}</div>
      ${(S.state.full || {}).style === 'curved' ? `<div class="row">أو ارسم الكلمة بنفسك: <input type="file" id="nwDraw" accept=".svg,.ai,.pdf"> <button class="btn" id="bDrawWord">ابنِ من رسمي</button></div>
        <p class="muted">ضع صورة القطع (pieces.png، من «ابنِ من قطع الشعار نفسه») في ملفك كما هي بلا تغيير حجم، وارسم فوقها خط وسط كل ضربة بلون نوع القطعة التي تبنيها (أصفر قوس، أخضر عُروة، بنفسجي ذيل، أزرق سن، برتقالي قائم، رمادي وصلة)، ثم احفظ الملف SVG أو AI أو PDF. البنية من رسمك، والقطع والسُّمك من الشعار.</p>
        <div id="drawInfo">${S.state.drawing ? `<p class="muted">الرسم: ${S.state.drawing.strokes} ضربات، وُضع ${S.state.drawing.placed_by === 'picture' ? 'على الشعار بدقة عبر صورة القطع' : 'بمقياس سُمك الشعار (لا صورة قطع في الملف)'}.</p>` : ''}</div>` : ''}
      <div class="row">نص كلمة الشعار نفسها: <input type="text" id="nwLogoText" value="${w.logo_text || ((S.state.letters || {}).names || []).join('')}" style="width:140px">
        <span class="muted">(يضبط حجم المرجع ونسبته على الشعار)</span></div>
      <div class="row">نقاط الشعار: نقطتان = <select id="nwDot2">${['<option value="">—</option>'].concat((S.parts || []).map(p => `<option ${((w.dot_parts || {})['2'] === p.name) ? 'selected' : ''}>${p.name}</option>`)).join('')}</select>
        ثلاث نقاط = <select id="nwDot3">${['<option value="">—</option>'].concat((S.parts || []).map(p => `<option ${((w.dot_parts || {})['3'] === p.name) ? 'selected' : ''}>${p.name}</option>`)).join('')}</select>
        <span class="muted">(للشعارات المنحنية: النقاط ضربات من الشعار نفسه)</span></div><div id="nwRes"></div>
      <h2>قياس الكلمة الجديدة وتطبيق القياسات مرة أخرى</h2>
      <p>تُقاس الكلمة الجديدة بالقياسات الكاملة نفسها التي قيس بها الشعار، ويُقارن كل رقم برقم الشعار. ما يخالف يُعاد إلى رقم الشعار (اتجاه، عرض، زاوية، مستوى ارتفاع، فراغ داخلي، فراغ النقاط)، ثم تُقاس مرة أخرى حتى لا يبقى ما يخالف.
        وفي الشعار المنحني: السُّمك في كل اتجاه، وزاوية القلم، والانتفاخ على طول الضربة، وكل قمة وقاع على أقرب مستوى في الشعار، وميل القوائم، وفراغ النقاط.</p>
      <div class="row"><button class="btn" id="bRecheck">قِس وطبّق</button>
        ${(S.state.full || {}).style === 'curved' ? '<label><input type="checkbox" id="rcLean"> طبّق ميل قوائم الشعار أيضاً <span class="muted">(يُعرض دائماً؛ يُطبَّق فقط إن اخترته، لأنه وسيط لضربات قد تميل في اتجاهين)</span></label>' : ''}</div><div id="rcRes"></div>`);
    const KIND = { stem: 'قائم', loop: 'عُروة', tooth: 'سن', tail: 'ذيل', arch: 'قوس', join: 'وصلة' };
    const showPieces = () => { const w = S.state.word; if (!w || w.style !== 'pieces') return '';
      const opts = cur => ['<option value="">قلم الشعار</option>', `<option value="skip" ${cur === 'skip' ? 'selected' : ''}>احذفها</option>`]
        .concat(w.pieces.map(q => `<option value="${q.id}" ${cur === q.id ? 'selected' : ''}>${q.id} ${KIND[q.kind]} (${(+q.length).toFixed(2)})</option>`)).join('');
      let h = `<h3>قطع الشعار</h3><p class="muted">كل ضربة من الشعار مقطوعة حيث تلمس خط الاتصال، ولكل قطعة نوعها: قائم، عُروة، سن، ذيل، قوس، وصلة.</p>
        <p><img src="/api/projects/${S.id}/file/pieces.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>
        ${w.pen_only ? '<p class="muted">كل ضربة مرسومة بقلم الشعار. يمكنك استبدال أي ضربة بقطعة من الشعار من الجدول.</p>' : ''}
        <h3>الوصفة: قطعة من الشعار لكل ${w.source === 'drawing' ? 'ضربة من رسمك' : 'قطعة من المرجع'}</h3><p class="muted">اقترح البرنامج لكل ${w.source === 'drawing' ? 'ضربة من رسمك قطعة من الشعار من نوع لونها' : 'قطعة من المرجع قطعة من الشعار من النوع نفسه'}، وأقربها طولاً وارتفاعاً. غيّر ما تراه ثم أعد البناء. «قلم الشعار» يرسم القطعة بقواعد سُمك الشعار، و«احذفها» يسقطها.</p>
        <table><tr><th>${w.source === 'drawing' ? 'الضربة' : 'المرجع'}</th><th>الحرف</th><th>نوعها</th><th>الطول</th><th>قطعة الشعار</th><th>انحناء القطعة الباقي</th></tr>`;
      for (const r of w.recipe) h += `<tr><td>${r.ref}</td><td>${r.letter}</td><td>${KIND[r.kind] || r.kind}</td><td class="num">${(+r.length).toFixed(2)}</td>
        <td><select data-rc="${r.ref}">${opts(r.piece == null ? '' : r.piece)}</select>${r.proposed && r.piece !== r.proposed ? ` <span class="muted">(المقترح ${r.proposed})</span>` : ''}</td><td class="num">${r.keep == null ? '—' : Math.round(100 * r.keep) + '%'}</td></tr>`;
      h += `</table><div class="row"><button class="btn" id="bRecompose">أعد البناء بهذه الوصفة</button></div>
        <p><img src="/api/projects/${S.id}/file/word_pieces.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>`;
      return h; };
    const compose = async (choice, source, penOnly) => { try { hint('يبني من قطع الشعار…');
      const dp = {}; if ($('#nwDot2').value) dp['2'] = $('#nwDot2').value; if ($('#nwDot3').value) dp['3'] = $('#nwDot3').value;
      S.state.word = await post(`/api/projects/${S.id}/compose`, { text: $('#nwText').value, logo_text: $('#nwLogoText').value || null, dot_parts: dp, choice, pressure: $('#nwPress').checked, source: source || 'font', pen_only: !!penOnly });
      hint(''); S.state.word_check = null; $('#rcRes').innerHTML = ''; showWord(); } catch (e) { fail(e); } };
    const fitH = lf => !lf ? '' : lf.too_heavy ? `<p class="bad">المرجع أثقل من الشعار ${(lf.weight / lf.logo_weight).toFixed(1)}×: حروفه تتلاصق، فخطوط وسطه لا تحمل بنية حروفه، والكلمة المرسومة منه لا يُعتمد عليها. اختر مرجعاً أخف (الخطوة ٧).</p>` : `<p>اختبار المرجع حرفاً حرفاً (كل حرف من حروف الشعار أُخفي ثم توقَّعه المرجع): ${lf.letters.map(l => `<span class="${l.close ? 'good' : 'bad'}" style="${l.relevant === false ? 'opacity:.4' : 'font-weight:bold'}">${l.char} ${(+l.distance).toFixed(3)}</span>`).join(' · ')}
      <span class="muted">(البُعد بوحدة الشعار؛ القريب أقل من نصف عرض ضربة: ${(0.5 * lf.stroke).toFixed(3)}؛ الغامق حروف هذه الكلمة أو أقاربها)</span>
      ${lf.word_mean != null ? `<br>لحروف هذه الكلمة: <b class="${lf.word_mean <= 0.5 * lf.stroke ? 'good' : 'bad'}">${(+lf.word_mean).toFixed(3)}</b>` : ''}
      ${lf.letters.some(l => l.relevant !== false && !l.close) ? `<br><b class="bad">المرجع لا يقرب من: ${lf.letters.filter(l => l.relevant !== false && !l.close).map(l => l.char).join('، ')}</b>` : ''}
      ${lf.unjudged && lf.unjudged.length ? `<br><b>لا قريب لها في الشعار:</b> ${lf.unjudged.join('، ')} — شكلها من المرجع وحده، تحتاج نظرك.` : ''}</p>`;
    // what the logo did to each role of the reference's strokes (switch learned_roles): the rules, and the honest test
    const rolesH = ro => { if (!ro) return ''; const R = ro.rules || {}; const pc = v => Math.round(100 * v) + '%';
      const tv = ((R.tops || {}).v || []).map(p => `${(+p[0]).toFixed(2)} ← ${(+p[1]).toFixed(2)}`).join('، ');
      let h = `<h3>أدوار الضربات: ما فعله الشعار بضربات المرجع</h3><ul>
        <li>قمم القوائم والأسنان (ارتفاع المرجع ← ارتفاع الشعار): ${tv || '—'}</li>
        <li>ميل الضربة الصاعدة ذات الطرف الحر: ${R.slant == null ? '—' : (+R.slant).toFixed(1) + '°'}${ro.shown && ro.shown.slant < 2 ? ' <span class="muted">(في حرف واحد فقط: لا يمكن اختباره على حرف آخر)</span>' : ''}</li>
        <li>عرض الحرف ذي الصندوق المغلق (الميم، الفاء) إلى عرضه في المرجع: ${(R.widths || {}).counter == null ? '—' : (+R.widths.counter).toFixed(2)}؛
          وذي الصندوق المفتوح من جهة (الكاف): ${(R.widths || {}).bar == null ? '—' : (+R.widths.bar).toFixed(2)}</li></ul>
        <table><tr><th>الحرف</th><th>قبل</th><th>بعد (بقواعد الحروف الأخرى)</th><th class="muted">بكل القواعد (ليس اختباراً)</th></tr>`;
      for (const l of ro.letters) h += `<tr><td>${l.name || ''} <span class="muted">${l.form || ''}</span></td><td>${pc(l.before)}</td><td class="${l.after > l.before + 0.005 ? 'good' : (l.after < l.before - 0.005 ? 'bad' : '')}">${pc(l.after)}</td><td class="muted">${pc(l.own)}</td></tr>`;
      h += `<tr><td><b>المتوسط</b></td><td><b>${pc(ro.mean_before)}</b></td><td><b>${pc(ro.mean_after)}</b></td><td class="muted">${pc(ro.mean_own)}</td></tr></table>
        <p><img src="/api/projects/${S.id}/file/roles.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>`;
      return h; };
    const showWord = () => { if (!S.state.word) return; const gt = S.state.word.gate;
      // the whole word's ink overlap is kept for information: it is harsh on thin strokes (half a stroke off halves it),
      // the letter-by-letter test above is the verdict
      const gateH = gt == null ? '' : `<p class="muted">تطابق حبر كلمة الشعار كلها حين تُرسم بالمرجع: ${Math.round(100 * gt)}% (للعلم: هذا المقياس يقسو على الضربات الرفيعة، فانحراف نصف ضربة يُنقصه كثيراً؛ الحكم بالاختبار حرفاً حرفاً).</p>`;
      const SRC = { logo: 'good', reference: 'muted', kin: 'good' };
      const srcH = (S.state.word.letter_sources || []).length ? `<p>من أين جاء كل حرف: ${S.state.word.letter_sources.map(x => `<span class="${SRC[x.source] || ''}"><b>${x.char}</b> ${x.detail}</span>`).join(' · ')}</p>` : '';
      $('#nwRes').innerHTML = srcH + fitH(S.state.word.letter_fit) + gateH + rolesH(S.state.word.roles) + `<p><img src="/api/projects/${S.id}/file/word.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>
      ${S.state.word.widen == null ? '' : `<p class="muted">نسبة العرض من الشعار: ${S.state.word.widen}. ما ليس له عائلة في الشعار: ${Object.values(S.state.word.odd || {}).reduce((a, b) => a + b, 0)}.</p>`}` + showPieces();
      const rb = $('#bRecompose'); if (rb) rb.onclick = () => { const ch = {}; document.querySelectorAll('[data-rc]').forEach(x => { const r = S.state.word.recipe.find(y => y.ref === x.dataset.rc);
        ch[x.dataset.rc] = x.value; }); compose(ch, S.state.word.source, S.state.word.pen_only); }; };   // every row as it stands
    const WHAT = t => t.replace('edge direction', 'اتجاه حافة').replace('stroke width', 'عرض ضربة').replace('height level', 'مستوى ارتفاع').replace('counter height', 'ارتفاع فراغ داخلي')
      .replace('dot gap above', 'فراغ النقاط فوق').replace('dot gap below', 'فراغ النقاط تحت').replace('corner outer', 'زاوية خارجية').replace('corner inner', 'زاوية داخلية').replace(': turn', ': انعطاف').replace(': radius', ': نصف قطر')
      .replace(' (same place in the logo)', ' (مكانها نفسه في الشعار)').replace(/thickness at (\d+)-(\d+) deg/, 'السُّمك في الاتجاه $1–$2°').replace('pen angle', 'زاوية القلم').replace('median thickness', 'السُّمك الوسيط')
      .replace("contrast (pressure: the designer's)", 'التباين (ضغط الضربات: قرار المصمم، للعلم)')
      .replace('swelling along the stroke (ends / middle)', 'الانتفاخ على طول الضربة (الطرفان / الوسط)').replace('top level (your guide)', 'قمة: خطك الإرشادي').replace('bottom level (your guide)', 'قاع: خطك الإرشادي').replace('top level (none in the logo near it)', 'قمة (لا مستوى قريباً في الشعار، للعلم)')
      .replace('bottom level (none in the logo near it)', 'قاع (لا مستوى قريباً في الشعار، للعلم)').replace('top level', 'قمة: مستوى الشعار الأقرب').replace('bottom level', 'قاع: مستوى الشعار الأقرب')
      .replace('lean kept as drawn', 'ميل القوائم كما رُسم (يُحفظ)').replace('lean of the uprights', 'ميل قوائم الشعار (درجة)').replace('join detail (under a counter)', 'تفصيل الاتصال (تحت فراغ داخلي)').replace('join detail (between letters)', 'تفصيل الاتصال (بين حرفين)');
    const showCheck = () => { const r = S.state.word_check; if (!r) return;
      const first = r.rounds[0], last = r.rounds[r.rounds.length - 1];
      let h = `<p>قبل: <b class="${first.off ? 'bad' : 'good'}">${first.off}</b> مخالفة من ${first.rows.length}. بعد التطبيق: <b class="${last.off ? 'bad' : 'good'}">${last.off}</b> مخالفة (${r.rounds.length - 1} جولة).</p>
        <table><tr><th>القياس</th><th>الشعار</th><th>الكلمة قبل</th><th></th></tr>`;
      for (const x of first.rows) h += `<tr><td>${WHAT(x.what)}</td><td class="num">${x.logo == null ? '—' : (+x.logo).toFixed(3)}</td><td class="num">${x.new == null ? '—' : (+x.new).toFixed(3)}</td><td class="${x.info ? 'muted' : (x.ok ? 'good' : 'bad')}">${x.info ? 'للعلم' : (x.ok ? '✓' : 'يخالف')}</td></tr>`;
      h += `</table><h3>الكلمة بعد تطبيق القياسات</h3><p><img src="/api/projects/${S.id}/file/word_final.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>
        <h3>صفحة القياسات: قبل / بعد</h3><p><img src="/api/projects/${S.id}/file/word_measures_before.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>
        <p><img src="/api/projects/${S.id}/file/word_measures_after.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>
        <p><a class="card" href="/api/projects/${S.id}/file/word_final.svg" download>الكلمة النهائية (SVG)</a> <a class="card" href="/api/projects/${S.id}/file/word_recheck_table.png" download>جدول المقارنة (PNG)</a></p>`;
      $('#rcRes').innerHTML = h; };
    $('#bWord').onclick = async () => { try {
      const dp = {}; if ($('#nwDot2').value) dp['2'] = $('#nwDot2').value; if ($('#nwDot3').value) dp['3'] = $('#nwDot3').value;
      S.state.word = await post(`/api/projects/${S.id}/word`, { text: $('#nwText').value, minor: $('#nwMain').checked ? [] : null, logo_text: $('#nwLogoText').value || null, dot_parts: dp });
      S.state.word_check = null; $('#rcRes').innerHTML = ''; showWord(); } catch (e) { fail(e); } };
    if ($('#bCompose')) $('#bCompose').onclick = () => compose({});
    if ($('#bDrawWord')) $('#bDrawWord').onclick = async () => { try {
      const f = $('#nwDraw').files[0];
      if (f) { const fd = new FormData(); fd.append('file', f); S.state.drawing = await api(`/api/projects/${S.id}/drawing`, { method: 'POST', body: fd });
        $('#drawInfo').innerHTML = `<p class="muted">الرسم: ${S.state.drawing.strokes} ضربات، وُضع ${S.state.drawing.placed_by === 'picture' ? 'على الشعار بدقة عبر صورة القطع' : 'بمقياس سُمك الشعار (لا صورة قطع في الملف)'}.</p>`; }
      else if (!S.state.drawing) { hint('اختر ملف رسمك أولاً'); return; }
      compose({}, 'drawing'); } catch (e) { fail(e); } };
    $('#bRecheck').onclick = async () => { try { hint('يقيس ويطبّق…'); S.state.word_check = await post(`/api/projects/${S.id}/recheck`, { rounds: 3, apply_lean: !!($('#rcLean') && $('#rcLean').checked) }); hint(''); showCheck(); } catch (e) { fail(e); } };
    showWord(); showCheck();
    if (!S.parts) api(`/api/projects/${S.id}/parts`).then(p => { S.parts = p; setStep(8); });
  },
  9() {
    drawLogo(); if (S.state.result) drawResult(true);
    $('#panel').innerHTML = `<h2>٩. التصدير</h2>
      <p>منحنيات الشعار، والشعار مع الحرف الجديد كمنحنيات بيزيه قابلة للتعديل، وتقرير بكل الأرقام وقرارات التصميم.</p>
      <div class="cards">
        <a class="card" href="/api/projects/${S.id}/logo.svg" download>منحنيات الشعار (SVG)</a>
        ${S.state.result ? `<a class="card" href="/api/projects/${S.id}/result.svg" download>الشعار مع الحرف الجديد (SVG)</a>
        <a class="card" href="/api/projects/${S.id}/result.png" download>صورة (PNG)</a>` : (S.state.word ? '' : '<span class="card muted">ابنِ الحرف أو ارسم الكلمة أولاً (الخطوة ٨)</span>')}
        ${S.state.full ? `<a class="card" href="/api/projects/${S.id}/full_measures.png" download>صفحة القياسات الكاملة (PNG)</a>
        ${S.state.full.style === 'curved' ? `<a class="card" href="/api/projects/${S.id}/file/curves_check.png" download>اختبار الرسم من خطوط الوسط والسُّمك (PNG)</a>`
          : `<a class="card" href="/api/projects/${S.id}/redraw_check.png" download>اختبار الرسم من قياسات المحيط (PNG)</a>`}` : ''}
        ${S.state.letters ? `<a class="card" href="/api/projects/${S.id}/letters.png" download>خريطة الحروف (PNG)</a>` : ''}
        ${S.state.word ? `<a class="card" href="/api/projects/${S.id}/file/word.svg" download>الكلمة الجديدة (SVG)</a>` : ''}
        ${S.state.word_check ? `<a class="card" href="/api/projects/${S.id}/file/word_final.svg" download>الكلمة بعد تطبيق القياسات (SVG)</a>
        <a class="card" href="/api/projects/${S.id}/file/word_final.png" download>الكلمة بعد تطبيق القياسات (PNG)</a>
        <a class="card" href="/api/projects/${S.id}/file/word_recheck_table.png" download>جدول المقارنة بالشعار (PNG)</a>` : ''}
        <a class="card" href="/api/projects/${S.id}/report.json" download>التقرير (JSON)</a>
      </div>`;
  },
};

// ---------- the letter map
function drawLetterPaths() {
  const g = clear('#L-ref'); (S.letterPaths || []).forEach((P, i) => {
    polyline(P, { stroke: i % 2 ? '#1f6fe0' : '#e0b400', 'stroke-width': U() * .06, 'stroke-linecap': 'round', opacity: .8 }, g);
    const t = el('text', { x: P[0][0], y: P[0][1] - U() * .1, 'font-size': U() * .3, fill: '#000', 'font-weight': 'bold' }, g); t.textContent = i + 1; });
}
function renderLetterList() {
  const lm = S.state.letters || {}; const order = (S.letterPaths || []).map((P, i) => i);
  $('#lpaths').innerHTML = order.length ? `<table><tr><th>#</th><th>الحرف</th><th></th></tr>${order.map(i => `<tr><td>${i + 1}</td><td><input data-lname style="width:60px" value="${(lm.names || [])[i] || ''}"></td><td><button class="btn" data-ldel="${i}">احذف</button></td></tr>`).join('')}</table>` : '<p class="muted">لا مسارات بعد.</p>';
  document.querySelectorAll('[data-ldel]').forEach(b => b.onclick = () => { S.letterPaths.splice(+b.dataset.ldel, 1); drawLetterPaths(); renderLetterList(); });
  const opts = i => `<option value="">ليس نقطة</option>` + order.map(k => `<option value="${k}" ${String(i) === String(k) ? 'selected' : ''}>للحرف ${k + 1}</option>`).join('');
  $('#ldots').innerHTML = (S.parts || []).length ? `<div class="row">النقاط: ${(S.parts || []).map(p => `<label class="chip">${p.name} <select data-ldot="${p.name}">${opts((lm.dots || {})[p.name])}</select></label>`).join('')}</div>` : '';
}
const FORM_AR = { isolated: 'منفصل', initial: 'أول', medial: 'وسط', final: 'آخر' };
function renderLetters() {
  const r = S.state.letters; if (!r) return;
  let h = `<h3>الحروف</h3><table><tr><th>#</th><th>الحرف</th><th>شكله</th><th>من–إلى فوق القاعدة</th><th>النقاط</th></tr>`;
  for (const l of r.letters) h += `<tr><td>${l.index + 1}</td><td>${l.name || ''}</td><td>${FORM_AR[l.form]}</td><td class="num">${(+l.bottom).toFixed(2)} – ${(+l.top).toFixed(2)}</td><td>${l.dots.map(d => `${d.where === 'above' ? 'فوق' : 'تحت'} (فراغ ${(+d.gap).toFixed(3)})`).join('، ') || '—'}</td></tr>`;
  h += `</table><h3>الاتصالات</h3><table><tr><th>من → إلى</th><th>الارتفاع (أسفل–أعلى)</th><th>العرض</th><th>الاتجاه</th><th>النوع</th></tr>`;
  const KIND = k => k.replace(', ', '، ').replace('along the baseline', 'على خط القاعدة').replace('raised', 'مرفوع').replace('level', 'أفقي').replace('rising to the right', 'صاعد يميناً').replace('falling to the right', 'نازل يميناً');
  for (const j of r.joins) h += `<tr><td>${j.right + 1} → ${j.left + 1}</td><td class="num">${(+j.bottom).toFixed(2)} – ${(+j.top).toFixed(2)}</td><td class="num">${(+j.width).toFixed(3)}</td><td class="num">${(+j.angle).toFixed(1)}°</td><td>${KIND(j.kind)}</td></tr>`;
  h += `</table><p><img src="/api/projects/${S.id}/letters.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></p>`;
  $('#lres').innerHTML = h;
}

// ---------- panels
const FULL_NAMES = { width_families: 'عائلات العرض (كل عائلة بنصيبها من طول الضربات)', angle_families: 'عائلات الاتجاه (درجة من الأفق، بنصيبها من الطول)',
  stroke_width_all: 'عرض الضربات (كلها)', stroke_width_H: 'عرض الخطوط العرضية', stroke_width_V: 'عرض الخطوط العمودية', stroke_width_D: 'عرض الخطوط المائلة',
  change_along_stroke: 'تغيّر العرض على طول الضربة', angle_V: 'زاوية العمودي (من الأفق)', angle_H: 'زاوية العرضي', angle_D: 'زاوية المائل',
  corner_radius_outer: 'تدوير الزوايا الخارجية (نصف القطر)', corner_radius_inner: 'تدوير الزوايا الداخلية', corner_angle: 'انفراج الزوايا (درجة)', sharp_corners: 'زوايا حادة بلا تدوير',

  bend_turn: 'مقدار الانعطاف', bend_radius: 'نصف قطر الانعطاف (منتصف الضربة)', letter_gap: 'المسافة بين الحروف' };
const fmtS = s => !s ? '—' : `${(+s.mean).toFixed(3)} <span class="muted">(±${(+s.sd).toFixed(3)}، ${(+s.min).toFixed(2)}–${(+s.max).toFixed(2)}، ${s.n})</span>`;
const KIND_AR = { outer: 'خارجية', inner: 'داخلية' };
function renderOutline(r) {
  const u = r.unified; if (!u.edge_angles) return '';
  const fam = (list, f) => list.map((g, i) => `<div>عائلة ${i + 1}: ${f(g)}</div>`).join('') || '—';
  let h = `<h3>على المحيط (الحواف المستقيمة والزوايا)</h3>
    <p class="muted">يُقسَم محيط كل حرف بالانحناء إلى حواف مستقيمة وزوايا بينها، فتُلتقط الزاوية أياً كان نصف قطر تدويرها. نصف القطر يُقاس من رأس الزاوية: بُعد المحيط عن نقطة التقاء الحافتين. العرض هو المسافة بين حافتين متقابلتين متوازيتين بينهما حبر. نسبة المحيط المستقيم: <b>${Math.round(100 * (r.outline.straight_share || 0))}%</b>.</p>
    <table><tr><th>القياس</th><th>العائلات</th></tr>
    <tr><td>اتجاهات الحواف (درجة من الأفق)</td><td class="num" style="text-align:right">${fam(u.edge_angles, g => `${fmtS(g)} <b>— ${Math.round(100 * g.share)}% من الطول</b>`)}</td></tr>
    <tr><td>عرض الضربات (بين حافتين متقابلتين)</td><td class="num" style="text-align:right">${fam(u.edge_widths, g => `${fmtS(g)} <b>— ${Math.round(100 * g.share)}%</b>`)}</td></tr>
    <tr><td>الزوايا: النوع، الانفراج، نصف القطر</td><td class="num" style="text-align:right">${(u.corner_families || []).map(g => `<div>${KIND_AR[g.kind]} ${g.sharp ? '(بلا تدوير)' : ''} — انعطاف ${(+g.turn.mean).toFixed(1)}° (${g.turn.n}): ${g.radii.map(x => `r ${(+x.mean).toFixed(3)} <span class="muted">(${x.n})</span>`).join(' ، ')}</div>`).join('')}</td></tr></table>`;
  if (r.redraw) {
    h += `<h3>الاختبار: الرسم من الأرقام</h3><p>يُرسم الشعار من هذه الأرقام وحدها على مراحل، ويُقارن بالأصل. الأحمر: في الشعار وناقص من الرسم. الأزرق: زائد في الرسم. حيث يبتعد الرسم عن الشعار فهناك قياس خاطئ.</p>
      <table><tr><th>المرحلة</th><th>التطابق</th><th>أكبر انحراف (وحدة)</th></tr>`;
    const NAMES = ['الحواف كما قيست، زوايا حادة', '+ كل زاوية بتدويرها هي', '+ اتجاهات الحواف موحّدة بعائلاتها', '+ العرض موحّد بعائلاته', '+ أنصاف أقطار الزوايا موحّدة بعائلاتها'];
    for (const l of r.redraw) h += `<tr><td>${l.level}. ${NAMES[l.level - 1]}</td><td class="${l.iou >= .97 ? 'good' : 'bad'}">${(100 * l.iou).toFixed(1)}%</td><td class="num">${(+l.max_off).toFixed(3)}</td></tr>`;
    h += `</table><p><a href="/api/projects/${S.id}/redraw_check.png?${Date.now()}" target="_blank"><img src="/api/projects/${S.id}/redraw_check.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></a></p>`;
    if ((r.outline.straight_share || 0) < 0.6) h += `<p class="bad">محيط هذا الشعار منحنٍ في أغلبه، فالرسم من الحواف المستقيمة لا يناسبه؛ اعتمد على قياس خط الوسط أدناه.</p>`;
  }
  return h;
}
function renderCurves(r) {
  const c = r.curves; if (!c) return '';
  const NAMES = ['السُّمك كما قيس عند كل نقطة', 'السُّمك من جدول الاتجاهات', 'السُّمك من القلم', 'الجدول × ضغط كل ضربة', 'الجدول × الضغط × الانتفاخ على طول الضربة'];
  const step = c.table.step || 15;
  let h = `<h3>على خطوط الوسط والسُّمك (للشعارات المنحنية: فرشاة، قلم، خط يدوي)</h3>
    <p class="muted">تُقاس كل ضربة على خط وسطها: سُمكها عند كل نقطة واتجاهها هناك. القلم العريض أو الفرشاة المائلة يرسمان ثخيناً في اتجاه ورفيعاً في آخر، فيُستخرج جدول السُّمك بالاتجاه وزاوية القلم، ثم ضغط كل ضربة (أثخن أو أرفع من اتجاهاتها)، وانتفاخها على طولها.</p>
    <table><tr><th>القياس</th><th>القيمة</th></tr>
    <tr><td>السُّمك (الوسيط، 10%–90%)</td><td class="num">${(+c.width.median).toFixed(3)} <span class="muted">(${(+c.width.p10).toFixed(3)}–${(+c.width.p90).toFixed(3)})</span></td></tr>
    <tr><td>التباين (الثخين ÷ الرفيع)</td><td class="num">${c.contrast}</td></tr>
    <tr><td>القلم: زاوية الاتجاه الأثخن، الثخين، الرفيع</td><td class="num">${c.pen ? `${c.pen.angle}° — ${c.pen.thick} / ${c.pen.thin}` : '—'}</td></tr>
    <tr><td>السُّمك بالاتجاه (درجة من الأفق)</td><td class="num" style="text-align:right">${c.table.width.map((w, i) => `<span style="display:inline-block;width:110px">${Math.round(i * step)}–${Math.round((i + 1) * step)}°: ${(+w).toFixed(3)}</span>`).join('')}</td></tr>
    <tr><td>الانتفاخ على طول الضربة (من البداية إلى النهاية)</td><td class="num">${(c.swell || []).map(x => (+x).toFixed(2)).join(' ، ')}</td></tr>
    <tr><td>ضغط كل ضربة (طولها: ضغطها)</td><td class="num">${c.strokes.map(st => `${(+st.length).toFixed(2)}: ${st.pressure}`).join(' ، ')}</td></tr></table>`;
  if (r.curves_check) {
    h += `<h3>الاختبار: الرسم من خطوط الوسط والسُّمك</h3><table><tr><th>المرحلة</th><th>التطابق</th><th>أكبر انحراف (وحدة)</th></tr>`;
    for (const l of r.curves_check) h += `<tr><td>${l.level}. ${NAMES[l.level - 1]}</td><td class="${l.iou >= .9 ? 'good' : (l.iou >= .8 ? '' : 'bad')}">${(100 * l.iou).toFixed(1)}%</td><td class="num">${(+l.max_off).toFixed(3)}</td></tr>`;
    h += `</table><p><a href="/api/projects/${S.id}/file/curves_check.png?${Date.now()}" target="_blank"><img src="/api/projects/${S.id}/file/curves_check.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></a></p>`;
  }
  return h;
}
function renderFull() {
  const r = S.state.full; if (!r) return; const u = r.unified;
  const style = r.style === 'curved' ? `<p><b>هذا شعار منحنٍ</b> (المحيط المستقيم ${Math.round(100 * r.outline.straight_share)}%): قياسات خطوط الوسط والسُّمك أولاً.</p>`
    : `<p><b>هذا شعار هندسي</b> (المحيط المستقيم ${Math.round(100 * (r.outline || {}).straight_share)}%): قياسات المحيط أولاً.</p>`;
  // (the old straight-run table and the end-cut table were left out: on Makita they read 81-degree strokes and bars
  // as bends, and their end cuts scatter by 50 degrees; the outline and the centre-line paths above replace them)
  let h = style + (r.style === 'curved' ? renderCurves(r) + `<details class="unused"><summary><b>قياس المحيط (حواف مستقيمة وزوايا): غير مستعمل لهذا الشعار</b> — الشعار منحنٍ، ورسمه من الحواف يعطي ${r.redraw ? Math.round(100 * r.redraw[0].iou) + '%' : '—'} فقط. افتح للعلم.</summary>` + renderOutline(r) + '</details>' : renderOutline(r) + renderCurves(r))
    + `<h3>مستويات الارتفاع فوق خط القاعدة (وحدة)</h3><p class="num">${r.levels.map(l => (+l.height).toFixed(3)).join(' ، ')}</p>
    <p class="muted">خط القاعدة لهذه الأجزاء: y = ${(+(r.baseline ?? S.state.baseline)).toFixed(2)}</p>
    <h3>الصفحة الكاملة</h3><p><a href="/api/projects/${S.id}/full_measures.png?${Date.now()}" target="_blank"><img src="/api/projects/${S.id}/full_measures.png?${Date.now()}" style="max-width:100%;border:1px solid #ddd"></a></p>
    <p class="muted">${(r.outline || {}).edges ? r.outline.edges.length : 0} حافة مستقيمة، ${r.corners.length} زاوية، ${r.counters.length} فراغ داخلي، ${(r.curves || {}).strokes ? r.curves.strokes.length : 0} ضربة على خطوط الوسط.</p>`;
  $('#fres').innerHTML = h;
  const g = clear('#L-over');
  for (const st of ((r.curves || {}).strokes || [])) polyline(st.P, { stroke: '#1f6fe0', 'stroke-width': U() * .02, opacity: .7 }, g);
  for (const c of r.corners) el('circle', { cx: c.at[0], cy: c.at[1], r: Math.max(c.radius * U(), U() * .03), fill: 'none', stroke: c.kind === 'outer' ? '#c62828' : '#a347c2', 'stroke-width': U() * .015 }, g);
}
function showReport() {
  const r = S.state.report; if (!r) return;
  $('#rep').innerHTML = `<table><tr><th>الأجزاء</th><th>قطع المنحنى</th><th>الزوايا الحادة</th><th>التطابق مع الصورة</th><th>بُعد المنحنى عن الحافة: متوسط / أقصى (بكسل)</th></tr>
    <tr><td>${r.parts}</td><td>${r.curve_segments}</td><td>${r.sharp_corners}</td><td class="${r.match_vs_picture >= .95 ? 'good' : 'bad'}">${(100 * r.match_vs_picture).toFixed(1)}%</td><td class="num">${r.edge_error_mean_px} / ${r.edge_error_max_px}</td></tr></table>
    <p class="muted">في Women Tech: 97.3% و0.06 بكسل.</p>`;
}
function renderMarkList() {
  const by = {}; S.marks.forEach(m => (by[m.cat] = by[m.cat] || []).push(m));
  let h = `<p>${S.marks.length} علامة.</p><table><tr><th>النوع</th><th>العلامات (انقر لحذف)</th></tr>`;
  for (const k in S.cats) h += `<tr><td><span class="sw" style="background:${S.cats[k].color}"></span>${S.cats[k].ar}</td><td>${(by[k] || []).map(m => `<span class="chip" data-del="${m.id}">${m.id}</span>`).join('')}</td></tr>`;
  if (by['']) h += `<tr><td><span class="sw" style="background:#888"></span>بلا نوع (يقترحه المحرك عند القياس)</td><td>${by[''].map(m => `<span class="chip" data-del="${m.id}">${m.id}</span>`).join('')}</td></tr>`;
  $('#markList').innerHTML = h + '</table>';
  $('#markList').querySelectorAll('[data-del]').forEach(c => c.onclick = () => { S.marks = S.marks.filter(m => m.id !== c.dataset.del); drawMarks(); renderMarkList(); });
}
async function runMeasure(overrides) {
  try {
    S.measure = await post(`/api/projects/${S.id}/measure`, { marks: S.marks, overrides: overrides || (S.measure && S.measure.overrides) || null, hairline_one: $('#hair1') ? $('#hair1').checked : true });
    const st = await api(`/api/projects/${S.id}`); if (st.marks) S.marks = st.marks;            // with the categories the engine suggested
    S.state.measure = S.measure; S.state.step = Math.max(S.state.step, 5); drawMarks(S.measure.results); renderMeasure(); renderMarkList();
  } catch (e) { fail(e); }
}
const SPEC_NAMES = { H_MID: 'أتخن الخط العرضي', H_HAIR: 'الشعيرة (طرف عرضي، أسفل عمودي، وصلة)', H_STEM: 'طرف عرضي عند جذع', HEAD_TOP: 'أعلى الرأس', V_TOP: 'أعلى عمودي (قمة مقطوعة)', V_MID: 'وسط عمودي', V_BOT: 'أسفل عمودي', JOINT: 'وصلة', THICK_POS: 'موضع الأتخن إن لم تكن للضربة نقطة أخفض (نسبة من الطول)' };
function renderMeasure() {
  const m = S.measure; if (!m) return;
  let h = `<h3>عند كل علامة</h3><table><tr><th>علامة</th><th>النوع</th><th>العرض (وحدة)</th><th>كيف قيست</th></tr>`;
  const PLACE = { 'top end': 'قمة الضربة', end: 'طرف الضربة', side: 'جانب الضربة' };
  for (const mk of S.marks) { const r = m.results[mk.id]; if (!r) continue;
    const val = mk.cat === 'cut' ? `${fmt(r.edge_angle)}° ${PLACE[r.place] || ''}` : fmt(r.width);
    const how = r.how === 'across the stroke' ? 'عمودياً على الضربة' : r.how === 'along your line' ? 'على امتداد خطك' : r.how === 'along the edge' ? 'على الحافة' : 'خارج الشعار';
    h += `<tr><td>${mk.id}</td><td>${(S.cats[mk.cat] || {}).ar || mk.cat}${mk.cat_suggested ? ' <span class="muted">(مقترح)</span>' : ''}</td><td class="num">${val}</td><td>${how}${r.too_wide ? ' — <b>مشكوك فيها: قيست بطول الضربة</b>' : ''}</td></tr>`; }
  h += `</table><h3>التوحيد بالمتوسط</h3><table><tr><th>المكان</th><th>المتوسط</th><th>العدد</th><th>من – إلى</th><th>أبعد قياس عن المتوسط</th></tr>`;
  for (const k in m.table) { const t = m.table[k]; const name = k === 'hair' ? 'الشعيرة (كل الأماكن الرفيعة)' : (S.cats[k] || {}).ar || k;
    h += `<tr><td>${name}</td><td class="num"><b>${fmt(t.value)}</b></td><td>${t.n}</td><td class="num">${fmt(t.min)} – ${fmt(t.max)}</td><td>${t.farthest ? t.farthest + ' (' + (t.farthest_gap > 0 ? '+' : '') + fmt(t.farthest_gap) + ')' : ''}</td></tr>`; }
  if (m.by_direction && Object.keys(m.by_direction.families).length) {
    const d = m.by_direction; const FAM = { H: 'أفقية', S: 'عرضية مائلة', D: 'قطرية', V: 'عمودية' };
    h += `</table><h3>التوحيد حسب اتجاه الضربة (قانون القلم)</h3><p>${d.monoline ? 'العرض واحد في كل الاتجاهات: خط أحادي السُمك.' : `العرض يتبع الاتجاه: أثخن ضربة ${fmt(d.contrast)} مرة أرفعها (قلم عريض).`}</p><table><tr><th>الضربات</th><th>زاويتها</th><th>العرض</th><th>العدد</th><th>من – إلى</th></tr>`;
    for (const k in d.families) { const f = d.families[k]; h += `<tr><td>${FAM[k] || k}</td><td class="num">${fmt(f.angle)}°</td><td class="num"><b>${fmt(f.width)}</b></td><td>${f.n}</td><td class="num">${fmt(f.min)} – ${fmt(f.max)}</td></tr>`; }
    h += `</table><p>العرض عند كل زاوية: ${Object.keys(d.law).map(a => `${a}° = <b>${fmt(d.law[a])}</b>`).join('، ')}</p>`;
    if (d.doubtful.length) h += `<p>علامات مشكوك فيها، خارج المتوسط: ${d.doubtful.map(x => `${x.mark} (${fmt(x.width)}، ${x.too === 'wide' ? 'أعرض' : 'أرفع'} من عائلتها ${fmt(x.family_median)})`).join('، ')}</p>`;
    h += '<table>';
  }
  if (m.cuts && Object.keys(m.cuts.ends || {}).length) {
    const FAM = { H: 'ضربات أفقية', D: 'ضربات قطرية', V: 'ضربات عمودية' };
    h += `</table><h3>حواف القطع (عائلات)</h3><table><tr><th>تقطع</th><th>زاوية الحافة</th><th>انحرافها عن القطع المستقيم</th><th>العلامات</th></tr>`;
    for (const k in m.cuts.ends) for (const f of m.cuts.ends[k]) h += `<tr><td>${FAM[k] || k}</td><td class="num"><b>${fmt(f.edge_angle)}°</b></td><td class="num">${fmt(f.cut_vs_square)}°</td><td>${f.marks.join('، ')}</td></tr>`;
    h += '<table>';
  }
  const sp = m.spec; const lr = sp.lowest_point_rule;
  h += `</table><p>دقة الصورة: البكسل = <b>${fmt(sp.pixel)}</b> وحدة. قاعدة «الأتخن عند أخفض نقطة» صحيحة في <b>${lr.holds} من ${lr.of}</b> خطوط عرضية.</p>
    <h3>الأرقام الموحّدة التي سيُرسم بها (يمكنك تعديلها)</h3><table>`;
  for (const k in SPEC_NAMES) h += `<tr><td>${SPEC_NAMES[k]}</td><td><input type="number" step="0.001" data-spec="${k}" value="${sp[k] == null ? '' : sp[k]}"></td></tr>`;
  h += '</table>';
  $('#mres').innerHTML = h;
  btn('أعد الحساب بالأرقام المعدّلة', () => { const o = {}; document.querySelectorAll('[data-spec]').forEach(i => { if (i.value !== '') o[i.dataset.spec] = +i.value; }); runMeasure(o); }, false, $('#mres'));
}
function renderGlyphs() {
  let h = `<table><tr><th>#</th><th>الحرف</th><th>اسم الشكل</th><th>الحرف الجديد</th><th>نطابق عليه الحجم</th></tr>`;
  for (const g of S.glyphs) h += `<tr><td>${g.index}</td><td>${g.char}</td><td style="direction:ltr">${g.name}</td><td><input type="radio" name="tg" value="${g.index}" ${S.sel.target === g.index ? 'checked' : ''}></td><td><input type="radio" name="mg" value="${g.index}" ${S.sel.match === g.index ? 'checked' : ''}></td></tr>`;
  $('#glyphs').innerHTML = h + '</table>';
  document.querySelectorAll('[name=tg]').forEach(i => i.onchange = () => S.sel.target = +i.value);
  document.querySelectorAll('[name=mg]').forEach(i => i.onchange = () => S.sel.match = +i.value);
}
function renderEdges() {
  if (!S.ref) return;
  let h = `<p>المقياس: ${S.ref.scale.toFixed(4)}. خطوط الحرف المرجعي المرقّمة (تراها ملوّنة على الرسم):</p><table><tr><th>#</th><th>الطول (وحدة)</th><th>الطرفان</th></tr>`;
  for (const e of S.ref.edges) h += `<tr><td>${e.id}</td><td class="num">${e.length}</td><td>${e.ends.map(x => x === 'end' ? 'طرف حر' : 'ملتقى').join(' – ')}</td></tr>`;
  $('#edges').innerHTML = h + '</table>';
}
function sel(opts, val) { return opts.map(([v, t]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${t}</option>`).join(''); }
function renderStrokes() {
  const box = $('#strokes'); if (!box) return;
  let h = `<table><tr><th>#</th><th>خطوط المرجع بالترتيب</th><th>النوع</th><th>البداية</th><th>النهاية</th><th>أعلى العمودي</th><th>اعكس</th><th>امتداد</th><th></th></tr>`;
  S.design.strokes.forEach((st, i) => {
    h += `<tr><td>${i}</td><td><input type="text" data-i="${i}" data-k="edges" value="${st.edges.join(',')}"></td>
      <td><select data-i="${i}" data-k="type">${sel([['H', 'عرضي'], ['V', 'عمودي']], st.type)}</select></td>
      <td><select data-i="${i}" data-k="start">${sel([['hair', 'شعيرة'], ['stem', 'جذع']], st.start)}</select></td>
      <td><select data-i="${i}" data-k="end">${sel([['hair', 'شعيرة'], ['stem', 'جذع']], st.end)}</select></td>
      <td><select data-i="${i}" data-k="top">${sel([['cut', 'قمة مقطوعة'], ['head', 'رأس']], st.top || 'cut')}</select></td>
      <td><input type="checkbox" data-i="${i}" data-k="reverse" ${st.reverse ? 'checked' : ''}></td>
      <td><button class="btn" data-ext="${i}" data-where="before">قبل (${(st.extend_before || []).length})</button><button class="btn" data-ext="${i}" data-where="after">بعد (${(st.extend_after || []).length})</button><button class="btn" data-clr="${i}">امسح</button></td>
      <td><button class="btn" data-rm="${i}">✕</button></td></tr>`;
  });
  box.innerHTML = h + '</table>';
  btn('أضف ضربة', () => { S.design.strokes.push({ edges: [], type: 'H', start: 'hair', end: 'hair' }); renderStrokes(); }, false, box);
  box.querySelectorAll('[data-k]').forEach(inp => inp.onchange = () => { const st = S.design.strokes[+inp.dataset.i]; const k = inp.dataset.k;
    st[k] = k === 'edges' ? inp.value.split(/[,،\s]+/).filter(x => x !== '').map(Number) : inp.type === 'checkbox' ? inp.checked : inp.value; });
  box.querySelectorAll('[data-ext]').forEach(b => b.onclick = () => { S.active = { i: +b.dataset.ext, where: b.dataset.where }; setTool('extend', 'انقر نقاطاً يمتد عليها مسار الضربة ' + b.dataset.ext + (b.dataset.where === 'before' ? ' قبل بدايتها' : ' بعد نهايتها') + '.'); });
  box.querySelectorAll('[data-clr]').forEach(b => b.onclick = () => { const st = S.design.strokes[+b.dataset.clr]; delete st.extend_before; delete st.extend_after; drawDesign(); renderStrokes(); });
  box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { S.design.strokes.splice(+b.dataset.rm, 1); renderStrokes(); drawDesign(); });
}
function renderConnections() {
  const box = $('#conns'); if (!box) return;
  let h = `<table><tr><th>#</th><th>النقاط</th><th>البداية</th><th>النهاية</th><th></th></tr>`;
  S.design.connections.forEach((c, i) => {
    h += `<tr><td>${i}</td><td>${c.points.length} <button class="btn" data-pts="${i}">انقر النقاط</button><button class="btn" data-cl="${i}">امسح</button></td>
      <td><select data-i="${i}" data-k="start">${sel([['hair', 'شعيرة'], ['stem', 'جذع']], c.start)}</select></td>
      <td><select data-i="${i}" data-k="end">${sel([['hair', 'شعيرة'], ['stem', 'جذع']], c.end)}</select></td><td><button class="btn" data-rm="${i}">✕</button></td></tr>`;
  });
  box.innerHTML = h + '</table><p class="muted">ابدأ النقاط من الحرف الذي تخرج منه الوصلة. أول نقطة وآخر نقطة هما نقطتا الالتقاء، وبينهما أخفض نقطة.</p>';
  btn('أضف وصلة', () => { S.design.connections.push({ points: [], start: 'hair', end: 'hair' }); renderConnections(); }, false, box);
  box.querySelectorAll('[data-k]').forEach(inp => inp.onchange = () => { S.design.connections[+inp.dataset.i][inp.dataset.k] = inp.value; });
  box.querySelectorAll('[data-pts]').forEach(b => b.onclick = () => { S.active = { i: +b.dataset.pts }; setTool('conn', 'انقر نقاط مسار الوصلة ' + b.dataset.pts + ' بالترتيب.'); });
  box.querySelectorAll('[data-cl]').forEach(b => b.onclick = () => { S.design.connections[+b.dataset.cl].points = []; drawDesign(); renderConnections(); });
  box.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { S.design.connections.splice(+b.dataset.rm, 1); renderConnections(); drawDesign(); });
}
function partOptions(v) { return (S.parts || []).map(p => `<option ${p.name === v ? 'selected' : ''}>${p.name}</option>`).join(''); }
function renderErase() {
  const box = $('#erase'); if (!box) return;
  box.innerHTML = `<div class="row">الجزء: <select id="erasePart">${partOptions()}</select> <button class="btn" id="bErase">ارسم مستطيل حذف</button> ${S.design.erase.map((e, i) => `<span class="chip" data-rm="${i}">${e.part} ✕</span>`).join('')}</div>
    <p class="muted">الحذف داخل الجزء المختار فقط، مثل حذف سنّ الياء والكشيدة القديمة من كلمة واحدة دون المساس بغيرها. مرّر الفأرة على الرسم لترى اسم كل جزء.</p>`;
  $('#bErase').onclick = () => setTool('erase', 'اسحب مستطيلاً على ما يُحذف من الجزء ' + $('#erasePart').value + '.');
  box.querySelectorAll('[data-rm]').forEach(c => c.onclick = () => { S.design.erase.splice(+c.dataset.rm, 1); renderErase(); drawDesign(); });
}
function renderHide() {
  const box = $('#hide'); if (!box) return;
  box.innerHTML = '<div class="row">' + (S.parts || []).map(p => `<label class="chip"><input type="checkbox" data-h="${p.name}" ${S.design.hide.includes(p.name) ? 'checked' : ''}> ${p.name}</label>`).join('') + '</div><p class="muted">الأجزاء المؤشَّر عليها تُخفى، مثل نقاط الياء وعلامتها.</p>';
  box.querySelectorAll('[data-h]').forEach(i => i.onchange = () => { const n = i.dataset.h; S.design.hide = S.design.hide.filter(x => x !== n); if (i.checked) S.design.hide.push(n); drawLogo(); });
}
function renderCopies() {
  const box = $('#copies'); if (!box) return;
  box.innerHTML = `<div class="row">انسخ الجزء <select id="cpPart">${partOptions()}</select> فوق أتخن موضع في الضربة <input type="number" id="cpStroke" value="0" min="0" style="width:60px"> بمسافة <input type="number" id="cpGap" value="0.2" step="0.05" style="width:70px"> وحدة <button class="btn" id="bCopy">أضف</button>
    ${S.design.copies.map((c, i) => `<span class="chip" data-rm="${i}">${c.part} → ${c.above_stroke} ✕</span>`).join('')}</div><p class="muted">مثل نقطة الخاء: معيّن نقطة النون من الشعار نفسه.</p>`;
  $('#bCopy').onclick = () => { S.design.copies.push({ part: $('#cpPart').value, above_stroke: +$('#cpStroke').value, gap: +$('#cpGap').value }); renderCopies(); };
  box.querySelectorAll('[data-rm]').forEach(c => c.onclick = () => { S.design.copies.splice(+c.dataset.rm, 1); renderCopies(); });
}
async function runBuild() {
  try { const r = await post(`/api/projects/${S.id}/build`, S.design); S.state.result = r; S.state.step = Math.max(S.state.step, 9); S.showResult = true; drawResult(true); renderChecks(); }
  catch (e) { fail(e); }
}
function renderChecks() {
  const r = S.state.result; if (!r) return; const sp = (S.measure || S.state.measure || {}).spec || {};
  let h = `<h3>القياس على الحرف بعد رسمه</h3><table><tr><th>#</th><th>النوع</th><th>الطول</th><th>المطلوب: بداية / أتخن / نهاية</th><th>المرسوم: بداية / أتخن (موضعه) / نهاية</th><th>قطوع نظيفة</th></tr>`;
  for (const c of r.checks) { if (!c.clean) { h += `<tr><td>${c.i}</td><td colspan="5">داخل ضربة أخرى، فلا يُقاس وحده</td></tr>`; continue; }
    h += `<tr><td>${c.i}</td><td>${c.kind === 'connection' ? 'وصلة' : (c.type === 'V' ? 'عمودي' : 'عرضي')}</td><td class="num">${c.length}</td><td class="num">${c.designed.map(fmt).join(' / ')}</td><td class="num">${fmt(c.start)} / ${fmt(c.thickest)} (${c.thickest_at}%) / ${fmt(c.end)}</td><td>${c.clean}/21</td></tr>`; }
  $('#checks').innerHTML = h + '</table><p class="muted">الطرف الذي يقع داخل حرف آخر يُقاس أعرض، لأن القطع يعبر الحرف المجاور.</p>';
}

// ---------- project open / reload
async function reload() { S.state = await api(`/api/projects/${S.id}`); }
async function openProject(id, step) {
  S.id = id; location.hash = id; S.parts = null; S.vb = null; S.vbFor = null; await reload();
  const st = S.state; S.marks = st.marks || []; S.measure = st.measure || null; S.ref = st.reference || null;
  S.design = Object.assign({ strokes: [], connections: [], erase: [], hide: [], copies: [] }, st.design || {});
  if (S.ref) { S.sel.target = S.ref.target_index; S.sel.match = S.ref.match_index; }
  $('#pid').textContent = id;
  const ml = document.getElementById('matchLink'); if (ml) ml.href = 'match.html?pid=' + encodeURIComponent(id);
  if (st.size) { fit(...st.size); S.vbFor = 'logo'; } else if (st.picture) fit(...st.picture);
  setStep(step || Math.min(st.step || 1, 9)); listProjects();
}
async function listProjects() {
  const ps = await api('/api/projects');
  $('#projects').innerHTML = '<b>مشاريع سابقة</b>' + ps.map(p => `<a href="#${p.id}">${p.id}</a>`).join('');
}
window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (id && id !== S.id) openProject(id); });
document.querySelectorAll('#steps button[data-step]').forEach(b => b.onclick = () => setStep(+b.dataset.step));
(async () => {
  S.cats = await api('/api/categories'); listProjects();
  const id = location.hash.slice(1); if (id) { try { await openProject(id); return; } catch (e) {} }
  setStep(1);
})();
