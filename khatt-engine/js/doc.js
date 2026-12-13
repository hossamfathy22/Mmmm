// ============================================================================
// doc.js — نموذج المستند: الجرّات، النسخ المرتبطة (Components)، التراجع، الحفظ
// ============================================================================
import { composeLogo, uid } from './composer.js';
import { makeDNA, DNA_PRESETS } from './dna.js';
import { makeStyle } from './methods.js';
import { transformNodes, M } from './geom.js';

export function newDoc(over = {}) {
  return {
    version: 1,
    text: 'هلا بشر',
    dnaPreset: 'logoModern',
    dna: makeDNA(DNA_PRESETS.logoModern),
    layout: { align: 'center', arc: 0, vertical: false, mirror: false, chain: true, harakat: true },
    style: makeStyle({ pen: { angle: 68, roundness: 0.12 } }),
    nibPt: 15,
    preset: 'hala',
    strokes: [],
    guides: { metrics: true, ladder: true, slant: false, slantSpacing: 3, stems: false, grid: false, gridSize: 1, snap: true },
    autoGen: true,
    modified: false,
    ...over,
  };
}

/** (Re)generate strokes from the text, keeping the user's own strokes */
export function generate(doc) {
  const logo = composeLogo(doc.text, doc.dna, doc.layout);
  const keep = doc.strokes.filter((s) => !s.generated);
  const gen = logo.strokes.map((s) => ({ ...s, generated: true }));
  doc.strokes = gen.concat(keep);
  doc.glyphs = logo.glyphs;
  doc.lines = logo.lines;
  doc.lineH = logo.lineH;
  doc.modified = false;
  return doc;
}

export function strokeById(doc, id) { return doc.strokes.find((s) => s.id === id); }

/** Nodes of a stroke with linked components resolved */
export function resolveNodes(doc, s, depth = 0) {
  if (!s.ref || depth > 8) return s.n;
  const src = strokeById(doc, s.ref.src);
  if (!src) return s.n;
  return transformNodes(resolveNodes(doc, src, depth + 1), s.ref.m);
}
export function resolvedStrokes(doc) {
  return doc.strokes.map((s) => (s.ref ? { ...s, n: resolveNodes(doc, s) } : s));
}

export function duplicateStrokes(doc, ids, { dx = 0.6, dy = -0.6, linked = false, m = null } = {}) {
  const out = [];
  ids.forEach((id) => {
    const s = strokeById(doc, id);
    if (!s) return;
    const mat = m || M.translate(dx, dy);
    if (linked) {
      const base = s.ref ? s.ref.src : s.id;
      const m0 = s.ref ? M.mul(mat, s.ref.m) : mat;
      const c = { ...JSON.parse(JSON.stringify(s)), id: uid(), generated: false, kind: s.kind === 'main' ? 'sub' : s.kind, ref: { src: base, m: m0 }, name: (s.name || '') + ' (نسخة مرتبطة)' };
      c.n = resolveNodes(doc, c);
      out.push(c);
    } else {
      const c = { ...JSON.parse(JSON.stringify(s)), id: uid(), generated: false, name: (s.name || '') + ' (نسخة)' };
      c.n = transformNodes(resolveNodes(doc, s), mat);
      if (c.holes) c.holes = c.holes.map((h) => transformNodes(h, mat));
      delete c.ref;
      out.push(c);
    }
  });
  doc.strokes.push(...out);
  return out.map((s) => s.id);
}

/** Apply an affine matrix to strokes (moves/mirrors). Linked copies get their matrix updated. */
export function transformStrokes(doc, ids, m) {
  ids.forEach((id) => {
    const s = strokeById(doc, id);
    if (!s) return;
    if (s.ref) { s.ref.m = M.mul(m, s.ref.m); s.n = resolveNodes(doc, s); }
    else s.n = transformNodes(s.n, m);
    if (s.holes) s.holes = s.holes.map((h) => transformNodes(h, m));
    if (s.generated) doc.modified = true;
  });
}

export function detach(doc, id) {
  const s = strokeById(doc, id);
  if (s?.ref) { s.n = resolveNodes(doc, s); delete s.ref; }
}

// ------------------------------------------------------------------ undo
export class History {
  constructor(limit = 120) { this.stack = []; this.redoStack = []; this.limit = limit; }
  snap(doc) {
    const j = JSON.stringify(doc);
    if (this.stack[this.stack.length - 1] === j) return;
    this.stack.push(j);
    if (this.stack.length > this.limit) this.stack.shift();
    this.redoStack = [];
  }
  undo(doc) {
    if (this.stack.length < 2) return null;
    this.redoStack.push(this.stack.pop());
    return JSON.parse(this.stack[this.stack.length - 1]);
  }
  redo() {
    if (!this.redoStack.length) return null;
    const j = this.redoStack.pop();
    this.stack.push(j);
    return JSON.parse(j);
  }
}

export function serialize(doc) { return JSON.stringify({ app: 'khatt-engine', ...doc }, null, 1); }
export function deserialize(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  const base = newDoc();
  return { ...base, ...d, dna: makeDNA(d.dna || {}), style: makeStyle(d.style || {}), guides: { ...base.guides, ...(d.guides || {}) }, layout: { ...base.layout, ...(d.layout || {}) } };
}
