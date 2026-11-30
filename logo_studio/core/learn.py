"""What the logo did to each role of the reference's strokes, learnt from the logo's own word, and tested honestly.

The reference writes the logo's own word (the letter map's letters); each of its letters is set beside the same letter
of the logo. Both are read the same way: centre-lines cut into straight pieces, each piece a kind by its direction
(horizontal, upright at the logo's lean, slanting). Three rules are learnt, each from what the logo did, never from a
number set in advance:

  - tops: where the free top end of an upright goes in the logo. The reference's tooth stands at 1.08 and the logo's
    at 0.71, its alif at 1.39 and the logo's at 1.39: a map from the reference's height to the logo's;
  - slant: the angle the logo gives a rising stroke with a free top end (the kaf's: 46 degrees leaned in the reference,
    10 in the logo), turning about its lower end where it meets the letter;
  - widths: how much narrower or wider the logo draws a letter with a box than the reference does: a closed box (a
    counter: the meem's head, the fa's) and a box open on one side (the kaf's middle) each their own, and a box of a
    kind the logo does not show takes the other's.

The test: each letter of the logo is predicted with the rules learnt from the OTHER letters only (it never sees its
own answer), and compared with the logo's letter, before and after the rules. A rule that only one letter shows cannot
be tested this way; it is used for new words and said so."""
import numpy as np
from shapely.geometry import Point
from shapely import affinity
from . import translate as TR


def tops(ink, others, U, baseline, voc, eps=0.1):
    """the free top ends of a letter: where its centre-lines end with nothing else meeting them, above the connection
    band. For each: the height of the ink's top there, where it stands across the letter (0 at its right edge, 1 at
    its left), the kind and direction of the stroke arriving there (read over half a unit, not the bent last pixels)"""
    sk = TR.free_ends(TR.skeleton(ink, U, eps=eps, others=others), U, baseline, others)
    W = voc['width']*U; x0, _, x1, _ = ink.bounds; out = []
    for e in sk:
        P = np.asarray(e['P'], float)
        if len(P) < 2:
            continue
        for which in (0, 1):
            if e['ends'][which] != 'end':
                continue
            p = P[0] if which == 0 else P[-1]
            near = ink.intersection(Point(*p).buffer(0.6*W))
            if near.is_empty:
                continue
            h = (baseline-near.bounds[1])/U
            if h < 0.45:
                continue
            ang = TR._ang(TR.end_direction(P, which, U))
            out.append(dict(h=float(h), t=float((x1-p[0])/max(x1-x0, 1e-9)), kind=TR.role_kind(ang, voc), ang=float(ang)))
    return out


def observe(ref, logo_ink, others, ref_others, U, baseline, voc):
    """one letter: the reference's beside the logo's. Free tops paired by kind and place across the letter."""
    rb = ref['main'].bounds; lb = logo_ink.bounds
    rt = tops(ref['main'], ref_others, U, baseline, voc); lt = tops(logo_ink, others, U, baseline, voc)
    # the same stroke: the same kind, or directions within 20 degrees (a short tooth cut aslant reads a little off
    # upright), at about the same place across the letter
    same = lambda r, l: r['kind'] == l['kind'] or TR._ad(r['ang'], l['ang']) < 20
    pairs = []; used = set()
    for r in sorted(rt, key=lambda r: -r['h']):
        cand = [(abs(r['t']-l['t']), j) for j, l in enumerate(lt) if j not in used and same(r, l) and abs(r['t']-l['t']) < 0.5]
        if cand:
            _, j = min(cand); used.add(j); pairs.append((r, lt[j]))
    return dict(tops=pairs, ratio=float((lb[2]-lb[0])/max(rb[2]-rb[0], 1e-9)),
                kind=TR.box_kind(ref['skeleton'], U, baseline, voc, ref['main']))


def _monotone(pts, merge=0.05):
    """points (reference height, logo height) -> a rising map: close heights averaged, then pooled where it falls"""
    pts = sorted(pts)
    groups = []
    for x, y in pts:
        if groups and x-groups[-1][0][-1] < merge:
            groups[-1][0].append(x); groups[-1][1].append(y)
        else:
            groups.append(([x], [y]))
    blocks = [[float(np.mean(xs)), float(np.mean(ys)), len(xs)] for xs, ys in groups]
    i = 0
    while i < len(blocks)-1:                                                     # pool adjacent violators
        if blocks[i+1][1] < blocks[i][1]:
            x0, y0, n0 = blocks[i]; x1, y1, n1 = blocks.pop(i+1)
            blocks[i] = [(x0*n0+x1*n1)/(n0+n1), (y0*n0+y1*n1)/(n0+n1), n0+n1]
            i = max(i-1, 0)
        else:
            i += 1
    return [[round(x, 4), round(y, 4)] for x, y, _ in blocks]


