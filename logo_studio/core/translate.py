"""A reference letter in the logo's vocabulary: the reference decides the structure (which strokes, where the loop is,
where the stem stands, where it joins); the logo decides every number.

  1. the reference word is set on the logo's baseline, scaled so its alif is as tall as the logo's, widened by the
     logo's proportion, and leaned like the logo's verticals;
  2. each centre-line is cut into straight pieces; each piece takes the nearest of the logo's stroke directions
     (a near minor family if one is close, otherwise the nearest main family), and neighbouring pieces meet where
     their lines cross: a round bowl becomes the logo's box;
  3. horizontal pieces go onto the logo's levels of horizontal strokes, free ends of uprights onto the logo's top
     levels;
  4. every piece is drawn with the logo's stroke width; free ends are cut like the logo's (a horizontal's end along
     the lean, an upright's end level);
  5. the outline is drawn again with the logo's families (edge directions, widths, corner radii by kind and turn)."""
import numpy as np
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
from shapely import affinity
from .geom import centrelines
from . import outline as OL

def _ang(v):
    a = np.degrees(np.arctan2(-v[1], v[0])) % 180
    return float(a-180 if a > 135 else a)

def _ad(a, b):
    return abs(((a-b)+90) % 180-90)

def _rdp(P, eps):
    if len(P) < 3:
        return P
    a, b = P[0], P[-1]; ab = b-a; L = np.linalg.norm(ab)
    d = np.abs(ab[0]*(P[:, 1]-a[1])-ab[1]*(P[:, 0]-a[0]))/L if L > 1e-9 else np.linalg.norm(P-a, axis=1)
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.vstack([_rdp(P[:i+1], eps)[:-1], _rdp(P[i:], eps)])
    return np.array([a, b])

def _inter(c1, u1, c2, u2):
    M = np.array([u1, -u2]).T
    if abs(np.linalg.det(M)) < 1e-6:
        return None
    t = np.linalg.solve(M, c2-c1); return c1+u1*t[0]

def vocabulary(logo_polys, U, baseline, m=None, main_share=0.15):
    """the logo's words: stroke directions (main and minor families), width, levels of horizontal strokes, top levels"""
    m = m or OL.measure(logo_polys, U)
    fam = m['families']; angs = [f for f in fam['edge_angles'] if f['n'] >= 2]
    main = [f['mean'] for f in angs if f['share'] >= main_share]; minor = [f['mean'] for f in angs if f['share'] < main_share]
    W = max((f for f in fam['widths'] if f['n'] >= 2), key=lambda f: f['weight'])['mean']
    hc = [(baseline-p['at'][1])/U for p in m['pairs'] if abs(p['angle']) < 3]
    levels = [f['mean'] for f in OL.clusters(hc, gap=0.05)] if hc else [W/2]
    he = [((baseline-e['c'][1])/U, e['length']) for e in m['edges'] if abs(e['angle']) < 3 and e['length'] > 0.05]
    edge_levels = [f['mean'] for f in OL.clusters([h for h, _ in he], [l for _, l in he], gap=0.04)]
    vert = [a for a in main if a > 45]
    return dict(main=main, minor=minor, width=W, levels=sorted(levels), edge_levels=sorted(edge_levels),
                lean=(90-vert[0]) if vert else 0.0, families=fam, measure=m)

def role_kind(a, voc, near=8.0):
    """a piece's kind by its direction: 'h' or 'v' when it lies near one of the logo's main directions (horizontal,
    upright at the logo's lean), otherwise 'd' (a slanting stroke: the kaf's rising stroke, a slanted join)"""
    f = min(voc['main'], key=lambda m: _ad(a, m))
    if _ad(a, f) <= near:
        return 'v' if f > 45 else 'h'
    return 'd'

def box_kind(sk, U, baseline, voc, poly=None):
    """'counter': a closed box (a counter in the glyph: the meem's head, the fa's, the sad's); 'bar': a box open on one
    side (a horizontal stroke above the connection band with no counter: the kaf's middle); 'open': neither"""
    if poly is not None:
        for q in getattr(poly, 'geoms', [poly]):
            if q.geom_type == 'Polygon' and any(Polygon(r).area > (0.1*U)**2 for r in q.interiors):
                return 'counter'
    return 'bar' if has_box(sk, U, baseline, voc) else 'open'

def box_width(widths, kind):
    """the learnt width for a letter of this kind; a box of a kind the logo does not show takes the other box's"""
    if kind == 'open':
        return 1.0
    other = 'bar' if kind == 'counter' else 'counter'
    return float(widths.get(kind) or widths.get(other) or 1.0)

