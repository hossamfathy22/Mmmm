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
    # the pen is fitted to the table (each direction's median once), not to the raw samples: long strokes in one
    # direction must not outvote the others, and the pen must agree with the table it summarises
    cdir = (np.arange(BINS)+0.5)*180/BINS; tw = np.asarray(table['width'])
    pen = fit_pen(cdir, tw) if len(W) >= 10 else None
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
    """the pen: thickness = sqrt((thick*cos(d-angle))^2 + (thin*sin(d-angle))^2), thickest along its angle"""
    from scipy.optimize import least_squares
    if len(W) < 6:
        return None
    def f(q, t):                                                               # an elliptical nib: thickest along its angle, thinnest across
        r = np.radians(t-q[2]); return np.sqrt((q[0]*np.cos(r))**2+(q[1]*np.sin(r))**2)
    best = None
    for a0 in range(0, 180, 15):
        r = least_squares(lambda q: f(q, D)-W, [np.percentile(W, 90), np.percentile(W, 10), a0],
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
    r = np.radians(d-pen['angle']); return float(np.sqrt((pen['thick']*np.cos(r))**2+(pen['thin']*np.sin(r))**2))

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

def redraw(m, U, level=1, table=None, pen=None, step=2, stretch=None):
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
        if stretch is not None:                                                    # the logo's spread of thicknesses (its contrast)
            med_, k_ = stretch; W = np.maximum(med_+(W-med_)*k_, 0.25*med_)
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

def check_sheet(polys, m, U, SC=4, pad=8, left_out=None):
    """left_out: parts not measured (dots and marks: they do not follow the pen's thickness rule), shown pale"""
    import cv2
    from .build import render_png
    orig = unary_union(list(polys.values()))
    extra = unary_union(list((left_out or {}).values())) if left_out else None
    allg = orig if extra is None else orig.union(extra)
    x0, y0, x1, y1 = allg.bounds; box = (x0-pad, y0-pad, x1+pad, y1+pad); tiles = []
    for lv in (1, 2, 3, 4, 5):
        g = redraw(m, U, lv)
        t = render_png(([(extra, (150, 215, 235))] if extra is not None else [])+[(orig.intersection(g), (205, 205, 205)), (orig.difference(g), (40, 40, 220)), (g.difference(orig), (220, 120, 30))], box, scale=SC)
        if extra is not None and lv == 1:
            for q in getattr(extra, 'geoms', [extra]):
                c = ((np.array([q.bounds[0], q.bounds[1]])-[box[0], box[1]])*SC).astype(int)
                cv2.putText(t, 'not measured (dot)', (int(c[0]), max(int(c[1])-4, 12)), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (40, 110, 140), 1, cv2.LINE_AA)
        for st in m['strokes']:
            cv2.polylines(t, [((np.asarray(st['P'])-[box[0], box[1]])*SC).astype(np.int32)], False, (60, 60, 60), 1, cv2.LINE_AA)
        iou = g.intersection(orig).area/max(g.union(orig).area, 1e-9)
        cv2.putText(t, '%d %s   IoU %.3f' % (lv, LEVELS[lv-1], iou), (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (0, 0, 160), 2, cv2.LINE_AA)
        tiles.append(np.pad(t, ((0, 10), (0, 0), (0, 0)), constant_values=255))
    return np.vstack(tiles)

# ---------------------------------------------------------------- a new word in a curved logo's hand
def _ref_parts(font_bytes, text, mark_frac=0.15):
    from .reference import shape_word
    gl, _ = shape_word(font_bytes, text); out = []
    for g in gl:
        q = g['poly']
        if q.is_empty:
            continue
        ps = list(q.geoms) if q.geom_type == 'MultiPolygon' else [q]
        out.append(dict(char=g['char'], name=g['name'], parts=ps))
    big = max((p.area for o in out for p in o['parts']), default=1)
    for o in out:
        o['body'] = [p for p in o['parts'] if p.area >= mark_frac*big]; o['marks'] = [p for p in o['parts'] if p.area < mark_frac*big]
    return out

def placement(font_bytes, logo_text, logo_body, U, baseline):
    """how the reference sits on the logo: the scale that makes the logo's word as tall above its baseline as the
    reference's own, and the widening that makes it as wide (the logo's proportion)"""
    from shapely.ops import unary_union as uu
    R = _ref_parts(font_bytes, logo_text)
    body = uu([p for o in R for p in o['body']])
    top_ref = body.bounds[3]                                                    # y up: above the reference baseline (0)
    top_logo = (baseline-logo_body.bounds[1])/U                                 # in U
    s = top_logo*U/max(top_ref, 1e-9)
    widen = (logo_body.bounds[2]-logo_body.bounds[0])/max((body.bounds[2]-body.bounds[0])*s, 1e-9)
    return s, widen

def ref_letters(font_bytes, text, U, baseline, s, widen=1.0, x_right=0.0, smooth=0.06, spur=0.3):
    """the reference word laid on the logo (scale, widening, its right edge at x_right): per letter its body, its marks
    and its centre-lines (kept curved; the flared ends' short forks pruned)"""
    from shapely import affinity
    from shapely.ops import unary_union as uu
    R = _ref_parts(font_bytes, text)
    T = lambda g: affinity.translate(affinity.scale(g, s*widen, -s, origin=(0, 0)), 0, baseline)
    letters = []
    for o in R:
        body = uu([T(p) for p in o['body']]) if o['body'] else None
        letters.append(dict(char=o['char'], body=body, marks=[T(p) for p in o['marks']]))
    allb = uu([l['body'] for l in letters if l['body'] is not None])
    dx = x_right-allb.bounds[2]
    for l in letters:
        if l['body'] is not None:
            l['body'] = affinity.translate(l['body'], dx, 0); l['marks'] = [affinity.translate(q, dx, 0) for q in l['marks']]
    from shapely.geometry import Point as _Pt
    for li, l in enumerate(letters):
        l['strokes'] = []
        if l['body'] is None:
            continue
        # the neighbouring letters: the nearest with a body on each side (a font may give the dots a glyph of their own)
        withb = [k for k in range(len(letters)) if letters[k]['body'] is not None]
        j = withb.index(li) if li in withb else -1
        others = [letters[withb[k]]['body'] for k in (j-1, j+1) if j >= 0 and 0 <= k < len(withb)]
        for q in getattr(l['body'], 'geoms', [l['body']]):
            E, _ = centrelines(q, U, recentred=False, prune=0.08)
            for e in E:
                P = _smooth_path(e['P'], U, smooth)
                if len(P) < 3:
                    continue
                L = float(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1)))/U
                # the reference's flared ends and serifs fork the centre-line: short branches with a free end go,
                # unless the free end reaches the next letter (that branch is the join)
                if len(E) > 1 and e['ends'].count('end') == 1 and L < spur:
                    tip = P[-1] if e['ends'][1] == 'end' else P[0]
                    if not any(o.distance(_Pt(tip)) < 0.15*U for o in others):
                        continue
                l['strokes'].append(dict(P=P, ends=e['ends']))
    return letters

