"""A new word assembled from the logo's letter library, letter by letter, the way a cursive font attaches its glyphs:
each letter is laid so that its entry (where, in its source word, it touched the letter before it) meets the exit of
the letter laid before it; a letter that does not join the one before it stands at the logo's own gap from it. The
widths and the spacing are the letters' own, not a reference's.

A letter the library has not got (in any form) is drawn from the reference with the logo's pen: its entry and exit
are where its centre-lines leave it low on the right and on the left. Every letter's source is returned, and what is
missing is listed for the designer to draw."""
import numpy as np
from shapely import affinity
from shapely.ops import unary_union
from . import curves as CV
from .forms import forms as word_forms, FORM_AR, NO_FORWARD


def _ref_item(l, m, U, baseline, dot_parts=None):
    """a reference letter drawn with the logo's pen; its entry and exit: the low ends of its centre-lines, right and left"""
    ink = unary_union([CV.stroke_ink(np.asarray(st['P']), m, U) for st in l['strokes']]) if l['strokes'] else l['body']
    pts = np.vstack([np.asarray(st['P'])[[0, -1]] for st in l['strokes']]) if l['strokes'] else np.asarray(l['body'].exterior.coords)
    low = pts[(baseline-pts[:, 1])/U < 0.5]
    low = low if len(low) else pts
    entry = low[np.argmax(low[:, 0])].tolist(); exit_ = low[np.argmin(low[:, 0])].tolist()
    d = CV.place_dots([l], dot_parts) if dot_parts else []                 # the logo's own dot strokes, where the reference puts its dots
    return dict(ink=ink, entry=entry, exit=exit_, dots=unary_union(d) if d else None, skel=[np.asarray(st['P'], float) for st in l['strokes']])


def _hermite(a, ta, b, tb, n=18):
    d = float(np.linalg.norm(b-a)); t = np.linspace(0, 1, n)[:, None]
    return (2*t**3-3*t**2+1)*a+(t**3-2*t**2+t)*d*ta+(-2*t**3+3*t**2)*b+(t**3-t**2)*d*tb


def _toward(skel, c, r, U, inside, back=0.12, reach=0.6):
    """where the letter's centre-lines cross the circle of radius r round c on the letter's own side (the crossing
    nearest the letter's middle, `inside`: a stroke may run on past the anchor), the direction from there towards c,
    and the stretch of centre-line from there inwards, back U long (for a round end)"""
    best = None
    for P in skel:
        Q = np.asarray(P, float)
        if len(Q) < 3 or np.min(np.linalg.norm(Q-c, axis=1)) > reach*U:
            continue
        d = np.linalg.norm(Q-c, axis=1)
        for j in range(len(Q)-1):
            if (d[j] < r) == (d[j+1] < r):
                continue
            o = j+1 if d[j] < r else j                       # the point just outside the circle
            step = 1 if o == j+1 else -1                     # going on away from c
            score = float(np.linalg.norm(Q[o]-inside))
            if best is None or score < best[0]:
                best = (score, Q, o, step)
    if best is None:
        return None
    _, Q, o, step = best
    v = c-Q[o]; v = v/max(np.linalg.norm(v), 1e-9)
    R = Q[o::step] if step == 1 else Q[o::-1]
    sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=1))]
    stretch = R[sl <= back*U]
    return Q[o], v, (stretch if len(stretch) >= 3 else R[:4])


def _no_slivers(g, U, e=0.03):
    """a letter cut out of its word keeps hairline slivers of its neighbours' ink: those (thinner than 2e U) go; the
    letter's own corners are not rounded (only what an opening takes away in a piece bigger than a corner goes)"""
    o = g.buffer(-e*U).buffer(e*U)
    if o.is_empty:
        return g
    gone = g.difference(o)
    big = [q for q in getattr(gone, 'geoms', [gone]) if q.area > 0.005*U*U]
    return g.difference(unary_union(big)).buffer(0) if big else g