def fit(obs, top=None):
    """the rules from the letters observed: {'tops': {'v': map, 'd': map}, 'slant': angle or None,
    'widths': {'counter': ratio, 'bar': ratio}}.
    top: the logo's tallest height, where the reference's tallest is set by construction (core/translate.word sizes
    the reference by it): a fixed point of the height map, so that a map learnt from teeth alone does not pull the
    alif down with them"""
    tv = [(r['h'], l['h']) for o in obs for r, l in o['tops'] if r['kind'] == 'v']
    if tv and top is not None and not any(abs(x-top) < 0.05 for x, _ in tv):
        tv.append((top, top))
    td = [(r['h'], l['h']) for o in obs for r, l in o['tops'] if r['kind'] == 'd']
    sl = [abs(l['ang']) for o in obs for r, l in o['tops'] if r['kind'] == 'd']
    # widths: letters with a box only. A letter without one (a tooth, an alif) is mostly where the letter map cuts the
    # connection band between letters, which the reference's glyphs cut elsewhere: its width says nothing of the logo
    widths = {}
    for k in ('counter', 'bar'):                                                 # a closed box (meem), one open on one side (kaf)
        rs = [o['ratio'] for o in obs if o['kind'] == k]
        if rs:
            widths[k] = round(float(np.median(rs)), 4)
    tops = {}
    if tv:
        tops['v'] = _monotone(tv)
    if td:
        tops['d'] = _monotone(td)
    return dict(tops=tops, slant=round(float(np.median(sl)), 2) if sl else None, widths=widths)


def letters_iou(L, LM, U, baseline=None, band=None, step=2.0, placed=False):
    """each letter of the reference word (drawn) against the same letter of the logo, at its best sideways place;
    placed: also the letter moved to that place. band (U above the baseline): the connection band; there, what is
    drawn beyond the logo letter's own extent is not counted (where the band is cut between two letters is the letter
    map's choice, not the letter's shape)"""
    from shapely.geometry import box
    ours = sorted([l for l in L if not l['main'].is_empty], key=lambda l: -l['main'].bounds[2])
    if len(ours) != len(LM):
        return None
    out = []
    for lm, l in zip(LM, ours):
        a = lm['ink']; b = l['body']
        if b.is_empty:
            out.append((0.0, b)); continue
        best = (0.0, b)
        for dx in np.arange(-1.2*U, 1.2*U, step):
            m = affinity.translate(b, dx, 0)
            if band is not None and baseline is not None:
                low = m.difference(box(a.bounds[0], -1e6, a.bounds[2], 1e6)).intersection(box(-1e6, baseline-band*U, 1e6, 1e6))
                if not low.is_empty:
                    m = m.difference(low)
            v = m.intersection(a).area/max(m.union(a).area, 1e-9)
            if v > best[0]:
                best = (v, m)
        out.append((round(float(best[0]), 3), best[1]))
    return out if placed else [v for v, _ in out]