def letter_joins(letters, U, reach=0.6):
    """the joins the reference makes between letters whose glyphs touch: the nearest ends of their centre-lines
    (free ends first), which stop short of the glyphs' edges"""
    out = []
    withb = [k for k in range(len(letters)) if letters[k]['body'] is not None]     # dots-only glyphs are not letters
    for ka, kb in zip(withb[:-1], withb[1:]):
        A, B = letters[ka], letters[kb]
        if A['body'].distance(B['body']) > 0.05*U:
            continue
        best = None
        for sa in A['strokes']:
            for ea in (0, -1):
                for sb in B['strokes']:
                    for eb in (0, -1):
                        a, b = np.asarray(sa['P'])[ea], np.asarray(sb['P'])[eb]
                        d = float(np.linalg.norm(a-b))
                        pen = d+0.25*U*((sa['ends'][ea] != 'end')+(sb['ends'][eb] != 'end'))
                        if d < reach*U and (best is None or pen < best[0]):
                            best = (pen, a, b)
        if best is not None and np.linalg.norm(best[1]-best[2]) > 0.01*U:
            out.append(np.linspace(best[1], best[2], 12))
    return out

def stroke_ink(P, m, U, swell=True, ends=None, fade=0.3):
    """one centre-line drawn with the logo's thickness: the table by direction and the swelling along the stroke.
    ends ('end' free / 'joint' meeting another stroke, at each end): the swelling belongs to a free end (where the
    brush comes in or lifts off); where the stroke meets another it keeps its full thickness, faded in over fade U, so
    the strokes run into each other without a bulge or a waist"""
    D = np.array([_dir(P, j) for j in range(len(P))])
    W = np.array([table_width(m['table'], d) for d in D])
    sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; L = sl[-1]
    if swell and m.get('swell') and L > 0.6*U:
        c = (np.arange(10)+0.5)/10; f = np.interp(sl/L, np.r_[0, c, 1], np.r_[m['swell'][0], m['swell'], m['swell'][-1]])
        if ends is not None:
            for e, dist in ((0, sl), (1, L-sl)):
                if ends[e] == 'joint':
                    w = np.clip(1-dist/(fade*U), 0, 1); f = f+(1-f)*w
        W = W*f
    return _sweep(P[::2], W[::2], U)

