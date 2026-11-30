"""Stage 3: what the logo does to each role of the table's strokes, learnt from the designer's matching points, and
tested honestly (each letter drawn from what the OTHER letters taught, never from its own answer).

The matching points (stage 2) say, for every anchor of every stroke of a logo letter, where it is in the Naskh table
and where it is in the logo. Between two anchors runs a piece of a stroke with a role (upright, slanting, tooth, loop,
join, ...). A letter is drawn again from the table alone by walking its anchors and setting each piece by its handles:

  - direction: the logo draws a piece of a role in the direction it drew the piece of the same role that the table
    draws most alike (the nearest table direction); a geometric logo thus keeps its few directions, a curved one its own;
  - level: where the end of a rising or falling piece stops: the height the logo gives an anchor of the same kind
    (the roles meeting at it) at a table height like this one;
  - length: a lying piece (that reaches no new level) is as long as the table's piece times what the logo did to the
    length of pieces of that role;
  - pen: the width of the stroke, its corners and its ends: chosen as the ones that redraw the designer's own lines
    closest to the logo's ink (analysis by synthesis: draw, compare, keep the best).

Between two strokes of one letter the pen lifts: that step is a piece of its own ('lift'), learnt the same way.
A handle that no other letter shows (a role met only in this letter, a direction the table never drew near) is said
so: the letter is 'unsure' and the designer is asked. The letter's place across the word (its right end) is given:
spacing is a later stage."""
import math
import numpy as np
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union
from . import table as TB

ROLES_AR = {'v': 'القائم', 'h': 'الأفقي', 'd': 'المائل', 'tooth': 'السن', 'bowl': 'الحوض', 'bowl_low': 'الحوض النازل',
            'loop': 'الرأس المغلق', 'open_head': 'الرأس المفتوح', 'jaw': 'فكّ العين', 'cup': 'الكأس', 'neck': 'عنق الياء',
            'tail': 'الذيل', 'join': 'الوصلة', 'lift': 'رفع القلم بين ضربتين'}
LIE = 0.35            # a piece whose direction rises less than this (sine) lies: its length is learnt, not its level
FAR_DIR = 35.0        # degrees: a table direction farther than this from every one the logo showed for the role is unsure


def _ang(v):
    return math.degrees(math.atan2(v[1], v[0]))


def _ad(a, b):
    return abs((a-b+180) % 360-180)


def _role_at(roles, k):
    for r, a, b in roles:
        if a <= k < b:
            return r
    return roles[-1][0] if roles else 'join'


def chain(glyph):
    """the letter's anchors in writing order across all its strokes, each with its stroke and the role of the piece
    leading to it ('start' for the first, 'lift' for the first of a later stroke)"""
    out = []
    for si, s in enumerate(glyph['strokes']):
        P = np.asarray(s['P'], float)
        for k, idx in enumerate(s['anchors']):
            rin = ('start' if si == 0 else 'lift') if k == 0 else _role_at(s['roles'], k-1)
            rout = _role_at(s['roles'], k) if k < len(s['anchors'])-1 else 'end'
            out.append(dict(stroke=si, anchor=k, t=P[idx], rin=rin, rout=rout))
    return out


def samples(view):
    """the matching view (server: GET matches) as what the learning reads: per letter its glyph, its anchors (table
    units; logo in U, y up from the baseline) and its ink"""
    U, B = view['U'], view['baseline']
    out = []
    for L in view['letters']:
        g = TB.glyph(L['name'], L['form'])
        if g is None or not L.get('points'):
            continue
        w = {(q['stroke'], q['anchor']): q for q in L['points']}
        C = chain(g)
        for c in C:
            q = w[(c['stroke'], c['anchor'])]
            c['l'] = np.array([q['logo'][0]/U, (B-q['logo'][1])/U]); c['by'] = q.get('by', 'auto')
        out.append(dict(index=L['index'], glyph=L['glyph'], name=L['name'], form=L['form'], g=g, C=C, ink=L['_ink']))
    return out


def _pieces(S):
    for C in (s['C'] for s in S):
        for a, b in zip(C, C[1:]):
            t = b['t']-a['t']; l = b['l']-a['l']
            yield dict(role=b['rin'], ta=_ang(t), tl=float(np.hypot(*t)), la=_ang(l), ll=float(np.hypot(*l)))


def _lines(C, U, B, key='l'):
    """pen-down polylines in pixels, one per stroke"""
    out = {}
    for c in C:
        out.setdefault(c['stroke'], []).append((c[key][0]*U, B-c[key][1]*U))
    return [v for v in out.values() if len(v) >= 2]


def draw(lines, W, join, cap):
    g = [LineString(v).buffer(W/2, cap_style=cap, join_style=join, mitre_limit=3.0) for v in lines]
    return unary_union(g).buffer(0) if g else Polygon()


