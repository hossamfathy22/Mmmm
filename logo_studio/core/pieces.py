"""A logo's own strokes as building pieces: every centre-line is cut where it touches the bar the word sits on (Arabic
letters join there), and each part is a piece with its own ink, its centre-line, its thickness along it, and a kind:
  stem   - a long, nearly straight upright
  loop   - a stroke that turns round on itself (more than 250 degrees)
  tooth  - a short upright between two contacts with the bar
  tail   - a long curve with a free end (a swash)
  arch   - a curve that rises and comes back to the bar
  join   - a stroke lying along the bar (it carries the word from letter to letter)
New letters are built from these pieces at their own size, so they keep the logo's hand: its curves, its pressure,
its ends."""
import numpy as np
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import unary_union
import cv2
from .geom import centrelines
from . import curves as CV
from .curves import level_of

# the colours of the kinds in the pieces picture (BGR), also the colours a designer draws a new word with
COL = dict(stem=(60, 140, 230), loop=(80, 190, 90), tooth=(230, 160, 40), tail=(200, 80, 200), arch=(80, 200, 220), join=(150, 150, 150))

def sheet_box(polys, pad=10):
    g = unary_union(list(polys.values())); x0, y0, x1, y1 = g.bounds
    return (x0-pad, y0-pad, x1+pad, y1+pad)

def _turn(P):
    d = np.diff(P, axis=0); a = np.unwrap(np.arctan2(d[:, 1], d[:, 0]))
    return float(np.degrees(np.abs(a[-1]-a[0]))) if len(a) > 1 else 0.0

def _kind(P, U, baseline, free_end):
    h = (baseline-P[:, 1])/U; L = float(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1)))/U
    turn = _turn(P); chord = np.linalg.norm(P[-1]-P[0])/U
    dx, dy = np.ptp(P[:, 0])/U, np.ptp(P[:, 1])/U
    if turn > 240 or (L > 0.8 and chord < 0.25*L):
        return 'loop'
    if h.max() < 0.4 and dx > 1.5*dy:
        return 'join'
    # a stem: long and upright for most of its length (its foot may curve into a join)
    up = np.abs(np.diff(P[:, 1]))/np.maximum(np.linalg.norm(np.diff(P, axis=0), axis=1), 1e-9) > 0.8
    if turn < 130 and L > 0.6 and (dy > 1.3*dx or up.mean() > 0.65):
        return 'stem'
    if free_end and L > 0.6 and turn >= 60:
        return 'tail'
    # a tooth: a short rise off the bar (and back down to it, or ending in the air), never higher than ~0.6 U
    if h.max() < 0.6 and ((dy > dx and L <= 0.9) or (min(h[0], h[-1]) < 0.4 and h.max()-max(h[0], h[-1]) > 0.1 and L <= 1.2)):
        return 'tooth'
    return 'arch'

def cut_at_bar(P, U, baseline, bar=0.32, min_len=0.15):
    """cut a centre-line where it comes down onto the bar (local lows within the bar's height)"""
    h = (baseline-P[:, 1])/U; idx = [0]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]/U
    w = max(int(len(P)*0.02), 3)
    for j in range(w, len(P)-w):
        if h[j] < bar and h[j] <= h[j-w:j+w+1].min()+1e-9 and s[j]-s[idx[-1]] > min_len and s[-1]-s[j] > min_len:
            idx.append(j)
    idx.append(len(P)-1)
    return [(a, b) for a, b in zip(idx[:-1], idx[1:]) if b > a+2]