DOTS = {'ب': 1, 'ت': 2, 'ث': 3, 'ج': 1, 'خ': 1, 'ذ': 1, 'ز': 1, 'ش': 3, 'ض': 1, 'ظ': 1, 'غ': 1, 'ف': 1, 'ق': 2, 'ن': 1, 'ي': 2, 'ة': 2}

def place_dots(letters, dot_parts):
    """the logo's own dot strokes (3 dots, 2 dots; one dot: the 2-dot stroke shortened), centred where the reference
    puts each letter's dots"""
    from shapely import affinity
    from shapely.ops import unary_union as uu
    dots = []
    if not dot_parts:
        return dots
    two = dot_parts.get(2); three = dot_parts.get(3)
    for l in letters:
        n = DOTS.get(l['char'])
        if not n or not l['marks']:
            continue
        mk = uu(l['marks']); cx, cy = mk.centroid.x, mk.centroid.y
        src = three if n == 3 and three is not None else two
        if src is None:
            continue
        if n == 1:
            src = affinity.scale(src, 0.45, 1.0, origin='centroid')
        dots.append(affinity.translate(src, cx-src.centroid.x, cy-src.centroid.y))
    return dots

def draw_word(font_bytes, text, m, U, baseline, s, widen=1.0, x_right=0.0, dot_parts=None, smooth=0.06, spur=0.3):
    """the reference's centre-lines (kept curved), drawn with the logo's thickness: the table by direction and the
    swelling along each stroke; the dots are the logo's own dot strokes"""
    from shapely.ops import unary_union as uu
    letters = ref_letters(font_bytes, text, U, baseline, s, widen, x_right, smooth, spur)
    strokes = [st for l in letters for st in l['strokes']]
    joins = [stroke_ink(P, m, U, swell=False) for P in letter_joins(letters, U)]       # letters the reference joins, joined
    word = uu([stroke_ink(st['P'], m, U) for st in strokes]+joins).buffer(0)
    return uu([word]+place_dots(letters, dot_parts)).buffer(0), strokes

# ---------------------------------------------------------------- the new word measured again, against the logo
def compare(logo_m, new_m, px=0.0):
    """the new word's thickness rules against the logo's: thickness in each direction, the pen's angle, the contrast,
    the median thickness, the swelling along the strokes"""
    rows = []
    tol = max(0.02, px)
    step = logo_m['table'].get('step', 15)
    for i, (a, b) in enumerate(zip(logo_m['table']['width'], new_m['table']['width'])):
        if new_m['table']['n'][i] < 5:
            continue                                                         # the new word has (almost) no stroke that way
        rows.append(dict(what='thickness at %d-%d deg' % (i*step, (i+1)*step), logo=a, new=b, diff=round(abs(a-b), 3), n=new_m['table']['n'][i], ok=abs(a-b) <= tol))
    if logo_m.get('pen') and new_m.get('pen'):
        d = abs((logo_m['pen']['angle']-new_m['pen']['angle']+90) % 180-90)
        rows.append(dict(what='pen angle', logo=logo_m['pen']['angle'], new=new_m['pen']['angle'], diff=round(d, 1), n=1, ok=d <= 5))
    # the median the logo's pen gives for the new word's own directions (a word with more horizontals than the logo is
    # thinner overall by the logo's own rule); the logo's own median is kept for information
    D = [d for st in new_m['strokes'] for d, w in zip(st.get('D', []), st.get('W', [])) if w is not None]
    want = float(np.median([table_width(logo_m['table'], d) for d in D])) if len(D) > 20 else logo_m['width']['median']
    d = abs(want-new_m['width']['median'])
    rows.append(dict(what='median thickness', logo=round(want, 4), new=new_m['width']['median'], diff=round(d, 3), n=1, ok=d <= tol,
                     logo_own=logo_m['width']['median']))
    d = abs(logo_m['contrast']-new_m['contrast'])/max(logo_m['contrast'], 1e-9)
    rows.append(dict(what='contrast (pressure: the designer\'s)', logo=logo_m['contrast'], new=new_m['contrast'], diff=round(d, 3), n=1, ok=True, info=True))
    return rows

