// ============================================================================
// app.js — واجهة خطّاط: ربط اللوحات بالمحرك
// ============================================================================
import { View } from './view.js';
import { Editor } from './editor.js';
import { newDoc, generate, resolvedStrokes, duplicateStrokes, transformStrokes, detach, History, serialize, deserialize, strokeById } from './doc.js';
import { DNA_PRESETS, makeDNA, dnaFromFirstStem } from './dna.js';
import { METHODS, makeStyle } from './methods.js';
import { PROFILES, nibPolygon, nibWidthForDirection } from './nib.js';
import { BRUSH_PRESETS, presetById } from './presets.js';
import { FAMILY_INFO, glyphGeometry, setVariants, getVariants } from './letters.js';
import { analyzeHarmony } from './analyzer.js';
import { exportSVG, exportSkeletonSVG, exportPNG, download } from './exporter.js';
import { learnFromVideo, trajectoriesToStrokes } from './videolearn.js';
import { sampleSkeleton, bboxOf, M, DEG } from './geom.js';
import { strokesBBox, uid } from './composer.js';

const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => { if (k === 'on') Object.entries(v).forEach(([ev, fn]) => e.addEventListener(ev, fn)); else if (k === 'html') e.innerHTML = v; else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v); });
  kids.flat().forEach((k) => k != null && e.append(k.nodeType ? k : document.createTextNode(k)));
  return e;
};

const LS_DOC = 'khatt.doc.v1', LS_VAR = 'khatt.variants.v1';

class App {
  constructor() {
    this.view = new View($('#stage'));
    this.history = new History();
    let doc = null;
    try { const j = localStorage.getItem(LS_DOC); if (j) doc = deserialize(j); } catch { doc = null; }
    try { setVariants(JSON.parse(localStorage.getItem(LS_VAR) || '{}')); } catch { setVariants({}); }
    this.state = { doc: doc || newDoc(), sel: new Set(), tool: 'select', hover: null, selNode: null, overlay: { skeleton: false, order: false } };
    if (!doc) generate(this.state.doc);
    this.editor = new Editor(this);
    this.buildUI();
    window.addEventListener('resize', () => { this.view.resize(); this.redraw(); });
    this.view.resize();
    this.fitView();
    this.history.snap(this.state.doc);
    this.refreshPanels();
  }

