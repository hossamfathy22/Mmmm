"""Matching points: which point of the logo's letter is which point of the same letter in the table (stage 2).

For each letter of the logo (the letter map gives its ink, its name and its form), the same letter in the same form is
taken from the Naskh table (core/table.py) and set over it: leaned like the logo, on its baseline, then moved and
scaled until its centre-lines lie best in the logo letter's ink and reach the most of it. Each anchor of the table's
strokes is then brought onto the logo letter's own centre-line (its nearest point there, when one is near). These are
proposals: the designer corrects the ones that are wrong (static/match.html), and the corrected ones are kept as theirs.

What stage 3 learns from: for each anchor of each stroke, where it is in the table (table units) and where it is in
the logo (logo pixels), and so what the logo did to each part of the letter, by its role."""
import numpy as np
from shapely.geometry import Point, LineString
from shapely.ops import unary_union
from scipy.optimize import minimize
from . import table as TB
from . import translate as TR


def _dense(P, step=0.01):
    P = np.asarray(P, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    if d[-1] < 1e-9:
        return P[:1]
    t = np.arange(0, d[-1]+1e-9, step)
    return np.c_[np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1])]


def transform(pts, prm, baseline, lean):
    """table units (y up, x = 0 at the letter's right edge) -> logo pixels (y down): leaned like the logo, then
    prm = (tx, sx, sy, dy): the right edge at tx, widths sx and heights sy pixels per table unit, raised by dy pixels"""
    tx, sx, sy, dy = prm
    P = np.asarray(pts, float).reshape(-1, 2)
    x = P[:, 0]+P[:, 1]*np.tan(np.radians(lean))
    return np.c_[tx+sx*x, baseline-dy-sy*P[:, 1]]


def logo_lines(ink, U, others=()):
    """the logo letter's own centre-lines, as dense points (pixels)"""
    sk = TR.skeleton(ink, U, eps=0.02, others=others)
    pts = [_dense(e['P'], step=0.05*U) for e in sk if len(e['P']) >= 2]
    return np.vstack(pts) if pts else np.zeros((0, 2))


def fit(glyph, ink, U, baseline, lean, scale0, lines=None):
    """the table letter set over the logo letter: (prm, score). Two ways: every point of the table letter's lines near
    the logo letter's centre-line, and every point of the logo letter's centre-line near the table letter's lines (so
    neither a small letter sitting inside the ink nor a big one spread over it wins); a line out of the ink costs more.
    score: 1 when they lie on each other, 0 when they are half a unit apart on average"""
    from scipy.spatial import cKDTree
    from shapely import contains_xy
    T = np.vstack([_dense(s['P']) for s in glyph['strokes']])
    L = logo_lines(ink, U) if lines is None else lines
    if not len(L):
        L = np.array([[(ink.bounds[0]+ink.bounds[2])/2, (ink.bounds[1]+ink.bounds[3])/2]])
    tl = cKDTree(L); inner = ink.buffer(0.04*U)
    def cost(prm):
        Q = transform(T, prm, baseline, lean)
        d1 = tl.query(Q)[0]; d2 = cKDTree(Q).query(L)[0]
        out = 1.0-np.mean(contains_xy(inner, Q[:, 0], Q[:, 1]))
        return (np.mean(np.minimum(d1, U))+np.mean(np.minimum(d2, U)))/(2*U)+0.5*out
    x0, y0, x1, y1 = ink.bounds
    best = None
    for k in (0.8, 1.0, 1.25):                                                    # a few starting sizes; the logo may be wider or narrower than Naskh
        s = scale0*k
        for w in (0.7, 1.0, 1.4):
            Q0 = transform(T, (0, s*w, s, 0), baseline, lean)
            p0 = np.array([x1-Q0[:, 0].max(), s*w, s, 0.0])
            r = minimize(cost, p0, method='Nelder-Mead',
                         options=dict(xatol=0.5, fatol=1e-4, maxiter=600, initial_simplex=[p0, p0+[0.3*U, 0, 0, 0], p0+[0, 0.15*s, 0, 0], p0+[0, 0, 0.15*s, 0], p0+[0, 0, 0, 0.15*U]]))
            if best is None or r.fun < best[1]:
                best = (r.x, r.fun)
    return best[0], max(0.0, 1.0-2*best[1])


def propose(glyph, ink, U, baseline, lean, scale0, others=()):
    """the matching points proposed for one letter: for every anchor of every stroke, the table point and the logo
    point (pixels), and how far the anchor had to move onto the logo letter's centre-line (U)"""
    L = logo_lines(ink, U, others)
    prm, sc = fit(glyph, ink, U, baseline, lean, scale0, L)
    out = []
    for si, s in enumerate(glyph['strokes']):
        P = np.asarray(s['P'], float)
        for ai, idx in enumerate(s['anchors']):
            q = transform(P[idx], prm, baseline, lean)[0]
            if len(L):
                d = np.linalg.norm(L-q, axis=1); j = int(np.argmin(d))
                moved = float(d[j]/U)
                snapped = L[j] if moved < 0.6 else q
            else:
                moved = None; snapped = q
            out.append(dict(stroke=si, anchor=ai, table=[round(float(v), 4) for v in P[idx]], logo=[round(float(v), 2) for v in snapped],
                            placed=[round(float(v), 2) for v in q], moved=None if moved is None else round(moved, 3), by='auto'))
    return dict(points=out, prm=[round(float(v), 3) for v in prm], score=round(float(sc), 3))


def project_letters(p):
    """the logo's letters as the letter map has them (with their ink): [{'name', 'form', 'ink'}], the unit, the
    baseline, the lean, the size of the table's alif in the logo"""
    from . import letters as LT
    lm = p.state.get('letters') or {}
    if not lm.get('paths'):
        raise ValueError('ارسم خريطة الحروف أولاً (الخطوة ٥)')
    U = p.state['U']; body, _ = p.logo_body()
    base = p.baseline_for((p.state.get('full') or {}).get('parts') or [])
    dots = {k: int(v) for k, v in (lm.get('dots') or {}).items() if k in p.polys}
    fam = ((p.state.get('full') or {}).get('unified') or {}).get('edge_angles')
    LM, _ = LT.letter_map(dict(body, **{k: p.polys[k] for k in dots}), [dict(points=q) for q in lm['paths']], U, base, fam,
                          names=lm.get('names'), dots=dots)
    real = unary_union(list(body.values()))
    for l in LM:                                       # the letter map's region filled the counters in: the logo's own ink again
        l['ink'] = l['ink'].intersection(real.buffer(0)).buffer(0)
    voc = TR.vocabulary(body, U, base)
    alif = max((base-q.bounds[1]) for q in body.values())                            # the logo's tallest stroke: the table's alif (1) is set to it
    return LM, U, base, voc['lean'], alif


def propose_all(p, only=None):
    LM, U, base, lean, alif = project_letters(p)
    out = []
    for i, l in enumerate(LM):
        if only is not None and i != only:
            continue
        g = TB.glyph(l.get('name') or '', l.get('form') or '')
        if g is None:
            out.append(dict(index=i, name=l.get('name'), form=l.get('form'), error='هذا الحرف بهذا الشكل ليس في الجدول')); continue
        others = [m['ink'] for j, m in enumerate(LM) if j != i]
        r = propose(g, l['ink'], U, base, lean, alif, others)
        out.append(dict(index=i, name=l['name'], form=l['form'], glyph='%s/%s' % (l['name'], l['form']), **r))
    return out