def learn(font_bytes, logo_text, logo_polys, LM, U, baseline, voc):
    """the rules from the logo's own word, and the honest test letter by letter (each letter predicted with the
    rules from the others). LM: the letter map's letters (with their ink), right to left. Returns None when the
    reference does not write the logo's word letter for letter."""
    from shapely.ops import unary_union
    lw = unary_union(list(logo_polys.values()))
    L0, _, _ = TR.word(font_bytes, logo_text, logo_polys, U, baseline, voc)
    rw = unary_union([l['ref'] for l in L0]); widen = (lw.bounds[2]-lw.bounds[0])/max(rw.bounds[2]-rw.bounds[0], 1e-9)
    kw = dict(voc=voc, widen=widen, x_right=lw.bounds[2])
    L, _, _ = TR.word(font_bytes, logo_text, logo_polys, U, baseline, **kw)
    ours = sorted([l for l in L if not l['main'].is_empty], key=lambda l: -l['main'].bounds[2])
    if len(ours) != len(LM):
        return None
    inks = [lm['ink'] for lm in LM]; mains = [r['main'] for r in ours]
    obs = [observe(r, inks[i], [q for j, q in enumerate(inks) if j != i], [q for j, q in enumerate(mains) if j != i], U, baseline, voc)
           for i, r in enumerate(ours)]
    H = max((baseline-q.bounds[1])/U for q in logo_polys.values())
    rules = fit(obs, H)
    band = voc['width']+0.1
    b_ = letters_iou(L, LM, U, baseline, band, placed=True); before = [v for v, _ in b_]
    after = []; drawn = []
    def drawn_with(r):
        """the logo's word drawn with rules r, its width fitted to the logo's with them (as make_word does): the width
        the boxes give up goes to the other letters"""
        Lr, _, _ = TR.word(font_bytes, logo_text, logo_polys, U, baseline, voc, rules=r)
        g = unary_union([l['ref'] for l in Lr]); wr = (lw.bounds[2]-lw.bounds[0])/max(g.bounds[2]-g.bounds[0], 1e-9)
        return TR.word(font_bytes, logo_text, logo_polys, U, baseline, voc=voc, widen=wr, x_right=lw.bounds[2], rules=r)[0]
    for i in range(len(LM)):
        ri = fit(obs[:i]+obs[i+1:], H)
        Li = drawn_with(ri)
        v, g = letters_iou(Li, LM, U, baseline, band, placed=True)[i]; after.append(v); drawn.append(g)
    # with every rule, the letter's own included: NOT a test (the letter sees its own answer); it shows what a rule
    # that only one letter has (the kaf's slant) does
    La = drawn_with(rules)
    own = letters_iou(La, LM, U, baseline, band)
    letters = []
    for i, (lm, o) in enumerate(zip(LM, obs)):
        letters.append(dict(name=lm.get('name') or (logo_text[i] if i < len(logo_text) else ''), form=lm.get('form'), kind=o['kind'],
                            ratio=round(o['ratio'], 3), tops=[[round(r['h'], 3), round(l['h'], 3), r['kind']] for r, l in o['tops']],
                            before=before[i], after=after[i], own=own[i]))
    # what can be tested: a rule shown by one letter alone is learnt but never checked on another letter
    shown = dict(tops_v=sum(1 for o in obs if any(r['kind'] == 'v' for r, _ in o['tops'])),
                 slant=sum(1 for o in obs if any(r['kind'] == 'd' for r, _ in o['tops'])),
                 counter=sum(1 for o in obs if o['kind'] == 'counter'), bar=sum(1 for o in obs if o['kind'] == 'bar'),
                 open=sum(1 for o in obs if o['kind'] == 'open'))
    return dict(rules=rules, letters=letters, shown=shown, widen=round(float(widen), 4),
                mean_before=round(float(np.mean(before)), 3), mean_after=round(float(np.mean(after)), 3), mean_own=round(float(np.mean(own)), 3),
                _drawn_before=[g for _, g in b_], _drawn_after=drawn)


def sheet(LM, res, U, baseline, SC=4, pad=12):
    """the test as a picture: the logo's letters; the reference before the rules; after them (each letter from the
    rules of the others). Red = the logo only, blue = ours only, grey = both."""
    import cv2
    from shapely.ops import unary_union
    from .build import render_png
    logo = unary_union([lm['ink'] for lm in LM])
    allg = unary_union([logo]+res['_drawn_before']+res['_drawn_after'])
    b = (allg.bounds[0]-pad, allg.bounds[1]-pad-28/SC*3, allg.bounds[2]+pad, allg.bounds[3]+pad+30/SC*3)
    def tile(drawn, title, scores):
        g = unary_union(drawn)
        t = render_png([(logo.difference(g), (60, 60, 230)), (g.difference(logo), (230, 120, 40)), (logo.intersection(g), (110, 110, 110))], b, scale=SC)
        cv2.putText(t, title, (10, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (0, 0, 160), 2, cv2.LINE_AA)
        for lm, sc in zip(LM, scores):
            x = int(((lm['ink'].bounds[0]+lm['ink'].bounds[2])/2-b[0])*SC)
            cv2.putText(t, '%d%%' % round(100*sc), (x-22, t.shape[0]-12), cv2.FONT_HERSHEY_SIMPLEX, 0.7,
                        (40, 140, 40) if sc >= 0.75 else ((0, 120, 200) if sc >= 0.55 else (0, 0, 200)), 2, cv2.LINE_AA)
        return t
    T1 = tile(res['_drawn_before'], 'before: the reference snapped to the logo  (mean %d%%)' % round(100*res['mean_before']),
              [l['before'] for l in res['letters']])
    T2 = tile(res['_drawn_after'], 'after: each letter with the rules learnt from the other letters  (mean %d%%)' % round(100*res['mean_after']),
              [l['after'] for l in res['letters']])
    return np.vstack([T1, np.full((8, T1.shape[1], 3), 255, np.uint8), T2])