def library(polys, U, baseline, m=None):
    """the logo's pieces: [{'id', 'kind', 'P' (centre-line), 'W' (thickness along it, U), 'ink' (polygon), 'length',
    'height' (top above the baseline), 'part'}]"""
    m = m or CV.measure(polys, U)
    raw = []
    for st in m['strokes']:
        P = np.asarray(st['P'], float); W = np.array([np.nan if w is None else w for w in st['W']], float)
        # a stroke that turns round on itself is a loop: one piece, not cut where its bottom touches the bar
        cuts = [(0, len(P)-1)] if _turn(P) > 240 else cut_at_bar(P, U, baseline)
        for a, b in cuts:
            free = (a == 0 and st['ends'][0] == 'end') or (b == len(P)-1 and st['ends'][1] == 'end')
            Q = P[a:b+1]; Wq = W[a:b+1]
            if np.sum(np.linalg.norm(np.diff(Q, axis=0), axis=1))/U < 0.12:
                continue
            raw.append(dict(part=st['part'], P=Q, W=Wq, free=free, stroke=id(st), a=a, b=b,
                            ends=[a == 0 and st['ends'][0] == 'end', b == len(P)-1 and st['ends'][1] == 'end']))
    # two neighbouring pieces of one stroke that together turn round on themselves are one loop (the bar cut it)
    i = 0
    while i < len(raw)-1:
        r, q = raw[i], raw[i+1]
        if r['stroke'] == q['stroke'] and r['b'] == q['a'] and _turn(np.vstack([r["P"], q["P"][1:]])) > 240:
            raw[i] = dict(part=r['part'], P=np.vstack([r['P'], q['P'][1:]]), W=np.r_[r['W'], q['W'][1:]], free=r['free'] or q['free'],
                          stroke=r['stroke'], a=r['a'], b=q['b'], ends=[r['ends'][0], q['ends'][1]])
            del raw[i+1]
        else:
            i += 1
    # the ink of each piece: the part's ink nearest to that piece's centre-line
    out = []
    for part, poly in polys.items():
        mine = [r for r in raw if r['part'] == part]
        if not mine:
            continue
        x0, y0, x1, y1 = poly.bounds; step = 0.5
        Wd, Hd = int((x1-x0)/step)+3, int((y1-y0)/step)+3
        to_px = lambda P: np.round((np.asarray(P)-[x0, y0])/step).astype(np.int32)
        mask = np.zeros((Hd, Wd), np.uint8)
        for q in ([poly] if poly.geom_type == 'Polygon' else list(poly.geoms)):
            cv2.fillPoly(mask, [to_px(q.exterior.coords)], 1)
            for hh in q.interiors:
                cv2.fillPoly(mask, [to_px(hh.coords)], 0)
        dist = []
        for r in mine:
            mm = np.ones((Hd, Wd), np.uint8); cv2.polylines(mm, [to_px(r['P'])], False, 0, 1)
            dist.append(cv2.distanceTransform(mm, cv2.DIST_L2, 5))
        owner = np.argmin(np.stack(dist), 0); owner[mask == 0] = -1
        for i, r in enumerate(mine):
            lm = (owner == i).astype(np.uint8)
            cs, _ = cv2.findContours(lm, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
            ink = unary_union([Polygon(c[:, 0, :]*step+[x0, y0]).buffer(0) for c in cs if len(c) >= 3])
            P = r['P']; ok = np.isfinite(r['W'])
            out.append(dict(id='p%02d' % len(out), part=part, kind=_kind(P, U, baseline, r['free']), P=P, W=r['W'], ink=ink,
                            length=round(float(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1))/U), 3),
                            height=round(float((baseline-P[:, 1].min())/U), 3), bottom=round(float((baseline-P[:, 1].max())/U), 3),
                            width=round(float(np.nanmedian(r['W'][ok])), 3) if ok.any() else None, turn=round(_turn(P), 1), free=bool(r['free']),
                            free_ends=[bool(e) for e in r['ends']]))
    return out

