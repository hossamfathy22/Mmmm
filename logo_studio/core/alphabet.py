"""Stage 4: the whole Naskh table (28 letters, each in its forms) drawn in the logo's style, each glyph with its status.

Every glyph of the table is drawn by the handles of stage 3 (core/style.py), learnt from ALL the logo's letters except
those the designer marked as the logo's signature. Its status says how far it can be trusted:

  - logo:    the logo has this letter in this form: it is drawn from the designer's own points;
  - shared:  every role it uses is shown by at least two of the logo's letters (stage 3 could test those roles
             honestly on the logo's letters; the glyph itself is not tested: the logo does not have it);
  - single:  a role it uses is shown by one letter of the logo only: learnt, but never tested;
  - unseen:  a role it uses is not in the logo at all: drawn from the nearest of the logo's other pieces, a guess the
             designer should look at.

Dots: the logo's own dot for the same number of dots (Makita draws two dots as one dash), set above or below the letter
at the logo's gap; a number of dots the logo never shows is built from the dot it does show, and said so."""
import math
import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from shapely import affinity
from . import table as TB
from . import style as ST

FORMS = ('isolated', 'final', 'medial', 'initial')
FORMS_AR = {'isolated': 'منفرد', 'final': 'أخير', 'medial': 'وسط', 'initial': 'أول'}
STATUS_AR = {'logo': 'من الشعار', 'shared': 'أدواره في حرفين من الشعار', 'single': 'من حرف واحد', 'unseen': 'غير موجود في الشعار'}
RANK = {'logo': 0, 'shared': 1, 'single': 2, 'unseen': 3}


def _roles_of(C):
    return sorted({c['rin'] for c in C if c['rin'] != 'start'})


def dot_style(view, dots, S):
    """the logo's dots: for each number of dots the logo shows, its shape (centred at 0,0, pixels) and its gap to the
    letter (above: dot bottom to the letter's top; below: dot top to the baseline), from the letters that carry them.
    dots: {letter index: [polygons]}"""
    B = view['baseline']; out = {}
    by = {s['index']: s for s in S}
    for i, polys in dots.items():
        s = by.get(i); g = s and s['g']
        if not g or not g.get('dots'):
            continue
        n = g['dots']['n']; side = g['dots']['side']
        shape = unary_union(polys); c = shape.centroid
        ink = s['ink']
        gap = (ink.bounds[1]-shape.bounds[3]) if side == 'above' else (shape.bounds[1]-B)
        out[n] = dict(shape=affinity.translate(shape, -c.x, -c.y), gap=float(gap), side=side)
    return out


def _dots(g, body, ds, U, B):
    """the glyph's dots in the logo's style, and a note if the logo does not show this many"""
    d = g.get('dots')
    if not d or not d.get('n'):
        return None, None
    n, side = d['n'], d['side']
    note = None
    if n in ds:
        shape = ds[n]['shape']; gap = ds[n]['gap']
    elif ds:
        k = min(ds, key=lambda m: abs(m-n)); base = ds[k]['shape']; gap = ds[k]['gap']
        h = base.bounds[3]-base.bounds[1]
        sq = box(-h/2, -h/2, h/2, h/2)
        if n == 1:
            shape = sq
        elif n == 3:
            shape = unary_union([affinity.translate(base, 0, h*0.75), affinity.translate(sq, 0, -h*0.75)])
        else:
            shape = base
        note = 'dots'
    else:
        h = 0.25*U; shape = box(-h/2, -h/2, h/2, h/2); gap = 0.1*U; note = 'dots'
    x0, y0, x1, y1 = body.bounds
    at = np.asarray(d['at'], float); tx = at[:, 0].mean()
    P = [p for s in g['strokes'] for p in s['P']]; txs = [p[0] for p in P]
    f = (max(txs)-tx)/max(1e-6, max(txs)-min(txs))                   # how far across the letter (0 right, 1 left)
    cx = x1-f*(x1-x0)
    sb = shape.bounds
    cy = (y0-gap-sb[3]) if side == 'above' else (B+gap-sb[1])
    return affinity.translate(shape, cx, cy), note


