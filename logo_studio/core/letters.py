"""The letter map: which ink belongs to which letter, its strokes, and how it joins the letters around it.

The designer draws one path through each letter (right to left, as the word is read), alternating two colours or
one path per letter. From the paths:
  - each letter's ink: every piece of the outline goes to the letter whose path is nearest (dots go to the letter
    they sit above or below, by horizontal overlap);
  - the letter's strokes: its path simplified into straight pieces, each with its angle (snapped to the logo's
    edge-angle family when one is near), length and the heights it spans above the baseline;
  - its joins: where its ink meets the next letter's ink: the height of the join above the baseline, the stroke width
    across it, and the direction the path crosses it (along the baseline, rising, falling);
  - its form: isolated / initial / medial / final, from which sides it joins."""
import numpy as np, cv2
from shapely.geometry import LineString, Point, Polygon, MultiPolygon
from shapely.ops import unary_union

def _ang(v):
    a = np.degrees(np.arctan2(-v[1], v[0])) % 180
    return float(a-180 if a > 135 else a)

def _rdp(P, eps):
    if len(P) < 3:
        return P
    a, b = P[0], P[-1]; ab = b-a; L = np.linalg.norm(ab)
    d = np.abs(ab[0]*(P[:, 1]-a[1])-ab[1]*(P[:, 0]-a[0]))/L if L > 1e-9 else np.linalg.norm(P-a, axis=1)
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.vstack([_rdp(P[:i+1], eps)[:-1], _rdp(P[i:], eps)])
    return np.array([a, b])

def paths_from_picture(img, transform, min_px=30, merge_px=25):
    """read letter paths drawn in two alternating colours (blue / yellow) on a picture of the logo.
    transform = (scale, tx, ty): picture = logo*scale + t. Returns paths right to left, in logo units (pixels of the logo)."""
    from skimage.morphology import skeletonize
    s, tx, ty = transform
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    masks = dict(blue=(hsv[..., 0] > 100) & (hsv[..., 0] < 135) & (hsv[..., 1] > 120) & (hsv[..., 2] > 80),
                 yellow=(hsv[..., 0] > 20) & (hsv[..., 0] < 40) & (hsv[..., 1] > 120) & (hsv[..., 2] > 150))
    out = []
    for col, m in masks.items():
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
        comps = [i for i in range(1, n) if st[i, 4] >= min_px]
        # pieces of one colour that nearly touch are one letter (a letter's path drawn in two strokes)
        groups = []
        for i in comps:
            ys, xs = np.where(lab == i); pts = np.c_[xs, ys]
            for g in groups:
                if min(np.min(np.linalg.norm(q[:, None, :]-pts[None, ::7, :], axis=2)) for q in [g['pts'][::7]]) < merge_px:
                    g['pts'] = np.vstack([g['pts'], pts]); g['ids'].append(i); break
            else:
                groups.append(dict(pts=pts, ids=[i]))
        for g in groups:
            mm = np.isin(lab, g['ids']); sk = skeletonize(mm)
            ys, xs = np.where(sk)
            out.append(dict(colour=col, points=((np.c_[xs, ys]-[tx, ty])/s).tolist()))
    out.sort(key=lambda p: -np.mean(np.array(p['points'])[:, 0]))          # right to left, as the word is read
    return out

def _order(pts):
    """skeleton pixels -> one polyline (longest path through the nearest-neighbour graph)"""
    P = np.asarray(pts, float)
    if len(P) < 3:
        return P
    from scipy.sparse.csgraph import minimum_spanning_tree, shortest_path
    from scipy.spatial.distance import cdist
    if len(P) > 3000:
        P = P[np.linspace(0, len(P)-1, 3000).astype(int)]
    T = minimum_spanning_tree(cdist(P, P))                               # pieces drawn apart still join (across the smallest gap)
    D0 = shortest_path(T, directed=False, indices=0); D0[~np.isfinite(D0)] = -1; a = int(np.argmax(D0))
    Da, pred = shortest_path(T, directed=False, indices=a, return_predecessors=True); Da[~np.isfinite(Da)] = -1; b = int(np.argmax(Da))
    path = [b]
    while path[-1] != a and pred[path[-1]] >= 0:
        path.append(int(pred[path[-1]]))
    return P[path]