def sheet(polys, lib, U, baseline, SC=5, pad=10):
    """the library as a picture: every piece's ink in a colour for its kind, its centre-line and its id"""
    from .build import render_png
    col = COL
    g = unary_union(list(polys.values())); x0, y0, x1, y1 = g.bounds; box = (x0-pad, y0-pad, x1+pad, y1+pad)
    im = render_png([(g, (235, 235, 235))]+[(p['ink'], col[p['kind']]) for p in lib if not p['ink'].is_empty], box, scale=SC)
    q = lambda P: ((np.asarray(P)-[box[0], box[1]])*SC).astype(np.int32)
    for p in lib:
        cv2.polylines(im, [q(p['P'])], False, (30, 30, 30), 2, cv2.LINE_AA)
        c = q(p['P'][len(p['P'])//2]); cv2.putText(im, '%s %s' % (p['id'], p['kind']), (int(c[0])+4, int(c[1])-4), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 0), 2, cv2.LINE_AA)
    by = int((baseline-box[1])*SC); cv2.line(im, (0, by), (im.shape[1], by), (120, 200, 120), 1)
    return im

# ---------------------------------------------------------------- a new word from the logo's own pieces
# which logo piece may stand in for a reference piece, best first
STAND_IN = dict(stem=['stem', 'tooth', 'tail'], loop=['loop', 'arch', 'tail'], tooth=['tooth', 'stem', 'arch'],
                tail=['tail', 'arch', 'loop'], arch=['arch', 'tail', 'tooth'], join=[])

def chain(strokes, U, tol=0.06, straight=150.0):
    """centre-lines that run on through a junction (the stroke goes straight on, another one branches off) made one:
    the pair at each junction that continues best, if it bends less than 180-straight degrees"""
    S = [dict(P=np.asarray(st['P'], float), ends=list(st['ends'])) for st in strokes]
    def out_dir(P, at_end):
        Q = P[::-1] if at_end else P; k = min(len(Q)-1, max(3, len(Q)//6)); v = Q[k]-Q[0]
        return v/max(np.linalg.norm(v), 1e-9)
    while True:
        best = None
        for i in range(len(S)):
            for j in range(i+1, len(S)):
                for ei in (0, 1):
                    for ej in (0, 1):
                        if S[i]['ends'][ei] != 'junction' or S[j]['ends'][ej] != 'junction':
                            continue
                        a, b = S[i]['P'][-1 if ei else 0], S[j]['P'][-1 if ej else 0]
                        if np.linalg.norm(a-b) > tol*U:
                            continue
                        ang = np.degrees(np.arccos(np.clip(np.dot(out_dir(S[i]['P'], ei), out_dir(S[j]['P'], ej)), -1, 1)))
                        if ang >= straight and (best is None or ang > best[0]):
                            best = (ang, i, j, ei, ej)
        if best is None:
            return S
        _, i, j, ei, ej = best
        A = S[i]['P'] if ei else S[i]['P'][::-1]; B = S[j]['P'][::-1] if ej else S[j]['P']
        ea = S[i]['ends'][1-ei]; eb = S[j]['ends'][1-ej]
        S[i] = dict(P=np.vstack([A, B[1:]]), ends=[ea, eb]); del S[j]

def _out_dir(P, at_end, k=4):
    """the direction a centre-line leaves by at one of its ends (outwards)"""
    P = np.asarray(P, float); Q = P[::-1] if at_end else P
    k = min(k, len(Q)-1); v = Q[0]-Q[k]
    return v/max(np.linalg.norm(v), 1e-9)

def _trim(P, at_end, d):
    """a centre-line shortened by d at one end"""
    P = np.asarray(P, float); Q = P[::-1] if at_end else P
    sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]
    Q = Q[sl >= d] if (sl >= d).sum() >= 3 else Q
    return Q[::-1] if at_end else Q

def smooth_join(Pa, ea, Pb, eb, n=16):
    """the join between two letters as a curve that leaves the first stroke the way it was going and enters the
    second the way it goes on (a straight segment between two ends at different heights and angles kinks)"""
    a, b = np.asarray(Pa, float)[-1 if ea else 0], np.asarray(Pb, float)[-1 if eb else 0]
    ta, tb = _out_dir(Pa, ea), -_out_dir(Pb, eb); m = float(np.linalg.norm(b-a))
    t = np.linspace(0, 1, n)[:, None]
    h00, h10, h01, h11 = 2*t**3-3*t**2+1, t**3-2*t**2+t, -2*t**3+3*t**2, t**3-t**2
    return h00*a+h10*m*ta+h01*b+h11*m*tb

def ref_pieces(letters, U, baseline, cut=True, smooth_joins=False):
    """the reference word's centre-lines cut and named the same way as the logo's: [{'id', 'char', 'letter', 'kind',
    'P', 'ends' (what each end of the piece meets: 'end' free, 'joint' another piece)}]. cut=False keeps each stroke
    whole (a word drawn with the logo's pen: no piece boundaries to swell at)"""
    out = []
    for li, l in enumerate(letters):
        for st in chain(l['strokes'], U):
            P = st['P']
            cuts = [(0, len(P)-1)] if (_turn(P) > 240 or not cut) else cut_at_bar(P, U, baseline)
            for a, b in cuts:
                Q = P[a:b+1]
                if np.sum(np.linalg.norm(np.diff(Q, axis=0), axis=1))/U < 0.15:
                    continue                                                      # forks at the reference's junctions
                ends = ['end' if (a == 0 and st['ends'][0] == 'end') else 'joint', 'end' if (b == len(P)-1 and st['ends'][1] == 'end') else 'joint']
                out.append(dict(id='r%02d' % len(out), char=l['char'], letter=li, P=Q, ends=ends,
                                kind=_kind(Q, U, baseline, 'end' in ends), length=round(float(np.sum(np.linalg.norm(np.diff(Q, axis=0), axis=1))/U), 3),
                                height=round(float((baseline-Q[:, 1].min())/U), 3)))
    # letters that the reference joins (their bodies touch): the nearest free ends of the two tied by a join, drawn
    # with the logo's thickness (each letter's centre-line stops short of the edge where its glyph meets the next)
    withb = [k for k in range(len(letters)) if letters[k]['body'] is not None]     # dots-only glyphs are not letters
    for li, lj in zip(withb[:-1], withb[1:]):
        A, B = letters[li]['body'], letters[lj]['body']
        if A.distance(B) > 0.05*U:
            continue
        best = None
        for ra in [r for r in out if r['letter'] == li]:
            for ea in (0, 1):
                for rb in [r for r in out if r['letter'] == lj]:
                    for eb in (0, 1):
                        if len(ra['char']) > 1 or len(rb['char']) > 1:
                            continue                                              # a bridge already made is not tied again
                        d = np.linalg.norm(ra['P'][-1 if ea else 0]-rb['P'][-1 if eb else 0])
                        # a free end is where a letter is left open for the next; an end at the letter's own junction
                        # (ط's foot) serves when there is none
                        pen = d+0.25*U*((ra['ends'][ea] != 'end')+(rb['ends'][eb] != 'end'))
                        if d < 0.6*U and (best is None or pen < best[0]):
                            best = (pen, ra, ea, rb, eb)
        if best is None:
            continue
        _, ra, ea, rb, eb = best
        a, b = ra['P'][-1 if ea else 0], rb['P'][-1 if eb else 0]
        ra['ends'][ea] = rb['ends'][eb] = 'joint'
        if smooth_joins:
            # a step in height between the two letters spread over a longer run: the join starts a little inside
            # each stroke (a short steep bridge would be drawn thick by a pen that is thin across and thick on a slope)
            for r_, e_ in ((ra, ea), (rb, eb)):
                if r_['length'] > 0.8:
                    r_['P'] = _trim(r_['P'], e_, 0.25*U)
                    r_['length'] = round(float(np.sum(np.linalg.norm(np.diff(r_['P'], axis=0), axis=1))/U), 3)
            a, b = ra['P'][-1 if ea else 0], rb['P'][-1 if eb else 0]
            P = smooth_join(ra['P'], ea, rb['P'], eb)
        else:
            P = np.linspace(a, b, 12)
        out.append(dict(id='r%02d' % len(out), char=ra['char']+rb['char'], letter=li, P=P, ends=['joint', 'joint'],
                        kind='join', length=round(float(np.linalg.norm(b-a)/U), 3), height=round(float((baseline-min(a[1], b[1]))/U), 3)))
    return out

def _resample(P, n=40):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n)
    return np.c_[np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])]

