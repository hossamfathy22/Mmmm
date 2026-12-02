"""A new word's letters taken from the logo's own letters, where the logo has them (switch 'own_letters').

The designer's confirmed letter map says where each of the logo's letters is. For each letter of the new word:
  1. the logo has the same letter: the logo's letter itself, its own ink at its own size, laid where the reference
     puts that letter (moved only, matched on the centre-lines), the joins to its neighbours drawn with the logo's pen
     as curves continuing both strokes;
  2. otherwise: the reference's strokes with the logo's pen, as before. A letter with a kin letter in the logo
     (core/family.kin: ف's head is و's) is named as such; taking the shared part is the next step (it must know
     which part of the reference letter it replaces, else the letter comes out doubled).
The source of every letter is returned so the designer sees where each one came from."""
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import Point
from shapely import affinity
from .geom import centrelines
from . import family as FAM


def logo_letters(letter_map, polys, U, baseline):
    """the logo's letters with their ink, from the confirmed letter map"""
    from . import letters as LT
    lm = letter_map or {}
    if not lm.get('paths'):
        return []
    dots = lm.get('dots') or {}
    body = {k: v for k, v in polys.items() if k not in dots}
    P = [dict(points=q) for q in lm['paths']]
    L, _ = LT.letter_map(body, P, U, baseline, None, names=lm.get('names'), dots=None)
    out = []
    for l in L:
        g = l['ink']
        if g is None or g.is_empty or not l.get('name'):
            continue
        skel = []
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'Polygon' or q.area < 0.02*U*U:
                continue
            E, _ = centrelines(q, U, recentred=False, prune=0.08)
            skel += [np.asarray(e['P'], float) for e in E if len(e['P']) >= 3]
        out.append(dict(char=l['name'], form=l.get('form'), ink=g, skel=skel))
    return out


def _shift(S, R, iters=15):
    """the move (no scale, no turn) that lays point set S on point set R"""
    tR = cKDTree(R); t = R.mean(0)-S.mean(0)
    for _ in range(iters):
        _, i = tR.query(S+t); t = t+np.median(R[i]-(S+t), axis=0)
    return t


def _hermite(a, ta, b, tb, n=16):
    m = float(np.linalg.norm(b-a)); t = np.linspace(0, 1, n)[:, None]
    return (2*t**3-3*t**2+1)*a+(t**3-2*t**2+t)*m*ta+(-2*t**3+3*t**2)*b+(t**3-t**2)*m*tb


def _end_dir(P, at_end, k=4):
    Q = P[::-1] if at_end else P; k = min(k, len(Q)-1); v = Q[0]-Q[k]
    return v/max(np.linalg.norm(v), 1e-9)


def apply(rp, letters, lib, logo, U, text=None):
    """rp: the reference's pieces (pieces.ref_pieces, whole strokes); letters: the reference letters (curves.ref_letters);
    lib: the logo's pieces; logo: logo_letters(). Returns the new pieces list, the designer-style choice for the pieces
    built from kin pieces, and the source of every letter."""
    from .library import pick
    from .forms import forms as word_forms, FORM_AR
    out, choice, sources = [], {}, []
    whole = {}                                           # reference letter index -> the logo letter placed for it
    # each reference letter's form in the new word, from the spelling (the reference's glyphs in reading order)
    fm = word_forms(text or ''.join(l['char'] for l in letters if l['body'] is not None))
    # the shaped glyphs come in visual order (left to right), the spelling in reading order: matched from the end
    want, k = {}, 0
    for li in reversed(range(len(letters))):
        l = letters[li]
        if l['body'] is None:
            continue
        while k < len(fm) and fm[k][0] != l['char']:
            k += 1
        want[li] = fm[k][1] if k < len(fm) else None; k += 1
    for li, l in enumerate(letters):
        if l['body'] is None:
            continue
        mine = [r for r in rp if r.get('letter') == li and len(r['char']) == 1]
        R = np.vstack([r['P'] for r in mine]) if mine else None
        g, exact = pick(logo, l['char'], want.get(li))
        if g is not None and R is not None:
            # 1. the library's letter: the same letter in the same form first (its joins are the ones it needs)
            S = np.vstack(g['skel']) if g['skel'] else np.asarray(g['ink'].exterior.coords)
            t = _shift(S, R)
            whole[li] = dict(ink=affinity.translate(g['ink'], t[0], t[1]), skel=[s+t for s in g['skel']], char=l['char'])
            where = 'حرف الشعار نفسه' if g.get('source', 'logo') == 'logo' else 'من رسمك لـ«%s»' % g.get('word', '')
            if not exact:
                where += ' (بشكل %s، والمطلوب %s)' % (FORM_AR.get(g.get('form'), '؟'), FORM_AR.get(want.get(li), '؟'))
            sources.append(dict(char=l['char'], source='logo' if g.get('source', 'logo') == 'logo' else 'drawing', detail=where,
                                form=want.get(li), exact=exact))
            continue
        kin = sorted({e['char'] for e in logo} & (FAM.kin(l['char'])-{l['char']}))
        if kin:
            # a kin letter is in the logo (ف's head is و's): taking that shared part needs to know which part of the
            # reference letter it replaces; until then the letter is the reference's, and the designer is told
            sources.append(dict(char=l['char'], source='reference', form=want.get(li), detail='من المرجع بقلم الشعار (له قريب في الشعار: %s، لم يُؤخذ منه بعد)' % '، '.join(kin)))
            continue
        sources.append(dict(char=l['char'], source='reference', form=want.get(li), detail='من المرجع بقلم الشعار'))
    # the pieces: those of letters taken whole are replaced by the logo letter; joins that reached them are redrawn to it
    for r in rp:
        if len(r['char']) == 1 and r.get('letter') in whole:
            continue
        out.append(r)
    for li, w in whole.items():
        removed = [r for r in rp if r.get('letter') == li and len(r['char']) == 1]
        ends = np.vstack([np.vstack([r['P'][0], r['P'][-1]]) for r in removed]) if removed else np.zeros((0, 2))
        # the logo letter itself: a piece with fixed ink, its main centre-line kept as its path (levels move it)
        main = max(w['skel'], key=len) if w['skel'] else np.asarray(w['ink'].exterior.coords)[:, :2]
        out.append(dict(id='o%02d' % li, char=w['char'], letter=li, P=main.copy(), P0=main.copy(), ink0=w['ink'], ends=['end', 'end'],
                        kind='own', length=round(float(np.sum(np.linalg.norm(np.diff(main, axis=0), axis=1))/U), 3), height=0.0, given=True))
        tips = [(sk, e) for sk in w['skel'] for e in (0, 1)]
        if not tips or not len(ends):
            continue
        for br in [r for r in out if len(r['char']) > 1]:
            for k in (0, -1):
                if np.min(np.linalg.norm(ends-br['P'][k], axis=1)) >= 0.05*U:
                    continue
                # this join reached the replaced letter: it now runs from its other end to the nearest end of the logo
                # letter's centre-lines, leaving the way it left and arriving the way that centre-line goes on
                o = br['P'][-1] if k == 0 else br['P'][0]
                d_o = (br['P'][-2]-br['P'][-1]) if k == 0 else (br['P'][1]-br['P'][0])
                d_o = d_o/max(np.linalg.norm(d_o), 1e-9)
                sk, e = min(tips, key=lambda se: np.linalg.norm(se[0][-1 if se[1] else 0]-o))
                tip = sk[-1 if e else 0]
                br['P'] = _hermite(o, d_o, tip, -_end_dir(sk, e))
                break
    return out, choice, sources