def reapply(new_m, logo_m, U):
    """the new word's own centre-lines drawn again with the logo's thickness (table by direction, swelling; no pressure
    of their own)"""
    m = dict(new_m, swell=logo_m.get('swell'))
    for st in m['strokes']:
        st['pressure'] = 1.0
    # the thicknesses this would give, and the stretch around their median that gives them the logo's contrast
    allw = []
    for st in m['strokes']:
        ok = np.array(st.get('ok', [True]*len(st['D'])))
        D = np.asarray(st['D'])[ok]
        allw.extend([table_width(logo_m['table'], d) for d in D])
    allw = np.array(allw)
    stretch = None
    if len(allw) > 20:
        med = float(np.median(allw)); target = logo_m['contrast']
        lo, hi = 1.0, 6.0
        for _ in range(30):
            k = (lo+hi)/2; w = np.maximum(med+(allw-med)*k, 0.25*med)
            c = np.percentile(w, 90)/max(np.percentile(w, 10), 1e-9)
            lo, hi = (k, hi) if c < target else (lo, k)
        stretch = (med, (lo+hi)/2)
    # the logo's contrast comes from how hard each of its strokes was pressed, not from the directions: stretching the
    # new word to it would break the direction rule, so it is shown, not applied (stretch is kept for a designer who wants it)
    return redraw(m, U, level=5, table=logo_m['table'], pen=logo_m['pen'])


def gate(font_bytes, logo_text, logo_body, m, U, baseline, s=None, widen=None):
    """before a new word: the logo's own word rebuilt from the same reference with the logo's thickness, against the
    logo (best horizontal position). Low means the reference has not the logo's structure: a new word drawn from it
    will not look like the logo."""
    from shapely import affinity
    if s is None:
        s, widen = placement(font_bytes, logo_text, logo_body, U, baseline)
    g, _ = draw_word(font_bytes, logo_text, m, U, baseline, s, widen, x_right=logo_body.bounds[2])
    best = (0.0, 0.0)
    for dx in np.arange(-0.6*U, 0.6*U, 2.0):
        h = affinity.translate(g, dx, 0); iou = h.intersection(logo_body).area/max(h.union(logo_body).area, 1e-9)
        best = max(best, (iou, dx))
    return round(float(best[0]), 3)


# ---------------------------------------------------------------- the whole measurement of a curved word: levels,
# lean, swelling and dots besides the thickness
def extremes(m, table, U, baseline, window=0.2):
    """where the strokes turn round in height (tops and bottoms of the ink: the centre-line's highest and lowest
    points, half the stroke's thickness out) and the free ends that are highest or lowest around them:
    [{'kind': 'top'|'bottom', 'h' (U above the baseline), 'x', 'y' (the centre-line point)}]"""
    out = []
    for st in m['strokes']:
        P = np.asarray(st['P'], float)
        W = np.array([np.nan if w is None else w for w in st['W']], float)
        tw = np.array([table_width(table, d) for d in st['D']]); W = np.where(np.isfinite(W), W, tw)
        h = (baseline-P[:, 1])/U; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]/U
        for j in range(len(P)):
            if (s[j] < 0.1 and st['ends'][0] != 'end') or (s[-1]-s[j] < 0.1 and st['ends'][1] != 'end'):
                continue                                                        # at a junction: the other stroke's ink
            win = np.abs(s-s[j]) < window; tip = j in (0, len(P)-1)
            if h[j] >= h[win].max()-1e-9 and (np.ptp(h[win]) > 0.02 or tip):
                out.append(dict(kind='top', h=round(float(h[j]+W[j]/2), 3), x=float(P[j, 0]), y=float(P[j, 1])))
            if h[j] <= h[win].min()+1e-9 and (np.ptp(h[win]) > 0.02 or tip):
                out.append(dict(kind='bottom', h=round(float(h[j]-W[j]/2), 3), x=float(P[j, 0]), y=float(P[j, 1])))
    # one per turn: neighbouring samples of the same turn (a flat top) kept once, the most extreme
    keep = []
    for e in sorted(out, key=lambda e: -e['h'] if e['kind'] == 'top' else e['h']):
        if not any(k['kind'] == e['kind'] and np.hypot(k['x']-e['x'], k['y']-e['y']) < 0.3*U for k in keep):
            keep.append(e)
    return keep