def has_box(sk, U, baseline, voc, poly=None):
    """a letter with a box: a closed counter in its glyph (the meem's head, the fa's, the ta marbuta's: a round head
    has no straight top to find), or a horizontal stroke above the connection band (the kaf's middle)"""
    if poly is not None:
        for q in getattr(poly, 'geoms', [poly]):
            if q.geom_type == 'Polygon' and any(Polygon(r).area > (0.1*U)**2 for r in q.interiors):
                return True
    for e in sk:
        P = np.asarray(e['P'], float)
        for a, b in zip(P[:-1], P[1:]):
            if np.linalg.norm(b-a) >= 0.3*U and role_kind(_ang(b-a), voc) == 'h' and (baseline-(a[1]+b[1])/2)/U > 0.45:
                return True
    return False

def free_ends(sk, U, baseline, others=(), join_below=0.5, spur=0.3):
    """ends by what meets them: an end that no other centre-line reaches is free ('end'), or a join when it is low
    and touches another letter. (A centre-line pruned of its spurs can keep 'junction' at an end nothing else meets,
    like the top of the kaf's rising stroke; and a high free end near the next letter is not a join.) A piece left
    with one free end and shorter than spur U is a spur (a serif, a corner of a cut end), as skeleton() drops them:
    dropped, and the ends are read again."""
    while True:
        pts = [(i, k, np.asarray(e['P'][0 if k == 0 else -1], float)) for i, e in enumerate(sk) for k in (0, 1)]
        for i, k, p in pts:
            if any(np.linalg.norm(p-q) < 0.1*U for j, m, q in pts if (j, m) != (i, k)):
                continue
            low = (baseline-p[1])/U < join_below
            sk[i]['ends'][k] = 'join' if (low and any(o.distance(Point(*p)) < 0.35*U for o in others)) else 'end'
        L = [float(np.sum(np.linalg.norm(np.diff(np.asarray(e['P'], float), axis=0), axis=1)))/U for e in sk]
        drop = [i for i, e in enumerate(sk) if e['ends'].count('end') == 1 and 'join' not in e['ends'] and L[i] < spur] if len(sk) > 1 else []
        if not drop:
            return _trim_bent_ends(sk, U)
        sk = [e for i, e in enumerate(sk) if i != min(drop, key=lambda i: L[i])]          # the shortest first, then read again

def _trim_bent_ends(sk, U, short=0.35, turn=25.0):
    """a free end whose last stretch is short and turns away from the stroke has bent into a corner of the cut end
    (the medial axis of a flat end runs to its corners; how far depends on the width the reference is drawn at): the
    stroke ends where it was still straight, and is carried out from there"""
    for e in sk:
        for which in (0, 1):
            P = np.asarray(e['P'], float)
            if e['ends'][which] != 'end' or len(P) < 3:
                continue
            Q = P if which == 1 else P[::-1]
            a, b, c = Q[-3], Q[-2], Q[-1]
            u, v = b-a, c-b
            if np.linalg.norm(v) < short*U and np.degrees(np.arccos(np.clip(u@v/(np.linalg.norm(u)*np.linalg.norm(v)+1e-12), -1, 1))) > turn:
                Q = Q[:-1]; e['P'] = Q if which == 1 else Q[::-1]
    return sk

def ink_top(ink, p, W, baseline, U):
    """the height of the ink's top around a free end of its centre-line (U above the baseline)"""
    near = ink.intersection(Point(*np.asarray(p, float)).buffer(0.6*W))
    return None if near.is_empty else float((baseline-near.bounds[1])/U)

def end_direction(P, which, U, skip=0.3, reach=0.5):
    """the direction a centre-line arrives at its end, read between skip U and skip+reach U back along it (the
    centre-line's last stretch bends into the corners of a cut end); a short one is read from end to end"""
    P = np.asarray(P, float)
    Q = (P if which == 1 else P[::-1])[::-1]                                     # from the end backwards
    seg = np.linalg.norm(np.diff(Q, axis=0), axis=1); s = np.r_[0, np.cumsum(seg)]
    if s[-1] < (skip+reach)*U:
        return Q[0]-Q[-1]
    at = lambda d: np.array([np.interp(d, s, Q[:, 0]), np.interp(d, s, Q[:, 1])])
    return at(skip*U)-at((skip+reach)*U)

def level_below(h, voc, below=0.1, above=0.02):
    """a learnt top height onto the logo's own level for it: the nearest of the logo's top levels from a little below
    it to just above. The rules read a top from the ink's highest point; the logo's levels are its flat edges, and a top
    cut aslant (a tooth) stands at its level with one corner and above it with the other"""
    cand = [x for x in voc.get('edge_levels') or [] if h-below <= x <= h+above]
    return min(cand, key=lambda x: abs(x-h)) if cand else h