def iou(a, b):
    u = a.union(b).area
    return float(a.intersection(b).area/u) if u else 0.0


def learn(S, U, B):
    """the handles from the letters S: pieces (role, table and logo direction and length), anchors (kind, table and
    logo height), the pen (width in U, corners, ends) that redraws the designer's lines closest to the ink"""
    pieces = list(_pieces(S))
    anchors = [dict(rin=c['rin'], rout=c['rout'], ht=float(c['t'][1]), hl=float(c['l'][1])) for s in S for c in s['C']]
    best = None
    for join in ('mitre', 'round'):
        for cap in ('flat', 'square', 'round'):
            for W in np.arange(0.12, 0.62, 0.02):
                sc = np.mean([iou(draw(_lines(s['C'], U, B), W*U, join, cap), s['ink']) for s in S])
                if best is None or sc > best[0]:
                    best = (sc, float(W), join, cap)
    return dict(pieces=pieces, anchors=anchors, W=best[1], join=best[2], cap=best[3], pen_fit=best[0],
                roles=sorted({p['role'] for p in pieces}), glyphs=sorted({s['glyph'] for s in S}))


def _wmedian(v, w):
    o = np.argsort(v); v = np.asarray(v)[o]; w = np.asarray(w)[o]; c = np.cumsum(w)
    return float(v[np.searchsorted(c, c[-1]/2)])


def level(M, rin, rout, ht, sigma=0.06):
    """the logo height for an anchor of this kind at this table height: the anchors of the same kind (both roles,
    then the role leaving it, then the one arriving, then any), weighted by how near their table height is"""
    A = M['anchors']
    for pick in (lambda a: a['rin'] == rin and a['rout'] == rout, lambda a: a['rout'] == rout, lambda a: a['rin'] == rin, lambda a: True):
        G = [a for a in A if pick(a)]
        if not G:
            continue
        w = np.array([math.exp(-((a['ht']-ht)/sigma)**2) for a in G])
        if w.sum() > 0.05:
            return _wmedian([a['hl'] for a in G], w)
    return monotone(A, ht)


def monotone(A, ht):
    """far from every anchor of its kind: the logo's heights against the table's, made to rise with them (pool
    adjacent violators), read between them, and never above the logo's highest anchor or below its lowest"""
    A = sorted(A, key=lambda a: a['ht'])
    blocks = []
    for a in A:
        blocks.append([a['ht'], a['hl'], 1])
        while len(blocks) > 1 and blocks[-2][1] > blocks[-1][1]:
            x2, y2, n2 = blocks.pop(); x1, y1, n1 = blocks.pop()
            blocks.append([(x1*n1+x2*n2)/(n1+n2), (y1*n1+y2*n2)/(n1+n2), n1+n2])
    xs = [b[0] for b in blocks]; ys = [b[1] for b in blocks]
    top = max(a['hl'] for a in A); low = min(a['hl'] for a in A)
    if ht > xs[-1]:
        return float(top)
    return float(np.clip(np.interp(ht, xs, ys), low, top))


def _axis(a):
    return a % 180.0


def _sense(axis, ta):
    """the logo's axis turned to go the way the table's piece goes"""
    return axis if _ad(axis, ta) <= 90 else axis-180.0


def piece(M, role, ta, tl, lean=0.0):
    """the logo's direction for a table piece of this role, the ratio for its length, and what is unsure.
    Directions are compared as axes (a stroke drawn up or down is the same line) and the table's way along it is kept.
    A role the other letters do not show takes the nearest axis of any piece; a join stretches (the logo lengthens
    its joins as it likes), so the letters' own parts never take their length from the joins."""
    P = [p for p in M['pieces'] if p['role'] == role]; why = []
    adist = lambda a, b: min(_ad(_axis(a), _axis(b)), 180-_ad(_axis(a), _axis(b)))
    if P:
        near = min(P, key=lambda p: adist(p['ta'], ta))
        if adist(near['ta'], ta) > FAR_DIR:
            why.append('direction'); P = []
    else:
        why.append('role')
    if not P:                                                 # the logo's grammar: the table piece leaned like the logo,
        r = math.radians(ta); sh = math.tan(math.radians(lean))   # then the nearest direction the logo draws at all
        lt = _ang((math.cos(r)+math.sin(r)*sh, math.sin(r)))
        near = min(M['pieces'], key=lambda p: adist(p['la'], lt))
        ta = lt
    la = _sense(_axis(near['la']), ta)
    P = P or [p for p in M['pieces'] if p['role'] == role]
    own = [p for p in M['pieces'] if p['tl'] > 1e-3]
    for G in ([p for p in P if p['role'] == role and abs(math.sin(math.radians(p['la']))) < LIE],
              [p for p in P if p['role'] == role],
              [p for p in own if p['role'] not in ('join', 'lift') and abs(math.sin(math.radians(p['la']))) < LIE] if role not in ('join', 'lift') else [],
              [p for p in own if p['role'] not in ('join', 'lift')] if role not in ('join', 'lift') else [],
              own):
        G = [p for p in G if p['tl'] > 1e-3]
        if G:
            return la, float(np.median([p['ll']/p['tl'] for p in G])), why
    return la, 1.0, why


