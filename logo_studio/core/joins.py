"""The details under the strokes that stand on the bottom bar, carried from the logo to a new word.

Along the bar that carries a word (from the baseline to the top of the bar), strokes stand side by side: an alif's
stem, the walls of a box. Between every two neighbouring strokes there is a window: from the baseline to the top of the
bar, between the right edge of the left stroke and the left edge of the right one. In the logo some windows are full
ink and some are cut (under the م's counter the bar opens from below in a V notch, one side round, one straight).
The detail of each window is what the logo leaves out of it, in coordinates across the window (0 at the left stroke,
1 at the right one) and in height, together with the window's role: is a counter above it (the box's own walls) or
open space (two letters side by side), and its width. At a window of the new word with the same role and a near width,
the same detail is drawn, fitted to that window."""
import os
import numpy as np
from shapely.geometry import LineString, Polygon, Point
from shapely.ops import unary_union

def _row(g, y):
    L = LineString([(-1e6, y), (1e6, y)]).intersection(g)
    return sorted([(s.bounds[0], s.bounds[2]) for s in getattr(L, 'geoms', [L]) if s.length > 0])

def _hole_at(g, pt):
    """is the point in a counter (inside a letter's outline, but not ink)?"""
    if g.contains(pt):
        return False
    return any(Polygon(q.exterior).contains(pt) for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon')

def windows(g, U, baseline, top, h_span=(0.05, 0.3), min_gap=0.05, max_gap=2.0):
    """the windows between neighbouring strokes standing on the bar: [{left(h), right(h), gap, counter, x}]"""
    hs = np.linspace(top+h_span[0], top+h_span[1], 6)
    rows = [(h, _row(g, baseline-h*U)) for h in hs]
    first = rows[0][1]; out = []
    for a, b in zip(first[:-1], first[1:]):
        gap = (b[0]-a[1])/U
        if not (min_gap <= gap <= max_gap):
            continue
        L, R = [], []
        xm = (a[1]+b[0])/2
        for h, iv in rows:                                                  # follow the two strokes upwards (both their edges)
            l_ = [s for s in iv if s[1] <= xm+0.2*U and s[1] > xm-1.5*U]; r_ = [s for s in iv if s[0] >= xm-0.2*U and s[0] < xm+1.5*U]
            if l_ and r_:
                L.append((h,)+max(l_, key=lambda s: s[1])); R.append((h,)+min(r_, key=lambda s: s[0]))
        if len(L) < 3:
            continue
        H = [t[0] for t in L]
        fit = lambda ys: np.polyfit(H, ys, 1)
        counter = _hole_at(g, Point(xm, baseline-(top+0.1)*U))
        # does the bar carry on past the left stroke (into the next letter, as under the logo's م into its ا), or does
        # the word end there?
        on_left = False
        for h in (top*0.3, top*0.6):
            iv = _row(g, baseline-h*U); lx = min(t[1] for t in L)                 # the left stroke's left edge, above the bar
            seg = [q for q in iv if q[0] <= lx-0.05*U <= q[1] or (q[0] < lx and q[1] > lx-0.05*U)]
            if seg and min(q[0] for q in seg) < lx-0.15*U:
                on_left = True
        # the window runs across both strokes (outer edge to outer edge, and a little beyond): the logo carves
        # under the strokes too (the round side of the م's notch runs under its wall)
        out.append(dict(left=fit([t[1] for t in L]), right=fit([t[2] for t in R]), inner_left=fit([t[2] for t in L]), inner_right=fit([t[1] for t in R]),
                        gap=round(gap, 3), counter=bool(counter), on_left=bool(on_left), x=xm))
    return out

def _window_poly(w, top, baseline, U, down=0.06, margin=0.12):
    l, r = (lambda h: np.polyval(w['left'], h)-margin*U), (lambda h: np.polyval(w['right'], h)+margin*U)
    return Polygon([(l(-down), baseline+down*U), (r(-down), baseline+down*U), (r(top), baseline-top*U), (l(top), baseline-top*U)])

def templates(logo_geom, U, baseline, top, logo_corners=None):
    """the logo's details: what is missing from each window under the bar's top (logo_corners: the logo's measured
    corners, for the roundness where a notch opens; measured here when not given)"""
    from . import outline as OL
    out = []
    if logo_corners is None:
        logo_corners = OL.measure({'l': logo_geom}, U)['corners']
    for w in windows(logo_geom, U, baseline, top):
        win = _window_poly(w, top, baseline, U, down=-0.008).buffer(0)      # from just above the logo's bottom edge (0.003): no hairline under the ink
        miss = win.difference(logo_geom.buffer(0))
        # the window's sides (beyond the strokes' outer edges): what touches them is the outside of the letter
        # (a rounded outer corner), not a notch under the bar
        sides = unary_union([LineString([c[0], c[3]]) for c in [list(win.exterior.coords)]] + [LineString([list(win.exterior.coords)[1], list(win.exterior.coords)[2]])]).buffer(0.01*U)
        pieces = [q for q in getattr(miss, 'geoms', [miss]) if q.geom_type == 'Polygon' and q.area > (0.03*U)**2]
        pieces = [q for q in pieces if (baseline-q.bounds[1])/U > 0.05 and not q.intersects(sides)]   # a notch: more than the strip under the baseline, inside the window
        shape = None; mouth_r = [0.0, 0.0]
        if pieces:
            notch = max(pieces, key=lambda q: q.area)
            C = np.asarray(notch.exterior.coords)
            # the notch at its own size: across, in U from the middle of the window at that height
            mid = lambda h: (np.polyval(w['left'], h)+np.polyval(w['right'], h))/2
            shape = [((x_-mid((baseline-y_)/U))/U, (baseline-y_)/U) for x_, y_ in C]
            # the roundness where each side of the notch meets the bottom of the bar: the logo's corner there
            lowp = C[(baseline-C[:, 1])/U <= 0.03]
            if len(lowp) and logo_corners:
                for i_, end in enumerate((lowp[np.argmin(lowp[:, 0])], lowp[np.argmax(lowp[:, 0])])):
                    near = [c for c in logo_corners if c['kind'] != 'flat' and np.hypot(c['at'][0]-end[0], c['at'][1]-end[1]) < 0.12*U]
                    if near:
                        mouth_r[i_] = float(min(near, key=lambda c: np.hypot(c['at'][0]-end[0], c['at'][1]-end[1]))['radius'])
        depth = round(max(h for _, h in shape), 3) if shape else 0.0
        if depth >= top-0.02:
            continue                                                         # empty all the way up: no bar there (two words, a step), not a detail
        out.append(dict(gap=w['gap'], counter=w['counter'], on_left=w['on_left'], x=w['x'], top=top, shape=shape, depth=depth, mouth_r=mouth_r))
    return out

def apply(geom, temps, U, baseline, top, max_ratio=1.5):
    """at every window of the new word, the logo's detail of the same role and the nearest width (when the width is
    within max_ratio of it): the notch is cut, fitted to the window"""
    done = []
    for w in windows(geom, U, baseline, top):
        cand = [t for t in temps if t['counter'] == w['counter'] and t.get('on_left', w['on_left']) == w['on_left']]   # same role: a counter or not, the bar going on or the word ending
        if not cand:
            done.append(dict(x=w['x'], gap=w['gap'], counter=w['counter'], on_left=w['on_left'], applied=None)); continue
        t = min(cand, key=lambda t: abs(np.log(w['gap']/t['gap'])))
        if not (1/max_ratio <= w['gap']/t['gap'] <= max_ratio):
            done.append(dict(x=w['x'], gap=w['gap'], counter=w['counter'], on_left=w['on_left'], applied=None, nearest=t['gap'])); continue
        if t['shape']:
            sh = [(u, h if h > 0.012 else -0.08) for u, h in t['shape']]       # what lies on the baseline goes a little under it, to cut clean
            P = np.array([((np.polyval(w['left'], h)+np.polyval(w['right'], h))/2+u*U, baseline-h*U) for u, h in sh])
            poly = Polygon(P).buffer(0)
            geom = geom.difference(poly).buffer(0)
            low = P[P[:, 1] > baseline]
            ends = [low[np.argmin(low[:, 0])], low[np.argmax(low[:, 0])]] if len(low) else []
            # the corners where the notch opens onto the bottom of the bar, rounded as the logo's (only there)
            bottom = LineString([(-1e6, baseline-0.003*U), (1e6, baseline-0.003*U)])
            mouths = []
            if ends:
                cut = poly.boundary.intersection(bottom)
                pts = [q for q in getattr(cut, 'geoms', [cut]) if q.geom_type == 'Point']
                if len(pts) >= 2:
                    pts.sort(key=lambda q: q.x); mouths = [pts[0], pts[-1]]
            for m, r in zip(mouths, t.get('mouth_r', [0, 0])):
                if r <= 0 or r > 0.1:
                    continue                                                 # a big radius there is the notch's own curve, already drawn
                D2, D = m.buffer(max(4*r, 0.3)*U), m.buffer(max(2*r, 0.12)*U)
                opened = geom.intersection(D2).buffer(-r*U, join_style=1).buffer(r*U, join_style=1)
                geom = geom.difference(D).union(opened.intersection(D)).buffer(0)
        done.append(dict(x=w['x'], gap=w['gap'], counter=w['counter'], on_left=w['on_left'], applied=bool(t['shape']), template_gap=t['gap'], depth=t['depth']))
    return geom, done