def role_map(curve, h):
    """a learnt height map [[reference height, logo height], ...] read at h: between its points along the line,
    below them in proportion, above them by the highest point's shift"""
    if not curve:
        return h
    xs = [c[0] for c in curve]; ys = [c[1] for c in curve]
    if h <= xs[0]:
        return h*ys[0]/xs[0] if xs[0] > 1e-6 else h
    if h >= xs[-1]:
        return h+(ys[-1]-xs[-1])
    return float(np.interp(h, xs, ys))

def _snap_dir(a, voc, near=4.0):
    cand = [(abs(_ad(a, f)), f) for f in voc['minor']+voc['main']]
    d, f = min(cand)
    if d <= near:
        return f
    return min(voc['main'], key=lambda f: _ad(a, f))

def skeleton(poly, U, eps=0.1, prune=0.08, spur=0.3, others=()):
    """the reference letter's centre-lines as straight pieces: [{'P': polyline, 'ends': [...]}]; short spurs
    (serifs, hooks, tails: a free end on a piece shorter than spur U joined to the rest) are left out"""
    edges, _ = centrelines(poly, U, recentred=False, prune=prune)     # recentring scrambles the order in thick glyphs
    out = []
    for e in edges:
        P = np.asarray(e['P'], float)
        if len(P) < 2:
            continue
        L = float(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1)))/U
        if len(edges) > 1 and L < spur and e['ends'].count('end') == 1:
            free = P[0] if e['ends'][0] == 'end' else P[-1]
            if not any(o.distance(Point(*free)) < 0.35*U for o in others):      # a short stroke reaching the next letter is a join: kept
                continue
        Q = _rdp(P, eps*U)
        keep = [Q[0]]                                                            # pieces shorter than 0.08 U melt into their neighbours
        for q in Q[1:-1]:
            if np.linalg.norm(q-keep[-1]) >= 0.08*U:
                keep.append(q)
        keep.append(Q[-1]); out.append(dict(P=np.array(keep), ends=list(e['ends'])))
    return out

def _slant_step(V, e, si, slant, top_d, voc, U, baseline):
    """a stroke given the logo's slant (core/learn.py) meets the rest of the letter as the logo's does: its free top
    end at the logo's height for it, the stroke down at the slant, then a short step at the logo's lean down to where
    it met the letter (the kaf: the bar at 10 degrees, a leaned step, the middle bar). Only the slanted piece changes
    (si: its place along the centre-line, which goes on past it: the kaf's runs on along the middle bar); without room
    for the step it runs straight to the letter."""
    ends = e['ends']; n = len(V)-1
    if si == 0 and ends[0] == 'end':
        kf, kj = 0, 1
    elif si == n-1 and ends[1] == 'end':
        kf, kj = n, n-1
    else:
        return V
    T = np.asarray(V[kf], float).copy(); J = np.asarray(V[kj], float)
    it = (e.get('ink_top') or [None, None])[0 if kf == 0 else 1]
    if top_d and it is not None:
        T[1] = baseline-role_map(top_d, it)*U
    if T[1] >= J[1]:
        return V
    r = np.radians(slant); uT = np.array([np.cos(r), -np.sin(r)])
    if (J-T)@uT < 0:
        uT = -uT
    a = np.radians(max(voc['main'])); up = np.array([np.cos(a), -np.sin(a)])
    if (T-J)@up < 0:
        up = -up
    K = _inter(T, uT, J, up)
    W = np.asarray(V, float)
    if K is None or (K-T)@uT < 0.3*U or (K-J)@up < 0.05*U:
        W[kf] = T
        return W
    if kf == 0:
        return np.vstack([[T, K], W[1:]])
    return np.vstack([W[:-1], [K, T]])