def fit(src, dst, scale=(0.8, 1.25), rot=25.0, rev_only=None):
    """the move (turn, scale within limits, shift) that lays centre-line src on dst, either way round; returns
    (a, b, d, e, xoff, yoff) for shapely's affine_transform, the mean distance left, and whether src was reversed"""
    best = None
    D = _resample(dst)
    for rev in ((False, True) if rev_only is None else (rev_only,)):
        S = _resample(src[::-1] if rev else src)
        cs, cd = S.mean(0), D.mean(0); A, B = S-cs, D-cd
        H = A.T @ B; Uu, sv, Vt = np.linalg.svd(H); R = (Uu @ Vt).T
        if np.linalg.det(R) < 0:
            Vt[-1] *= -1; R = (Uu @ Vt).T
        ang = np.degrees(np.arctan2(R[1, 0], R[0, 0]))
        ang = float(np.clip(ang, -rot, rot)); c, si = np.cos(np.radians(ang)), np.sin(np.radians(ang)); R = np.array([[c, -si], [si, c]])
        k = float(np.sum(sv)/max(np.sum(A**2), 1e-9)); k = float(np.clip(k, *scale))
        M = k*R; t = cd-M @ cs
        res = float(np.mean(np.linalg.norm(S @ M.T+t-D, axis=1)))
        if best is None or res < best[1]:
            best = ((M[0, 0], M[0, 1], M[1, 0], M[1, 1], t[0], t[1]), res, rev, k)
    return best

def propose(rp, lib, U):
    """for every reference piece the logo piece that stands in for it: the same kind first, then the nearest in length
    and height and the best fit of the centre-lines; joins are drawn with the logo's thickness rules"""
    out = {}
    for r in rp:
        cands = []
        for rank_, kind in enumerate([r['kind']] if r.get('given') else STAND_IN[r['kind']]):
            for q in lib:
                if q['kind'] != kind:
                    continue
                _, res, _, _ = fit(np.asarray(q['P']), r['P'])
                cands.append((rank_+abs(np.log(max(r['length'], 0.05)/max(q['length'], 0.05)))+abs(r['height']-q['height'])+res/U, q['id']))
        if r.get('given') and not cands:
            out[r['id']] = None; continue
        out[r['id']] = min(cands)[1] if cands else None
    return out

