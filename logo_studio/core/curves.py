"""Measuring a curved logo (brush, pen, script): where the outline has few straight edges, the style is in the strokes:
the centre-line of each stroke and its thickness at every point, and how the thickness follows the stroke's direction
(a broad pen or a brush held at one angle draws thick one way and thin the other).

Measuring: centre-lines of every part; along each one, away from its free ends and its junctions, the thickness across
it and the direction it runs. From these: the thickness by direction (a table, 12 directions, smoothed around the
circle), a broad-pen fit (thickest direction, thickest and thinnest width), the contrast, and the thickness of each
stroke along its length.

Drawing back: every centre-line drawn again with a thickness at every point, in levels: (1) the thickness measured
there, (2) the thickness the table gives for the stroke's direction there, (3) the pen's. Compared with the logo, like
the outline check, so it shows whether the measured rule draws the logo."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import unary_union
from .geom import centrelines, cut

LEVELS = ['thickness as measured at each point', 'thickness from the table (by direction)', 'thickness from the pen', 'the table x each stroke\'s pressure',
          'the table x pressure x swelling along the stroke']
BINS = 12

def _dir(P, j, k=3):
    a, b = P[max(j-k, 0)], P[min(j+k, len(P)-1)]
    return float(np.degrees(np.arctan2(-(b[1]-a[1]), b[0]-a[0])) % 180)

def _smooth_path(P, U, s=0.04):
    if len(P) < 7:
        return np.asarray(P, float)
    P = np.asarray(P, float); step = np.median(np.linalg.norm(np.diff(P, axis=0), axis=1)) or 1.0
    sig = max(s*U/step, 1.0)
    return np.stack([gaussian_filter1d(P[:, 0], sig, mode='nearest'), gaussian_filter1d(P[:, 1], sig, mode='nearest')], 1)

def measure(polys, U, end_skip=0.25, junction_skip=0.25):
    """centre-lines, thickness samples, thickness by direction, pen fit"""
    strokes, samples = [], []
    for part, poly in polys.items():
        E, _ = centrelines(poly, U, recentred=False, prune=0.08)
        for e in E:
            P = _smooth_path(e['P'], U)
            if len(P) < 6:
                continue
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
            W = np.full(len(P), np.nan); D = np.zeros(len(P))
            for j in range(len(P)):
                D[j] = _dir(P, j)
                w = cut(poly, P, j, 2*U)[0]
                if w > 0:
                    W[j] = w/U
            skip0 = end_skip if e['ends'][0] == 'end' else junction_skip
            skip1 = end_skip if e['ends'][1] == 'end' else junction_skip
            ok = (s >= skip0*U) & (s <= s[-1]-skip1*U) & np.isfinite(W)
            for j in np.where(ok)[0]:
                samples.append((D[j], W[j], part))
            # near a junction the cut runs into the other stroke: no thickness there (carried over from its neighbours)
            med = np.nanmedian(W[ok]) if ok.any() else np.nanmedian(W)
            for k, near in ((0, s < 0.5*U), (1, s > s[-1]-0.5*U)):
                if e['ends'][k] != 'end':
                    W[near & (W > 1.3*med)] = np.nan
            W[W > 2.5*med] = np.nan
            strokes.append(dict(part=part, P=P.tolist(), W=[None if not np.isfinite(w) else round(float(w), 4) for w in W], D=D.round(2).tolist(),
                                ends=list(e['ends']), length=round(float(s[-1]/U), 3), ok=ok.tolist()))
    D = np.array([x[0] for x in samples]); W = np.array([x[1] for x in samples])
    table = by_direction(D, W)
    prof = [[] for _ in range(10)]
    for st in strokes:                                                          # pressure: how much thicker this stroke is than its directions give
        w = np.array([np.nan if x is None else x for x in st['W']], float); ok = np.array(st['ok']) & np.isfinite(w)
        tw = np.array([table_width(table, d) for d in np.asarray(st['D'])])
        st['pressure'] = round(float(np.median(w[ok]/tw[ok])), 3) if ok.sum() >= 5 else 1.0
        # the swelling along the stroke (thin where it starts and ends, full in its middle), from strokes long enough
        if st['length'] >= 0.6 and ok.sum() >= 10:
            P = np.asarray(st['P']); sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; sl = sl/sl[-1]
            okw = np.isfinite(w)
            for j in np.where(okw)[0]:
                prof[min(int(sl[j]*10), 9)].append(w[j]/tw[j]/st['pressure'])
    swell = [round(float(np.median(b)), 3) if len(b) >= 5 else 1.0 for b in prof]
    swell = [round(x+(1-x)*0, 3) for x in swell]
    pen = fit_pen(D, W)
    body = W[np.isfinite(W)] if len(W) else np.array([0.0])
    return dict(strokes=strokes, samples=len(W), table=table, pen=pen, swell=swell,
                width=dict(median=round(float(np.median(body)), 3), p10=round(float(np.percentile(body, 10)), 3), p90=round(float(np.percentile(body, 90)), 3)),
                contrast=round(float(np.percentile(body, 90)/max(np.percentile(body, 10), 1e-6)), 2))

def by_direction(D, W):
    """the median thickness in each of 12 directions (0..180), empty directions filled from their neighbours, smoothed"""
    w = np.full(BINS, np.nan); n = np.zeros(BINS, int)
    for b in range(BINS):
        m = (D >= b*180/BINS) & (D < (b+1)*180/BINS)
        n[b] = int(m.sum())
        if m.sum() >= 5:
            w[b] = np.median(W[m])
    if np.isfinite(w).sum() == 0:
        return dict(width=[0.0]*BINS, n=n.tolist())
    idx = np.arange(BINS); good = np.isfinite(w)
    w = np.interp(idx, np.r_[idx[good]-BINS, idx[good], idx[good]+BINS], np.r_[w[good], w[good], w[good]])
    w = np.r_[w[-1:], w, w[:1]]; w = (w[:-2]+2*w[1:-1]+w[2:])/4                # smoothed around the circle
    return dict(width=[round(float(x), 4) for x in w], n=n.tolist(), step=180/BINS)

def table_width(table, d):
    """the table's thickness for direction d (degrees), interpolated around the circle"""
    w = np.asarray(table['width']); step = 180/len(w); c = (np.arange(len(w))+0.5)*step
    return float(np.interp(d % 180, np.r_[c[-1]-180, c, c[0]+180], np.r_[w[-1], w, w[0]]))

