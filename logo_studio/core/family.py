"""Which reference font is of the logo's family: the logo's word set in each candidate font, its centre-lines laid on
the logo's (scaled in height and width and moved, nothing else), and the mean distance between the two sets of
centre-lines in the logo's unit. The nearest structure is the reference; the thickness is the logo's own anyway."""
import numpy as np
from scipy.spatial import cKDTree
from shapely.ops import unary_union
from shapely import affinity
from .geom import centrelines
from .reference import shape_word

def skeleton_points(geom, U, step=1.0):
    pts = []
    for q in getattr(geom, 'geoms', [geom]):
        if q.geom_type != 'Polygon' or q.is_empty:
            continue
        E, _ = centrelines(q, U, recentred=False, prune=0.08)
        for e in E:
            P = np.asarray(e['P'], float)
            if len(P) >= 2:
                pts.append(P)
    return np.vstack(pts) if pts else np.zeros((0, 2))

def word_body(font_bytes, text, mark_frac=0.15):
    """the reference word, without its dots and marks (parts smaller than mark_frac of the biggest), y up"""
    gl, _ = shape_word(font_bytes, text)
    parts = []
    for g in gl:
        q = g['poly']
        if q.is_empty:
            continue
        parts.extend(list(q.geoms) if q.geom_type == 'MultiPolygon' else [q])
    if not parts:
        return None
    big = max(p.area for p in parts)
    return unary_union([p for p in parts if p.area >= mark_frac*big])

def align(A, B, iters=30):
    """scale (x and y apart) and move point set A onto B (nearest points both ways); returns the moved A and the mean
    distance between them"""
    ta, tb = cKDTree(A), cKDTree(B)
    sx = sy = (np.ptp(B[:, 1])/max(np.ptp(A[:, 1]), 1e-9)); tx = B[:, 0].mean()-sx*A[:, 0].mean(); ty = B[:, 1].mean()-sy*A[:, 1].mean()
    sx = np.ptp(B[:, 0])/max(np.ptp(A[:, 0]), 1e-9); tx = B[:, 0].mean()-sx*A[:, 0].mean()
    for _ in range(iters):
        M = np.c_[A[:, 0]*sx+tx, A[:, 1]*sy+ty]
        _, i = tb.query(M); tm = cKDTree(M); _, k = tm.query(B)
        src = np.vstack([A, A[k]]); dst = np.vstack([B[i], B])
        ax = np.c_[src[:, 0], np.ones(len(src))]; sx, tx = np.linalg.lstsq(ax, dst[:, 0], rcond=None)[0]
        ay = np.c_[src[:, 1], np.ones(len(src))]; sy, ty = np.linalg.lstsq(ay, dst[:, 1], rcond=None)[0]
    M = np.c_[A[:, 0]*sx+tx, A[:, 1]*sy+ty]
    d = (tb.query(M)[0].mean()+cKDTree(M).query(B)[0].mean())/2
    return M, float(d), (sx, sy, tx, ty)

def rank(logo_body, text, fonts, U):
    """fonts: {name: bytes}; returns [{'font', 'distance' (U), 'aspect' (width stretch the logo needs)}] nearest first"""
    B = skeleton_points(logo_body, U)
    out = []
    for name, fb in fonts.items():
        try:
            g = word_body(fb, text)
        except Exception as e:
            out.append(dict(font=name, error=str(e))); continue
        if g is None:
            continue
        g = affinity.scale(g, 1, -1, origin=(0, 0))                                # y down, like the logo
        s = (logo_body.bounds[3]-logo_body.bounds[1])/max(g.bounds[3]-g.bounds[1], 1e-9)
        g = affinity.scale(g, s, s, origin=(0, 0))
        A = skeleton_points(g, U)
        if len(A) < 10:
            continue
        _, d, (sx, sy, tx, ty) = align(A, B)
        out.append(dict(font=name, distance=round(d/U, 3), aspect=round(float(sx/sy), 3), scale=round(float(s*sy), 5)))
    return sorted([o for o in out if 'distance' in o], key=lambda o: o['distance'])+[o for o in out if 'error' in o]