def _frame(P):
    t = np.gradient(P, axis=0); t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    return t, np.c_[-t[:, 1], t[:, 0]]

def warp(ink, P, P2, across=None):
    """the ink carried from centre-line P to centre-line P2 (same number of points, matched along their length): every
    point of the outline keeps its distance across the stroke and its place along it, so the thickness and the ends
    keep their shape while the stroke follows the new path"""
    from scipy.spatial import cKDTree
    from shapely.geometry import Polygon as Pg
    tree = cKDTree(P); t1, n1 = _frame(P); t2, n2 = _frame(P2)
    def mv(cs):
        C = np.asarray(cs)[:, :2]; _, i = tree.query(C); v = C-P[i]
        a, b = np.sum(v*t1[i], 1), np.sum(v*n1[i], 1)
        if across is not None:
            b = b*across[i]                                                       # thickness brought to the new direction's
        return P2[i]+a[:, None]*t2[i]+b[:, None]*n2[i]
    out = []
    for q in getattr(ink, 'geoms', [ink]):
        if q.geom_type != 'Polygon' or q.is_empty:
            continue
        q = q.segmentize(1.0)
        out.append(Pg(mv(q.exterior.coords), [mv(h.coords) for h in q.interiors]).buffer(0))
    return unary_union(out)

def _fill(W):
    W = np.asarray(W, float); ok = np.isfinite(W)
    if not ok.any():
        return None
    x = np.arange(len(W)); return np.interp(x, x[ok], W[ok])

def place(q, r, U, keep=0.5, n=200, m=None, pressure=False, gain=1.0):
    """a logo piece laid on a reference piece: it follows the reference's path end to end (the structure), keeps its own
    thickness and ends (the hand), and keeps part of its own curve (keep: 0 the reference's path, 1 the piece's own
    curve bent to the reference's ends; less where the piece fits the reference badly)"""
    # the piece's free end goes where the new stroke has its free end (a brush end belongs at an end, not at a joint)
    fe, re_ = q.get('free_ends', [False, False]), r['ends']
    want = None
    if fe[0] != fe[1] and (re_[0] == 'end') != (re_[1] == 'end'):
        want = fe[0] != (re_[0] == 'end')
    T, res, rev, k = fit(np.asarray(q['P']), r['P'], rev_only=want)
    P = np.asarray(q['P'], float)
    if rev:
        P = P[::-1]
    P = _resample(P, n); R = _resample(r['P'], n)
    L = P @ np.array([[T[0], T[2]], [T[1], T[3]]])+[T[4], T[5]]                 # the piece's own curve laid along the reference
    t = np.linspace(0, 1, n)[:, None]; d = L-R; d = d-((1-t)*d[0]+t*d[-1])
    kp = keep*float(np.clip(1-res/(0.3*U), 0, 1))
    P2 = R+kp*d
    # the logo's thickness rule: the piece is as thick as the logo's pen makes a stroke going its new way (a piece turned
    # from its own direction would carry the wrong thickness); pressure=True keeps the piece's own pressure on top
    across = None
    W = _fill(q['W'])
    if m is not None and W is not None:
        Wr = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(W)), W[::-1] if rev else W)
        D2 = np.array([CV._dir(P2, j) for j in range(n)]); D1 = np.array([CV._dir(P, j) for j in range(n)])
        # the logo's rule: its pen in the stroke's new direction, its swelling along the stroke (the piece's own ends keep
        # their shape beyond the centre-line); pressure=True keeps the piece's own pressure on top
        t1 = np.array([CV.table_width(m['table'], dd) for dd in D1]); t2 = np.array([CV.table_width(m['table'], dd) for dd in D2])
        tgt = t2.copy()
        sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P2, axis=0), axis=1))]; Lp = sl[-1]
        if m.get('swell') and Lp > 0.6*U:
            c = (np.arange(10)+0.5)/10; tgt = tgt*np.interp(sl/Lp, np.r_[0, c, 1], np.r_[m['swell'][0], m['swell'], m['swell'][-1]])
        if pressure:
            mid = (sl > 0.2*Lp) & (sl < 0.8*Lp)
            tgt = tgt*float(np.median((Wr/np.maximum(t1, 1e-6))[mid])) if mid.any() else tgt
        if not np.isscalar(gain):                                                    # a correction for each direction
            tgt = tgt*np.array([CV.table_width(dict(width=list(gain), step=180/len(gain)), dd) for dd in D2]); gain = 1.0
        across = np.clip(gain*tgt/np.maximum(Wr, 1e-6), 0.5, 2.0)
    return warp(q['ink'], P, P2, across), P2, dict(rev=bool(rev), fit=round(res/U, 3), keep=round(kp, 2), stretch=round(float(np.sum(np.linalg.norm(np.diff(R, axis=0), axis=1))/max(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1)), 1e-9)), 2))