def generate(view, lean, alif_px, signature=(), dots=None):
    """every glyph of the table in the logo's style: [{letter, form, glyph, status, roles, notes, body, dots, anchors}]
    (pixels, the glyph's first anchor at x=0 on the logo's baseline)"""
    U, B = view['U'], view['baseline']
    S = ST.samples(view); sig = set(signature)
    rule = [s for s in S if s['index'] not in sig] or S
    M = ST.learn(rule, U, B)
    shown = {}
    for s in rule:
        for r in _roles_of(s['C']):
            shown.setdefault(r, set()).add(s['glyph'])
    mine = {s['glyph']: s for s in rule}
    ds = dot_style(view, dots or {}, S)
    out = []
    for letter in TB.letters():
        for form in FORMS:
            g = TB.glyph(letter, form)
            if g is None:
                continue
            key = '%s/%s' % (letter, form); notes = []
            if key in mine:
                C = [dict(c, p=c['l']-np.array([mine[key]['C'][0]['l'][0], 0.0])) for c in mine[key]['C']]
                status = 'logo'; roles = _roles_of(C)
            else:
                C, why = ST.synth(M, g, 0.0, lean)
                roles = _roles_of(C)
                status = 'shared'
                for r in roles:
                    k = len(shown.get(r, ()))
                    st = 'unseen' if k == 0 else ('single' if k == 1 else 'shared')
                    if RANK[st] > RANK[status]:
                        status = st
                if 'direction' in why:
                    notes.append('direction:' + ','.join(why['direction']))
            body = ST.draw(ST._lines(C, U, B, 'p'), M['W']*U, M['join'], M['cap'])
            dot, dn = _dots(g, body, ds, U, B) if not body.is_empty else (None, None)
            if dn:
                notes.append(dn)
            out.append(dict(letter=letter, form=form, glyph=key, status=status, roles=roles,
                            unseen=[r for r in roles if not shown.get(r)], single=[r for r in roles if len(shown.get(r, ())) == 1],
                            notes=notes, body=body, dots=dot, anchors=[[round(float(c['p'][0]*U), 2), round(float(B-c['p'][1]*U), 2)] for c in C]))
    return dict(glyphs=out, pen=dict(W=M['W'], join=M['join'], cap=M['cap']), U=U, baseline=B,
                shown={r: sorted(v) for r, v in shown.items()})


def summary(res):
    c = {}
    for g in res['glyphs']:
        c[g['status']] = c.get(g['status'], 0)+1
    return c


def svg_path(geom):
    d = []
    for q in getattr(geom, 'geoms', [geom]):
        if q.is_empty or q.geom_type != 'Polygon':
            continue
        for r in [q.exterior]+list(q.interiors):
            d.append('M' + ' L'.join('%.1f %.1f' % (x, y) for x, y in r.coords) + 'Z')
    return ' '.join(d)


COL = {'logo': (40, 40, 40), 'shared': (30, 120, 60), 'single': (200, 130, 20), 'unseen': (200, 50, 50)}


def sheet(res, font_path=None, cell=150, pad=14):
    """the alphabet as a picture: a row per letter, a column per form (isolated on the right, as Arabic reads),
    each glyph filled in its status colour, the baseline dashed"""
    from PIL import Image, ImageDraw, ImageFont
    G = res['glyphs']; U, B = res['U'], res['baseline']
    letters = []
    for g in G:
        if g['letter'] not in letters:
            letters.append(g['letter'])
    cols = list(reversed(FORMS))                                   # left to right on the picture: initial ... isolated
    allb = unary_union([g['body'] for g in G]+[g['dots'] for g in G if g['dots'] is not None])
    # one scale for all, set by the logo's own range (the alif's top to a descender below the baseline);
    # a glyph wider than its cell is drawn smaller and marked with a frame
    top = B-1.6*U; bot = B+0.9*U
    sc = (cell-2*pad)/(bot-top)
    CW, CH = int(cell*2.2), cell; head = 40; side = 60
    im = Image.new('RGB', (side+CW*4, head+CH*len(letters)), 'white'); dr = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype(font_path, 30) if font_path else ImageFont.load_default()
        f2 = ImageFont.truetype(font_path, 16) if font_path else ImageFont.load_default()
    except Exception:
        f = f2 = ImageFont.load_default()
    for j, form in enumerate(cols):
        dr.text((side+j*CW+10, 10), form, fill=(90, 90, 90), font=f2)
    by = {(g['letter'], g['form']): g for g in G}
    for i, l in enumerate(letters):
        y0 = head+i*CH
        dr.line([(0, y0), (im.width, y0)], fill=(225, 225, 225))
        dr.text((im.width-50, y0+CH/2-22), l, fill=(30, 30, 30), font=f)
        for j, form in enumerate(cols):
            g = by.get((l, form))
            if not g:
                continue
            x0 = side+j*CW
            ox = x0+CW-pad - 0*sc                                    # the glyph's first anchor (x=0) near the cell's right
            ex = unary_union([g['body']]+([g['dots']] if g['dots'] is not None else [])).bounds
            k = min(1.0, (CW-2*pad)/max(1e-6, (ex[2]-ex[0])*sc))
            if k < 1:
                dr.rectangle([x0+3, y0+3, x0+CW-3, y0+CH-3], outline=(200, 200, 200))
            s_ = sc*k
            ox = x0+(CW-(ex[2]-ex[0])*s_)/2 - ex[0]*s_               # centred across the cell
            oy = y0+pad+(1-k)*(B-top)*sc - top*s_
            by_ = oy+B*s_
            dr.line([(x0+6, by_), (x0+CW-6, by_)], fill=(150, 200, 150), width=1)
            for geom, colr in ((g['body'], COL[g['status']]), (g['dots'], COL[g['status']])):
                if geom is None:
                    continue
                for q in getattr(geom, 'geoms', [geom]):
                    if q.geom_type != 'Polygon' or q.is_empty:
                        continue
                    dr.polygon([(ox+x*s_, oy+y*s_) for x, y in q.exterior.coords], fill=colr)
                    for h in q.interiors:
                        dr.polygon([(ox+x*s_, oy+y*s_) for x, y in h.coords], fill='white')
    return im