def snap(sk, U, baseline, voc, level_tol=0.22, top_tol=0.3, rules=None):
    """each straight piece onto the logo's directions and levels; neighbours meet where their lines cross.
    rules (core/learn.py, learnt from the logo's own word): a rising stroke with a free top end takes the logo's
    slant for it, turning about its lower end; an upright's free top end goes where the logo puts that height"""
    lv = voc['levels']; tops = [h for h in voc['edge_levels'] if h > 0.5]
    rules = rules or {}
    slant = rules.get('slant'); top_v = (rules.get('tops') or {}).get('v'); top_d = (rules.get('tops') or {}).get('d')
    # two free ends of one letter almost touching are one corner the reference rounds (or puts an ear on)
    fe = [(i, k) for i, e in enumerate(sk) for k in (0, 1) if e['ends'][k] == 'end']
    for x_ in range(len(fe)):
        for y_ in range(x_+1, len(fe)):
            (i, k), (j, m_) = fe[x_], fe[y_]
            if i != j and np.linalg.norm(sk[i]['P'][0 if k == 0 else -1]-sk[j]['P'][0 if m_ == 0 else -1]) < 0.3*U:
                sk[i]['ends'][k] = 'junction'; sk[j]['ends'][m_] = 'junction'
    out = []
    for e in sk:
        P = e['P']; pieces = []; npc = len(P)-1
        free_top = any(e['ends'][w_] == 'end' and (baseline-P[0 if w_ == 0 else -1][1])/U > 0.5 for w_ in (0, 1))
        for k_, (a, b) in enumerate(zip(P[:-1], P[1:])):
            if np.linalg.norm(b-a) < 1e-6:
                continue
            ang = _snap_dir(_ang(b-a), voc) if np.linalg.norm(b-a) >= 0.3*U else min(voc['main'], key=lambda f: _ad(_ang(b-a), f))
            slanted = (slant is not None and free_top and np.linalg.norm(b-a) >= 0.3*U and role_kind(_ang(b-a), voc) == 'd')
            if slanted:
                ang = slant if _ang(b-a) > 0 else -slant
            at_join = (k_ == 0 and e['ends'][0] == 'join') or (k_ == npc-1 and e['ends'][1] == 'join')
            low = (baseline-(a[1]+b[1])/2)/U < 0.4
            if (at_join or low) and _ad(_ang(b-a), 0) < 35:
                ang = 0.0                                                         # the letter map: joins, and strokes on the baseline, are horizontal
                at_join = True
            r = np.radians(ang); u = np.array([np.cos(r), -np.sin(r)])
            if u@(b-a) < 0:
                u = -u
            c = (a+b)/2
            if slanted:                                                          # turns about its lower end (where it meets the letter)
                c = a if a[1] > b[1] else b
            if abs(ang) < 1e-6 or _ad(ang, 0) < 1:                                  # a horizontal: onto the nearest level
                h = (baseline-c[1])/U; near = min(voc.get('join_levels') or lv, key=lambda x: abs(x-h)) if at_join else min(lv, key=lambda x: abs(x-h))
                if abs(near-h) <= level_tol or at_join:
                    c = np.array([c[0], baseline-near*U])
            if pieces and _ad(pieces[-1]['ang'], ang) < 1:                       # same direction: one piece
                q = pieces[-1]; q['c'] = (q['c']*q['n']+c)/(q['n']+1); q['n'] += 1; q['b'] = b
                continue
            pieces.append(dict(c=c, u=u, ang=ang, a=a, b=b, n=1, slanted=slanted))
        if not pieces:
            continue
        # a short piece in the middle of a line (a corner the reference rounds) melts into its neighbours
        k_ = 1
        while k_ < len(pieces)-1:
            if np.linalg.norm(pieces[k_]['b']-pieces[k_]['a']) < 0.15*U:
                pieces.pop(k_)
                if _ad(pieces[k_-1]['ang'], pieces[k_]['ang']) < 1:
                    q = pieces[k_-1]; r_ = pieces.pop(k_); q['c'] = (q['c']+r_['c'])/2; q['b'] = r_['b']
                continue
            k_ += 1
        V = [pieces[0]['a']]
        for p0, p1 in zip(pieces[:-1], pieces[1:]):
            v = _inter(p0['c'], p0['u'], p1['c'], p1['u'])
            V.append(v if v is not None and np.linalg.norm(v-p0['b']) < 1.2*U else (p0['b']+p1['a'])/2)
        V.append(pieces[-1]['b'])
        V = np.array(V, float)
        # the end points lie on their piece's line
        for k, pc in ((0, pieces[0]), (-1, pieces[-1])):
            V[k] = pc['c']+pc['u']*((V[k]-pc['c'])@pc['u'])
        # free ends: the reference's centre-line stops about half a stroke short of the stroke's end, so it is carried
        # out to the end; an upright's end then goes onto the nearest of the logo's levels (its tops, its baseline)
        for k, which in ((0, 0), (-1, 1)):
            if e['ends'][which] != 'end' or len(V) < 2:
                continue
            pc = pieces[0] if k == 0 else pieces[-1]
            out_ = V[k]-V[1 if k == 0 else -2]; out_ = out_/(np.linalg.norm(out_)+1e-9)
            V[k] = V[k]+out_*voc['width']*U/2
            it = (e.get('ink_top') or [None, None])[which]
            if top_v and it is not None and it >= 0.45 and _ad(pc['ang'], 0) > 45 and abs(out_[1]) > 1e-6:
                # the logo's height for this top, read from the ink as the rule was learnt; onto one of the logo's
                # top levels only when one is right there (the map's own number is the logo's already)
                h = level_below(role_map(top_v, it), voc)
                V[k] = V[k]+out_*(((baseline-h*U)-V[k][1])/out_[1])
            elif _ad(pc['ang'], 0) > 45 and voc['edge_levels']:
                h = (baseline-V[k][1])/U; near = min(voc['edge_levels'], key=lambda x: abs(x-h))
                if abs(near-h) <= top_tol and abs(out_[1]) > 1e-6:
                    V[k] = V[k]+out_*(((baseline-near*U)-V[k][1])/out_[1])
        if slant is not None and len(V) == len(pieces)+1:
            for si in (0, len(pieces)-1):
                if pieces[si].get('slanted'):
                    V = _slant_step(V, e, si, slant, top_d, voc, U, baseline); break
        out.append(dict(P=V, ends=e['ends'], angles=[p['ang'] for p in pieces], orig=[np.asarray(e['P'][0]), np.asarray(e['P'][-1])]))
    # junctions: the ends that met at one place in the reference meet at one place again (each edge was snapped alone)
    js = [(i, k) for i, e in enumerate(out) for k in (0, 1) if e['ends'][k] == 'junction']
    done = set(); links = []
    for a in js:
        if a in done:
            continue
        grp = [b for b in js if np.linalg.norm(out[a[0]]['orig'][a[1]]-out[b[0]]['orig'][b[1]]) < 0.35*U]
        # every stroke keeps its direction: each is carried along its own line to the line of the longest stroke
        # meeting there (strokes parallel to it go to where the two longest different strokes cross)
        ends_ = []
        for i, k in grp:
            P_ = out[i]['P']; a_, b_ = (P_[0], P_[1]) if k == 0 else (P_[-1], P_[-2]); u_ = a_-b_; L_ = np.linalg.norm(u_)
            ends_.append((L_, a_, u_/L_ if L_ > 1e-6 else np.array([1.0, 0]), i, k))
        ends_.sort(key=lambda t: -t[0])
        # strokes parallel to each other at one junction lie on one line (the longer one's): no jog between them
        for x_ in range(len(ends_)):
            for y_ in range(x_):
                Lx, ax, ux, ix, kx = ends_[x_]; Ly, ay, uy, iy, ky = ends_[y_]
                if abs(ux@uy) > 0.97:
                    nY = np.array([-uy[1], uy[0]]); off = (ax-ay)@nY
                    if 1e-6 < abs(off) < 0.25*U:
                        P_ = out[ix]['P']; e_, q_ = (0, 1) if kx == 0 else (-1, -2)
                        P_[e_] = P_[e_]-nY*off; P_[q_] = P_[q_]-nY*off
                        ends_[x_] = (Lx, P_[e_].copy(), ux, ix, kx)
                    break
        A = ends_[0]; cross = None
        for t in ends_[1:]:
            if abs(A[2]@t[2]) < 0.97:
                cross = _inter(A[1], A[2], t[1], t[2]); break
        for L_, a_, u_, i, k in ends_:
            if (i, k) == (A[3], A[4]):
                v_ = cross
            elif abs(A[2]@u_) < 0.97:
                v_ = _inter(a_, u_, A[1], A[2])
            else:                                                                # parallel to the longest: on one line with it (no jog)
                nA = np.array([-A[2][1], A[2][0]]); off = (a_-A[1])@nA
                if abs(off) < 0.25*U:
                    P_ = out[i]['P']; e_, q_ = (0, 1) if k == 0 else (-1, -2)
                    P_[e_] = P_[e_]-nA*off; P_[q_] = P_[q_]-nA*off; a_ = P_[e_]
                v_ = cross if cross is not None else a_
            if v_ is not None and np.linalg.norm(v_-a_) < 0.6*U:
                out[i]['P'][0 if k == 0 else -1] = v_
            done.add((i, k))
        anchor = out[A[3]]['P'][0 if A[4] == 0 else -1]
        for L_, a_, u_, i, k in ends_:
            q_ = out[i]['P'][0 if k == 0 else -1]
            if np.linalg.norm(q_-anchor) > 0.12*U:                               # a real gap left: a short stroke joins them
                links.append(dict(P=np.array([q_, anchor], float), ends=['junction', 'junction'], angles=[], orig=[q_, anchor]))
    out = out+links
    out = [e for e in out if np.sum(np.linalg.norm(np.diff(np.asarray(e['P']), axis=0), axis=1)) >= 0.1*U]    # nothing shorter than 0.1 U is a stroke
    # two strokes meeting alone at a junction are one line with a corner (drawn with a sharp mitre, as the logo's)
    def key(p_):
        return (round(float(p_[0]), 1), round(float(p_[1]), 1))
    merged = True
    while merged:
        merged = False
        deg = {}
        for i, e in enumerate(out):
            for k in (0, 1):
                if e['ends'][k] == 'junction':
                    deg.setdefault(key(e['P'][0 if k == 0 else -1]), []).append((i, k))
        for pt, mem in deg.items():
            if len(mem) == 2 and mem[0][0] != mem[1][0]:
                (i, ki), (j, kj) = mem
                A_ = out[i]['P'] if ki == 1 else out[i]['P'][::-1]               # ends at the junction
                B_ = out[j]['P'] if kj == 0 else out[j]['P'][::-1]               # starts at the junction
                ta = A_[-1]-A_[-2]; tb = B_[1]-B_[0]
                if ta@tb < -0.9*np.linalg.norm(ta)*np.linalg.norm(tb):          # turning back on itself (over ~155 deg): two strokes, not a corner
                    continue
                ea = out[i]['ends'][1-ki]; eb = out[j]['ends'][1-kj]
                new_ = dict(P=np.vstack([A_, B_[1:]]), ends=[ea, eb], angles=[], orig=[A_[0], B_[-1]])
                out = [e for x, e in enumerate(out) if x not in (i, j)]+[new_]; merged = True
                break
    return out