def own_ink(r):
    """a letter of the logo itself in the new word: its own ink, carried by whatever moved its centre-line (shift, lean,
    levels: the least-squares affine move of its centre-line)"""
    from shapely import affinity
    P0, P1 = np.asarray(r['P0'], float), np.asarray(r['P'], float)
    X = np.c_[P0, np.ones(len(P0))]; A, *_ = np.linalg.lstsq(X, P1, rcond=None)
    return affinity.affine_transform(r['ink0'], [A[0, 0], A[1, 0], A[0, 1], A[1, 1], A[2, 0], A[2, 1]])

def compose(rp, lib, m, U, choice, seam=0.15, pressure=False, keep=0.5, gain=1.0, joint_ends=False):
    """the word: every reference piece replaced by its logo piece (its own ink and curve, laid along the reference's
    piece and bent to meet its ends), the pieces with no stand-in (joins) drawn with the logo's thickness rules"""
    by = {q['id']: q for q in lib}
    ink, placed = [], []
    for r in rp:
        if r.get('ink0') is not None:
            ink.append(own_ink(r)); placed.append(dict(ref=r['id'], piece='own')); continue
        c = choice.get(r['id'])
        if c == 'skip':
            placed.append(dict(ref=r['id'], piece='skip')); continue               # the designer dropped this piece
        q = by.get(c)
        if q is None:
            ink.append(CV.stroke_ink(r['P'], m, U, ends=r['ends'] if joint_ends else None)); placed.append(dict(ref=r['id'], piece=None)); continue
        g, P2, info = place(q, r, U, keep=r.get('keep', keep), m=m, pressure=pressure, gain=gain)
        # a free end where the piece itself was cut (both its ends met other strokes in the logo): the cut trimmed
        # off and a round end drawn in the logo's pen instead
        fe = q.get('free_ends', [False, False]); rev = info.get('rev', False)
        sl2 = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P2, axis=0), axis=1))]/U
        caps = []
        for e, sel in ((0, sl2 <= 0.25), (1, sl2 >= sl2[-1]-0.25)):
            if r['ends'][e] == 'end' and not fe[(1-e) if rev else e] and sel.sum() >= 3:
                j = int(np.argmin(np.abs(sl2-(0.12 if e == 0 else sl2[-1]-0.12))))
                t = P2[min(j+1, len(P2)-1)]-P2[max(j-1, 0)]; t = t/max(np.linalg.norm(t), 1e-9)
                if e == 0:
                    t = -t                                                    # pointing out of the stroke at this end
                n_ = np.array([-t[1], t[0]]); c = P2[j]; R = U
                g = g.difference(Polygon([c+n_*R, c+n_*R+t*R, c-n_*R+t*R, c-n_*R]))
                caps.append(CV.stroke_ink(P2[sel], m, U, swell=False))
        ink.append(unary_union([g]+caps)); placed.append(dict(ref=r['id'], piece=q['id'], **info))
        # where the piece meets another: the last stretch of the reference's path drawn with the logo's thickness, so
        # the pieces' cut ends close on each other
        sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(r['P'], axis=0), axis=1))]/U
        for e, sel in ((0, sl <= seam), (1, sl >= sl[-1]-seam)):
            if r['ends'][e] == 'joint' and sel.sum() >= 3:
                ink.append(CV.stroke_ink(r['P'][sel], m, U, swell=False))
    return unary_union(ink).buffer(0), placed

