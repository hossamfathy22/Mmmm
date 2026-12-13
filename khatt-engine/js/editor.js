// ============================================================================
// editor.js — أدوات التحرير: تحديد/تحريك/نسخ بـAlt، النقاط والمقابض، زاوية السن لكل نقطة،
// الرسم الحر بالضغط، أداة القلم، ختم النقطة، معايرة «الحرف الأول»
// ============================================================================
import { sampleSkeleton, materializeHandles, toBeziers, dist, sub, add, M, rdp, DEG } from './geom.js';
import { fitOpen, segmentsToNodes } from './fit.js';
import { dotStrokes, uid } from './composer.js';
import { strokeById, duplicateStrokes, transformStrokes, resolveNodes } from './doc.js';
import { metricGuides } from './guides.js';

export class Editor {
  constructor(app) {
    this.app = app;
    this.drag = null;
    this.live = null;
    this.penStroke = null;
    this.space = false;
    const c = app.view.c;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e));
    c.addEventListener('dblclick', (e) => this.dbl(e));
    c.addEventListener('wheel', (e) => { e.preventDefault(); const r = c.getBoundingClientRect(); if (e.ctrlKey || !e.shiftKey) app.view.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015)); else { app.view.panX -= e.deltaY; } app.redraw(); }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') this.space = false; });
  }
  get st() { return this.app.state; }
  get doc() { return this.app.state.doc; }
  pt(e) { const r = this.app.view.c.getBoundingClientRect(); return { sx: e.clientX - r.left, sy: e.clientY - r.top }; }
  world(e) { const { sx, sy } = this.pt(e); return this.app.view.Wd(sx, sy); }
  tol() { return 8 / this.app.view.zoom; }

  // ----------------------------------------------------------- hit tests
  hitStroke(w) {
    const strokes = this.app.strokes();
    const tol = Math.max(0.35, this.tol());
    for (let i = strokes.length - 1; i >= 0; i--) {
      const s = strokes[i];
      if (s.hidden || s.locked) continue;
      if (s.kind === 'shape' && insideRing(sampleSkeleton(s.n, { step: 0.15, closed: true }), w)) return s;
      const sm = sampleSkeleton(s.n, { step: 0.08, closed: s.closed });
      if (sm.some((q) => Math.hypot(q.x - w.x, q.y - w.y) < tol + (this.doc.style.pen.size ?? 1) * 0.45)) return s;
    }
    return null;
  }
  hitNode(w, onlySel = true) {
    const tol = this.tol();
    let best = null;
    for (const s of this.app.strokes()) {
      if (s.hidden || (onlySel && !this.st.sel.has(s.id))) continue;
      s.n.forEach((p, k) => {
        const d = Math.hypot(p.x - w.x, p.y - w.y);
        if (d < tol && (!best || d < best.d)) best = { id: s.id, k, d, part: 'node' };
      });
      if (this.st.tool === 'node') {
        toBeziers(s.n, !!s.closed).forEach((sg) => {
          [['ho', sg.i0, sg.p1], ['hi', sg.i1, sg.p2]].forEach(([part, k, h]) => {
            const d = Math.hypot(h.x - w.x, h.y - w.y);
            if (d < tol && (!best || d < best.d - 1e-9)) best = { id: s.id, k, d, part };
          });
        });
      }
    }
    return best;
  }

  // ----------------------------------------------------------- snapping
  snap(p, exclude) {
    if (!this.doc.guides.snap) return p;
    const tol = this.tol();
    let { x, y } = p;
    let bx = tol, by = tol;
    for (const m of metricGuides(this.doc.dna, this.doc.lineH || 0, this.doc.lines || 1)) {
      const d = Math.abs(m.y - y); if (d < by) { by = d; y = m.y; }
    }
    for (const s of this.app.strokes()) {
      s.n.forEach((q, k) => {
        if (exclude && exclude.id === s.id && exclude.k === k) return;
        if (Math.abs(q.x - p.x) < bx) { bx = Math.abs(q.x - p.x); x = q.x; }
        if (Math.abs(q.y - p.y) < by) { by = Math.abs(q.y - p.y); y = q.y; }
      });
    }
    return { x, y };
  }

  // ----------------------------------------------------------- pointer
  down(e) {
    const c = this.app.view.c;
    c.setPointerCapture(e.pointerId);
    const { sx, sy } = this.pt(e);
    const w = this.world(e);
    if (e.button === 1 || e.button === 2 || this.space) { this.drag = { type: 'pan', sx, sy, px: this.app.view.panX, py: this.app.view.panY }; return; }
    const tool = this.st.tool;
    if (tool === 'select') {
      const h = this.hitStroke(w);
      if (h) {
        if (e.shiftKey) { this.st.sel.has(h.id) ? this.st.sel.delete(h.id) : this.st.sel.add(h.id); }
        else if (!this.st.sel.has(h.id)) { this.st.sel.clear(); this.st.sel.add(h.id); }
        let ids = [...this.st.sel];
        if (e.altKey) { ids = duplicateStrokes(this.doc, ids, { dx: 0, dy: 0 }); this.st.sel = new Set(ids); this.app.toast('نسخة (Alt + سحب) — مثل نسخ النقاط في الفيديو'); }
        this.drag = { type: 'move', start: w, last: w, ids, moved: false };
      } else {
        if (!e.shiftKey) this.st.sel.clear();
        this.drag = { type: 'band', sx, sy };
      }
      this.app.onSelection();
    } else if (tool === 'node' || tool === 'nib') {
      let h = this.hitNode(w, true);
      if (!h) {
        const s = this.hitStroke(w);
        if (s) { this.st.sel = new Set([s.id]); this.app.onSelection(); h = this.hitNode(w, true); if (!h) { this.app.redraw(); return; } }
        else { this.st.sel.clear(); this.st.selNode = null; this.app.onSelection(); return; }
      }
      const s = strokeById(this.doc, h.id);
      if (s.ref) { this.app.toast('هذه نسخة مرتبطة — عدّل الأصل أو افصلها'); return; }
      this.st.selNode = { id: h.id, k: h.k };
      if (tool === 'nib') {
        if (e.shiftKey) { delete s.n[h.k].a; this.app.commit(); return; }
        this.drag = { type: 'nib', id: h.id, k: h.k };
      } else {
        if (h.part !== 'node' && !(s.n[h.k].hi || s.n[h.k].ho)) { s.n = materializeHandles(s.n, !!s.closed); }
        this.drag = { type: h.part, id: h.id, k: h.k, alt: e.altKey, start: w };
      }
      this.app.onSelection();
    } else if (tool === 'draw' || tool === 'calib') {
      this.live = [{ ...w, p: e.pressure || 0.5, t: performance.now() }];
      this.drag = { type: 'draw' };
    } else if (tool === 'pen') {
      const p = this.snap(w);
      if (!this.penStroke) {
        const s = { id: uid(), n: [], kind: 'user', name: 'جرّة بالقلم', order: 9000 };
        this.doc.strokes.push(s);
        this.penStroke = s.id;
      }
      const s = strokeById(this.doc, this.penStroke);
      if (s.n.length > 2 && dist(p, s.n[0]) < this.tol()) { s.closed = true; this.finishPen(); return; }
      s.n.push({ x: p.x, y: p.y, ...(e.altKey ? { c: 1 } : {}) });
      this.drag = { type: 'penHandle', id: s.id, k: s.n.length - 1, start: p };
      this.st.sel = new Set([s.id]);
    } else if (tool === 'dot') {
      const p = this.snap(w);
      dotStrokes(1, p, this.doc.dna).forEach((d) => this.doc.strokes.push({ id: uid(), ...d, kind: 'dot', order: 9500 }));
      this.app.commit();
    }
    this.app.redraw();
  }

  move(e) {
    const { sx, sy } = this.pt(e);
    const w = this.world(e);
    this.st.cursor = w;
    const d = this.drag;
    if (!d) { this.st.hover = this.st.tool === 'select' ? this.hitStroke(w)?.id : null; this.app.hud(w); this.app.redraw(); return; }
    if (d.type === 'pan') { this.app.view.panX = d.px + sx - d.sx; this.app.view.panY = d.py + sy - d.sy; }
    else if (d.type === 'move') {
      let dx = w.x - d.last.x, dy = w.y - d.last.y;
      if (e.shiftKey) { const tx = w.x - d.start.x, ty = w.y - d.start.y; if (Math.abs(tx) > Math.abs(ty)) { dy = d.start.y - d.last.y; } else { dx = d.start.x - d.last.x; } }
      transformStrokes(this.doc, d.ids, M.translate(dx, dy));
      this.refreshLinked();
      d.last = { x: d.last.x + dx, y: d.last.y + dy };
      d.moved = true;
    } else if (d.type === 'band') {
      d.ex = sx; d.ey = sy;
      this.st.band = { x: Math.min(d.sx, sx), y: Math.min(d.sy, sy), w: Math.abs(sx - d.sx), h: Math.abs(sy - d.sy) };
    } else if (d.type === 'node') {
      const s = strokeById(this.doc, d.id);
      let p = this.snap(w, { id: d.id, k: d.k });
      if (e.shiftKey && s.n[d.k - 1]) p = constrain45(s.n[d.k - 1], p);
      const nd = s.n[d.k];
      const dx = p.x - nd.x, dy = p.y - nd.y;
      nd.x = p.x; nd.y = p.y;
      if (nd.hi) { nd.hi.x += dx; nd.hi.y += dy; }
      if (nd.ho) { nd.ho.x += dx; nd.ho.y += dy; }
      if (s.generated) this.doc.modified = true;
      this.refreshLinked();
    } else if (d.type === 'hi' || d.type === 'ho') {
      const s = strokeById(this.doc, d.id);
      const nd = s.n[d.k];
      const p = e.shiftKey ? constrain45(nd, w) : w;
      nd[d.type] = { x: p.x, y: p.y };
      const other = d.type === 'hi' ? 'ho' : 'hi';
      if (!nd.c && !e.altKey && !d.alt && nd[other]) { // keep smooth: opposite handle collinear, same length
        const L = dist(nd, nd[other]);
        const v = sub(nd, p); const l = Math.hypot(v.x, v.y) || 1;
        nd[other] = { x: nd.x + v.x / l * L, y: nd.y + v.y / l * L };
      }
      if (s.generated) this.doc.modified = true;
      this.refreshLinked();
    } else if (d.type === 'nib') {
      const s = strokeById(this.doc, d.id);
      const nd = s.n[d.k];
      let a = Math.atan2(w.y - nd.y, w.x - nd.x) / DEG;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      nd.a = ((a % 180) + 180) % 180;
      this.app.hudText(`زاوية السن عند النقطة ${d.k + 1}: ${nd.a.toFixed(1)}°`);
      this.refreshLinked();
    } else if (d.type === 'draw') {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      evs.forEach((ev) => { const q = this.world(ev); this.live.push({ ...q, p: ev.pressure || 0.5, t: performance.now() }); });
      this.st.live = this.live;
    } else if (d.type === 'penHandle') {
      const s = strokeById(this.doc, d.id);
      const nd = s.n[d.k];
      if (dist(w, d.start) > this.tol()) {
        nd.ho = { x: w.x, y: w.y };
        nd.hi = { x: 2 * nd.x - w.x, y: 2 * nd.y - w.y };
        delete nd.c;
      }
    }
    this.app.redraw();
  }

  up(e) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.type === 'band') {
      const b = this.st.band;
      this.st.band = null;
      if (b && b.w > 3) {
        const a = this.app.view.Wd(b.x, b.y + b.h), c = this.app.view.Wd(b.x + b.w, b.y);
        this.app.strokes().forEach((s) => { if (!s.hidden && s.n.every((p) => p.x >= a.x && p.x <= c.x && p.y >= a.y && p.y <= c.y)) this.st.sel.add(s.id); });
      }
      this.app.onSelection();
    } else if (d.type === 'move') { if (d.moved) this.app.commit(); }
    else if (['node', 'hi', 'ho', 'nib'].includes(d.type)) this.app.commit();
    else if (d.type === 'draw') this.finishDraw();
    else if (d.type === 'penHandle') { this.app.redraw(); }
    this.app.redraw();
  }

  dbl(e) {
    if (this.st.tool === 'pen') { this.finishPen(); return; }
    if (this.st.tool === 'node') {
      const h = this.hitNode(this.world(e), true);
      if (h && h.part === 'node') {
        const s = strokeById(this.doc, h.id);
        const nd = s.n[h.k];
        if (nd.c) delete nd.c; else { nd.c = 1; delete nd.hi; delete nd.ho; }
        this.app.commit();
        return;
      }
      // insert node on segment
      const s = this.hitStroke(this.world(e));
      if (s && !s.ref) {
        const w = this.world(e);
        const sm = sampleSkeleton(s.n, { step: 0.05, closed: s.closed });
        let best = null;
        sm.forEach((q) => { const dd = Math.hypot(q.x - w.x, q.y - w.y); if (!best || dd < best.d) best = { d: dd, q }; });
        if (best) {
          const idx = best.q.seg + 1;
          s.n.splice(idx, 0, { x: best.q.x, y: best.q.y });
          s.n.forEach((p) => { delete p.hi; delete p.ho; });
          this.app.commit();
        }
      }
    }
  }

  finishPen() {
    const s = this.penStroke && strokeById(this.doc, this.penStroke);
    this.penStroke = null;
    if (s && s.n.length < 2) this.doc.strokes = this.doc.strokes.filter((x) => x !== s);
    this.app.commit();
  }

  finishDraw() {
    const raw = this.live || [];
    this.live = null; this.st.live = null;
    if (raw.length < 3) return;
    if (this.st.tool === 'calib') { this.app.calibrateFromStroke(raw); return; }
    const simp = rdp(raw, 0.02);
    let nodes;
    if (simp.length >= 3) nodes = segmentsToNodes(fitOpen(simp, 0.07));
    else nodes = simp.map((p) => ({ x: p.x, y: p.y }));
    // pressure per node from the nearest raw sample (tablet / Apple Pencil)
    const hasPressure = raw.some((q) => Math.abs(q.p - 0.5) > 0.02);
    nodes.forEach((nd) => {
      let best = raw[0], bd = Infinity;
      raw.forEach((q) => { const dd = Math.hypot(q.x - nd.x, q.y - nd.y); if (dd < bd) { bd = dd; best = q; } });
      if (hasPressure) nd.p = +best.p.toFixed(3);
    });
    const s = { id: uid(), n: nodes, kind: 'user', name: 'جرّة حرة', order: 9000 };
    this.doc.strokes.push(s);
    this.st.sel = new Set([s.id]);
    this.app.commit();
    this.app.onSelection();
  }

  refreshLinked() {
    this.doc.strokes.forEach((s) => { if (s.ref) s.n = resolveNodes(this.doc, s); });
  }

  // ----------------------------------------------------------- keyboard
  key(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.code === 'Space') { this.space = true; e.preventDefault(); return; }
    if (ctrl && k === 'z') { e.preventDefault(); e.shiftKey ? this.app.redo() : this.app.undo(); return; }
    if (ctrl && k === 'y') { e.preventDefault(); this.app.redo(); return; }
    if (ctrl && k === 'd') { e.preventDefault(); this.app.duplicate(false); return; }
    if (ctrl && k === 'a') { e.preventDefault(); this.st.sel = new Set(this.app.strokes().map((s) => s.id)); this.app.onSelection(); return; }
    if (k === 'delete' || k === 'backspace') {
      if (this.st.tool === 'node' && this.st.selNode) {
        const s = strokeById(this.doc, this.st.selNode.id);
        if (s && s.n.length > 2) { s.n.splice(this.st.selNode.k, 1); this.st.selNode = null; this.app.commit(); return; }
      }
      this.app.deleteSel(); return;
    }
    if (k === 'escape') { if (this.penStroke) this.finishPen(); this.st.sel.clear(); this.st.selNode = null; this.app.onSelection(); return; }
    if (k === 'enter' && this.penStroke) { this.finishPen(); return; }
    const map = { v: 'select', a: 'node', r: 'nib', p: 'draw', b: 'pen', d: 'dot' };
    if (!ctrl && map[k]) { this.app.setTool(map[k]); return; }
    if (k === 'f') { this.app.fitView(); return; }
    if (k.startsWith('arrow') && this.st.sel.size) {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.05;
      const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
      const dy = k === 'arrowup' ? step : k === 'arrowdown' ? -step : 0;
      if (this.st.tool === 'node' && this.st.selNode) {
        const s = strokeById(this.doc, this.st.selNode.id); const nd = s.n[this.st.selNode.k];
        nd.x += dx; nd.y += dy; if (nd.hi) { nd.hi.x += dx; nd.hi.y += dy; } if (nd.ho) { nd.ho.x += dx; nd.ho.y += dy; }
      } else transformStrokes(this.doc, [...this.st.sel], M.translate(dx, dy));
      this.refreshLinked();
      this.app.commit();
    }
  }
}

function constrain45(o, p) {
  const v = sub(p, o);
  const a = Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4)) * (Math.PI / 4);
  const L = Math.hypot(v.x, v.y);
  return add(o, { x: Math.cos(a) * L, y: Math.sin(a) * L });
}

function insideRing(r, p) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