def body(snapped, U, voc, local_cut=False):
    """every piece with the logo's width; free ends cut like the logo's; where strokes meet, each one runs on into the
    others only as far as their own ink (it fills the gap at the junction and never sticks out past them).
    local_cut: the cut at a free end takes only that end's own ink (the half-plane reaches 4 widths along the cut, and
    on a centre-line that turns back under its end, like the kaf's, it cut away the wall and the base)"""
    W = voc['width']*U; lean = np.radians(voc['lean']); base_parts = []; exts = []
    for e in snapped:
        P = np.asarray(e['P'], float)
        for which in (0, 1):                                                     # carry free ends out by a width, to be cut; joins run on
            if e['ends'][which] in ('end', 'join'):
                Q = P if which == 1 else P[::-1]; d = Q[-1]-Q[-2]; d = d/(np.linalg.norm(d)+1e-9)
                Q = np.vstack([Q[:-1], Q[-1]+d*W]); P = Q if which == 1 else Q[::-1]
        g = LineString(P).buffer(W/2, cap_style=2, join_style=2, mitre_limit=4.0)
        for which in (0, 1):
            if e['ends'][which] != 'end':
                continue
            Q = P if which == 1 else P[::-1]; d = Q[-1]-Q[-2]; d = d/(np.linalg.norm(d)+1e-9)
            end = Q[-1]-d*W                                                       # where the stroke ends (the snapped end point)
            horiz = _ad(_ang(d), 0) < 45
            cut = np.array([np.sin(lean), -np.cos(lean)]) if horiz else np.array([1.0, 0.0])   # along the lean / level
            nrm = np.array([-cut[1], cut[0]]); nrm = nrm if nrm@d > 0 else -nrm
            L = 4*W
            knife = Polygon([end+cut*L, end-cut*L, end-cut*L+nrm*L, end+cut*L+nrm*L])
            if local_cut:
                knife = knife.intersection(Point(*end).buffer(1.3*W))
            g = g.difference(knife)
        base_parts.append(g)
        for which in (0, 1):                                                     # junction ends: the run-on, clipped later
            if e['ends'][which] == 'junction' and len(P) >= 2:
                Q = P if which == 1 else P[::-1]; d = Q[-1]-Q[-2]; d = d/(np.linalg.norm(d)+1e-9)
                exts.append((len(base_parts)-1, Q[-1], LineString([Q[-1]-d*1e-3, Q[-1]+d*W/2]).buffer(W/2, cap_style=2)))
    parts = list(base_parts)
    for k, pt, ext in exts:
        others = [g for j, g in enumerate(base_parts) if j != k and g.distance(Point(*pt)) < 0.6*W]
        if others:
            parts.append(ext.intersection(unary_union(others).buffer(1e-6)))
    return unary_union(parts).buffer(0)