def letter_map(polys, paths, U, baseline, edge_angles=None, names=None, dots=None, step=0.5):
    """polys: the word's parts {name: polygon}; paths: letter paths right to left [{'points': [[x, y], ...]}];
    dots: names of the parts that are dots (go to a letter by overlap); returns letters with ink, strokes, joins, form"""
    dots = dots or []
    body = {k: v for k, v in polys.items() if k not in set(dots)}
    ink = unary_union(list(body.values())); x0, y0, x1, y1 = ink.bounds
    W, H = int((x1-x0)/step)+3, int((y1-y0)/step)+3
    def to_px(P): return np.round((np.asarray(P)-[x0, y0])/step).astype(np.int32)
    mask = np.zeros((H, W), np.uint8)
    for q in ([ink] if ink.geom_type == 'Polygon' else list(ink.geoms)):
        cv2.fillPoly(mask, [to_px(q.exterior.coords)], 1)
        for h in q.interiors:
            cv2.fillPoly(mask, [to_px(h.coords)], 0)
    Ps = [_order(p['points']) for p in paths]
    dist = []
    for P in Ps:
        m = np.ones((H, W), np.uint8); cv2.polylines(m, [to_px(P)], False, 0, 1)
        dist.append(cv2.distanceTransform(m, cv2.DIST_L2, 5))
    owner = np.argmin(np.stack(dist), 0); owner[mask == 0] = -1
    # a piece of a letter's ink that does not reach its path (a tooth tip nearer another letter's path) goes to the
    # letter it touches most
    for _ in range(2):
        for i, P in enumerate(Ps):
            n, lab = cv2.connectedComponents((owner == i).astype(np.uint8), connectivity=4)
            on = set(lab[np.clip(to_px(P)[:, 1], 0, H-1), np.clip(to_px(P)[:, 0], 0, W-1)].tolist()) - {0}
            for c in range(1, n):
                if c in on:
                    continue
                piece = lab == c; ring = cv2.dilate(piece.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
                nb = owner[ring & ~piece]; nb = nb[(nb >= 0) & (nb != i)]
                if len(nb):
                    owner[piece] = np.bincount(nb).argmax()
    letters = []
    angs = [f['mean'] for f in (edge_angles or []) if f.get('n', 2) >= 2]
    for i, P in enumerate(Ps):
        lm = (owner == i).astype(np.uint8)
        cs, _ = cv2.findContours(lm, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
        geo = unary_union([Polygon(c[:, 0, :]*step+[x0, y0]).buffer(0) for c in cs if len(c) >= 3])
        Q = _rdp(P, 0.08*U); strokes = []
        for a, b in zip(Q[:-1], Q[1:]):
            L = np.linalg.norm(b-a)/U
            if L < 0.08:
                continue
            ang = _ang(b-a); snap = min(angs, key=lambda m: abs(((ang-m)+90) % 180-90)) if angs else None
            strokes.append(dict(start=a.tolist(), end=b.tolist(), angle=round(ang, 1), family=(round(snap, 2) if snap is not None and abs(((ang-snap)+90) % 180-90) < 8 else None),
                                length=round(float(L), 3), heights=[round(float((baseline-a[1])/U), 3), round(float((baseline-b[1])/U), 3)]))
        letters.append(dict(index=i, name=(names[i] if names and i < len(names) else None), colour=paths[i].get('colour'), path=P.tolist(), simple=Q.tolist(),
                            ink=geo, area=round(geo.area/U/U, 3), bottom=round(float((baseline-geo.bounds[3])/U), 3), top=round(float((baseline-geo.bounds[1])/U), 3),
                            left=round(float(geo.bounds[0]/U), 3), right=round(float(geo.bounds[2]/U), 3), strokes=strokes, joins=[], dots=[]))
    # joins: where one letter's path ends and the next one's begins; the ink is cut across the joining stroke there
    joins = []
    def tangent(P, end):
        Q = P if end == 0 else P[::-1]; s_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]
        k = int(np.searchsorted(s_, 0.15*U)); k = min(max(k, 1), len(Q)-1); v = Q[0]-Q[k]
        return v/(np.linalg.norm(v)+1e-9)                                     # pointing out of the path at that end
    for i in range(len(Ps)-1):
        Pa, Pb = Ps[i], Ps[i+1]
        ea, eb = min(((x, y) for x in (0, -1) for y in (0, -1)), key=lambda t: np.linalg.norm(Pa[t[0]]-Pb[t[1]]))
        gap = np.linalg.norm(Pa[ea]-Pb[eb])
        if gap > 0.5*U:
            continue
        m = (Pa[ea]+Pb[eb])/2
        d = tangent(Pa, 0 if ea == 0 else 1)-tangent(Pb, 0 if eb == 0 else 1); d = d/(np.linalg.norm(d)+1e-9)   # from the right letter into the left one
        n_ = np.array([-d[1], d[0]])
        cutl = LineString([m-n_*0.8*U, m+n_*0.8*U]).intersection(ink)
        segs = [g_ for g_ in getattr(cutl, 'geoms', [cutl]) if g_.geom_type == 'LineString' and not g_.is_empty]
        if not segs:
            continue
        sg = min(segs, key=lambda g_: g_.distance(Point(*m))); (ax_, ay_), (bx_, by_) = sg.coords[0], sg.coords[-1]
        ang = _ang(-d if d[0] > 0 else d)                                    # the joining stroke's direction (as drawn right to left)
        lo, hi = (baseline-max(ay_, by_))/U, (baseline-min(ay_, by_))/U
        joins.append(dict(right=i, left=i+1, at=m.tolist(), cut=[[ax_, ay_], [bx_, by_]], height=round(float((baseline-m[1])/U), 3),
                          bottom=round(float(lo), 3), top=round(float(hi), 3), width=round(float(sg.length/U), 3), angle=round(ang, 1),
                          kind=('along the baseline' if lo < 0.05 else 'raised') + (', level' if abs(ang) < 8 else (', rising to the right' if ang > 0 else ', falling to the right'))))
        letters[i]['joins'].append(len(joins)-1); letters[i+1]['joins'].append(len(joins)-1)
    for L in letters:
        L_right = any(joins[j]['left'] == L['index'] for j in L['joins'])      # joined to the letter on its right
        L_left = any(joins[j]['right'] == L['index'] for j in L['joins'])      # joined to the letter on its left
        L['form'] = {(False, False): 'isolated', (False, True): 'initial', (True, True): 'medial', (True, False): 'final'}[(L_right, L_left)]
    dot_of = dots if isinstance(dots, dict) else {}                         # the designer's choice: {part: letter index}
    for d in dots:
        g = polys[d]
        if d in dot_of:
            i = int(dot_of[d])
        else:
            ov = [max(0.0, min(g.bounds[2], L['ink'].bounds[2])-max(g.bounds[0], L['ink'].bounds[0])) for L in letters]; i = int(np.argmax(ov))
        L = letters[i]
        L['dots'].append(dict(part=d, where='above' if g.bounds[3] < L['ink'].bounds[1]+0.3*U else 'below',
                              gap=round(float(((L['ink'].bounds[1]-g.bounds[3]) if g.bounds[3] < L['ink'].bounds[1]+0.3*U else (g.bounds[1]-L['ink'].bounds[3]))/U), 3),
                              width=round(float((g.bounds[2]-g.bounds[0])/U), 3), height=round(float((g.bounds[3]-g.bounds[1])/U), 3),
                              centre_offset=round(float(((g.bounds[0]+g.bounds[2])/2-(L['ink'].bounds[0]+L['ink'].bounds[2])/2)/U), 3)))
    return letters, joins

def sheet(polys, letters, joins, U, baseline, SC=5, pad=10):
    """the letter map as a picture: each letter's ink in its own tint, its path, its joins with their height"""
    tints = [(250, 215, 160), (160, 225, 250), (190, 240, 190), (230, 190, 240), (200, 200, 250), (240, 230, 170)]
    g = unary_union(list(polys.values())); x0, y0, x1, y1 = g.bounds; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad
    W, H = int((x1-x0)*SC), int((y1-y0)*SC); im = np.full((H, W, 3), 255, np.uint8)
    q = lambda P: np.round((np.asarray(P)-[x0, y0])*SC).astype(np.int32)
    def fill(geom, col):
        for p in ([geom] if geom.geom_type == 'Polygon' else [x for x in getattr(geom, 'geoms', []) if x.geom_type == 'Polygon']):
            m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [q(p.exterior.coords)], 1)
            for h in p.interiors:
                cv2.fillPoly(m, [q(h.coords)], 0)
            im[m > 0] = col
    for k, p in polys.items():
        fill(p, (225, 225, 225))
    for L in letters:
        fill(L['ink'], tints[L['index'] % len(tints)])
        for d in L['dots']:
            fill(polys[d['part']], tints[L['index'] % len(tints)])
    for k, p in polys.items():
        for pp in ([p] if p.geom_type == 'Polygon' else list(p.geoms)):
            for r in [pp.exterior]+list(pp.interiors):
                cv2.polylines(im, [q(r.coords)], True, (70, 70, 70), 1, cv2.LINE_AA)
    by = int(round((baseline-y0)*SC)); cv2.line(im, (0, by), (W, by), (120, 200, 120), 1)
    for L in letters:
        cv2.polylines(im, [q(L['simple'])], False, (40, 40, 40), 2, cv2.LINE_AA)
        c = q([(L['ink'].bounds[0]+L['ink'].bounds[2])/2, L['ink'].bounds[1]])
        cv2.putText(im, '%d %s' % (L['index']+1, L['form']), (int(c[0])-40, max(int(c[1])-8, 16)), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 2, cv2.LINE_AA)
    for j in joins:
        c = q(j['at']); cv2.polylines(im, [q(j['cut'])], False, (0, 0, 200), 3, cv2.LINE_AA)
        cv2.putText(im, 'h%.2f w%.2f %+.0f' % (j['height'], j['width'], j['angle']), (int(c[0])-60, int(c[1])+28), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 200), 1, cv2.LINE_AA)
    return im