def synth(M, glyph, x_right, lean=0.0):
    """the letter drawn from the table by the handles: its anchors in U (y up), and why any of it is unsure.
    x_right: where the letter's first anchor stands across the word (U)"""
    C = chain(glyph); why = {}
    y0 = level(M, C[0]['rin'], C[0]['rout'], float(C[0]['t'][1]))
    C[0]['p'] = np.array([x_right, y0])
    for a, b in zip(C, C[1:]):
        t = b['t']-a['t']
        la, ratio, w = piece(M, b['rin'], _ang(t), float(np.hypot(*t)), lean)
        for k in w:
            why.setdefault(k, set()).add(b['rin'])
        d = np.array([math.cos(math.radians(la)), math.sin(math.radians(la))])
        L = None
        if abs(d[1]) >= LIE:                                                         # rising or falling: to its level
            dy = level(M, b['rin'], b['rout'], float(b['t'][1]))-a['p'][1]
            if dy*d[1] > 0:
                L = dy/d[1]
        if L is None or not (0.03 < L < 4.0):
            L = ratio*float(np.hypot(*t))
        b['p'] = a['p']+L*d
    return C, {k: sorted(v) for k, v in why.items()}


def naive(glyph, x_right, alif_u, lean):
    """before learning: the table letter as it is, scaled so its alif is the logo's tallest stroke, leaned like the
    logo, its first anchor at the same place"""
    C = chain(glyph); sh = math.tan(math.radians(lean))
    o = C[0]['t']
    out = []
    for si, s in enumerate(glyph['strokes']):
        P = np.asarray(s['P'], float)
        out.append([(x_right+(p[0]-o[0])*alif_u+p[1]*alif_u*sh-o[1]*alif_u*sh, p[1]*alif_u) for p in P])
    return out


def test(view, lean, alif_px, signature=()):
    """every letter drawn from what the others taught (leave one out), against the logo's letter: IoU before learning
    (the table as it is), after, and the ceiling (the designer's own lines with the learnt pen); how far the drawn
    anchors are from the designer's (U); what is unsure. 'fit': the letter drawn by the handles learnt from ALL the
    letters, itself included (can the handles hold this shape at all?). signature: letters the designer said are the
    logo's own mark there (a signature), not its rule: they are drawn and scored, but teach the others nothing."""
    U, B = view['U'], view['baseline']
    S = samples(view)
    sig = set(signature)
    rule = [t for t in S if t['index'] not in sig] or S
    full = learn(rule, U, B)
    res = []
    for i, s in enumerate(S):
        others = [t for j, t in enumerate(S) if j != i and t['index'] not in sig]
        M = learn(others, U, B)
        x0 = float(s['C'][0]['l'][0])
        C, why = synth(M, s['g'], x0, lean)
        after = draw(_lines(C, U, B, 'p'), M['W']*U, M['join'], M['cap'])
        nv = naive(s['g'], x0, alif_px/U, lean)
        before = draw([[(x*U, B-y*U) for x, y in v] for v in nv], M['W']*U, M['join'], M['cap'])
        ceil = draw(_lines(s['C'], U, B), full['W']*U, full['join'], full['cap'])
        err = float(np.mean([np.hypot(*(c['p']-t['l'])) for c, t in zip(C, s['C'])]))
        Mf = learn(rule+([s] if s not in rule else []), U, B)
        Cf, _ = synth(Mf, s['g'], x0, lean)
        fit = iou(draw(_lines(Cf, U, B, 'p'), Mf['W']*U, Mf['join'], Mf['cap']), s['ink'])
        same = [t for t in others if t['glyph'] == s['glyph']]
        if same:                                                                  # the same letter elsewhere in the logo
            Cs, _ = synth(dict(M, pieces=list(_pieces(same)), anchors=[dict(rin=c['rin'], rout=c['rout'], ht=float(c['t'][1]),
                          hl=float(c['l'][1])) for t in same for c in t['C']]), s['g'], x0, lean)
            e2 = float(np.mean([np.hypot(*(c['p']-t['l'])) for c, t in zip(Cs, s['C'])]))
            if e2 > 0.25:
                why['twin'] = [same[0]['glyph']]
        res.append(dict(index=s['index'], glyph=s['glyph'], before=round(iou(before, s['ink']), 3), after=round(iou(after, s['ink']), 3),
                        ceiling=round(iou(ceil, s['ink']), 3), fit=round(fit, 3), signature=s['index'] in sig, anchor_err=round(err, 3), unsure=why,
                        _after=after, _before=before, _C=C))
    return dict(letters=res, pen=dict(W=round(full['W'], 3), join=full['join'], cap=full['cap'], fit=round(full['pen_fit'], 3)),
                roles=full['roles'], mean_before=round(float(np.mean([r['before'] for r in res])), 3),
                mean_after=round(float(np.mean([r['after'] for r in res])), 3),
                mean_fit=round(float(np.mean([r['fit'] for r in res])), 3),
                mean_ceiling=round(float(np.mean([r['ceiling'] for r in res])), 3), signature=sorted(sig))