def fit_pen(D, W):
    """a broad pen: thickness = thick*|cos(d-angle)| + thin*|sin(d-angle)|, fitted robustly"""
    from scipy.optimize import least_squares
    if len(W) < 10:
        return None
    def f(q, t):
        r = np.radians(t-q[2]); return q[0]*np.abs(np.cos(r))+q[1]*np.abs(np.sin(r))
    best = None
    for a0 in range(0, 180, 15):
        r = least_squares(lambda q: f(q, D)-W, [np.percentile(W, 90), np.percentile(W, 10), a0], loss='soft_l1', f_scale=0.02,
                          bounds=([0, 0, -360], [3, 3, 360]))
        if best is None or r.cost < best.cost:
            best = r
    thick, thin, ang = best.x
    if thin > thick:
        thick, thin, ang = thin, thick, ang+90
    res = f([thick, thin, ang], D)-W
    return dict(thick=round(float(thick), 4), thin=round(float(thin), 4), angle=round(float(ang % 180), 1),
                median_error=round(float(np.median(np.abs(res))), 4))

def pen_width(pen, d):
    r = np.radians(d-pen['angle']); return pen['thick']*abs(np.cos(r))+pen['thin']*abs(np.sin(r))

def _sweep(P, W, U):
    """a stroke of varying thickness along a centre-line: discs along it, joined (round ends, like a brush)"""
    parts = []
    for j in range(len(P)):
        if W[j] > 0:
            parts.append(Point(*P[j]).buffer(W[j]*U/2, quad_segs=8))
    for j in range(len(P)-1):                                                      # the hull of each two discs: no waist between them
        if W[j] > 0 and W[j+1] > 0:
            parts.append(unary_union([parts[min(j, len(parts)-1)], Point(*P[j+1]).buffer(W[j+1]*U/2, quad_segs=8)]).convex_hull)
    return unary_union(parts)