def word_sheet(geom, rp, placed, lib, U, baseline, SC=4, pad=10):
    """the composed word, each reference piece in the colour of the kind of logo piece standing in for it, with the
    reference's centre-lines and the pieces' ids"""
    from .build import render_png
    col = COL
    x0, y0, x1, y1 = geom.bounds; box = (x0-pad, y0-pad, x1+pad, y1+pad)
    im = render_png([(geom, (40, 40, 40))], box, scale=SC)
    q = lambda P: ((np.asarray(P)-[box[0], box[1]])*SC).astype(np.int32)
    by = {p['id']: p for p in lib}
    for r, pl in zip(rp, placed):
        c = col[by[pl['piece']]['kind']] if pl['piece'] in by else (150, 150, 150)
        cv2.polylines(im, [q(r['P'])], False, c, 3, cv2.LINE_AA)
        mid = q(r['P'][len(r['P'])//2])
        cv2.putText(im, '%s>%s' % (r['id'], pl['piece'] or 'pen'), (int(mid[0])+4, int(mid[1])-4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 200), 2, cv2.LINE_AA)
    yb = int((baseline-box[1])*SC); cv2.line(im, (0, yb), (im.shape[1], yb), (120, 200, 120), 1)
    return im


# ---------------------------------------------------------------- the designer's drawing as the structure
def drawing_pieces(strokes, U, baseline, text=''):
    """the designer's strokes (in the logo's coordinates) as the new word's pieces: the kind from the stroke's colour
    (else from its shape), each end free or tied to another stroke, the path followed exactly (keep 0: the designer
    drew the structure); the strokes grouped into letters right to left (a stroke lying within another's width is
    the same letter: ط's upright in its bowl), named by the text"""
    from .drawing import kind_of
    from shapely.geometry import LineString
    lines = [LineString(s['P']) for s in strokes]
    rp = []
    for i, s in enumerate(strokes):
        P = np.asarray(s['P'], float); ends = []
        for e in (P[0], P[-1]):
            near = any(lines[j].distance(Point(e)) < max(s['width_U'], 0.12)*U for j in range(len(strokes)) if j != i)
            ends.append('joint' if near else 'end')
        k = kind_of(s.get('rgb'))
        rp.append(dict(id='d%02d' % i, P=P, ends=ends, kind=k or _kind(P, U, baseline, 'end' in ends), given=k is not None, keep=0.0,
                       length=round(float(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1))/U), 3),
                       height=round(float((baseline-P[:, 1].min())/U), 3), char=''))
    # letters: right to left; a stroke whose width lies mostly within another's belongs to it
    order = sorted(range(len(rp)), key=lambda i: -rp[i]['P'][:, 0].max())
    groups = []
    for i in order:
        a0, a1 = rp[i]['P'][:, 0].min(), rp[i]['P'][:, 0].max()
        for g in groups:
            b0, b1 = min(rp[j]['P'][:, 0].min() for j in g), max(rp[j]['P'][:, 0].max() for j in g)
            if min(a1, b1)-max(a0, b0) > 0.7*min(a1-a0, b1-b0):
                g.append(i); break
        else:
            groups.append([i])
    letters = [c for c in text if not c.isspace()]
    for li, g in enumerate(groups):
        for i in g:
            rp[i]['letter'] = li; rp[i]['char'] = letters[li] if li < len(letters) else '?'
    order_ids = [i for g in groups for i in g]
    return [rp[i] for i in order_ids], groups

def move_paths(rp, moves, U, reach=0.5, sigma=0.4, damp=1.0, baseline=None):
    """the paths stretched up or down so that a top or bottom comes to the logo's level: the part of the letter between
    that top (or bottom) and reach U into the letter moves evenly less towards the inside (no dent in the curve), and
    less with the sideways distance from it, so strokes that meet move together.
    moves: [(x, y, dy, kind)] with y the centre-line point of the top or bottom (drawing units, y down)"""
    if not moves:
        return rp
    allP = np.vstack([np.asarray(r['P'], float) for r in rp])
    C = []
    for x, y, d, kind in moves:
        q = allP[np.argmin(np.hypot(allP[:, 0]-x, allP[:, 1]-y))]               # fastened to the nearest path point
        C.append((q[0], q[1], damp*d, kind))
    out = []
    for r in rp:
        P = np.asarray(r['P'], float); num = np.zeros(len(P)); den = np.zeros(len(P))
        for cx, cy, d, kind in C:
            wx = np.exp(-(P[:, 0]-cx)**2/(2*(sigma*U)**2))
            # y down: a top is the smallest y; the band runs from it reach U down into the letter (a bottom: up)
            wy = np.clip(((cy+reach*U)-P[:, 1])/(reach*U), 0, 1) if kind == 'top' else np.clip((P[:, 1]-(cy-reach*U))/(reach*U), 0, 1)
            num += wx*wy*d; den += wx
        out.append(dict(r, P=np.c_[P[:, 0], P[:, 1]+num/np.maximum(1.0, den)]))
    return out

def fit_levels(rows, U, scale=(0.9, 1.1)):
    """one vertical shift and scale for the whole word (height h -> a*h + b, h in U above the baseline) that best
    brings all its tops and bottoms to their levels at once: what most of them share (the reference sitting higher
    or lower than the logo) is corrected for the whole word, so a long straight stroke stays straight"""
    pts = [(r['new'], r['logo']) for r in rows if r['what'].split(' (')[0] in ('top level', 'bottom level') and r.get('logo') is not None]
    if not pts:
        return 1.0, 0.0
    h, t = np.array(pts, float).T
    if len(pts) >= 3 and np.ptp(h) > 0.3:
        a, b = np.polyfit(h, t, 1)
        a = float(np.clip(a, *scale)); b = float(np.median(t-a*h))
    else:
        a, b = 1.0, float(np.median(t-h))
    return a, b

