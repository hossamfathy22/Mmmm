"""The logo's letter library: every letter we have in the logo's hand, with its form (isolated, initial, medial, final).

Two sources:
  - the logo itself, by the designer's confirmed letter map (read live, so a corrected map corrects the library);
  - the words the designer drew (built from the drawing in the logo's hand, measured and applied), added on request.
A letter is kept with its dots (as they sat over or under it) and with where it touched its neighbours in its source
word: its entry (right) and exit (left), at which letters are joined when a word is assembled.
A new word takes each letter from here when the same letter in the same form is there (then the same letter in another
form, said so); what is still missing is listed for the designer to draw."""
import os
import numpy as np
import cv2
from shapely import wkt
from shapely.ops import unary_union
from shapely.geometry import Polygon
from .geom import centrelines
from .forms import forms as word_forms


def _skel(g, U):
    out = []
    for q in getattr(g, 'geoms', [g]):
        if q.geom_type != 'Polygon' or q.area < 0.02*U*U:
            continue
        E, _ = centrelines(q, U, recentred=False, prune=0.08)
        out += [np.asarray(e['P'], float) for e in E if len(e['P']) >= 3]
    return out


def assign_ink(geom, paths, step=0.5):
    """the ink of a word split between letters: every bit of ink to the letter whose strokes pass nearest
    paths: {key: [polyline, ...]} -> {key: polygon}"""
    x0, y0, x1, y1 = geom.bounds
    W, H = int((x1-x0)/step)+3, int((y1-y0)/step)+3
    px = lambda P: np.round((np.asarray(P)-[x0, y0])/step).astype(np.int32)
    mask = np.zeros((H, W), np.uint8)
    for q in getattr(geom, 'geoms', [geom]):
        cv2.fillPoly(mask, [px(q.exterior.coords)], 1)
        for h in q.interiors:
            cv2.fillPoly(mask, [px(h.coords)], 0)
    keys = list(paths); dist = []
    for k in keys:
        m = np.ones((H, W), np.uint8)
        for P in paths[k]:
            cv2.polylines(m, [px(P)], False, 0, 1)
        dist.append(cv2.distanceTransform(m, cv2.DIST_L2, 5))
    owner = np.argmin(np.stack(dist), 0); owner[mask == 0] = -1
    out = {}
    for i, k in enumerate(keys):
        lm = (owner == i).astype(np.uint8)
        cs, hier = cv2.findContours(lm, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
        polys = [Polygon(c[:, 0, :]*step+[x0, y0]).buffer(0) for c in cs if len(c) >= 3]
        g = unary_union(polys).intersection(geom) if polys else None
        if g is not None and not g.is_empty:
            out[k] = g
    return out


def anchors(inks, U):
    """where each letter of a word touched the next (the letters in reading order): the middle of the contact between
    their inks. Letter i's exit (left) and letter i+1's entry (right). A letter that did not touch its neighbour
    has no anchor on that side."""
    out = [dict(entry=None, exit=None) for _ in inks]
    for i in range(len(inks)-1):
        a, b = inks[i], inks[i+1]
        if a is None or b is None:
            continue
        touch = a.buffer(0.02*U).intersection(b.buffer(0.02*U))
        if touch.is_empty or touch.area < 1e-6:
            continue
        c = touch.centroid; pt = [float(c.x), float(c.y)]
        out[i]['exit'] = pt; out[i+1]['entry'] = pt
    return out


def logo_entries(project):
    """the logo's own letters, from the confirmed letter map, with their forms from the logo's spelling"""
    from .own import logo_letters
    lm = project.state.get('letters') or {}
    if not lm.get('confirmed') or not lm.get('names'):
        return []
    full = project.state.get('full') or {}
    U = project.state['U']; base = project.baseline_for(full.get('parts') or [])
    L = logo_letters(lm, {k: project.polys[k] for k in full.get('parts') or []}, U, base)
    fm = word_forms(''.join(n for n in lm['names'] if n))
    an = anchors([l['ink'] for l in L], U)
    dots_of = {}
    for part, li in (lm.get('dots') or {}).items():
        if part in project.polys:
            dots_of.setdefault(int(li), []).append(project.polys[part])
    out = []
    for i, l in enumerate(L):
        form = fm[i][1] if i < len(fm) and fm[i][0] == l['char'] else l.get('form')
        out.append(dict(char=l['char'], form=form, source='logo', word=''.join(lm['names']), ink=l['ink'], skel=l['skel'],
                        entry=an[i]['entry'], exit=an[i]['exit'], dots=unary_union(dots_of[i]) if i in dots_of else None))
    return out


def stored_entries(project):
    """the letters added from the designer's drawn words"""
    U = project.state['U']; out = []
    for e in project.state.get('library') or []:
        f = project.f(e['file'])
        if not os.path.exists(f):
            continue
        g = wkt.loads(open(f).read())
        d = wkt.loads(open(project.f(e['dots_file'])).read()) if e.get('dots_file') and os.path.exists(project.f(e['dots_file'])) else None
        out.append(dict(e, ink=g, skel=_skel(g, U), dots=d))
    return out


def entries(project):
    return logo_entries(project)+stored_entries(project)


def add_drawn_word(project):
    """the current word, drawn by the designer and built in the logo's hand (after measure-and-apply when done), into
    the library: each letter's ink (dots apart) from its own drawn strokes, its form from the word's spelling"""
    from . import recheck as RCK
    w = project.state.get('word') or {}
    if w.get('source') != 'drawing':
        raise ValueError('أضف إلى المكتبة كلمة بنيتها من رسمك (الخطوة ٨: ابنِ من رسمي)')
    f = project.f('word_final.wkt') if os.path.exists(project.f('word_final.wkt')) else project.f('word.wkt')
    g = wkt.loads(open(f).read()); U = project.state['U']
    body, dots = RCK.split_dots(g, U)
    B = project._pieces_parts(w['text'], 'drawing', None, w.get('dot_parts'))
    paths = {}
    for r in B['rp']:
        if len(r.get('char') or '') == 1:
            paths.setdefault(r['letter'], []).append(np.asarray(r['P'], float))
    ink = assign_ink(body, paths)
    fm = word_forms(w['text'])
    lib = [e for e in (project.state.get('library') or []) if e.get('word') != w['text']]   # the word again replaces itself
    order = sorted(ink)
    an = dict(zip(order, anchors([ink[li] for li in order], U)))
    # each dot to the letter it sits over or under (nearest across)
    dots_of = {}
    for d in list(getattr(dots, 'geoms', [dots])) if dots is not None and not getattr(dots, 'is_empty', True) else (list(dots) if isinstance(dots, list) else []):
        li = min(order, key=lambda k: abs(d.centroid.x-ink[k].centroid.x) if not (ink[k].bounds[0] <= d.centroid.x <= ink[k].bounds[2]) else -1)
        dots_of.setdefault(li, []).append(d)
    added = []
    import hashlib
    tag = hashlib.md5(w['text'].encode()).hexdigest()[:8]
    for li in order:
        rs = [r for r in B['rp'] if r.get('letter') == li and len(r.get('char') or '') == 1]
        ch = rs[0]['char'] if rs else '?'
        form = fm[li][1] if li < len(fm) and fm[li][0] == ch else None
        name = 'lib_%s_%d.wkt' % (tag, li)                                    # the same name every run
        open(project.f(name), 'w').write(ink[li].wkt)
        e = dict(char=ch, form=form, source='drawing', word=w['text'], file=name, entry=an[li]['entry'], exit=an[li]['exit'])
        if li in dots_of:
            open(project.f('lib_%s_%d_dots.wkt' % (tag, li)), 'w').write(unary_union(dots_of[li]).wkt); e['dots_file'] = 'lib_%s_%d_dots.wkt' % (tag, li)
        lib.append(e); added.append(e)
    project.state['library'] = lib; project.save()
    return added


def pick(pool, char, form):
    """the library's letter for char in form: the same form first, then another form of the same letter"""
    same = [e for e in pool if e['char'] == char]
    exact = [e for e in same if e.get('form') == form]
    if exact:
        # the designer's own drawing before the logo's letter only when the logo has not got it in that form
        return exact[0], True
    return (same[0], False) if same else (None, False)


def sheet(pool, U, SC=3, pad=10):
    """the library as a picture: every letter, numbered (the names and forms are in the table beside it)"""
    from .build import render_png
    tiles = []
    for i, e in enumerate(pool):
        g = e['ink']; x0, y0, x1, y1 = g.bounds
        t = render_png([(g, (30, 30, 30) if e['source'] == 'logo' else (150, 60, 20))], (x0-pad, y0-pad, x1+pad, y1+pad), scale=SC)
        t = cv2.copyMakeBorder(t, 30, 6, 6, 6, cv2.BORDER_CONSTANT, value=(255, 255, 255))
        cv2.putText(t, str(i+1), (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 180), 2)
        tiles.append(t)
    if not tiles:
        return np.full((60, 400, 3), 255, np.uint8)
    H = max(t.shape[0] for t in tiles)
    row = [cv2.copyMakeBorder(t, 0, H-t.shape[0], 0, 0, cv2.BORDER_CONSTANT, value=(255, 255, 255)) for t in tiles]
    return np.hstack(row[::-1])                                          # right to left, as the word is read