# the dots of each Arabic letter (count, side), for a reference glyph drawn without them
DOTS = {'ب': (1, 'below'), 'ت': (2, 'above'), 'ث': (3, 'above'), 'ج': (1, 'below'), 'خ': (1, 'above'), 'ذ': (1, 'above'), 'ز': (1, 'above'),
        'ش': (3, 'above'), 'ض': (1, 'above'), 'ظ': (1, 'above'), 'غ': (1, 'above'), 'ف': (1, 'above'), 'ق': (2, 'above'), 'ن': (1, 'above'),
        'ي': (2, 'below'), 'ة': (2, 'above'), 'ئ': (0, 'above')}

def _split(q):
    parts = list(q.geoms) if q.geom_type == 'MultiPolygon' else [q]
    big = max(p.area for p in parts)
    return unary_union([p for p in parts if p.area > 0.2*big]), [p for p in parts if p.area <= 0.2*big]

def word(font_bytes, text, logo_polys, U, baseline, voc=None, widen=1.0, alif_height=None, x_right=None, eps=0.1, rules=None, scale=None):
    """the reference word in the logo's vocabulary: returns the letters [{'char', 'name', 'ref', 'skeleton', 'body',
    'marks'}] and the scale used. rules (core/learn.py): besides what snap does with them, each letter is drawn as much
    narrower or wider as the logo draws letters of its kind (a closed box, a box open on one side), about its right edge, and the
    letters after it close up. scale: the reference's size (logo pixels per font unit), as found on the logo's own
    word; else its alif as tall as the logo, or, in a word without an alif, its tallest letter as tall as the logo
    (never the font's own units: a word without an alif came out a hundred times too big)"""
    from .reference import shape_word
    voc = voc or vocabulary(logo_polys, U, baseline)
    gl, _ = shape_word(font_bytes, text)
    alif = [g for g in gl if g['char'] == 'ا' and not g['poly'].is_empty]
    ah = alif_height if alif_height else max((baseline-q.bounds[1])/U for q in logo_polys.values())
    if scale:
        s = scale
    elif alif:
        s = ah*U/alif[0]['poly'].bounds[3]
    else:
        tall = max((g['poly'].bounds[3] for g in gl if not g['poly'].is_empty), default=0)
        s = ah*U/tall if tall > 0 else 1.0
    T = np.tan(np.radians(voc['lean']))
    lean = lambda q: affinity.affine_transform(q, [1, -T, 0, 1, T*baseline, 0])        # leaned like the logo
    up = {i: affinity.affine_transform(g['poly'], [s*widen, 0, 0, -s, 0, baseline])    # y down, on the logo's baseline
          for i, g in enumerate(gl) if not g['poly'].is_empty}
    widths = (rules or {}).get('widths') or {}
    if widths:
        kinds = {}
        for i, q in up.items():
            mq = _split(lean(q))[0]
            kinds[i] = box_kind(skeleton(mq, U, eps=eps), U, baseline, voc, mq)
        shift = 0.0
        for i in sorted(up, key=lambda i: -up[i].bounds[2]):                   # right to left, as the word is written
            q = affinity.translate(up[i], shift, 0); k = box_width(widths, kinds[i])
            w = q.bounds[2]-q.bounds[0]
            up[i] = affinity.scale(q, xfact=k, yfact=1.0, origin=(q.bounds[2], 0))
            shift += (1-k)*w                                                     # the letters after it close up
    letters = []
    for i, g in enumerate(gl):
        if i not in up:
            continue
        q = lean(up[i]); main, marks = _split(q)
        letters.append(dict(char=g['char'], name=g['name'], ref=q, main=main, marks=marks))
    for i, l in enumerate(letters):                                             # a free end touching another letter is a join
        others = [o['main'] for j, o in enumerate(letters) if j != i]; sk = skeleton(l['main'], U, eps=eps, others=others)
        if rules is not None:
            sk = free_ends(sk, U, baseline, others)
            for e in sk:                                                         # the ink's top at each free end, as the rules read it
                e['ink_top'] = [ink_top(l['main'], e['P'][0 if w_ == 0 else -1], voc['width']*U, baseline, U) if e['ends'][w_] == 'end' else None
                                for w_ in (0, 1)]
        else:
            for e in sk:
                for which, k in ((0, 0), (1, -1)):
                    if e['ends'][which] == 'end' and any(o.distance(Point(*e['P'][k])) < 0.35*U for o in others):
                        e['ends'][which] = 'join'
        sn = snap(sk, U, baseline, voc, rules=rules); l.update(skeleton=sk, snapped=sn, body=body(sn, U, voc, local_cut=rules is not None))
    if x_right is not None and letters:
        dx = x_right-max(l['ref'].bounds[2] for l in letters)
        for l in letters:
            for k in ('ref', 'body'):
                l[k] = affinity.translate(l[k], dx, 0)
            l['marks'] = [affinity.translate(mk, dx, 0) for mk in l['marks']]
            for key in ('skeleton', 'snapped'):
                for e in l[key]:
                    e['P'] = np.asarray(e['P'])+[dx, 0]
    return letters, s, voc