def _ends_at(skel, c, U, reach=0.25):
    """does one of the letter's strokes end at c (so it can be cut back there without leaving a hole)"""
    ends = [np.asarray(P, float)[k] for P in skel if len(P) >= 3 for k in (0, -1)]
    return bool(ends) and min(np.linalg.norm(e-c) for e in ends) <= reach*U


def logo_gap(pool, U, default=0.15):
    """the logo's own gap between two letters that do not join (from its letters side by side), else default"""
    lg = [e for e in pool if e['source'] == 'logo']
    g = [lg[i]['ink'].bounds[0]-lg[i+1]['ink'].bounds[2] for i in range(len(lg)-1)
         if lg[i]['exit'] is None and lg[i+1]['entry'] is None and lg[i]['ink'].bounds[0] > lg[i+1]['ink'].bounds[2]]
    return float(np.median(g))/U if g else default


def assemble(text, pool, ref_letters, m, U, baseline, x_right, gap=None, dot_parts=None):
    """text: the new word; pool: library entries (core/library.entries); ref_letters: the word set in the reference on
    the logo (curves.ref_letters), used only for the letters the library has not got. Returns the word's ink, its
    letters (placed), the source of every letter and the missing ones."""
    from .library import pick
    gap = logo_gap(pool, U) if gap is None else gap
    fm = word_forms(text)
    # the reference's letters in reading order (the shaped glyphs come left to right)
    refs = [l for l in reversed(ref_letters) if l['body'] is not None]
    items, sources, missing = [], [], []
    k = 0
    for i, (ch, form) in enumerate(fm):
        e, exact = pick(pool, ch, form)
        while k < len(refs) and refs[k]['char'] != ch:
            k += 1
        ref = refs[k] if k < len(refs) else None; k += 1
        if e is not None:
            # a drawn letter was cut out of its word by nearest stroke (the logo's are by the designer's map, and their
            # thin tapered ends must stay)
            it = dict(ink=_no_slivers(e['ink'], U) if e['source'] != 'logo' else e['ink'], entry=e.get('entry'), exit=e.get('exit'), dots=e.get('dots'), skel=e.get('skel') or [])
            where = 'حرف الشعار نفسه' if e['source'] == 'logo' else 'من رسمك لـ«%s»' % e.get('word', '')
            if not exact:
                where += ' (بشكل %s، والمطلوب %s)' % (FORM_AR.get(e.get('form'), '؟'), FORM_AR.get(form, '؟'))
            sources.append(dict(char=ch, form=form, source='logo' if e['source'] == 'logo' else 'drawing', detail=where, exact=exact))
        elif ref is not None:
            it = _ref_item(ref, m, U, baseline, dot_parts)
            sources.append(dict(char=ch, form=form, source='reference', detail='من المرجع بقلم الشعار: ليس في المكتبة'))
            missing.append([ch, form])
        else:
            sources.append(dict(char=ch, form=form, source='none', detail='لا مصدر')); missing.append([ch, form]); continue
        it['char'], it['form'] = ch, form
        items.append(it)
    # the layout, right to left
    placed = []
    for i, it in enumerate(items):
        g = it['ink']
        if not placed:
            t = np.array([x_right-g.bounds[2], 0.0])
        else:
            prev = placed[-1]
            joins = prev['char'] not in NO_FORWARD and prev['exit'] is not None and it['entry'] is not None
            if joins:
                # across only: every letter stays on its own baseline; a difference in height is the join's to bridge
                t = np.array([prev['exit'][0]-it['entry'][0], 0.0])
                # two letters from different words must not lie over each other (their joins were at other heights):
                # moved apart until only their joining ends touch, and the join bridges the rest
                from shapely.geometry import Point as _P
                # (where the two joins are at different heights, only a small touch is allowed: the one would lie over
                # the other's body)
                kr = 0.25*U if abs(prev['exit'][1]-it['entry'][1]) < 0.2*U else 0.06*U
                keep = _P(prev['exit']).buffer(kr)
                for _ in range(30):
                    ov = prev['ink'].intersection(affinity.translate(g, t[0], t[1])).difference(keep.union(_P(np.asarray(it['entry'])+t).buffer(kr)))
                    if ov.area <= 0.01*U*U:
                        break
                    t = t-[0.05*U, 0]
            else:
                t = np.array([prev['ink'].bounds[0]-gap*U-g.bounds[2], 0.0])
        mv = lambda q: affinity.translate(q, t[0], t[1]) if q is not None else None
        P = dict(char=it['char'], form=it['form'], ink=mv(g), dots=mv(it.get('dots')), skel=[q+t for q in it.get('skel') or []],
                 entry=(np.asarray(it['entry'])+t).tolist() if it['entry'] is not None else None,
                 exit=(np.asarray(it['exit'])+t).tolist() if it['exit'] is not None else None)
        placed.append(P)
    # the joins: both cut ends trimmed back a little, and the two letters joined by a curve with the logo's pen that
    # leaves the one the way its stroke goes and enters the other the way its stroke goes on (cut faces from two
    # different words do not meet cleanly); an entry or exit the word does not use is trimmed and given a round end
    from shapely.geometry import Point
    rc = 0.12*U; seams = []
    for i, p in enumerate(placed):
        joined_before = i > 0 and placed[i-1]['char'] not in NO_FORWARD and placed[i-1]['exit'] is not None and p['entry'] is not None
        joined_after = i+1 < len(placed) and p['char'] not in NO_FORWARD and p['exit'] is not None and placed[i+1]['entry'] is not None
        for side, used in (('entry', joined_before), ('exit', joined_after)):
            if p[side] is None:
                continue
            # cut back only where a stroke ends at the anchor (never a hole in the middle of a stroke): a used one a
            # little, the join is laid from there; an unused one further, and given a round end
            c = np.asarray(p[side]); r = rc if used else 0.18*U
            if not _ends_at(p['skel'], c, U):
                continue
            mid = p['ink'].representative_point(); mid = np.array([mid.x, mid.y])
            tip = _toward(p['skel'], c, r, U, mid)
            if tip is None:
                continue
            cut = p['ink'].difference(Point(c).buffer(r))
            # what the cut leaves beyond the anchor (a stroke that ran on past it) goes too
            parts = [q for q in getattr(cut, 'geoms', [cut]) if q.area >= 0.04*U*U]
            p['ink'] = unary_union(parts) if parts else cut
            if not used:
                seams.append(CV.stroke_ink(tip[2], m, U, swell=False))
    for a_, b_ in zip(placed[:-1], placed[1:]):
        if a_['char'] in NO_FORWARD or a_['exit'] is None or b_['entry'] is None:
            continue
        mid = lambda q: np.array([q.representative_point().x, q.representative_point().y])
        ta = _toward(a_['skel'], np.asarray(a_['exit']), rc, U, mid(a_['ink']))
        tb = _toward(b_['skel'], np.asarray(b_['entry']), rc, U, mid(b_['ink']))
        if ta is None or tb is None:
            c = np.asarray(a_['exit']); seams.append(CV.stroke_ink(np.linspace(c+[0.07*U, 0], c-[0.07*U, 0], 8), m, U, swell=False)); continue
        pa, da, _ = ta; pb, db, _ = tb
        seams.append(CV.stroke_ink(_hermite(pa, da, pb, -db), m, U, swell=False))
    # closed over a hair's width: the letters of one drawn word laid back side by side leave hairline gaps between them
    e = 0.015*U
    ink = unary_union([q.buffer(e) for q in [p['ink'] for p in placed]+seams]).buffer(-e)
    ink = unary_union([ink]+[p['dots'] for p in placed if p['dots'] is not None]).buffer(0)
    return ink, placed, sources, missing