  // ------------------------------------------------------------- core
  strokes() { return resolvedStrokes(this.state.doc); }
  redraw() {
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => {
      const st = this.state;
      this.view.draw({ ...st, strokes: this.strokes(), anim: this.anim, cursorNib: st.tool === 'draw' || st.tool === 'dot' || st.tool === 'pen' });
    });
  }
  commit() {
    const d = this.state.doc;
    if (d.modified && d.autoGen) { d.autoGen = false; $('#autoGen').checked = false; this.toast('تم إيقاف التوليد التلقائي للحفاظ على تعديلاتك اليدوية'); }
    this.history.snap(d);
    this.save();
    this.refreshLayers();
    this.refreshStrokeInfo();
    this.redraw();
  }
  save() { try { localStorage.setItem(LS_DOC, serialize(this.state.doc)); } catch { /* quota */ } }
  regenerate(force = false) {
    const d = this.state.doc;
    if (!force && !d.autoGen) { $('#genHint').textContent = 'التوليد التلقائي متوقف — اضغط «توليد» (سيعيد بناء الحروف المولّدة).'; return; }
    generate(d);
    this.state.sel.clear();
    this.view.cache.clear();
    $('#genHint').textContent = '';
    this.commit();
  }
  undo() { const d = this.history.undo(); if (d) { this.state.doc = deserialize(d); this.afterLoad(); } }
  redo() { const d = this.history.redo(); if (d) { this.state.doc = deserialize(d); this.afterLoad(); } }
  afterLoad() { this.state.sel.clear(); this.view.cache.clear(); this.refreshPanels(); this.save(); this.redraw(); }
  toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('show'), 2600); }
  hud(w) { $('#hud').innerHTML = `<span>${this.toolName()}</span><span>x ${w.x.toFixed(2)} · y ${w.y.toFixed(2)} نقطة · تكبير ${this.view.zoom.toFixed(0)}</span>`; }
  hudText(t) { $('#hud').innerHTML = `<span>${t}</span>`; }
  toolName() { return { select: 'تحديد', node: 'نقاط', nib: 'زاوية السن', draw: 'رسم حر', pen: 'قلم', dot: 'نقطة', calib: 'الحرف الأول' }[this.state.tool]; }
  setTool(t) {
    this.state.tool = t;
    document.querySelectorAll('#toolbar [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
    if (t === 'calib') this.toast('ارسم قائم الألف الأول من أعلى إلى أسفل — سيُستنتج الارتفاع والميل لكل الحروف');
    this.redraw();
  }
  fitView() { const s = this.strokes(); if (s.length) { const b = strokesBBox(s); const L = this.state.doc.guides.ladder ? 3.5 : 0; this.view.fit({ ...b, x1: b.x1 + L, w: b.w + L }); } this.redraw(); }
  onSelection() { this.refreshLayers(); this.refreshStrokeInfo(); this.redraw(); }

  duplicate(linked) {
    const ids = [...this.state.sel];
    if (!ids.length) return this.toast('حدد جرّة أولاً');
    const nids = duplicateStrokes(this.state.doc, ids, { dx: 1, dy: 0, linked });
    this.state.sel = new Set(nids);
    this.toast(linked ? 'نسخة مرتبطة: أي تعديل على الأصل ينعكس عليها' : 'تم النسخ');
    this.commit();
  }
  repeat() {
    const ids = [...this.state.sel];
    if (!ids.length) return this.toast('حدد جرّة أولاً');
    this.ask('تكرار بإزاحة ثابتة (نسخ مرتبطة)', [['n', 'عدد النسخ', 3], ['dx', 'الإزاحة الأفقية بالنقاط (سالب = يسار)', -2], ['dy', 'الإزاحة الرأسية بالنقاط', 0]], (v) => {
      let src = ids;
      for (let i = 0; i < Math.min(50, Math.max(0, Math.round(v.n))); i++) src = duplicateStrokes(this.state.doc, src, { dx: v.dx, dy: v.dy, linked: true });
      this.commit();
    });
  }
  /** small in-page dialog (prompt() is not available inside artifacts) */
  ask(title, fields, done) {
    const box = el('form', { class: 'dlg' });
    box.append(el('b', {}, title));
    const inputs = fields.map(([k, label, val]) => { const i = el('input', { type: 'number', step: 'any', value: val, name: k }); box.append(el('div', { class: 'row' }, el('label', {}, label), i)); return i; });
    const ok = el('button', { type: 'submit', class: 'primary' }, 'تنفيذ');
    const no = el('button', { type: 'button', on: { click: () => box.remove() } }, 'إلغاء');
    box.append(el('div', { class: 'row' }, ok, no));
    box.addEventListener('submit', (e) => { e.preventDefault(); const v = {}; inputs.forEach((i) => { v[i.name] = +i.value || 0; }); box.remove(); done(v); });
    document.body.append(box);
    inputs[0].focus();
  }
  mirror() {
    const ids = [...this.state.sel];
    if (!ids.length) return this.toast('حدد جرّة أولاً');
    const all = this.strokes().filter((s) => ids.includes(s.id));
    const b = bboxOf(all.flatMap((s) => s.n));
    const cx = b.x0 + b.w / 2;
    transformStrokes(this.state.doc, ids, M.mul(M.translate(cx, 0), M.mul(M.scale(-1, 1), M.translate(-cx, 0))));
    this.commit();
  }
  deleteSel() {
    const d = this.state.doc;
    const ids = this.state.sel;
    if (!ids.size) return;
    d.strokes.filter((s) => s.ref && ids.has(s.ref.src)).forEach((s) => detach(d, s.id));
    if ([...ids].some((id) => strokeById(d, id)?.generated)) d.modified = true;
    d.strokes = d.strokes.filter((s) => !ids.has(s.id));
    this.state.sel.clear();
    this.commit();
  }

  calibrateFromStroke(raw) {
    const top = raw.reduce((m, p) => (p.y > m.y ? p : m), raw[0]);
    const bot = raw.reduce((m, p) => (p.y < m.y ? p : m), raw[0]);
    const d = this.state.doc;
    const dna = dnaFromFirstStem({ top, bottom: bot }, d.dna);
    d.dna = makeDNA(dna);
    this.toast(`القانون: ارتفاع الألف ${dna.alef} نقطة، الميل ${dna.slant}° — طُبّق على كل الحروف`);
    this.buildDNA();
    this.regenerate(true);
    this.setTool('select');
  }

  // ------------------------------------------------------------- UI
  buildUI() {
    document.querySelectorAll('#toolbar [data-tool]').forEach((b) => b.addEventListener('click', () => this.setTool(b.dataset.tool)));
    $('#btnUndo').onclick = () => this.undo();
    $('#btnRedo').onclick = () => this.redo();
    $('#btnDup').onclick = () => this.duplicate(false);
    $('#btnLink').onclick = () => this.duplicate(true);
    $('#btnRepeat').onclick = () => this.repeat();
    $('#btnMirror').onclick = () => this.mirror();
    $('#btnDel').onclick = () => this.deleteSel();
    $('#btnPlay').onclick = () => this.playDuctus();
    $('#btnSVG').onclick = () => this.exportSVG();
    $('#btnPNG').onclick = async () => { const blob = await exportPNG(this.strokes(), this.state.doc.style, { pxPerUnit: 60 }); download('logo.png', blob); };
    $('#btnCopy').onclick = async () => { const { svg } = exportSVG(this.strokes(), this.state.doc.style, { nibPt: this.state.doc.nibPt }); try { await navigator.clipboard.writeText(svg); this.toast('تم نسخ SVG — الصقه في Illustrator'); } catch { download('logo.svg', svg, 'image/svg+xml'); } };
    $('#btnSkel').onclick = () => download('skeleton.svg', exportSkeletonSVG(this.strokes(), { nibPt: this.state.doc.nibPt }), 'image/svg+xml');
    $('#btnSave').onclick = () => download('khatt-project.json', serialize(this.state.doc), 'application/json');
    // inside a claude.ai artifact the downloads capability may be unavailable: keep the copy button as the main export
    try { if (globalThis.claude?.use) globalThis.claude.use('downloads').then((d) => { if (!d) document.querySelectorAll('#btnSVG,#btnPNG,#btnSkel,#btnSave').forEach((b) => { b.title += ' (قد لا يعمل التنزيل هنا — استخدم «نسخ SVG»)'; }); }); } catch { /* standalone */ }
    $('#fileOpen').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; this.state.doc = deserialize(await f.text()); this.history.snap(this.state.doc); this.afterLoad(); this.fitView(); };
    $('#txt').addEventListener('input', () => { this.state.doc.text = $('#txt').value; this.regenerate(); });
    $('#autoGen').onchange = (e) => { this.state.doc.autoGen = e.target.checked; if (e.target.checked) this.regenerate(true); };
    $('#btnGen').onclick = () => { this.regenerate(true); this.fitView(); };
    const sel = $('#dnaPreset');
    Object.entries(DNA_PRESETS).forEach(([k, v]) => sel.append(el('option', { value: k }, v.name)));
    sel.onchange = () => { const d = this.state.doc; d.dnaPreset = sel.value; d.dna = makeDNA(DNA_PRESETS[sel.value]); this.buildDNA(); this.regenerate(true); this.fitView(); };
    const ms = $('#method');
    Object.entries(METHODS).forEach(([k, v]) => ms.append(el('option', { value: k }, v.label)));
    ms.onchange = () => { this.state.doc.style.method = ms.value; this.buildPen(); this.styleChanged(); };
    BRUSH_PRESETS.forEach((p) => $('#presets').append(el('button', { title: p.src, 'data-id': p.id, on: { click: () => this.applyPreset(p.id) } }, p.name)));
    document.querySelectorAll('footer .tabs button').forEach((b) => b.addEventListener('click', () => this.showTab(b.dataset.tab)));
    this.buildLetters();
    this.buildLearn();
    this.buildHelp();
  }

  refreshPanels() {
    const d = this.state.doc;
    $('#txt').value = d.text;
    $('#autoGen').checked = d.autoGen;
    $('#dnaPreset').value = d.dnaPreset || 'naskh';
    $('#method').value = d.style.method;
    this.buildDNA();
    this.buildPen();
    this.buildLayout();
    this.buildGuides();
    this.refreshLayers();
    this.refreshStrokeInfo();
    document.querySelectorAll('#presets button').forEach((b) => b.classList.toggle('on', b.dataset.id === d.preset));
    this.setTool(this.state.tool);
  }

  slider(parent, label, get, set, min, max, step, after) {
    const val = get();
    const num = el('input', { type: 'number', value: +(+val).toFixed(3), step });
    const rng = el('input', { type: 'range', min, max, step, value: val });
    const upd = (v) => { set(+v); num.value = +(+v).toFixed(3); rng.value = v; after && after(); };
    rng.addEventListener('input', () => upd(rng.value));
    num.addEventListener('change', () => upd(num.value));
    parent.append(el('div', { class: 'slider' }, el('div', { class: 'top' }, el('span', {}, label), num), rng));
  }
  select(parent, label, options, get, set, after) {
    const s = el('select', {}, ...Object.entries(options).map(([k, v]) => el('option', { value: k }, v)));
    s.value = get();
    s.onchange = () => { set(s.value); after && after(); };
    parent.append(el('div', { class: 'row' }, el('label', {}, label), s));
  }
  check(parent, label, get, set, after) {
    const c = el('input', { type: 'checkbox' });
    c.checked = !!get();
    c.onchange = () => { set(c.checked); after && after(); };
    parent.append(el('div', { class: 'row' }, el('label', {}, c, ' ', label)));
  }

  buildDNA() {
    const d = this.state.doc;
    const box = $('#dnaSliders'); box.innerHTML = '';
    const re = () => this.regenerate();
    const S = (k, label, min, max, step) => this.slider(box, label, () => d.dna[k], (v) => { d.dna[k] = v; }, min, max, step, re);
    S('alef', 'ارتفاع الألف (نقاط) — القانون', 2.5, 12, 0.1);
    S('slant', 'الميل (°) — من الحرف الأول', -25, 25, 0.5);
    S('tooth', 'ارتفاع السن', 0.4, 3.5, 0.05);
    S('bowl', 'عمق الحوض', 1, 5, 0.05);
    S('descender', 'نزول الراء والواو', 1, 6, 0.05);
    S('body', 'طول جسم الباء', 2.5, 10, 0.1);
    S('join', 'طول الوصلة', 0.1, 2.5, 0.05);
    S('kashida', 'الكشيدة (تطويل)', 0, 6, 0.1);
    S('headScale', 'حجم الرؤوس والعيون', 0.6, 1.7, 0.02);
    S('alefFoot', 'قدم الألف', 0, 0.9, 0.05);
    S('partGap', 'مسافة الأجزاء', 0.1, 3, 0.05);
    S('wordGap', 'مسافة الكلمات', 0.5, 7, 0.1);
    S('lineGap', 'مسافة السطور', 0, 8, 0.1);
    const ob = $('#dnaOptions'); ob.innerHTML = '';
    const O = (k, label, opts) => this.select(ob, label, opts, () => d.dna[k], (v) => { d.dna[k] = v; }, re);
    O('seenStyle', 'السين', { teeth: 'بأسنان', flat: 'مبسوطة', flatbar: 'مبسوطة + شرطة (أوسان)' });
    O('yehStyle', 'الياء الأخيرة', { returning: 'راجعة', flat: 'مرسلة' });
    O('kafStyle', 'الكاف', { naskh: 'نسخ', flat: 'مبسوطة (سقف مائل)' });
    O('terminal', 'النهايات', { natural: 'طبيعية', taper: 'ترفيع', barb: 'شظية', flat: 'مسطحة' });
    O('dotStyle', 'شكل النقطة', { nib: 'معين بالقلم', round: 'دائرية', square: 'مربعة', diamond: 'معين', bar: 'مستطيلة' });
    O('dot3', 'النقاط الثلاث', { triangle: 'مثلث', hat: 'شرطة + علامة (هلا بشر)', bar: 'شرطة' });
    O('dot2', 'النقطتان', { pair: 'منفصلتان', dash: 'شرطة مائلة' });
    this.slider(ob, 'حجم النقطة', () => d.dna.dotSize, (v) => { d.dna.dotSize = v; }, 0.4, 2, 0.05, re);
    this.slider(ob, 'اتجاه دفع النقطة (°)', () => d.dna.dotAngle, (v) => { d.dna.dotAngle = v; }, -90, 90, 1, re);
    this.slider(ob, 'المسافة بين النقاط', () => d.dna.dotGap, (v) => { d.dna.dotGap = v; }, 0, 1.2, 0.02, re);
  }

  buildLayout() {
    const d = this.state.doc;
    const box = $('#layoutCtl'); box.innerHTML = '';
    const re = () => this.regenerate();
    this.select(box, 'المحاذاة', { center: 'وسط', right: 'يمين', left: 'يسار', justify: 'ضبط بالكشيدة' }, () => d.layout.align, (v) => { d.layout.align = v; }, re);
    this.slider(box, 'تقويس السطر (°)', () => d.layout.arc || 0, (v) => { d.layout.arc = v; }, -180, 180, 1, re);
    this.check(box, 'جرّة واحدة متصلة لكل جزء (مثل الفيديو)', () => d.layout.chain !== false, (v) => { d.layout.chain = v; }, re);
    this.check(box, 'التشكيل', () => d.layout.harakat !== false, (v) => { d.layout.harakat = v; }, re);
    this.check(box, 'عمودي (تدوير 90° — حبشتكلات)', () => d.layout.vertical, (v) => { d.layout.vertical = v; }, () => { re(); this.fitView(); });
    this.check(box, 'عكس (مرآة)', () => d.layout.mirror, (v) => { d.layout.mirror = v; }, re);
  }

  buildGuides() {
    const d = this.state.doc, g = d.guides;
    const box = $('#guideCtl'); box.innerHTML = '';
    const r = () => { this.save(); this.redraw(); };
    this.check(box, 'خطوط المقاييس', () => g.metrics, (v) => { g.metrics = v; }, r);
    this.check(box, 'سلّم النقاط (قياس الألف)', () => g.ladder, (v) => { g.ladder = v; }, r);
    this.check(box, 'أدلة الميل المتوازية', () => g.slant, (v) => { g.slant = v; }, r);
    this.slider(box, 'مسافة أدلة الميل', () => g.slantSpacing, (v) => { g.slantSpacing = v; }, 0.5, 10, 0.1, r);
    this.check(box, 'أدلة عمودية عند كل قائم', () => g.stems, (v) => { g.stems = v; }, r);
    this.check(box, 'شبكة', () => g.grid, (v) => { g.grid = v; }, r);
    this.slider(box, 'حجم الشبكة', () => g.gridSize, (v) => { g.gridSize = v; }, 0.25, 4, 0.25, r);
    this.check(box, 'الالتقاط بالأدلة والنقاط', () => g.snap, (v) => { g.snap = v; }, r);
    this.check(box, 'إظهار كل الهياكل', () => this.state.overlay.skeleton, (v) => { this.state.overlay.skeleton = v; }, r);
    this.check(box, 'ترقيم الجرّات واتجاهها', () => this.state.overlay.order, (v) => { this.state.overlay.order = v; }, r);
  }

  styleChanged() { this.view.cache.clear(); this.drawNibPreview(); this.save(); this.redraw(); }

  buildPen() {
    const d = this.state.doc, st = d.style, pen = st.pen;
    const box = $('#penCtl'); box.innerHTML = '';
    const ch = () => this.styleChanged();
    const m = st.method;
    if (['calligraphic', 'outline', 'faceted', 'latin', 'marker', 'pressure'].includes(m)) {
      this.select(box, 'شكل السن', { ellipse: 'بيضاوي (Illustrator)', flat: 'مسطح', rect: 'مستطيل', round: 'دائري', diamond: 'معين' }, () => pen.shape, (v) => { pen.shape = v; }, ch);
      this.slider(box, 'الحجم (وزن)', () => pen.size, (v) => { pen.size = v; }, 0.2, 3, 0.01, ch);
      this.slider(box, 'الزاوية Angle (°)', () => pen.angle, (v) => { pen.angle = v; }, -90, 180, 0.5, ch);
      this.slider(box, 'الاستدارة Roundness', () => pen.roundness, (v) => { pen.roundness = v; }, 0, 1, 0.01, ch);
      this.select(box, 'تغيّر الزاوية', { fixed: 'Fixed ثابتة', random: 'Random عشوائية', pressure: 'Pressure بالضغط', follow: 'تتبع الاتجاه (Power nib)' }, () => pen.angleMode, (v) => { pen.angleMode = v; }, ch);
      if (pen.angleMode === 'random' || pen.angleMode === 'pressure') this.slider(box, 'مدى تغير الزاوية', () => pen.angleVar, (v) => { pen.angleVar = v; }, 0, 60, 1, ch);
      if (pen.angleMode === 'follow') this.slider(box, 'إزاحة الزاوية عن الاتجاه', () => pen.followOffset, (v) => { pen.followOffset = v; }, -180, 180, 1, ch);
      this.select(box, 'تغيّر الحجم', { fixed: 'Fixed', pressure: 'Pressure بالضغط', random: 'Random' }, () => pen.sizeMode, (v) => { pen.sizeMode = v; }, ch);
      if (pen.sizeMode !== 'fixed') this.slider(box, 'مدى تغير الحجم', () => pen.sizeVar, (v) => { pen.sizeVar = v; }, 0, 1.5, 0.01, ch);
      this.select(box, 'منحنى العرض (Width profile)', Object.fromEntries(Object.entries(PROFILES).map(([k, v]) => [k, v.label])), () => pen.profile?.type || 'none', (v) => { pen.profile = { ...(pen.profile || {}), type: v }; }, () => { this.buildPen(); ch(); });
      if (pen.profile && pen.profile.type !== 'none') {
        this.slider(box, 'طول الترفيع في البداية', () => pen.profile.start ?? 1.2, (v) => { pen.profile.start = v; }, 0.1, 6, 0.05, ch);
        this.slider(box, 'طول الترفيع في النهاية', () => pen.profile.end ?? 1.6, (v) => { pen.profile.end = v; }, 0.1, 6, 0.05, ch);
        this.slider(box, 'أدنى سمك', () => pen.profile.min ?? 0.04, (v) => { pen.profile.min = v; }, 0, 0.6, 0.01, ch);
      }
    }
    const nb = el('input', { type: 'number', value: d.nibPt, step: 0.5 });
    nb.onchange = () => { d.nibPt = +nb.value; this.save(); };
    box.append(el('div', { class: 'row' }, el('label', {}, 'حجم السن بالنقاط pt (للتصدير)'), nb));
    const mb = $('#methodCtl'); mb.innerHTML = '';
    if (m === 'monoline') {
      this.slider(mb, 'السمك', () => st.mono.width, (v) => { st.mono.width = v; }, 0.1, 2.5, 0.01, ch);
      this.select(mb, 'النهاية Cap', { butt: 'مسطحة', round: 'دائرية', square: 'مربعة' }, () => st.mono.cap, (v) => { st.mono.cap = v; }, ch);
      this.select(mb, 'الوصل Join', { miter: 'حاد', round: 'دائري', bevel: 'مشطوف' }, () => st.mono.join, (v) => { st.mono.join = v; }, ch);
      this.slider(mb, 'زاوية القصّة المائلة (0 = بدون)', () => st.mono.cut, (v) => { st.mono.cut = v; }, 0, 90, 1, ch);
      this.check(mb, 'سيريف مسطح بزيادات متساوية', () => st.mono.serif, (v) => { st.mono.serif = v; }, ch);
      this.slider(mb, 'زيادة السيريف', () => st.mono.serifOver, (v) => { st.mono.serifOver = v; }, 0, 1.5, 0.01, ch);
    } else if (m === 'geometric') {
      this.select(mb, 'الزوايا', { 45: '45° و 90°', 90: '90° فقط', 30: '30°', 15: '15°' }, () => String(st.geo.snap), (v) => { st.geo.snap = +v; }, ch);
      this.slider(mb, 'السمك', () => st.geo.width, (v) => { st.geo.width = v; }, 0.2, 2.5, 0.01, ch);
      this.slider(mb, 'التبسيط', () => st.geo.eps, (v) => { st.geo.eps = v; }, 0.05, 1.2, 0.01, ch);
      this.slider(mb, 'تدوير الزوايا', () => st.geo.radius, (v) => { st.geo.radius = v; }, 0, 0.6, 0.01, ch);
      this.check(mb, 'شطف الزوايا', () => st.geo.chamfer, (v) => { st.geo.chamfer = v; }, ch);
    } else if (m === 'faceted') {
      this.slider(mb, 'حجم الأوجه', () => st.facet.eps, (v) => { st.facet.eps = v; }, 0.02, 1, 0.01, ch);
      this.slider(mb, 'الفراغات', () => st.facet.gap, (v) => { st.facet.gap = v; }, 0, 0.3, 0.005, ch);
      this.slider(mb, 'تدوير خفيف', () => st.facet.round, (v) => { st.facet.round = v; }, 0, 0.2, 0.005, ch);
    } else if (m === 'outline') {
      this.select(mb, 'العرض', { fill: 'تعبئة', outline: 'محيط فقط' }, () => st.outline.mode, (v) => { st.outline.mode = v; }, ch);
      this.slider(mb, 'نهايات كروية (نصف القطر)', () => st.outline.ball, (v) => { st.outline.ball = v; }, 0, 1.2, 0.01, ch);
    } else if (m === 'marker') {
      this.slider(mb, 'اهتزاز اليد (°)', () => st.marker.jitter, (v) => { st.marker.jitter = v; }, 0, 30, 0.5, ch);
    }
    this.slider(mb, 'نعومة التصدير (تسامح المنحنيات)', () => st.smooth, (v) => { st.smooth = v; }, 0.003, 0.15, 0.001, () => this.save());
    $('#presetNote').textContent = (presetById(d.preset) || {}).note || '';
    this.drawNibPreview();
  }

  applyPreset(id) {
    const p = presetById(id);
    const d = this.state.doc;
    d.preset = id;
    d.style = makeStyle({ method: p.method, pen: { ...p.pen }, ...(p.mono ? { mono: p.mono } : {}), ...(p.geo ? { geo: p.geo } : {}), ...(p.facet ? { facet: p.facet } : {}), ...(p.outline ? { outline: p.outline } : {}) });
    d.nibPt = p.nibPt;
    const pd = { dotStyle: 'nib', dot3: d.dna.dot3, ...(p.dna || {}) };
    if (pd.dotStyle !== d.dna.dotStyle || p.dna) { Object.assign(d.dna, pd); this.buildDNA(); this.regenerate(); }
    $('#method').value = d.style.method;
    document.querySelectorAll('#presets button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    this.buildPen();
    this.styleChanged();
    this.toast(`${p.name}: ${p.src}`);
  }

  drawNibPreview() {
    const c = $('#nibCanvas'); if (!c) return;
    const g = c.getContext('2d');
    const pen = this.state.doc.style.pen;
    g.clearRect(0, 0, c.width, c.height);
    // the broad-nib law as a polar diagram + the nib itself
    const cx = 60, cy = 60, R = 42;
    g.strokeStyle = '#ddd'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    g.beginPath();
    for (let k = 0; k <= 180; k++) {
      const phi = k * 2 * DEG;
      const w = nibWidthForDirection(phi, 1, (pen.angle ?? 70) * DEG, pen.roundness ?? 0.1);
      const x = cx + Math.cos(phi) * w * R, y = cy - Math.sin(phi) * w * R;
      k ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.fillStyle = '#0b6e4f22'; g.fill(); g.strokeStyle = '#0b6e4f'; g.stroke();
    const poly = nibPolygon(pen.shape === 'flat' ? 'rect' : pen.shape || 'ellipse', 0, 0, 30, 30 * Math.max(0.03, pen.shape === 'round' ? 1 : pen.roundness ?? 0.1), (pen.angle ?? 70) * DEG);
    g.beginPath();
    poly.forEach((p, k) => { const x = 165 + p.x, y = 60 - p.y; k ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath(); g.fillStyle = '#1b1a17'; g.fill();
    g.fillStyle = '#7b756a'; g.font = '10px sans-serif'; g.textAlign = 'center';
    g.fillText('عرض الجرّة لكل اتجاه', cx, 115); g.fillText(`${(+pen.angle).toFixed(0)}° / ${Math.round((pen.roundness ?? 0) * 100)}%`, 165, 115);
  }

  refreshLayers() {
    const box = $('#layers'); box.innerHTML = '';
    const kinds = { main: 'رئيسية', sub: 'إضافية', dot: 'نقطة', mark: 'علامة', user: 'يدوية' };
    this.state.doc.strokes.forEach((s, i) => {
      const eye = el('span', { class: 'eye', title: 'إخفاء/إظهار', on: { click: (e) => { e.stopPropagation(); s.hidden = !s.hidden; this.commit(); } } }, s.hidden ? '◌' : '●');
      const row = el('div', { class: 'ly' + (this.state.sel.has(s.id) ? ' sel' : ''), on: { click: (e) => { if (!e.shiftKey) this.state.sel.clear(); this.state.sel.add(s.id); this.onSelection(); } } },
        el('span', {}, String(i + 1)), el('span', { class: 'k ' + (s.kind in kinds ? s.kind : 'user') }, kinds[s.kind] || s.kind), el('span', {}, (s.ref ? '🔗 ' : '') + (s.name || '')), eye);
      box.append(row);
    });
  }

  refreshStrokeInfo() {
    const box = $('#strokeInfo');
    const ids = [...this.state.sel];
    if (!ids.length) { box.innerHTML = 'لا شيء محدد — اختر جرّة لتعديل قلمها أو طريقتها بشكل مستقل.'; return; }
    const d = this.state.doc;
    const s = strokeById(d, ids[0]);
    if (!s) return;
    box.innerHTML = '';
    const sm = sampleSkeleton(s.n, { step: 0.05 });
    box.append(el('div', {}, `${s.name || 'جرّة'} — ${s.n.length} نقطة، الطول ${(sm.total || 0).toFixed(2)} نقطة${ids.length > 1 ? ` (+${ids.length - 1})` : ''}`));
    const ch = () => { this.view.cache.clear(); this.commit(); };
    const all = ids.map((id) => strokeById(d, id)).filter(Boolean);
    this.select(box, 'طريقة خاصة', { '': '— طريقة الشعار —', ...Object.fromEntries(Object.entries(METHODS).map(([k, v]) => [k, v.label])) }, () => s.method || '', (v) => all.forEach((x) => { if (v) x.method = v; else delete x.method; }), ch);
    this.slider(box, 'زاوية قلم خاصة (°)', () => s.pen?.angle ?? d.style.pen.angle, (v) => all.forEach((x) => { x.pen = { ...(x.pen || {}), angle: v }; }), -90, 180, 0.5, ch);
    this.slider(box, 'حجم خاص', () => s.pen?.size ?? d.style.pen.size, (v) => all.forEach((x) => { x.pen = { ...(x.pen || {}), size: v }; }), 0.1, 3, 0.01, ch);
    this.check(box, 'مسار مغلق', () => s.closed, (v) => all.forEach((x) => { x.closed = v; }), ch);
    const row = el('div', { class: 'row' });
    row.append(el('button', { on: { click: () => { all.forEach((x) => { delete x.pen; delete x.method; }); ch(); } } }, 'إعادة للقلم العام'));
    if (s.ref) row.append(el('button', { on: { click: () => { detach(d, s.id); ch(); } } }, 'فصل النسخة'));
    row.append(el('button', { title: 'عكس اتجاه الجرّة', on: { click: () => { all.forEach((x) => { x.n = x.n.reverse().map((p) => { const o = { ...p }; const hi = p.hi; o.hi = p.ho; o.ho = hi; if (!o.hi) delete o.hi; if (!o.ho) delete o.ho; return o; }); }); ch(); } } }, '⇄ اتجاه'));
    box.append(row);
  }

  // ------------------------------------------------------------- ductus animation
  playDuctus() {
    if (this.anim) { cancelAnimationFrame(this.anim.raf); this.anim = null; this.redraw(); return; }
    const strokes = this.strokes();
    if (!strokes.length) return;
    const lens = strokes.map((s) => sampleSkeleton(s.n, { step: 0.08 }).total || 0.5);
    const speed = 9; // units per second
    let i = 0, t0 = performance.now(), pause = 0;
    this.anim = { index: 0, upto: 0 };
    const tick = (now) => {
      if (!this.anim) return;
      if (pause) { if (now - pause > 260) { pause = 0; t0 = now; } }
      else {
        const u = ((now - t0) / 1000) * speed;
        this.anim.index = i; this.anim.upto = u;
        if (u >= lens[i]) { i++; pause = now; if (i >= strokes.length) { this.anim = null; this.redraw(); return; } }
      }
      this.redraw();
      this.anim.raf = requestAnimationFrame(tick);
    };
    this.anim.raf = requestAnimationFrame(tick);
  }

  exportSVG() {
    const d = this.state.doc;
    const t0 = performance.now();
    const { svg, nodes } = exportSVG(this.strokes(), d.style, { nibPt: d.nibPt, mode: d.style.method === 'outline' && d.style.outline.mode === 'outline' ? 'outline' : 'fill', title: d.text });
    download('logo.svg', svg, 'image/svg+xml');
    this.toast(`SVG: ${nodes} منحنى بيزييه — موحّد ومنعّم (${Math.round(performance.now() - t0)}ms)`);
  }

  // ------------------------------------------------------------- tabs
  showTab(t) {
    document.querySelectorAll('footer .tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('.tabBody').forEach((b) => b.classList.toggle('hidden', b.id !== 'tab-' + t));
    if (t === 'harmony') this.buildHarmony();
    if (t === 'library') this.buildLibrary();
  }

  buildLetters() {
    const box = $('#tab-letters'); box.innerHTML = '';
    const grid = el('div', { class: 'famGrid' });
    const info = el('div', { class: 'famInfo' });
    const sample = { alef: 'ا', beh: 'ب', noon: 'ن', yeh: 'ي', reh: 'ر', waw: 'و', dal: 'د', seen: 'س', sad: 'ص', tah: 'ط', ain: 'ع', jeem: 'ج', feh: 'ف', qaf: 'ق', kaf: 'ك', lam: 'ل', meem: 'م', heh: 'ه', hamza: 'ء', lamalef: 'لا' };
    Object.entries(FAMILY_INFO).forEach(([fam, inf]) => {
      grid.append(el('button', { title: inf.letters, on: { click: () => this.studyLetter(fam, sample[fam], inf, info) } }, sample[fam]));
    });
    box.append(el('p', { class: 'hint' }, 'اختر حرفاً لترى أشكاله الأربعة (منفرد، أول، وسط، آخر) وترتيب جرّاته واتجاهها، ثم شغّل حركة القلم. يمكنك تعديله برسمك وحفظه في «مكتبة اليد».'), grid, info);
  }

  studyLetter(fam, ch, inf, info) {
    const joinable = !['alef', 'reh', 'waw', 'dal', 'hamza', 'lamalef'].includes(fam);
    const text = joinable ? `${ch} ${ch}ـ ـ${ch}ـ ـ${ch}` : `${ch} ـ${ch}`;
    const d = this.state.doc;
    d.text = text; $('#txt').value = text;
    d.autoGen = true; $('#autoGen').checked = true;
    this.regenerate(true);
    this.state.overlay.order = true;
    this.buildGuides();
    this.fitView();
    info.innerHTML = '';
    const forms = joinable ? ['iso', 'init', 'med', 'fin'] : ['iso', 'fin'];
    const formNames = { iso: 'منفرد', init: 'أول', med: 'وسط', fin: 'آخر' };
    const edit = el('div', {});
    forms.forEach((f) => edit.append(el('button', { on: { click: () => this.editGlyph(fam, f) } }, `ارسم ${formNames[f]} بيدك`)));
    info.append(el('div', {}, el('b', {}, `${ch} — ${inf.letters}`), el('p', {}, inf.ductus), el('button', { on: { click: () => this.playDuctus() } }, '▶ حركة القلم')), el('div', {}, el('p', { class: 'hint' }, 'تعديل شكل الحرف ليصبح «يدك»: يُفتح الشكل وحده، عدّل النقاط أو ارسمه من جديد ثم احفظ — سيستخدمه المحرك في كل الكلمات.'), edit));
  }

  editGlyph(fam, form) {
    const d = this.state.doc;
    this._saved = serialize(d);
    const g = glyphGeometry(fam, form, d.dna, { builtin: false });
    d.strokes = g.strokes.map((s) => ({ id: uid(), n: s.n, kind: s.main ? 'main' : (s.mark ? 'mark' : 'sub'), name: s.name, hd: s.hd, order: s.order, main: s.main }));
    d.autoGen = false; $('#autoGen').checked = false;
    d.glyphEdit = { fam, form, adv: g.adv, dots: g.dots, top: g.top, bottom: g.bottom };
    this.state.sel.clear();
    this.view.cache.clear();
    this.fitView();
    const bar = $('#genHint');
    bar.innerHTML = '';
    bar.append(`تحرير «${fam}:${form}» — نقطة الدخول (0,0) والخروج (−${g.adv.toFixed(2)},0). `, el('button', { on: { click: () => this.saveGlyph() } }, '💾 حفظ كيدي'), ' ', el('button', { on: { click: () => this.exitGlyph() } }, 'إلغاء'));
    this.commit();
  }
  saveGlyph() {
    const d = this.state.doc, ge = d.glyphEdit;
    if (!ge) return;
    const strokes = this.strokes().filter((s) => !s.hidden && s.kind !== 'dot');
    const mainIdx = strokes.findIndex((s) => s.kind === 'main' || s.main);
    const out = strokes.map((s, i) => ({ n: s.n.map((p) => ({ ...p })), main: i === (mainIdx < 0 ? 0 : mainIdx) ? 1 : 0, hd: s.hd, name: s.name, order: i }));
    const m = out.find((s) => s.main);
    if (m) { // enforce baseline joins so chaining still works
      if (ge.form === 'med' || ge.form === 'fin') Object.assign(m.n[0], { x: 0, y: 0 });
      if (ge.form === 'init' || ge.form === 'med') Object.assign(m.n[m.n.length - 1], { x: -ge.adv, y: 0 });
    }
    const v = getVariants();
    v[`${ge.fam}:${ge.form}`] = { adv: ge.adv, alef: d.dna.alef, strokes: out, dots: ge.dots, top: ge.top, bottom: ge.bottom, date: new Date().toISOString() };
    setVariants(v);
    localStorage.setItem(LS_VAR, JSON.stringify(v));
    this.toast('حُفظ في مكتبة يدك — سيُستخدم في كل الكلمات');
    this.exitGlyph();
  }
  exitGlyph() {
    if (this._saved) { this.state.doc = deserialize(this._saved); this._saved = null; }
    delete this.state.doc.glyphEdit;
    this.state.doc.autoGen = true;
    $('#genHint').textContent = '';
    this.refreshPanels();
    this.regenerate(true);
    this.fitView();
  }

  buildHarmony() {
    const box = $('#tab-harmony'); box.innerHTML = '';
    const d = this.state.doc;
    const r = analyzeHarmony(this.strokes(), d.dna, d.style);
    box.append(el('p', {}, el('b', {}, `درجة الانسجام: ${r.score}/100`), ' — كل القياسات بالنقاط (عرض السن)، والمرجع هو أول قائم يُرسم.'));
    const list = el('div', { class: 'harm' });
    r.items.forEach((it) => {
      const row = el('div', { class: 'it' }, el('span', { class: it.ok ? 'ok' : 'bad' }, it.ok ? '✔' : '✱'), el('b', {}, it.label), el('span', {}, it.value));
      if (it.fix && it.fix.type === 'slant') row.append(el('button', { title: 'إمالة كل قائم ليوازي متوسط الميل', on: { click: () => this.fixSlant(r, it.fix.value) } }, 'توحيد'));
      list.append(row);
    });
    box.append(list);
    box.append(el('p', { class: 'hint' }, `القوائم المكتشفة: ${r.stems.map((s) => `${s.h.toFixed(1)}/${s.slant.toFixed(1)}°`).join('، ') || '—'}`));
  }

  fixSlant(r, mean) {
    const d = this.state.doc;
    const tm = Math.tan(mean * DEG);
    r.stems.forEach((st) => {
      const s = strokeById(d, st.id);
      if (!s || s.ref) return;
      const k = tm - Math.tan(st.slant * DEG);
      if (Math.abs(k) < 1e-4) return;
      const f = (p) => { if (p.y > st.bot.y + 0.05 && p.y < st.top.y + 0.8) p.x += (p.y - st.bot.y) * k; };
      s.n.forEach((p) => { f(p); if (p.hi) f(p.hi); if (p.ho) f(p.ho); });
      if (s.generated) d.modified = true;
    });
    this.commit();
    this.buildHarmony();
    this.toast('وُحّد ميل القوائم على المتوسط');
  }

  buildLearn() {
    const box = $('#tab-learn'); box.innerHTML = '';
    const g = el('div', { class: 'learnGrid' });
    // 1. law from first letter
    const c1 = el('div', {}, el('b', {}, '١) القانون من الحرف الأول'),
      el('p', { class: 'hint' }, 'المصمم يرسم الحرف الأول ثم يبني عليه كل الحروف: ارتفاع الألف بالنقاط والميل ثم أدلة مائلة متوازية. ارسم القائم الأول وسيضبط المحرك كل المقاييس.'),
      el('button', { on: { click: () => this.setTool('calib') } }, '↧ ارسم الألف الأول'));
    // 2. video
    const vid = el('video', { controls: true, muted: true, playsinline: true });
    const file = el('input', { type: 'file', accept: 'video/*' });
    const t0 = el('input', { type: 'number', value: 0, step: 0.1, style: 'width:60px' });
    const t1 = el('input', { type: 'number', value: 5, step: 0.1, style: 'width:60px' });
    const tol = el('input', { type: 'number', value: 80, style: 'width:50px' });
    const ink = el('input', { type: 'color', value: '#ffffff' });
    const auto = el('input', { type: 'checkbox', checked: true });
    const crop = el('input', { type: 'text', value: '0,0,1,1', style: 'width:90px', title: 'x,y,w,h كنسب من الإطار' });
    const out = el('div', { class: 'hint' });
    file.onchange = () => { const f = file.files[0]; if (f) { vid.src = URL.createObjectURL(f); vid.onloadedmetadata = () => { t1.value = vid.duration.toFixed(1); }; } };
    const run = el('button', { on: { click: async () => {
      if (!vid.src) return this.toast('اختر فيديو أولاً');
      const [cx, cy, cw, ch] = crop.value.split(',').map(Number);
      const hex = ink.value; const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
      out.textContent = 'جاري التحليل…';
      try {
        const res = await learnFromVideo(vid, { t0: +t0.value, t1: +t1.value, fps: 10, tol: +tol.value, crop: { x: cx, y: cy, w: cw, h: ch }, ink: auto.checked ? null : rgb }, (p) => { out.textContent = `جاري التحليل… ${Math.round(p * 100)}%`; });
        this._learned = res;
        const n = res.nib;
        out.innerHTML = `جرّات: ${res.strokes.length} · لون الحبر: rgb(${res.ink.map(Math.round).join(',')})<br>` + (n ? `<b>السن المستنتج:</b> الزاوية ${n.angle}° · الاستدارة ${Math.round(n.roundness * 100)}% · العرض ${n.widthPx}px (خطأ ${n.errPx}px من ${n.n} عينة)` : 'لم تكفِ العينات لاستنتاج السن');
      } catch (e) { out.textContent = 'تعذر التحليل: ' + e.message; }
    } } }, '▶ تعلّم من الفيديو');
    const apply = el('button', { on: { click: () => { const n = this._learned?.nib; if (!n) return; const p = this.state.doc.style.pen; p.angle = n.angle; p.roundness = Math.max(0.02, n.roundness); this.buildPen(); this.styleChanged(); this.toast('طُبّقت إعدادات السن المستنتجة'); } } }, 'تطبيق السن');
    const imp = el('button', { on: { click: () => { if (!this._learned) return; const ss = trajectoriesToStrokes(this._learned); ss.forEach((s) => this.state.doc.strokes.push({ id: uid(), order: 9000, ...s })); this.commit(); this.fitView(); this.toast(`أضيفت ${ss.length} جرّة متعلّمة — بالترتيب والاتجاه كما في الفيديو`); } } }, 'استيراد الجرّات');
    const c2 = el('div', {}, el('b', {}, '٢) التعلّم من فيديو الرسم'),
      el('p', { class: 'hint' }, 'يستخرج مسار القلم واتجاهه وترتيب الجرّات وزاوية السن واستدارته من تسجيل الشاشة (طرح الإطارات + قانون السن).'),
      file, vid,
      el('div', { class: 'row' }, 'من', t0, 'إلى', t1, 'تسامح', tol),
      el('div', { class: 'row' }, el('label', {}, auto, ' لون الحبر تلقائي'), ink, 'قص', crop),
      el('div', { class: 'row' }, run, apply, imp), out);
    // 3. hand
    const c3 = el('div', {}, el('b', {}, '٣) تعلّم يدك'),
      el('p', { class: 'hint' }, 'في «دراسة الحروف» اختر حرفاً ثم «ارسم بيدك» لأي شكل. عدّل النقاط أو ارسم بالقلم/التابلت (يُسجّل الضغط) ثم احفظ. يستخدم المحرك يدك في كل كلمة، مع تحجيمها تلقائياً حسب ارتفاع الألف.'),
      el('p', { class: 'hint' }, 'الرسم الحر يحوّل حركة يدك إلى منحنيات بيزييه نظيفة (مثل Simplify) مع حفظ الضغط في كل نقطة لاستخدامه في فرشاة الضغط.'));
    g.append(c1, c2, c3);
    box.append(g);
  }

  buildLibrary() {
    const box = $('#tab-library'); box.innerHTML = '';
    const v = getVariants();
    const lib = el('div', { class: 'lib' });
    const keys = Object.keys(v);
    if (!keys.length) lib.append(el('p', { class: 'hint' }, 'لا توجد أشكال محفوظة بعد. احفظ أشكالك من «دراسة الحروف».'));
    keys.forEach((k) => lib.append(el('div', { class: 'card' }, k, ' ', el('button', { on: { click: () => { delete v[k]; setVariants(v); localStorage.setItem(LS_VAR, JSON.stringify(v)); this.buildLibrary(); this.regenerate(true); } } }, 'حذف'))));
    const exp = el('button', { on: { click: () => download('khatt-hand.json', JSON.stringify(v, null, 1), 'application/json') } }, '⬇ تصدير المكتبة');
    const impf = el('input', { type: 'file', accept: '.json' });
    impf.onchange = async () => { const f = impf.files[0]; if (!f) return; const nv = { ...v, ...JSON.parse(await f.text()) }; setVariants(nv); localStorage.setItem(LS_VAR, JSON.stringify(nv)); this.buildLibrary(); this.regenerate(true); };
    box.append(lib, el('div', { class: 'row' }, exp, el('label', { class: 'btn' }, '⬆ استيراد', impf)));
  }

  buildHelp() {
    $('#tab-help').innerHTML = `<div class="help-cols">
<h4>سير العمل (كما في الفيديوهات)</h4>
<p>١) اكتب النص ← ٢) اختر فرشاة فيديو أو طريقة ← ٣) اضبط القانون (ارتفاع الألف بالنقاط، الميل) أو ارسم الألف الأول ← ٤) فعّل الأدلة (السطر، سلّم النقاط، أدلة الميل) ← ٥) عدّل النقاط وزوايا السن ← ٦) انسخ القطع المتكررة (Alt+سحب أو نسخة مرتبطة) ← ٧) صدّر SVG موحّداً منعّماً.</p>
<h4>القانون</h4>
<p>كل المقاييس بوحدة «النقطة» = عرض السن. الحرف الأول يحدد ارتفاع الألف والميل؛ الأسنان والأحواض والنزول والرؤوس تتناسب معه. قلم واحد (زاوية + استدارة + حجم) لكل الحروف، فيتولّد السمك والرفع تلقائياً من اتجاه الحركة: w(φ) = d·√(sin²(φ−θ)+r²cos²(φ−θ)).</p>
<h4>الجرّة الواحدة</h4>
<p>الحروف المتصلة تُرسم بجرّة واحدة متصلة (مثل السين في «شاي»: سن ← انحناءة ← سن ← كشيدة ← ألف صاعدة). النقاط والقوائم المستقلة جرّات إضافية بعدها.</p>
<h4>النسخ</h4>
<p>القطع المتكررة لا تُرسم مرتين: النقاط تُنسخ من نقطة واحدة، والخطوط المائلة تُكرر بإزاحة ثابتة، والسطر الثاني يُنسخ من الأول. «النسخة المرتبطة» تتبع الأصل.</p>
<h4>الاختصارات</h4>
<p><kbd>V</kbd> تحديد · <kbd>A</kbd> نقاط · <kbd>R</kbd> زاوية السن · <kbd>P</kbd> رسم حر · <kbd>B</kbd> قلم · <kbd>D</kbd> نقطة · <kbd>F</kbd> ملء الشاشة · <kbd>Alt</kbd>+سحب نسخ · <kbd>Shift</kbd> 45° · الأسهم تحريك دقيق (Shift ×10) · <kbd>Ctrl+Z</kbd> تراجع · <kbd>Ctrl+D</kbd> نسخ · <kbd>Del</kbd> حذف · مسافة+سحب أو الزر الأوسط = تحريك اللوحة · العجلة = تكبير.</p>
<h4>النقاط</h4>
<p>دبل كليك على نقطة = زاوية حادة/ناعمة، دبل كليك على المسار = إضافة نقطة، Alt مع المقبض = كسر التماثل. أداة زاوية السن: اسحب من النقطة لتحديد زاوية السن هناك (Shift = بخطوات 15°، Shift+نقر = حذف).</p>
<h4>التصدير</h4>
<p>SVG: توسيع + توحيد (Pathfinder Unite) + تنظيف النقاط (Simplify) — 1 نقطة = حجم السن بالـpt. «هياكل» يصدّر المسارات كخطوط لتطبيق فرشاة Illustrator عليها بنفس الإعدادات.</p>
</div>`;
  }
}

window.khatt = new App();
