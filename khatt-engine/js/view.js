// ============================================================================
// view.js — لوحة الرسم: التحويل، الأدلة، رسم الجرّات، الهيكل والنقاط، حركة القلم
// ============================================================================
import { renderStroke } from './methods.js';
import { toBeziers, sampleSkeleton, DEG, bboxOf } from './geom.js';
import { metricGuides, dotLadder, slantGuides, stemGuides } from './guides.js';
import { nibPolygon } from './nib.js';

export class View {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.zoom = 30; this.panX = 600; this.panY = 300;
    this.cache = new Map();
    this.dpr = window.devicePixelRatio || 1;
    this.resize();
  }
  resize() {
    const r = this.c.getBoundingClientRect();
    this.W = r.width; this.H = r.height;
    this.c.width = Math.round(r.width * this.dpr);
    this.c.height = Math.round(r.height * this.dpr);
  }
  S(p) { return { x: p.x * this.zoom + this.panX, y: -p.y * this.zoom + this.panY }; }
  Wd(x, y) { return { x: (x - this.panX) / this.zoom, y: -(y - this.panY) / this.zoom }; }
  fit(bbox, pad = 60) {
    if (!bbox || !isFinite(bbox.w)) return;
    const z = Math.min((this.W - pad * 2) / Math.max(bbox.w, 1), (this.H - pad * 2) / Math.max(bbox.h, 1));
    this.zoom = Math.max(2, Math.min(400, z));
    this.panX = this.W / 2 - (bbox.x0 + bbox.w / 2) * this.zoom;
    this.panY = this.H / 2 + (bbox.y0 + bbox.h / 2) * this.zoom;
  }
  zoomAt(sx, sy, f) {
    const w = this.Wd(sx, sy);
    this.zoom = Math.max(2, Math.min(600, this.zoom * f));
    this.panX = sx - w.x * this.zoom;
    this.panY = sy + w.y * this.zoom;
  }

  /** polygons of a stroke, cached by geometry+style */
  polysOf(s, style, i) {
    const key = JSON.stringify([s.n, s.kind, s.pen, s.method, s.closed, s.dotShape, s.dotSize, s.holes]) + this.styleHash;
    const hit = this.cache.get(s.id);
    if (hit && hit.key === key) return hit.polys;
    const polys = renderStroke(s, style, i);
    this.cache.set(s.id, { key, polys });
    return polys;
  }

  path(polys) {
    const p = new Path2D();
    for (const poly of polys) {
      if (poly.length < 2) continue;
      const a = this.S(poly[0]);
      p.moveTo(a.x, a.y);
      for (let k = 1; k < poly.length; k++) { const q = this.S(poly[k]); p.lineTo(q.x, q.y); }
      p.closePath();
    }
    return p;
  }

  draw(state) {
    const { g } = this;
    const { doc, strokes, sel, hover, anim, overlay } = state;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = state.bg || '#fbfaf6';
    g.fillRect(0, 0, this.W, this.H);
    const style = doc.style;
    style.dnaTerminal = doc.dna.terminal;
    this.styleHash = JSON.stringify(style);
    // reference image (the uploaded logo) under everything, aligned to the traced strokes
    const ref = doc.refImg;
    if (ref && ref.show !== false && this.refEl && this.refEl.complete && this.refEl.naturalWidth) {
      const tl = this.S({ x: -(ref.rightPx + 0.5) / ref.unitPx, y: (ref.baselinePx + 0.5) / ref.unitPx }); // pixel centres
      const k = ref.scale / ref.unitPx * this.zoom;
      g.save(); g.globalAlpha = ref.opacity ?? 0.35; g.imageSmoothingQuality = 'high';
      g.drawImage(this.refEl, tl.x, tl.y, ref.w * k, ref.h * k);
      g.restore();
    }
    this.drawGuides(doc, strokes);
    // ink
    const inkColor = state.ink || (ref && ref.show !== false && ref.compare ? 'rgba(194,65,12,0.6)' : '#141310');
    strokes.forEach((s, i) => {
      if (s.hidden) return;
      let polys;
      if (anim) {
        if (i > anim.index) return;
        polys = i < anim.index ? this.polysOf(s, style, i) : renderStroke(s, style, i, { upto: anim.upto });
      } else polys = this.polysOf(s, style, i);
      const p = this.path(polys);
      g.fillStyle = sel.has(s.id) ? '#1e3a8a' : (hover === s.id ? '#3b3a35' : inkColor);
      if (style.method === 'outline' && style.outline.mode === 'outline') { g.strokeStyle = g.fillStyle; g.lineWidth = 1.2; g.stroke(p); }
      else g.fill(p, 'nonzero');
    });
    // animation nib
    if (anim && strokes[anim.index]) {
      const s = strokes[anim.index];
      const sm = sampleSkeleton(s.n, { step: 0.05 });
      const q = sm.find((x) => x.s >= anim.upto) || sm[sm.length - 1];
      if (q) this.drawNibAt(q, style, '#c2410c');
      this.label(this.S(s.n[0]), String(anim.index + 1), '#c2410c');
    }
    // skeletons of selection / overlay
    const showAll = overlay?.skeleton;
    strokes.forEach((s, i) => {
      if (s.hidden) return;
      const on = sel.has(s.id);
      if (!on && !showAll) return;
      this.drawSkeleton(s, on ? (state.tool === 'node' || state.tool === 'nib' ? 'full' : 'light') : 'faint', i, state);
    });
    if (overlay?.order) strokes.forEach((s, i) => { if (!s.hidden && s.n.length) { this.drawArrow(s); this.label(this.S(s.n[0]), String(i + 1), '#b91c1c'); } });
    if (state.live) this.drawLive(state.live);
    if (state.band) { g.strokeStyle = '#2563eb'; g.setLineDash([4, 3]); g.strokeRect(state.band.x, state.band.y, state.band.w, state.band.h); g.setLineDash([]); }
    if (state.cursorNib && state.cursor) this.drawNibAt(state.cursor, style, '#0b6e4f55', true);
  }

  drawGuides(doc, strokes) {
    const { g } = this;
    const gd = doc.guides;
    const W = this.W;
    if (gd.grid) {
      const sz = gd.gridSize * this.zoom;
      if (sz > 6) {
        g.strokeStyle = '#eee8dc'; g.lineWidth = 1;
        const o = this.S({ x: 0, y: 0 });
        g.beginPath();
        for (let x = o.x % sz; x < W; x += sz) { g.moveTo(x, 0); g.lineTo(x, this.H); }
        for (let y = o.y % sz; y < this.H; y += sz) { g.moveTo(0, y); g.lineTo(W, y); }
        g.stroke();
      }
    }
    if (gd.metrics) {
      metricGuides(doc.dna, doc.lineH || 0, doc.lines || 1).forEach((m) => {
        const y = this.S({ x: 0, y: m.y }).y;
        g.strokeStyle = m.kind === 'base' ? '#0b6e4f' : m.kind === 'major' ? '#c2410c88' : '#9ca3af66';
        g.lineWidth = m.kind === 'base' ? 1.2 : 1;
        g.setLineDash(m.kind === 'minor' ? [5, 5] : []);
        g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
        g.setLineDash([]);
        g.fillStyle = '#7b756a'; g.font = '11px sans-serif'; g.textAlign = 'right';
        g.fillText(m.label, W - 6, y - 3);
      });
    }
    let bb = null;
    if (strokes.length) bb = bboxOf(strokes.flatMap((s) => s.n));
    if (gd.ladder && bb) {
      const x = bb.x1 + 1.8;
      const dots = dotLadder(doc.dna, x, 0);
      g.fillStyle = '#c2410c99';
      const pen = doc.style.pen;
      dots.forEach((d) => {
        const poly = nibPolygon('rect', d.x, d.y, 0.34, 0.34, 45 * DEG);
        g.fill(this.path([poly]));
      });
      g.fillStyle = '#c2410c'; g.font = '11px sans-serif'; g.textAlign = 'center';
      const t = this.S({ x, y: doc.dna.alef + 0.6 });
      g.fillText(`${doc.dna.alef} نقاط`, t.x, t.y);
      void pen;
    }
    if (gd.slant && bb) {
      g.strokeStyle = '#2563eb44'; g.lineWidth = 1;
      slantGuides(bb.x0 - 2, bb.x1 + 2, -doc.dna.bowl, doc.dna.alef + 1, doc.dna.slant || 0, gd.slantSpacing).forEach((l) => {
        const a = this.S(l.a), b = this.S(l.b);
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      });
    }
    if (gd.stems) {
      g.strokeStyle = '#7c3aed66'; g.setLineDash([2, 4]);
      stemGuides(strokes).forEach((x) => { const sx = this.S({ x, y: 0 }).x; g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, this.H); g.stroke(); });
      g.setLineDash([]);
    }
  }

  drawSkeleton(s, mode, i, state) {
    const { g } = this;
    const segs = toBeziers(s.n, !!s.closed);
    g.strokeStyle = mode === 'faint' ? '#ef444466' : '#ef4444';
    g.lineWidth = 1;
    g.beginPath();
    if (segs.length) {
      const a = this.S(segs[0].p0); g.moveTo(a.x, a.y);
      segs.forEach((sg) => { const b = this.S(sg.p1), c = this.S(sg.p2), d = this.S(sg.p3); g.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y); });
    }
    g.stroke();
    if (mode === 'faint') return;
    if (mode === 'full') {
      // handles
      segs.forEach((sg) => {
        [[sg.p0, sg.p1], [sg.p3, sg.p2]].forEach(([n, h]) => {
          const A = this.S(n), B = this.S(h);
          g.strokeStyle = '#60a5fa'; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(B.x, B.y, 3, 0, 7); g.fill(); g.stroke();
        });
      });
    }
    s.n.forEach((p, k) => {
      const q = this.S(p);
      const isSel = state.selNode && state.selNode.id === s.id && state.selNode.k === k;
      g.fillStyle = k === 0 ? '#16a34a' : isSel ? '#2563eb' : '#fff';
      g.strokeStyle = p.c ? '#ea580c' : '#ef4444';
      g.lineWidth = 1.5;
      g.beginPath();
      if (p.c) g.rect(q.x - 3.5, q.y - 3.5, 7, 7); else g.arc(q.x, q.y, 3.8, 0, 7);
      g.fill(); g.stroke();
      if (p.a != null || state.tool === 'nib') {
        const ang = (p.a ?? state.doc.style.pen.angle) * DEG;
        const L = 18;
        g.strokeStyle = p.a != null ? '#db2777' : '#db277755';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(q.x - Math.cos(ang) * L, q.y + Math.sin(ang) * L); g.lineTo(q.x + Math.cos(ang) * L, q.y - Math.sin(ang) * L); g.stroke();
      }
    });
    if (mode === 'full' || mode === 'light') this.drawArrow(s);
  }

  drawArrow(s) {
    const { g } = this;
    const sm = sampleSkeleton(s.n, { step: 0.1 });
    if (sm.length < 3) return;
    const q = sm[Math.min(sm.length - 1, Math.floor(sm.length * 0.5))];
    const p = this.S(q);
    const a = Math.atan2(-q.ty, q.tx);
    g.fillStyle = '#b91c1c';
    g.beginPath();
    g.moveTo(p.x + Math.cos(a) * 8, p.y + Math.sin(a) * 8);
    g.lineTo(p.x + Math.cos(a + 2.5) * 6, p.y + Math.sin(a + 2.5) * 6);
    g.lineTo(p.x + Math.cos(a - 2.5) * 6, p.y + Math.sin(a - 2.5) * 6);
    g.fill();
  }

  drawNibAt(q, style, color, outline = false) {
    const pen = style.pen;
    const poly = nibPolygon(pen.shape === 'round' ? 'round' : pen.shape === 'flat' ? 'rect' : pen.shape || 'ellipse', q.x, q.y, (pen.size ?? 1) / 2, (pen.size ?? 1) / 2 * Math.max(0.04, pen.roundness ?? 0.1), (q.a ?? pen.angle ?? 70) * DEG);
    const p = this.path([poly]);
    if (outline) { this.g.strokeStyle = color; this.g.lineWidth = 1.5; this.g.stroke(p); }
    else { this.g.fillStyle = color; this.g.fill(p); }
  }

  drawLive(pts) {
    const { g } = this;
    if (pts.length < 2) return;
    g.strokeStyle = '#0b6e4f'; g.lineWidth = 2;
    g.beginPath();
    pts.forEach((p, k) => { const q = this.S(p); if (k) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
    g.stroke();
  }

  label(p, txt, color) {
    const { g } = this;
    g.fillStyle = color; g.font = 'bold 12px sans-serif'; g.textAlign = 'center';
    g.beginPath(); g.arc(p.x + 12, p.y - 12, 9, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.fillText(txt, p.x + 12, p.y - 8);
  }
}