def questions(res):
    """what to ask the designer, in Arabic, from what the test found unsure"""
    out = []
    for r in res['letters']:
        u = r['unsure']
        if 'twin' in u and not set(res.get('signature', [])) & {x['index'] for x in res['letters'] if x['glyph'] == r['glyph']}:
            out.append(dict(index=r['index'], kind='twin', text='%s مرسوم في الشعار بطريقتين مختلفتين. هل إحداهما بصمة (شكل خاص بهذا الموضع) والأخرى القاعدة؟' % r['glyph']))
        if 'role' in u:
            out.append(dict(index=r['index'], kind='role', text='في %s دور لا يظهر في غيره من حروف الشعار (%s): يُؤخذ من هذا الحرف وحده، فلا يمكن اختباره.' % (
                r['glyph'], '، '.join(ROLES_AR.get(k, k) for k in u['role']))))
        if 'direction' in u:
            out.append(dict(index=r['index'], kind='direction', text='في %s اتجاه في %s لم يرسم الشعار مثله في حروفه الأخرى.' % (
                r['glyph'], '، '.join(ROLES_AR.get(k, k) for k in u['direction']))))
    return out


def sheet(view, res, SC=4, pad=10):
    """the test as a picture: before (the table as it is), after (each letter from the others), the designer's lines.
    Red = the logo only, blue = drawn only, grey = both; the drawn anchors as dots."""
    import cv2
    from .build import render_png
    U, B = view['U'], view['baseline']
    logo = unary_union([L['_ink'] for L in view['letters']])
    allg = unary_union([logo]+[r['_before'] for r in res['letters']]+[r['_after'] for r in res['letters']])
    b = (allg.bounds[0]-pad, allg.bounds[1]-pad-10, allg.bounds[2]+pad, allg.bounds[3]+pad+10)

    def tile(drawn, title, scores, dots=None):
        g = unary_union(drawn)
        t = render_png([(logo.difference(g), (60, 60, 230)), (g.difference(logo), (230, 120, 40)), (logo.intersection(g), (110, 110, 110))], b, scale=SC)
        cv2.putText(t, title, (10, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 160), 2, cv2.LINE_AA)
        for C in dots or []:
            for c in C:
                x, y = int((c['p'][0]*U-b[0])*SC), int((B-c['p'][1]*U-b[1])*SC)
                cv2.circle(t, (x, y), 5, (20, 20, 20), -1, cv2.LINE_AA)
        for L, sc in zip(view['letters'], scores):
            x = int(((L['_ink'].bounds[0]+L['_ink'].bounds[2])/2-b[0])*SC)
            cv2.putText(t, '%d%%' % round(100*sc), (x-22, t.shape[0]-10), cv2.FONT_HERSHEY_SIMPLEX, 0.7,
                        (40, 140, 40) if sc >= 0.75 else ((0, 120, 200) if sc >= 0.55 else (0, 0, 200)), 2, cv2.LINE_AA)
        return t
    L = res['letters']
    T1 = tile([r['_before'] for r in L], 'before: the table as it is  (mean %d%%)' % round(100*res['mean_before']), [r['before'] for r in L])
    T2 = tile([r['_after'] for r in L], 'after: each letter from the other letters only  (mean %d%%)' % round(100*res['mean_after']),
              [r['after'] for r in L], [r['_C'] for r in L])
    p = res['pen']
    S = samples(view)
    T3 = tile([draw(_lines(s['C'], U, B), p['W']*U, p['join'], p['cap']) for s in S],
              "ceiling: the designer's lines with the learnt pen  (mean %d%%)" % round(100*res['mean_ceiling']), [r['ceiling'] for r in L])
    sep = np.full((8, T1.shape[1], 3), 255, np.uint8)
    return np.vstack([T1, sep, T2, sep, T3])
