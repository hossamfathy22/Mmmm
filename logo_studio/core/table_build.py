"""Building the Naskh letter table (core/table.py reads it): each letter's description (data/naskh_spec.json, written
by hand or corrected in the studio's table editor) laid onto the same letter of Dr. Mamoun Sakkal's Arabic Alphabet
Chart, read from the vector PDF on the user's machine (neither the chart nor its outlines are kept in the repository).

For each letter and form: the chart's letter is read as an exact outline from its cell, put in table units (alif = 1,
baseline 0, y up, x = 0 at its body's right edge); each stroke of the description is drawn through its anchors and
laid onto the middle of the letter's ink (points outside the ink are brought in, then every point goes to the middle
of the straight cut across the stroke through it; a free end stops where the ink stops); the anchors move with it.
Checked: how much of the line lies in the ink, how much of the ink lies near a line, the dots against the letter's own."""
import os, json
import numpy as np
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import unary_union, nearest_points
from shapely import affinity
from .geom import recentre
from .translate import _rdp

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data')
SPEC = os.path.join(DATA, 'naskh_spec.json'); TABLE = os.path.join(DATA, 'naskh_table.json')
ABOUT = ("The Naskh letter table, built from logo_studio/data/naskh_spec.json laid onto the letters of Dr. Mamoun Sakkal's Arabic "
         "Alphabet Chart (sakkal.com). Table units: alif = 1, baseline y = 0, y up, x = 0 at the letter's body's right edge. Each stroke: "
         "its centre-line P in writing order, its anchors (indices into P), and its roles [role, from anchor, to anchor]. No outlines are kept.")

NAMES = {'Alef': 'ا', 'Ba': 'ب', 'Ta': 'ت', 'Tha': 'ث', 'Jeem': 'ج', 'Ha': 'ح', 'Kha': 'خ', 'Dal': 'د', 'Thal': 'ذ', 'Ra': 'ر',
         'Zai': 'ز', 'Seen': 'س', 'Sheen': 'ش', 'Sad': 'ص', 'Dad': 'ض', 'Toa': 'ط', 'Zhoa': 'ظ', 'Ain': 'ع', 'Ghain': 'غ',
         'Fa': 'ف', 'Qaf': 'ق', 'Kaf': 'ك', 'Lam': 'ل', 'Meem': 'م', 'Nun': 'ن', 'He': 'ه', 'Waw': 'و', 'Ya': 'ي'}
FORMS = {'Isolated': 'isolated', 'Final': 'final', 'Medial': 'medial', 'Initial': 'initial'}
# the dots each letter has (count, side): checked against what is read from the chart
DOTS = {'ب': (1, 'below'), 'ت': (2, 'above'), 'ث': (3, 'above'), 'ج': (1, 'below'), 'خ': (1, 'above'), 'ذ': (1, 'above'),
        'ز': (1, 'above'), 'ش': (3, 'above'), 'ض': (1, 'above'), 'ظ': (1, 'above'), 'غ': (1, 'above'), 'ف': (1, 'above'),
        'ق': (2, 'above'), 'ن': (1, 'above'), 'ي': (2, 'below')}
BLACK = (0.14, 0.12, 0.13); ORANGE = (0.97, 0.54, 0.12)