def redraw(m, U, level=1, table=None, pen=None, step=2):
    """the logo drawn again from its centre-lines (level 1, 2, 3 as LEVELS); table/pen: another logo's (to draw a new
    word with a logo's thickness), default m's own"""
    table = table or m['table']; pen = pen or m['pen']; out = []
    for st in m['strokes']:
        P = np.asarray(st['P'], float)[::step]; D = np.asarray(st['D'], float)[::step]
        Wm = np.array([np.nan if w is None else w for w in st['W']], float)[::step]
        if level == 1:
            ok = np.isfinite(Wm)
            if not ok.any():
                continue
            W = np.interp(np.arange(len(Wm)), np.where(ok)[0], Wm[ok]); W = gaussian_filter1d(W, 1.5, mode='nearest')
        elif level == 2:
            W = np.array([table_width(table, d) for d in D])
        elif level == 3:
            W = np.array([pen_width(pen, d) for d in D])
        else:
            W = np.array([table_width(table, d) for d in D])*st.get('pressure', 1.0)
            if level >= 5 and m.get('swell'):
                sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; sl = sl/max(sl[-1], 1e-9)
                c = (np.arange(10)+0.5)/10
                W = W*np.interp(sl, np.r_[0, c, 1], np.r_[m['swell'][0], m['swell'], m['swell'][-1]])
        # free ends: the measured thickness tapers there (a brush ending); levels 2 and 3 follow the measured taper
        if level > 1:
            ok = np.isfinite(Wm)
            if ok.any():
                Wi = np.interp(np.arange(len(Wm)), np.where(ok)[0], Wm[ok])
                s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]/U
                for k, end in ((0, s), (1, s[-1]-s)):
                    if st['ends'][k] == 'end':
                        near = end < 0.25
                        W[near] = np.minimum(W[near], Wi[near])
        out.append(_sweep(P, W, U))
    return unary_union(out).buffer(0)

def check(polys, m, U, levels=(1, 2, 3, 4, 5), samples=2000):
    orig = unary_union(list(polys.values())); out = []
    for lv in levels:
        g = redraw(m, U, lv)
        iou = g.intersection(orig).area/max(g.union(orig).area, 1e-9); worst = 0.0
        for A, B in ((g.boundary, orig.boundary), (orig.boundary, g.boundary)):
            for t in np.linspace(0, 1, samples):
                worst = max(worst, B.distance(A.interpolate(t, normalized=True)))
        out.append(dict(level=lv, name=LEVELS[lv-1], iou=round(float(iou), 4), max_off=round(worst/U, 3)))
    return out

def check_sheet(polys, m, U, SC=4, pad=8):
    import cv2
    from .build import render_png
    orig = unary_union(list(polys.values())); x0, y0, x1, y1 = orig.bounds; box = (x0-pad, y0-pad, x1+pad, y1+pad); tiles = []
    for lv in (1, 2, 3, 4, 5):
        g = redraw(m, U, lv)
        t = render_png([(orig.intersection(g), (205, 205, 205)), (orig.difference(g), (40, 40, 220)), (g.difference(orig), (220, 120, 30))], box, scale=SC)
        for st in m['strokes']:
            cv2.polylines(t, [((np.asarray(st['P'])-[box[0], box[1]])*SC).astype(np.int32)], False, (60, 60, 60), 1, cv2.LINE_AA)
        iou = g.intersection(orig).area/max(g.union(orig).area, 1e-9)
        cv2.putText(t, '%d %s   IoU %.3f' % (lv, LEVELS[lv-1], iou), (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (0, 0, 160), 2, cv2.LINE_AA)
        tiles.append(np.pad(t, ((0, 10), (0, 0), (0, 0)), constant_values=255))
    return np.vstack(tiles)