def finish(letters, U, voc, baseline=None, floor=None):
    """the whole word drawn again with the logo's families (edge directions, widths, corner radii); with floor (U
    above the baseline), nothing goes below the logo's lowest level"""
    g = unary_union([l['body'] for l in letters]).buffer(0)
    if floor is not None and baseline is not None:
        x0, y0, x1, y1 = g.bounds
        g = g.intersection(Polygon([(x0-10, y0-10), (x1+10, y0-10), (x1+10, baseline-floor*U), (x0-10, baseline-floor*U)])).buffer(0)
    # notches and nubs smaller than a stroke (where the reference's centre-lines meet) close and open away; the
    # redraw below gives back the logo's sharp corners and radii
    r = 0.04*U                                                                  # only slivers and pin-holes; the rest is the redraw's
    g = g.buffer(r, join_style=2, mitre_limit=10).buffer(-r, join_style=2, mitre_limit=10).buffer(0)
    parts = {'w%d' % i: q for i, q in enumerate(getattr(g, 'geoms', [g])) if q.area > (0.2*U)**2}
    shapes, m, odd = OL.apply(parts, voc['measure'], U)
    return unary_union(list(shapes.values())), odd

def make_word(font_bytes, text, logo_polys, U, baseline, logo_text=None, dot_parts=None, gap_above=0.085, gap_below=0.04,
              join_levels=None, minor=None, x_right=None, rules=None):
    """the whole new word: the reference's structure in the logo's vocabulary, with the logo's dot bars.
    logo_text: the logo's own word (its letter map's letters), for the logo's horizontal proportion;
    dot_parts: the logo's dot bars (shapely); minor: the minor directions allowed (None = all the logo has);
    rules: what the logo did to each role of the reference's strokes (core/learn.py), None = not used."""
    from shapely.geometry import box
    voc = vocabulary(logo_polys, U, baseline)
    if join_levels:
        voc['join_levels'] = list(join_levels)
    if minor is not None:
        voc['minor'] = list(minor)
    logo_word = unary_union(list(logo_polys.values()))
    widen = 1.0; s0 = None
    if logo_text:                                                               # with the rules, the width the boxes give up goes to the other letters
        L0, s0, _ = word(font_bytes, logo_text, logo_polys, U, baseline, voc, rules=rules)
        r0 = unary_union([l['ref'] for l in L0]); widen = (logo_word.bounds[2]-logo_word.bounds[0])/max(r0.bounds[2]-r0.bounds[0], 1e-6)
    # the new word at the size the reference has on the logo's own word (its alif, if any, sets that size)
    L, s, _ = word(font_bytes, text, logo_polys, U, baseline, voc, widen=widen, x_right=x_right if x_right is not None else logo_word.bounds[2], rules=rules,
                   scale=s0)
    w, odd = finish(L, U, voc, baseline, floor=min(voc['edge_levels']) if voc['edge_levels'] else None)
    dots = []
    if dot_parts:
        two = max(dot_parts, key=lambda d: d.bounds[2]-d.bounds[0]); x0, y0, x1, y1 = two.bounds; yc = (y0+y1)/2
        T = np.tan(np.radians(voc['lean'])); H = 3*U; xc = x0+(x1-x0)*0.58
        one = two.intersection(Polygon([(xc-H*T, yc+H), (xc+H*T, yc-H), (x1+H, yc-H), (x1+H, yc+H)]))
        for l in L:
            n, side = DOTS.get(l['char'], (0, 'above'))
            if not n:
                continue
            bar = two if n >= 2 else one
            cx = (unary_union(l['marks']).bounds[0]+unary_union(l['marks']).bounds[2])/2 if l['marks'] else (l['body'].bounds[0]+l['body'].bounds[2])/2
            b = bar.bounds; bw = b[2]-b[0]
            col = w.intersection(box(cx-bw/2, -1e6, cx+bw/2, 1e6))
            if col.is_empty:
                continue
            dy = (col.bounds[1]-gap_above*U)-b[3] if side == 'above' else (col.bounds[3]+gap_below*U)-b[1]
            dots.append(affinity.translate(bar, cx-(b[0]+b[2])/2, dy))
    return dict(letters=L, geom=unary_union([w]+dots).buffer(0), odd=odd, widen=widen, scale=s, voc=voc)