def _bez(p0, p1, p2, p3, n=12):
    t = np.linspace(0, 1, n)[:, None]
    return (1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t**2*p2+t**3*p3


def _poly(d):
    """a filled PDF path -> polygon (even-odd)"""
    rings, cur, last = [], [], None
    def close():
        if len(cur) > 2:
            rings.append(np.array(cur))
    for it in d['items']:
        k = it[0]
        if k in ('l', 'c'):
            a = np.array(it[1])
            if last is None or np.linalg.norm(a-last) > 1e-3:
                close(); cur = [a]
            if k == 'l':
                b = np.array(it[2]); cur.append(b)
            else:
                b = np.array(it[4]); cur.extend(list(_bez(a, np.array(it[2]), np.array(it[3]), b)[1:]))
            last = b
        elif k == 're':
            close(); r = it[1]; rings.append(np.array([[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]])); cur = []; last = None
        elif k == 'qu':
            close(); q = it[1]; rings.append(np.array([[q.ul.x, q.ul.y], [q.ur.x, q.ur.y], [q.lr.x, q.lr.y], [q.ll.x, q.ll.y]])); cur = []; last = None
    close()
    g = None
    for r in rings:
        p = Polygon(r).buffer(0)
        if not p.is_empty:
            g = p if g is None else g.symmetric_difference(p)
    return g


def read_chart(pdf):
    """the chart's letters: {'ب/initial': polygon in table units}"""
    import fitz
    pg = fitz.open(pdf)[0]
    words = pg.get_text('words')
    rows = {}
    for w in words:
        t = w[4]
        key = t if t in NAMES else ('Ain' if t.startswith('A') and t.endswith('in') and len(t) <= 4 else None)
        if key and w[0] > 300 and key not in rows:
            rows[key] = (w[1]+w[3])/2
    heads = {w[4]: (w[0]+w[2])/2 for w in words if w[4] in FORMS and w[1] < 120}
    if len(rows) != 28 or len(heads) != 4:
        raise ValueError('not the chart expected: %d rows, %d columns' % (len(rows), len(heads)))
    ys = sorted(rows.items(), key=lambda kv: kv[1])
    base = {}
    for d in pg.get_drawings():
        c = d.get('color')
        if c and tuple(round(x, 2) for x in c) == ORANGE and d['type'] == 's':
            y = (d['rect'].y0+d['rect'].y1)/2; n = min(ys, key=lambda kv: abs(kv[1]-y))[0]
            base.setdefault(n, []).append(y)
    cells, loose = {}, []
    for d in pg.get_drawings():
        f = d.get('fill')
        if not f or tuple(round(x, 2) for x in f) != BLACK or 'f' not in d['type']:
            continue
        r = d['rect']; cx, cy = (r.x0+r.x1)/2, (r.y0+r.y1)/2
        if cx < 425:                                                             # the notes on the left
            continue
        g = _poly(d)
        if g is None or g.is_empty:
            continue
        n, ny = min(ys, key=lambda kv: abs(kv[1]-cy)); col = min(heads.items(), key=lambda kv: abs(kv[1]-cx))[0]
        if abs(ny-cy) > 19:
            loose.append((col, g)); continue                                     # a long tail reaching the next row
        cells.setdefault((n, col), []).append(g)
    for col, g in loose:                                                         # goes with the letter it touches
        near = [(k, min(q.distance(g) for q in v)) for k, v in cells.items() if k[1] == col]
        k, dist = min(near, key=lambda t: t[1])
        if dist < 1.0:
            cells[k].append(g)
    alif = unary_union(cells[('Alef', 'Isolated')]); H = float(np.median(base['Alef']))-alif.bounds[1]
    out = {}
    for (n, col), gs in cells.items():
        g = unary_union(gs).buffer(0); b = float(np.median(base[n])); s = 1.0/H
        right = max(getattr(g, 'geoms', [g]), key=lambda q: q.area).bounds[2]     # the body's right edge (dots can stand out past it)
        out['%s/%s' % (NAMES[n], FORMS[col])] = affinity.affine_transform(g, [s, 0, 0, -s, -s*right, s*b])
    return out


def _catmull(A, per=0.01):
    """a centripetal Catmull-Rom line through the anchors; returns the points and each anchor's index"""
    A = np.asarray(A, float)
    if len(A) == 2:
        n = max(int(np.linalg.norm(A[1]-A[0])/per), 2)
        return np.linspace(A[0], A[1], n+1), [0, n]
    P = np.vstack([2*A[0]-A[1], A, 2*A[-1]-A[-2]]); pts = [A[0]]; idx = [0]
    for i in range(1, len(P)-2):
        p0, p1, p2, p3 = P[i-1], P[i], P[i+1], P[i+2]
        t0 = 0; t1 = t0+np.linalg.norm(p1-p0)**0.5+1e-9; t2 = t1+np.linalg.norm(p2-p1)**0.5+1e-9; t3 = t2+np.linalg.norm(p3-p2)**0.5+1e-9
        n = max(int(np.linalg.norm(p2-p1)/per), 2)
        for t in np.linspace(t1, t2, n+1)[1:]:
            a1 = (t1-t)/(t1-t0)*p0+(t-t0)/(t1-t0)*p1; a2 = (t2-t)/(t2-t1)*p1+(t-t1)/(t2-t1)*p2; a3 = (t3-t)/(t3-t2)*p2+(t-t2)/(t3-t2)*p3
            b1 = (t2-t)/(t2-t0)*a1+(t-t0)/(t2-t0)*a2; b2 = (t3-t)/(t3-t1)*a2+(t-t1)/(t3-t1)*a3
            pts.append((t2-t)/(t2-t1)*b1+(t-t1)/(t2-t1)*b2)
        idx.append(len(pts)-1)
    return np.array(pts), idx


def lay(anchors, ink, U=0.15):
    """a stroke onto the middle of the ink: (points, anchor indices)"""
    P, idx = _catmull(anchors)
    inner = ink.buffer(-0.008)
    inner = inner if not inner.is_empty else ink
    Q = []
    for p in P:
        pt = Point(*p)
        Q.append(p if ink.contains(pt) else np.array(nearest_points(inner, pt)[0].coords[0]))
    Q = np.array(Q)
    R = recentre(Q*100, affinity.scale(ink, 100, 100, origin=(0, 0)), U*100, it=3)/100
    R[0], R[-1] = (Q[0], Q[-1]) if np.allclose(anchors[0], anchors[-1]) else (R[0], R[-1])
    # a free end stops where this letter's ink stops (a tapered tip: letters sharing a description end a little
    # differently), never past its last-but-one anchor
    near = ink.buffer(0.004); idx = list(idx)
    while len(R)-1 > idx[-2]+2 and not near.contains(Point(*R[-1])):
        R = R[:-1]
    idx[-1] = len(R)-1
    k = 0
    while k < idx[1]-2 and not near.contains(Point(*R[k])):
        k += 1
    if k:
        R = R[k:]; idx = [0]+[i-k for i in idx[1:]]
    return R, idx


def _keep(P, idx, eps=0.004):
    """fewer points, the anchors kept"""
    out = [P[0]]; nidx = [0]
    for a, b in zip(idx[:-1], idx[1:]):
        seg = _rdp(P[a:b+1], eps)
        out.extend(seg[1:]); nidx.append(len(out)-1)
    return np.array(out), nidx


def build_one(key, spec, chart):
    """one letter and form: (table entry, check) from its description laid onto the chart's letter; without the chart
    (None), the anchors' own line is kept and nothing is checked"""
    letter, form = key.split('/')
    g = spec['glyphs'][key]
    src = spec['glyphs'][g['same_as']] if 'same_as' in g else g
    ink_all = chart.get(key) if chart else None
    strokes = []; lines = []
    if ink_all is not None:
        parts = sorted(getattr(ink_all, 'geoms', [ink_all]), key=lambda q: -q.area)
        main = parts[0]; small = parts[1:]
    else:
        main = None; small = []
    for s in src['strokes']:
        if main is not None:
            P, idx = lay(s['anchors'], main)
            inside = float(np.mean([main.buffer(0.004).contains(Point(*p)) for p in P]))
        else:
            P, idx = _catmull(s['anchors']); inside = None
        lines.append(LineString(P))
        Pk, ik = _keep(P, idx)
        strokes.append(dict(P=np.round(Pk, 4).tolist(), anchors=ik, roles=[[r, int(a), int(b)] for r, a, b in s['roles']],
                            **({'inside': round(inside, 3)} if inside is not None else {})))
    dots = []
    if src.get('marks') != 'kaf':
        for q in small:
            c = q.centroid; dots.append(dict(at=[round(c.x, 4), round(c.y, 4)], size=round(float(np.sqrt(q.area)), 4)))
    if dots:                                                                     # two dots drawn as one shape count as two: by size
        unit = min(d['size'] for d in dots)
        n = int(sum(max(1, round((d['size']/unit)**2)) for d in dots))
    else:
        n = 0
    side = ('below' if np.mean([d['at'][1] for d in dots]) < 0.05 else 'above') if dots else None
    snapped = {}
    allP = np.vstack([s['P'] for s in strokes])
    for k in ('entry', 'exit'):
        if k in src:
            q = allP[np.argmin(np.linalg.norm(allP-np.asarray(src[k]), axis=1))]
            snapped[k] = np.round(q, 4).tolist()
    xs, ys = allP[:, 0], allP[:, 1]
    box = main.bounds if main is not None else (xs.min(), ys.min(), 0.0, ys.max())
    entry = dict(letter=letter, form=form, strokes=strokes, dots=dict(n=n, side=side, at=[d['at'] for d in dots]),
                 width=round(-box[0], 4), top=round(box[3], 4), bottom=round(box[1], 4), **snapped)
    if 'same_as' in g:
        entry['same_as'] = g['same_as']
    want = DOTS.get(letter, (0, None))
    if main is not None:
        near = unary_union([l.buffer(0.06) for l in lines])
        check = dict(inside=min(s['inside'] for s in strokes), cover=round(float(main.intersection(near).area/main.area), 3), dots=[n, side],
                     dots_ok=(n, side if n else None) == (want[0], want[1] if want[0] else None))
    else:
        check = dict(inside=None, cover=None, dots=[n, side], dots_ok=None)
    return entry, check


def passes(key, check, table):
    """the check a letter must pass: its line in the ink, the ink near its lines, its dots. A closed head with almost
    no counter (the medial ain, the isolated meem) is a solid shape more than a stroke: its line goes round it"""
    if check.get('inside') is None:
        return None
    loop = any(r == 'loop' for s in table['glyphs'][key]['strokes'] for r, _, _ in s['roles'])
    return bool(check['inside'] >= (0.9 if loop else 0.95) and check['cover'] >= (0.75 if loop else 0.85) and check['dots_ok'])


def build(spec, chart):
    table = {}; report = {}
    for key in spec['glyphs']:
        if chart is not None and key not in chart:
            report[key] = dict(error='not in the chart'); continue
        table[key], report[key] = build_one(key, spec, chart)
    return table, report


def load_spec(path=None):
    return json.load(open(path or SPEC, encoding='utf-8'))


def save(spec, table, report, spec_path=None, table_path=None):
    """the description (as written: one letter per line) and the table"""
    s = json.dumps({k: v for k, v in spec.items() if k != 'glyphs'}, ensure_ascii=False, indent=2)[:-2]
    s += ',\n  "glyphs": {\n' + ',\n'.join('    %s: %s' % (json.dumps(k, ensure_ascii=False), json.dumps(v, ensure_ascii=False))
                                         for k, v in spec['glyphs'].items()) + '\n  }\n}\n'
    json.loads(s)
    open(spec_path or SPEC, 'w', encoding='utf-8').write(s)
    json.dump(dict(about=ABOUT, roles=spec['roles'], glyphs=table, check=report), open(table_path or TABLE, 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))


COLORS = {'v': (40, 120, 220), 'h': (40, 120, 220), 'd': (30, 160, 200), 'tooth': (0, 150, 150), 'bowl': (200, 80, 40), 'bowl_low': (150, 50, 160),
          'loop': (40, 150, 40), 'open_head': (60, 170, 60), 'jaw': (0, 130, 90), 'cup': (170, 40, 120), 'neck': (180, 120, 0), 'tail': (120, 60, 160),
          'join': (150, 150, 150)}


def sheet(table, chart, report, per_row=6, S=170):
    import cv2
    tiles = []
    for key, t in table.items():
        ink = chart[key]; x0, y0, x1, y1 = ink.bounds; x0 = min(x0, -0.3); y0 = min(y0, -0.15); y1 = max(y1, 0.5)
        W, Hh = int((x1-x0)*S)+30, int((y1-y0)*S)+52
        im = np.full((Hh, W, 3), 255, np.uint8)
        tp = lambda P: np.array([[(x-x0)*S+15, (y1-y)*S+22] for x, y in P], np.int32)
        cv2.line(im, (0, int(y1*S+22)), (W, int(y1*S+22)), (150, 210, 150), 1)
        for q in getattr(ink, 'geoms', [ink]):
            cv2.fillPoly(im, [tp(q.exterior.coords)], (215, 215, 215))
            for h in q.interiors:
                cv2.fillPoly(im, [tp(h.coords)], (255, 255, 255))
        for s in t['strokes']:
            P = np.asarray(s['P']); A = s['anchors']
            for r, a, b in s['roles']:
                cv2.polylines(im, [tp(P[A[a]:A[b]+1])], False, COLORS.get(r, (0, 0, 0)), 3, cv2.LINE_AA)
            for i in A:
                cv2.circle(im, tuple(tp([P[i]])[0]), 4, (60, 60, 60), -1)
            cv2.circle(im, tuple(tp([P[0]])[0]), 6, (30, 170, 30), 2)                     # where the pen starts
        for k, c in (('entry', (210, 120, 20)), ('exit', (30, 30, 210))):
            if k in t:
                cv2.drawMarker(im, tuple(tp([t[k]])[0]), c, cv2.MARKER_TRIANGLE_DOWN, 14, 2)
        rp = report[key]; ok = passes(key, rp, dict(glyphs=table))
        cv2.putText(im, key.split('/')[1], (4, Hh-26), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 150), 1)
        cv2.putText(im, 'in %d%% cover %d%% dots %s' % (round(100*rp['inside']), round(100*rp['cover']), rp['dots'][0]), (4, Hh-9),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.38, (30, 140, 30) if ok else (0, 0, 200), 1)
        tiles.append((key, im))
    rows = []; cur = []
    for k, im in tiles:
        cur.append(im)
        if len(cur) == per_row:
            rows.append(cur); cur = []
    if cur:
        rows.append(cur)
    out = []
    for r in rows:
        h = max(i.shape[0] for i in r)
        out.append(np.hstack([np.pad(i, ((0, h-i.shape[0]), (0, 6), (0, 0)), constant_values=255) for i in r]))
    w = max(o.shape[1] for o in out)
    return np.vstack([np.pad(o, ((0, 8), (0, w-o.shape[1]), (0, 0)), constant_values=255) for o in out])