def level_paths(rp, a, b, baseline, U):
    """every path's heights mapped h -> a*h + b"""
    out = []
    for r in rp:
        P = np.asarray(r['P'], float); h = (baseline-P[:, 1])/U
        out.append(dict(r, P=np.c_[P[:, 0], baseline-(a*h+b)*U]))
    return out

def lean_paths(rp, k, baseline):
    """the paths leaned: every point moved sideways by k times its height above the baseline (k > 0 leans right)"""
    return [dict(r, P=np.c_[np.asarray(r['P'])[:, 0]+k*(baseline-np.asarray(r['P'])[:, 1]), np.asarray(r['P'])[:, 1]]) for r in rp]

def logo_dot_gaps(dot_parts, logo_body, U):
    """how far the logo's dots sit from its strokes, above and below"""
    from .recheck import dot_gaps
    g = dot_gaps(logo_body, list((dot_parts or {}).values()), U)
    pick = lambda w: [x['gap'] for x in g if x['where'] == w]
    return (float(np.median(pick('above')))*U if pick('above') else None, float(np.median(pick('below')))*U if pick('below') else None)

def drawing_dots(rp, groups, dot_parts, logo_body, U):
    """the logo's own dots over the letters that have them, as far above the letter as the logo's dots sit above its
    strokes"""
    from shapely import affinity
    from shapely.geometry import box
    from .curves import DOTS
    above, below = logo_dot_gaps(dot_parts, logo_body, U)
    gap = above if above is not None else (below if below is not None else 0.1*U)     # the dots of these letters sit above
    two, three = (dot_parts or {}).get(2), (dot_parts or {}).get(3)
    out = []
    by_letter = {}
    for r in rp:
        by_letter.setdefault(r['letter'], []).append(r)
    for li, rs in by_letter.items():
        n = DOTS.get(rs[0]['char'])
        src = three if n == 3 and three is not None else two
        if not n or src is None:
            continue
        if n == 1:
            src = affinity.scale(src, 0.45, 1.0, origin='centroid')
        P = np.vstack([r['P'] for r in rs]); cx = (P[:, 0].min()+P[:, 0].max())/2
        # the top of the letter under the dots (not a tall upright beside them)
        mid = P[np.abs(P[:, 0]-cx) < 0.25*U]; top = (mid if len(mid) else P)[:, 1].min()-0.09*U
        b = src.bounds
        out.append(affinity.translate(src, cx-(b[0]+b[2])/2, top-gap-b[3]))
    return out


def drawing_extremes(strokes, U, baseline):
    """the tops and bottoms of the designer's own strokes (each drawn as wide as it was drawn)"""
    m = dict(strokes=[])
    for st in strokes:
        P = np.asarray(st['P'], float); n = len(P)
        D = [CV._dir(P, j) for j in range(n)]
        m['strokes'].append(dict(P=P.tolist(), W=[st.get('width_U', 0.18)]*n, D=D, ends=['end', 'end']))
    ext = CV.extremes(m, dict(width=[0.18]*12), U, baseline)
    ink = unary_union([LineString(np.asarray(st['P'])).buffer(st.get('width_U', 0.18)*U/2) for st in strokes])
    return CV.ink_extremes(ext, ink, U, baseline)

def guide_levels(draw_ext, guides, logo_ext, U, on=0.09, near=0.35, capture=0.15):
    """a level function for the new word: a top or bottom whose stroke in the designer's drawing sat on one of the
    designer's guide lines goes, with every other point on that line, to the logo's level nearest to the line"""
    on_line = []
    for d in draw_ext:
        g = min(guides, key=lambda g: abs(g-d['h'])) if guides else None
        if g is not None and abs(g-d['h']) <= on:
            on_line.append((d, g))
    # "on the line": within half a drawn stroke of it (a round end crosses the line it was drawn to)
    def fn(e):
        c = [(np.hypot(d['x']-e['x'], d['y']-e['y']), g) for d, g in on_line
             if d['kind'] == e['kind'] and abs(d['h']-e['h']) <= capture]
        c = [t for t in c if t[0] <= near*U]
        if not c:
            return None
        g = min(c)[1]
        v = level_of(g, e['kind'], logo_ext, capture)
        return (v, ' (your guide)') if v is not None else None              # no level of that kind in the logo there
    return fn