def slant(m, lo=60.0, hi=120.0):
    """the lean of the uprights: the median direction of the strokes within 30 degrees of upright (90 upright, less
    leaning right)"""
    D = [d for st in m['strokes'] for d, ok in zip(st['D'], st.get('ok', [True]*len(st['D']))) if ok and lo <= d <= hi]
    return (round(float(np.median(D)), 1), len(D)) if len(D) >= 20 else (None, len(D))

def ink_extremes(ext, geom, U, baseline, half=0.08, reach=0.3):
    """each top and bottom read from the ink itself around it: the centre-line stops short of a round end by about
    half a stroke, so its highest point and half the thickness read a free end too low"""
    from shapely.geometry import box, Point
    out = []
    for e in ext:
        win = geom.intersection(box(e['x']-half*U, e['y']-reach*U, e['x']+half*U, e['y']+reach*U))
        parts = [q for q in getattr(win, 'geoms', [win]) if not q.is_empty and q.area > 0]
        if not parts:
            out.append(e); continue
        q = min(parts, key=lambda q: q.distance(Point(e['x'], e['y'])))
        y = q.bounds[1] if e['kind'] == 'top' else q.bounds[3]
        out.append(dict(e, h=round(float((baseline-y)/U), 3)))
    return out

def full(m, U, baseline, table=None, geom=None):
    """the curved measurement and, on top of it, the levels (read from the ink when it is given), the lean"""
    table = table or m['table']
    ext = extremes(m, table, U, baseline)
    if geom is not None:
        ext = ink_extremes(ext, geom, U, baseline)
    return dict(m, extremes=ext, slant=slant(m)[0])

def level_of(h, kind, logo_ext, capture=0.15):
    """the logo's nearest top (or bottom) to a height, within capture"""
    c = [e['h'] for e in logo_ext if e['kind'] == kind]
    if not c:
        return None
    v = min(c, key=lambda v: abs(v-h))
    return v if abs(v-h) <= capture else None

def full_compare(logo, new, px=0.0, tol_level=0.025, tol_slant=1.5, tol_swell=0.08, level_fn=None):
    """every measure of the new word against the logo's: thickness by direction, pen, median; the swelling along the
    strokes; each top and bottom against the logo's nearest; the lean of the uprights"""
    rows = compare(logo, new, px)
    if logo.get('swell') and new.get('swell'):
        # the shape of the swelling: how much fuller the strokes are at their ends than in their middle (the logo's
        # profile is measured on its few long strokes: bin by bin it is too noisy to hold a word to)
        ratio = lambda sw: float(np.mean([sw[0], sw[1], sw[-2], sw[-1]])/np.mean(sw[3:7]))
        a, b = ratio(logo['swell']), ratio(new['swell'])
        rows.append(dict(what='swelling along the stroke (ends / middle)', logo=round(a, 3), new=round(b, 3), diff=round(abs(a-b), 3), n=1, ok=abs(a-b) <= tol_swell))
    for e in sorted(new.get('extremes', []), key=lambda e: e['x']):
        v, src = (level_fn(e) if level_fn else (None, None)) or (None, None)
        if v is None:
            v, src = level_of(e['h'], e['kind'], logo.get('extremes', [])), ''
        if v is None:
            rows.append(dict(what='%s level (none in the logo near it)' % e['kind'], logo=None, new=e['h'], diff=None, n=1, ok=True, info=True, at=(e['x'], e['y'])))
            continue
        d = abs(v-e['h'])
        rows.append(dict(what='%s level%s' % (e['kind'], src), logo=v, new=e['h'], diff=round(d, 3), n=1, ok=d <= max(tol_level, px), at=(e['x'], e['y'])))
    if logo.get('slant') is not None and new.get('slant') is not None:
        d = abs(logo['slant']-new['slant'])
        rows.append(dict(what='lean of the uprights', logo=logo['slant'], new=new['slant'], diff=round(d, 1), n=1, ok=d <= tol_slant))
    return rows
