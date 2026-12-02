"""A project on disk: the picture, the curves, the designer's marks and choices, every result. One folder per logo."""
import os, json, uuid, time, numpy as np, cv2
from shapely.geometry import Point
from shapely.ops import unary_union
from .vectorize import vectorize, parts_svg
from .geom import polys_of, centrelines
from .measure import measure_mark, spans, unify, gate, CATS
from .reference import shape_word, to_logo, place
from .build import build, polygon_svg, render_png
from .fullmeasure import full_measure, sheet as full_sheet
from . import outline as OL
from . import letters as LT
from . import translate as TRL
from . import recheck as RCK
from . import curves as CRV
from . import pieces as PC
from . import family as FAM
from .bezier import smooth_geom
from . import options as OPT
from . import own as OWN
from . import library as LIB
from . import assemble as ASM
from . import drawing as DRW

ROOT = os.environ.get('LOGO_STUDIO_PROJECTS', os.path.join(os.path.dirname(os.path.dirname(__file__)), 'projects'))

def _np(o):
    if isinstance(o, np.ndarray):
        return o.tolist()
    if isinstance(o, (np.floating,)):
        return float(o)
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, np.bool_):
        return bool(o)
    if isinstance(o, dict):
        return {k: _np(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_np(v) for v in o]
    return o

def geom_path(g):
    """shapely geometry -> SVG path data (straight segments; for the preview)"""
    out = []
    for q in ([g] if g.geom_type == 'Polygon' else list(getattr(g, 'geoms', []))):
        if q.is_empty or q.geom_type != 'Polygon':
            continue
        for r in [q.exterior]+list(q.interiors):
            c = np.array(r.coords)
            out.append('M'+' L'.join('%.2f %.2f' % (x, y) for x, y in c)+'Z')
    return ' '.join(out)

class Project:
    def __init__(self, pid):
        self.id = pid; self.dir = os.path.join(ROOT, pid)
        self.state = json.load(open(self.f('state.json'))) if os.path.exists(self.f('state.json')) else {}
        self._polys = None; self._cls = {}

    def f(self, name):
        return os.path.join(self.dir, name)

    def opt(self, key):
        """a switch for new behaviour (core/options.py): the project's own setting, else the default"""
        return OPT.get(self.state, key)

    def save(self):
        json.dump(_np(self.state), open(self.f('state.json'), 'w'))

    @staticmethod
    def create(image_bytes, filename):
        pid = time.strftime('%Y%m%d-%H%M%S')+'-'+uuid.uuid4().hex[:6]
        d = os.path.join(ROOT, pid); os.makedirs(d, exist_ok=True)
        ext = os.path.splitext(filename or 'logo.png')[1].lower() or '.png'
        open(os.path.join(d, 'source'+ext), 'wb').write(image_bytes)
        p = Project(pid); p.state = dict(id=pid, source='source'+ext, created=time.time(), step=1)
        img = p.image()
        if img is None:
            raise ValueError('هذا الملف ليس صورة')
        p.state['picture'] = [int(img.shape[1]), int(img.shape[0])]; p.save()
        return p

    # ---------- step 1: curves
    def image(self):
        return cv2.imdecode(np.frombuffer(open(self.f(self.state['source']), 'rb').read(), np.uint8), cv2.IMREAD_UNCHANGED)

    def vectorize(self, box=None):
        img = self.image()
        r = vectorize(img, box=box)
        self.state.update(box=box, crop=r['crop'], size=r['size'], parts=r['parts'], report=r['report'], picture=[int(img.shape[1]), int(img.shape[0])])
        for k in ('marks', 'measure', 'full', 'reference', 'design', 'result'):
            self.state.pop(k, None)
        self.state.setdefault('U', None); self.state['U'] = self.suggest_unit(); self.state['baseline'] = self.suggest_baseline()
        open(self.f('logo.svg'), 'w').write(parts_svg(r['parts'], r['size']))
        self.save(); self._polys = None; self._cls = {}
        return r

    def suggest_unit(self):
        """a first guess for the unit: the height most parts share (e.g. the Latin x-height); the designer can change it"""
        hs = np.array([p['bbox'][3] for p in self.state['parts']])
        if not len(hs):
            return 1.0
        best = None
        for h in hs:
            n = int(np.sum(np.abs(hs-h) <= 0.06*h))
            if best is None or n > best[0] or (n == best[0] and h < best[1]):
                best = (n, float(h))
        return float(np.median(hs[np.abs(hs-best[1]) <= 0.06*best[1]]))

    def suggest_row_baselines(self):
        """a first guess for every row (a logo can have rows in two scripts): the height where most of the row's ink
        columns end at the bottom, the line most letters sit on (descenders and tails are fewer)"""
        from shapely.geometry import LineString
        out = {}
        for r in sorted(set(p.get('row', 0) for p in self.state['parts'])):
            ps = [p for p in self.state['parts'] if p.get('row', 0) == r]
            big = max(self.polys[p['name']].area for p in ps)
            geoms = [self.polys[p['name']] for p in ps if self.polys[p['name']].area >= 0.15*big]
            bottoms = []
            for g in geoms:
                x0, y0, x1, y1 = g.bounds
                for x in np.arange(x0+0.5, x1, 1.0):
                    c = LineString([(x, y0-1), (x, y1+1)]).intersection(g)
                    if not c.is_empty:
                        bottoms.append(c.bounds[3])
            if not bottoms:
                continue
            b = np.round(np.array(bottoms)).astype(int); lo = b.min()
            h = np.bincount(b-lo); h = np.convolve(h, np.ones(3), 'same')         # the most common bottom, give or take a pixel
            out[str(r)] = float(lo+int(np.argmax(h)))
        return out

    def baseline_for(self, names):
        """the baseline of the row these parts are in (the designer's per-row value, else the logo's one baseline)"""
        rb = self.state.get('row_baselines') or {}
        rows = {str(p.get('row', 0)) for p in self.state['parts'] if p['name'] in set(names)}
        if len(rows) == 1 and list(rows)[0] in rb:
            return float(rb[list(rows)[0]])
        return self.state['baseline']

    def suggest_baseline(self):
        """first guess: the bottom line most big parts of the first row sit on"""
        ps = [p for p in self.state['parts'] if p.get('row', 0) == 0]
        if not ps:
            return 0.0
        hmax = max(p['bbox'][3] for p in ps); big = [p for p in ps if p['bbox'][3] > 0.5*hmax]
        return float(np.median([p['bbox'][1]+p['bbox'][3] for p in big]))*0.98

    @property
    def polys(self):
        if self._polys is None:
            self._polys = polys_of(self.state['parts'])
        return self._polys

    def cls(self, part):
        if part not in self._cls:
            self._cls[part] = centrelines(self.polys[part], self.state['U'], recentred=False)[0]
        return self._cls[part]

    # ---------- steps 3-5: marks, measures, unified numbers, test
    def measure(self, marks, overrides=None, hairline_one=True):
        U = self.state['U']; polys = self.polys
        used = {}
        for m in marks:
            c = (np.asarray(m['p0'], float)+np.asarray(m['p1'], float))/2
            used.setdefault(min(polys, key=lambda k: polys[k].distance(Point(c))), True)
        cls = {p: self.cls(p) for p in used}
        res = {m['id']: measure_mark(m, {k: polys[k] for k in used}, cls, U) for m in marks}
        sp = spans(marks, res, polys, cls, U)
        table, spec = unify(marks, res, sp, U, hairline_one=hairline_one, overrides=overrides)
        g = gate(sp, spec, polys, res, marks, U)
        self.state['marks'] = marks
        self.state['measure'] = dict(results=res, spans=sp, table=table, spec=spec, gate=g, overrides=overrides or {}, hairline_one=hairline_one)
        self.save()
        return self.state['measure']

    # ---------- step 5: complete measurements (automatic, the whole logo or the chosen parts)
    def full(self, parts=None):
        names = parts or [p['name'] for p in self.state['parts']]
        polys = {k: self.polys[k] for k in names}
        base = self.baseline_for(names)
        r = full_measure(polys, [q for q in self.state['parts'] if q['name'] in names], self.state['U'], base,
                         cls={k: self.cls(k) for k in names})
        r['baseline'] = base
        cv2.imwrite(self.f('full_measures.png'), full_sheet(polys, r, self.state['U'], base))
        # the check: draw the parts back from these numbers, level by level, and compare
        r['redraw'] = OL.check(polys, r['outline'], self.state['U'])
        cv2.imwrite(self.f('redraw_check.png'), OL.check_sheet(polys, r['outline'], self.state['U']))
        # the curved path: centre-lines and thickness by direction, pressure and swelling; and its own check
        body = {k: v for k, v in polys.items() if v.area > 0.25*self.state['U']**2} or polys
        r['curves'] = CRV.measure(body, self.state['U'])
        r['curves_check'] = CRV.check(body, r['curves'], self.state['U'])
        cv2.imwrite(self.f('curves_check.png'), CRV.check_sheet(body, r['curves'], self.state['U'], left_out={k: v for k, v in polys.items() if k not in body}))
        r['style'] = 'geometric' if r['outline']['straight_share'] >= 0.6 else 'curved'
        r['parts'] = names
        self.state['full'] = r; self.save()
        return r

    # ---------- step 5b: the letter map (the designer draws one path through each letter, right to left)
    def letters(self, paths, names=None, dots=None, parts=None):
        names_all = [q['name'] for q in self.state['parts']]
        dots = {k: int(v) for k, v in (dots or {}).items() if k in names_all}
        use = parts or names_all
        polys = {k: self.polys[k] for k in use if k in self.polys}
        for d in dots:
            polys.setdefault(d, self.polys[d])
        P = sorted([dict(points=q) for q in paths if len(q) >= 2], key=lambda q: -float(np.mean(np.array(q['points'])[:, 0])))
        body = {k: v for k, v in polys.items() if k not in dots}
        # only the parts the paths go through are the word
        from shapely.geometry import LineString
        body = {k: v for k, v in body.items() if any(v.distance(LineString(q['points'])) < 0.2*self.state['U'] for q in P)}
        polys = dict(body, **{d: self.polys[d] for d in dots})
        fam = ((self.state.get('full') or {}).get('unified') or {}).get('edge_angles')
        base = self.baseline_for(list(polys.keys()))
        L, J = LT.letter_map(polys, P, self.state['U'], base, fam, names=names, dots=dots)
        if names and all(names) and len(names) == len(L):
            # the form of each letter from the word's spelling (certain), not from where its ink ends
            from .forms import forms as word_forms
            for l, (_, f) in zip(L, word_forms(''.join(names))):
                l['form'] = f
        cv2.imwrite(self.f('letters.png'), LT.sheet(polys, L, J, self.state['U'], base))
        out = dict(paths=[q['points'] for q in P], names=names, dots=dots,
                   letters=[{k: v for k, v in l.items() if k != 'ink'} for l in L], joins=J, confirmed=True)
        self.state['letters'] = out; self.save()
        return out

    def letters_propose(self, logo_text):
        """a letter map proposed for any logo, for the designer to correct: the logo's word set in the reference and
        laid on the logo (as in the letter-by-letter test), each of the logo's centre-line points given to the letter
        of the nearest reference point, one path per letter through its points; the dots to the letter they sit over;
        then the letter map as from the designer's own paths"""
        from scipy.spatial import cKDTree
        if not self.state.get('font'):
            raise ValueError('حمّل الخط المرجعي أولاً (الخطوة ٧): منه يُقترح مكان كل حرف')
        full = self.state.get('full') or {}
        if not full.get('parts'):
            raise ValueError('قِس الشعار أولاً (الخطوة ٥)')
        if not logo_text:
            raise ValueError('اكتب نص كلمة الشعار نفسها')
        U = self.state['U']; base = self.baseline_for(full['parts']); body = self.letter_body()
        font = open(self.f(self.state['font']), 'rb').read()
        s, widen = CRV.placement(font, logo_text, body, U, base)
        L = CRV.ref_letters(font, logo_text, U, base, s, widen, x_right=body.bounds[2])
        pts, lab = [], []
        for i, l in enumerate(L):
            for st in l['strokes']:
                P = np.asarray(st['P'], float)[::2]; pts.append(P); lab += [i]*len(P)
        if not pts:
            raise ValueError('لم تُقرأ حروف المرجع')
        A = np.vstack(pts); lab = np.array(lab)
        LB = FAM.skeleton_points(body, U)
        M, _, _ = FAM.align(A, LB)
        own = lab[cKDTree(M).query(LB)[1]]
        paths, names = [], []
        for i in sorted(set(own.tolist())):
            Q = LB[own == i]
            if len(Q) < 5:
                continue
            paths.append(LT._order(Q)[::3].round(2).tolist()); names.append(L[i]['char'])
        order = sorted(range(len(paths)), key=lambda k: -float(np.mean(np.asarray(paths[k])[:, 0])))
        paths = [paths[k] for k in order]; names = [names[k] for k in order]
        # the dots: the parts left out of the letters' body, each to the letter whose path passes nearest under/over it
        dots = {}
        for k in full['parts']:
            q = self.polys[k]
            if q.area >= 0.15*max(self.polys[n].area for n in full['parts']):
                continue
            cx = q.centroid.x
            dots[k] = int(min(range(len(paths)), key=lambda j: float(np.min(np.abs(np.asarray(paths[j])[:, 0]-cx)))))
        out = self.letters(paths, names, dots, parts=full['parts'])
        out['proposed'] = True; out['confirmed'] = False
        self.state['letters'].update(proposed=True, confirmed=False); self.save()
        return out

    def library(self):
        """the logo's letter library: what it has, letter by letter, with form and source; its picture"""
        pool = LIB.entries(self)
        cv2.imwrite(self.f('library.png'), LIB.sheet(pool, self.state['U']))
        return [dict(n=i+1, char=e['char'], form=e.get('form'), source=e['source'], word=e.get('word')) for i, e in enumerate(pool)]

    def library_add_word(self):
        """the current word drawn by the designer into the library"""
        added = LIB.add_drawn_word(self)
        return dict(added=[dict(char=e['char'], form=e['form'], word=e['word']) for e in added], library=self.library())

    def letters_confirm(self):
        """the designer has looked at the letter map (and corrected it): its letters may now build new words"""
        if not self.state.get('letters'):
            raise ValueError('لا خريطة حروف بعد')
        self.state['letters']['confirmed'] = True; self.save()
        return self.state['letters']

    # ---------- a whole new word: the reference's structure, the logo's numbers, joins and dots by the letter map
    def logo_body(self):
        lm = self.state.get('letters') or {}; dots = sorted((lm.get('dots') or {}).keys())   # a fixed order: the same every run
        names = (self.state.get('full') or {}).get('parts') or [q['name'] for q in self.state['parts']]
        return {k: self.polys[k] for k in names if k not in dots}, [self.polys[d] for d in dots]

    def new_word(self, text, minor=None, logo_text=None, dot_parts=None):
        from shapely import wkt
        if not self.state.get('font'):
            raise ValueError('حمّل الخط المرجعي أولاً (الخطوة ٧)')
        full = self.state.get('full') or {}
        if full.get('style') == 'curved':
            return self._new_word_curved(text, logo_text, dot_parts)
        U, base = self.state['U'], self.baseline_for(full.get('parts') or [])
        body, dot_parts = self.logo_body()
        lm = self.state.get('letters') or {}
        logo_text = ''.join(n for n in (lm.get('names') or []) if n) or None
        joins = [(j['bottom']+j['top'])/2 for j in lm.get('joins', []) if j['bottom'] < 0.05]
        gaps = {'above': [], 'below': []}
        for l in lm.get('letters', []):
            for d in l['dots']:
                gaps[d['where']].append(d['gap'])
        ga = float(np.mean(gaps['above'])) if gaps['above'] else 0.085; gb = float(np.mean(gaps['below'])) if gaps['below'] else 0.04
        font = open(self.f(self.state['font']), 'rb').read()
        r = TRL.make_word(font, text, body, U, base, logo_text=logo_text, dot_parts=dot_parts, gap_above=ga, gap_below=gb,
                          join_levels=[float(np.mean(joins))] if joins else None, minor=minor)
        gate = None
        if logo_text:                                                           # the logo's own word, rebuilt the same way
            from shapely import affinity
            lb = unary_union(list(body.values()))
            g0 = TRL.make_word(font, logo_text, body, U, base, logo_text=logo_text, join_levels=[float(np.mean(joins))] if joins else None, minor=minor)['geom']
            gate = round(float(max(affinity.translate(g0, dx, 0).intersection(lb).area/max(affinity.translate(g0, dx, 0).union(lb).area, 1e-9)
                                   for dx in np.arange(-0.6*U, 0.6*U, 2.0))), 3)
        open(self.f('word.wkt'), 'w').write(r['geom'].wkt)
        self._word_files(r['geom'], 'word')
        self.state['word'] = dict(text=text, minor=minor, widen=round(r['widen'], 3), gap_above=ga, gap_below=gb, path=geom_path(r['geom']), gate=gate,
                                  letter_fit=self.letter_fit(font, logo_text, unary_union(list(body.values())), word=text),
                                  odd={k: len(v) for k, v in r['odd'].items()}); self.save()
        return self.state['word']

    def _new_word_curved(self, text, logo_text=None, dot_parts=None):
        """a curved logo: the reference's centre-lines kept curved, drawn with the logo's thickness (by direction,
        swelling); the logo's own dot strokes by their count"""
        if self.opt('library_assembly') and LIB.entries(self):
            return self._assemble_word(text, logo_text, dot_parts)
        if self.opt('unified_recheck') or self.opt('own_letters'):
            # the same word drawn by the pieces machinery with every stroke the logo's pen: one complete measure-and-
            # apply (levels, lean held, dots, thickness), and any stroke can be swapped for a piece of the logo
            return self.compose_word(text, logo_text, dot_parts, source='font', pen_only=True)
        full = self.state['full']; U = self.state['U']; base = self.baseline_for(full['parts'])
        lm = self.state.get('letters') or {}
        logo_text = logo_text or ''.join(n for n in (lm.get('names') or []) if n)
        if not logo_text:
            raise ValueError('اكتب نص كلمة الشعار نفسها، ليُضبط حجم المرجع ونسبته عليها')
        dot_names = set((dot_parts or {}).values()) | set((lm.get('dots') or {}).keys())
        body = unary_union([self.polys[k] for k in full['parts'] if k not in dot_names])
        font = open(self.f(self.state['font']), 'rb').read()
        s, widen = CRV.placement(font, logo_text, body, U, base)
        gate = CRV.gate(font, logo_text, body, full['curves'], U, base, s, widen)     # the logo's own word, rebuilt the same way
        dots = {int(n): self.polys[k] for n, k in (dot_parts or {}).items() if k in self.polys}
        g, _ = CRV.draw_word(font, text, full['curves'], U, base, s, widen, x_right=body.bounds[2], dot_parts=dots)
        g = smooth_geom(g, U)
        open(self.f('word.wkt'), 'w').write(g.wkt); self._word_files(g, 'word')
        self.state['word'] = dict(text=text, style='curved', logo_text=logo_text, dot_parts=dot_parts, scale=round(s, 5), widen=round(widen, 3),
                                  letter_fit=self.letter_fit(font, logo_text, body, word=text),
                                  gate=gate, path=geom_path(g), odd={}); self.save()
        return self.state['word']

    # ---------- a curved logo's new word built from the logo's own pieces (its strokes cut where they meet the bar)
    def letter_body(self):
        """the logo's letters without their dots and marks (parts smaller than 15% of the biggest)"""
        names = (self.state.get('full') or {}).get('parts') or [q['name'] for q in self.state['parts']]
        ps = [self.polys[k] for k in names]
        big = max(q.area for q in ps)
        return unary_union([q for q in ps if q.area >= 0.15*big])

    def letter_fit(self, font_bytes, logo_text, body=None, word=None):
        """the reference judged letter by letter on the logo (each letter hidden in turn and predicted)"""
        if not logo_text:
            return None
        full = self.state.get('full') or {}
        stroke = ((full.get('curves') or {}).get('width') or {}).get('median')
        base = self.baseline_for(full.get('parts') or [])
        try:
            return FAM.for_word(FAM.letter_fit(font_bytes, logo_text, body if body is not None else self.letter_body(), self.state['U'], base, stroke), word)
        except Exception:
            return None

    def rank_fonts(self, fonts, logo_text, word=None):
        """several reference fonts judged letter by letter on the logo; the best font for each letter"""
        if not (self.state.get('full') or {}).get('curves'):
            raise ValueError('قِس الشعار أولاً (الخطوة ٥)')
        if not logo_text:
            raise ValueError('اكتب نص كلمة الشعار نفسها')
        full = self.state['full']
        stroke = full['curves']['width']['median']
        return FAM.rank_letters(self.letter_body(), logo_text, fonts, self.state['U'], self.baseline_for(full.get('parts') or []), stroke, word=word or None)

    def _pieces_setup(self, dot_parts=None):
        full = self.state['full']; U = self.state['U']; base = self.baseline_for(full['parts'])
        lm = self.state.get('letters') or {}
        dot_names = set((dot_parts or {}).values()) | set((lm.get('dots') or {}).keys())
        polys = {k: self.polys[k] for k in full['parts'] if k not in dot_names}
        return polys, U, base

    def pieces(self, dot_parts=None):
        """the logo's pieces: every stroke cut where it touches the bar, each with its kind, size and thickness; the
        picture pieces.png"""
        polys, U, base = self._pieces_setup(dot_parts)
        lib = PC.library(polys, U, base)
        cv2.imwrite(self.f('pieces.png'), PC.sheet(polys, lib, U, base))
        out = [{k: v for k, v in q.items() if k not in ('P', 'W', 'ink')} for q in lib]
        self.state['pieces'] = dict(dot_parts=dot_parts, pieces=out); self.save()
        return self.state['pieces']

    def set_drawing(self, data, filename):
        """the designer's drawing of the new word (SVG, AI or PDF), drawn over the pieces picture: its strokes are the
        new word's centre-lines and their colours the kinds of piece"""
        try:
            svg = DRW.to_svg(data, filename)
        except Exception:
            raise ValueError('تعذّرت قراءة الملف: احفظه SVG أو PDF (أو AI متوافق مع PDF)')
        strokes, guides, images = DRW.read(svg)
        if not strokes:
            raise ValueError('لا ضربات في الرسم: ارسم الكلمة بضربات (stroke) لا بأشكال مملوءة')
        open(self.f('drawing.svg'), 'w').write(svg)
        polys, U, base = self._pieces_setup((self.state.get('word') or {}).get('dot_parts'))
        m = (self.state.get('full') or {}).get('curves') or {}
        sl, T, how = DRW.place_on_logo(strokes, images, PC.sheet_box(polys), 5, U, (m.get('width') or {}).get('median', 0.17), base)
        self.state['drawing'] = dict(file=filename, strokes=len(strokes), placed_by=how,
                                     kinds=[DRW.kind_of(st['rgb']) for st in strokes],
                                     guides=[round(float((base-T(np.array([[0.0, g]]))[0, 1])/U), 3) for g in guides])
        self.save()
        return self.state['drawing']

    def _pieces_parts(self, text, source='font', logo_text=None, dot_parts=None, pen_only=False):
        """what a word from the logo's pieces is built from: the logo's pieces, the new word's pieces (from the reference
        or from the designer's drawing) and its dots"""
        if source != 'drawing' and not self.state.get('font'):
            raise ValueError('حمّل الخط المرجعي أولاً (الخطوة ٧)')
        full = self.state.get('full') or {}
        if not full.get('curves'):
            raise ValueError('قِس الشعار أولاً (الخطوة ٥)')
        polys, U, base = self._pieces_setup(dot_parts)
        body = unary_union(list(polys.values())); m = full['curves']
        lib = PC.library(polys, U, base)
        cv2.imwrite(self.f('pieces.png'), PC.sheet(polys, lib, U, base))
        dps = {int(n): self.polys[k] for n, k in (dot_parts or {}).items() if k in self.polys}
        out = dict(polys=polys, U=U, base=base, body=body, m=m, lib=lib, source=source, pen_only=pen_only)
        if source == 'drawing':
            if not os.path.exists(self.f('drawing.svg')):
                raise ValueError('ارفع رسمك للكلمة أولاً')
            strokes, guides, images = DRW.read(open(self.f('drawing.svg')).read())
            sl, T, how = DRW.place_on_logo(strokes, images, PC.sheet_box(polys), 5, U, m['width']['median'], base)
            rp, groups = PC.drawing_pieces(sl, U, base, text)
            out.update(rp=rp, placed_by=how, strokes_on_logo=sl, dots=lambda rp_: PC.drawing_dots(rp_, groups, dps, body, U), gate=None, scale=None, widen=None, logo_text=None)
        else:
            lm = self.state.get('letters') or {}
            logo_text = logo_text or ''.join(n for n in (lm.get('names') or []) if n)
            if not logo_text:
                raise ValueError('اكتب نص كلمة الشعار نفسها، ليُضبط حجم المرجع ونسبته عليها')
            font = open(self.f(self.state['font']), 'rb').read()
            s, widen = CRV.placement(font, logo_text, body, U, base)
            L = CRV.ref_letters(font, text, U, base, s, widen, x_right=body.bounds[2])
            rp = PC.ref_pieces(L, U, base, cut=not pen_only, smooth_joins=self.opt('joint_ends'))
            # the gate: the logo's own word rebuilt the same way (pieces, or the pen), laid on the logo
            Ly = CRV.ref_letters(font, logo_text, U, base, s, widen, x_right=body.bounds[2]); rpy = PC.ref_pieces(Ly, U, base, cut=not pen_only, smooth_joins=self.opt('joint_ends'))
            py = PC.propose(rpy, lib, U)
            gy, _ = PC.compose(rpy, lib, m, U, {k: None for k in py} if pen_only else py)
            from shapely import affinity
            gate = max(affinity.translate(gy, dx, 0).intersection(body).area/max(affinity.translate(gy, dx, 0).union(body).area, 1e-9)
                       for dx in np.arange(-0.6*U, 0.6*U, 2.0))
            sources, own_choice = None, {}
            lm_ = self.state.get('letters') or {}
            if pen_only and self.opt('own_letters'):
                # the library: the logo's letters by its confirmed map (none from an unconfirmed one: a wrong map would
                # transplant wrong ink) and the letters of the words the designer drew
                pool = LIB.entries(self)
                if pool:
                    rp, own_choice, sources = OWN.apply(rp, L, lib, pool, U, text)
                else:
                    sources = [dict(char=l['char'], source='reference', detail='من المرجع: لا خريطة حروف معتمدة ولا حروف من رسمك بعد (الخطوة ٥)')
                               for l in L if l['body'] is not None]
            out.update(own_choice=own_choice, sources=sources)
            out.update(rp=rp, placed_by=None, dots=lambda rp_: CRV.place_dots(L, dps), gate=round(float(gate), 3), scale=round(s, 5), widen=round(widen, 3), logo_text=logo_text,
                       letter_fit=self.letter_fit(font, logo_text, body, word=text))
        return out

    def _pieces_build(self, B, choice=None, pressure=False):
        """the word from the parts: the program's choice of a logo piece for each new piece (every stroke with the logo's
        pen, for a word drawn with the pen), the designer's changes on top"""
        gain = B.get('gain', 1.0)
        proposal = PC.propose(B['rp'], B['lib'], B['U'])
        ch = {k: None for k in proposal} if B.get('pen_only') else dict(proposal)
        ch.update(B.get('own_choice') or {})                                   # pieces from a kin letter of the logo
        for k, v in (choice or {}).items():
            if k in ch:
                ch[k] = v or None
        g, placed = PC.compose(B['rp'], B['lib'], B['m'], B['U'], ch, pressure=pressure, gain=gain, joint_ends=self.opt('joint_ends'))
        g = unary_union([g]+B['dots'](B['rp'])).buffer(0)
        # specks left where pieces meet are not ink; the rough edges of pieces cut, moved and joined made smooth (the
        # logo's own edges, not the raster's), its corners kept
        g = unary_union([q for q in getattr(g, 'geoms', [g]) if q.area >= 0.004*B['U']**2]).buffer(0)
        g = smooth_geom(g, B['U'])
        return g, placed, proposal

    def compose_word(self, text, logo_text=None, dot_parts=None, choice=None, pressure=False, source='font', pen_only=False):
        """the new word from the logo's pieces: the new word's pieces from the reference (cut and named as the logo's) or
        from the designer's drawing (each stroke in the colour of its kind), the program's choice of a logo piece for
        each (choice overrides it: {piece: logo piece, or 'skip', or '' for the pen}), each laid along its path, its
        thickness by the logo's pen, its own swelling and ends kept; the joins drawn with the logo's thickness; the
        logo's own dots"""
        B = self._pieces_parts(text, source, logo_text, dot_parts, pen_only=pen_only)
        g, placed, proposal = self._pieces_build(B, choice, pressure)
        U, base, lib, rp = B['U'], B['base'], B['lib'], B['rp']
        cv2.imwrite(self.f('word_pieces.png'), PC.word_sheet(g, rp, placed, lib, U, base))
        open(self.f('word.wkt'), 'w').write(g.wkt); self._word_files(g, 'word')
        kinds = {q['id']: q['kind'] for q in lib}
        recipe = [dict(ref=r['id'], letter=r['char'], kind=r['kind'], length=r['length'], height=r['height'], proposed=proposal[r['id']],
                       piece=pl['piece'], piece_kind=kinds.get(pl['piece']), **{k: v for k, v in pl.items() if k not in ('ref', 'piece')})
                  for r, pl in zip(rp, placed)]
        self.state['word'] = dict(text=text, style='pieces', source=source, placed_by=B['placed_by'], logo_text=B['logo_text'], dot_parts=dot_parts,
                                  scale=B['scale'], widen=B['widen'], gate=B['gate'], letter_fit=B.get('letter_fit'), recipe=recipe,
                                  letter_sources=B.get('sources'),
                                  missing=[[x['char'], x.get('form')] for x in (B.get('sources') or []) if x['source'] == 'reference'],
                                  pieces=[{k: v for k, v in q.items() if k not in ('P', 'W', 'ink')} for q in lib],
                                  choice=choice or {}, pressure=bool(pressure), pen_only=bool(pen_only), path=geom_path(g), odd={})
        self.state['word_check'] = None
        self.save()
        return self.state['word']

    def _recheck_pieces(self, rounds=6, apply_lean=False):
        """the whole measurement of the word from the logo's pieces against the logo's: thickness by direction, pen,
        median, swelling along the strokes, every top and bottom against the logo's nearest level, the lean of the
        uprights, the dots' gap. What is off is applied to the word's paths (tops and bottoms moved to the logo's
        levels, the uprights leaned as the logo's), the word built again from its pieces, the dots put at the logo's
        gap, and measured again, until nothing is off"""
        w = self.state['word']
        B = self._pieces_parts(w['text'], w.get('source', 'font'), w.get('logo_text'), w.get('dot_parts'), pen_only=w.get('pen_only', False))
        U, base, m = B['U'], B['base'], B['m']
        logo_full = CRV.full(CRV.measure(B['polys'], U), U, base, m['table'], geom=B['body'])
        logo_full = dict(m, extremes=logo_full['extremes'], slant=logo_full['slant'])
        # the designer's guide lines: the points of the drawing that sit on one line stay together, at the logo's level
        # nearest to that line (the lines are the designer's reading of the logo's levels)
        level_fn = None
        guides = (self.state.get('drawing') or {}).get('guides') if w.get('source') == 'drawing' else None
        if guides and B.get('strokes_on_logo'):
            level_fn = PC.guide_levels(PC.drawing_extremes(B['strokes_on_logo'], U, base), guides, logo_full['extremes'], U)
        dps = [self.polys[k] for k in (w.get('dot_parts') or {}).values() if k in self.polys]
        gap_a, gap_b = PC.logo_dot_gaps({i: d for i, d in enumerate(dps)}, B['body'], U)
        gap_a, gap_b = (gap_a if gap_a is not None else gap_b), (gap_b if gap_b is not None else gap_a)

        keep_lean = [None]
        fitted = [False]

        def measure(g):
            body, dots = RCK.split_dots(g, U)
            parts = {'w%d' % i: q for i, q in enumerate(getattr(body, 'geoms', [body]))}
            nm = CRV.full(CRV.measure(parts, U), U, base, m['table'], geom=body)
            own = [PC.own_ink(r) for r in B['rp'] if r.get('ink0') is not None]
            if own:
                # the logo's own letters are the logo: its thickness rules are checked on what the program drew
                drawn = body.difference(unary_union(own).buffer(0.03*U))
                dp = {'d%d' % i: q for i, q in enumerate(getattr(drawn, 'geoms', [drawn])) if q.area > 0.02*U*U}
                if dp:
                    nt = CRV.measure(dp, U)
                    nm = dict(nm, table=nt['table'], pen=nt['pen'], width=nt['width'], strokes=nt['strokes'], swell=nt['swell'], contrast=nt['contrast'],
                              extremes=nm['extremes'], slant=nm['slant'])
            rows = CRV.full_compare(logo_full, nm, px=1.0/U, level_fn=level_fn)
            for r in rows:
                if r['what'] == 'lean of the uprights' and not apply_lean:
                    # the logo's lean is a median over strokes that may lean both ways: shown, applied only if asked;
                    # the word keeps the lean it was drawn with (the other changes must not move it)
                    r['info'] = True; r['ok'] = True
                    if keep_lean[0] is None:
                        keep_lean[0] = r['new']
                    d = abs(r['new']-keep_lean[0])
                    rows.append(dict(what='lean kept as drawn', logo=keep_lean[0], new=r['new'], diff=round(d, 1), n=1, ok=d <= 1.5))
            for d in RCK.dot_gaps(body, dots, U):
                want = (gap_a if d['where'] == 'above' else gap_b)
                if want is not None:
                    rows.append(dict(what='dot gap %s' % d['where'], logo=round(want/U, 3), new=d['gap'], diff=round(abs(want/U-d['gap']), 3), n=1,
                                     ok=abs(want/U-d['gap']) <= 0.02))
            return body, dots, parts, nm, rows

        g, placed, _ = self._pieces_build(B, w.get('choice'), w.get('pressure'))
        hist = [measure(g)]
        first_geom = g
        rp0 = B['rp']

        def build_measure():
            g_, _, _ = self._pieces_build(B, w.get('choice'), w.get('pressure'))
            body_, dots_ = RCK.split_dots(g_, U)
            if gap_a is not None or gap_b is not None:
                dots_ = RCK.place_dots(body_, dots_, U, gap_a/U if gap_a is not None else None, gap_b/U if gap_b is not None else None)
            g_ = unary_union([body_]+list(dots_)).buffer(0)
            return g_, measure(g_)
        for rnd in range(rounds):
            body, dots, parts, nm, rows = hist[-1]
            if not any(not r['ok'] for r in rows):
                break
            # 1. the lean, on its own (it moves every top sideways): the logo's lean found step by step, since the
            #    measured lean does not follow the shear in proportion
            sl = next((r for r in rows if r['what'] in ('lean of the uprights', 'lean kept as drawn') and not r['ok']), None)
            if sl:
                want = sl['logo']; base_rp = rp0
                def lean_of(k):
                    B['rp'] = PC.lean_paths(base_rp, k, base)
                    g_, _, _ = self._pieces_build(B, w.get('choice'), w.get('pressure'))
                    body_, _ = RCK.split_dots(g_, U)
                    v = CRV.slant(CRV.measure({'w%d' % i: q for i, q in enumerate(getattr(body_, 'geoms', [body_]))}, U))[0]
                    return 1e9 if v is None else v
                # the measured lean answers the shear about half as much as the straight estimate: try it, more of it,
                # then one step between the two nearest
                k0 = 1/np.tan(np.radians(want))-1/np.tan(np.radians(sl['new']))
                ks = [0.0]; vs = [sl['new']]
                for f in (1.0, 1.6, 2.2):
                    ks.append(float(np.clip(f*k0, -0.35, 0.35))); vs.append(lean_of(ks[-1]))
                    if abs(vs[-1]-want) <= 0.5:
                        break
                o = np.argsort([abs(v-want) for v in vs])[:2]
                if abs(vs[o[0]]-want) > 0.5 and vs[o[0]] != vs[o[1]]:
                    k_ = ks[o[0]]+(want-vs[o[0]])*(ks[o[0]]-ks[o[1]])/(vs[o[0]]-vs[o[1]])
                    ks.append(float(np.clip(k_, -0.35, 0.35))); vs.append(lean_of(ks[-1]))
                k = ks[int(np.argmin([abs(v-want) for v in vs]))]
                rp0 = PC.lean_paths(base_rp, k, base); B['rp'] = rp0
                g, m_ = build_measure(); body, dots, parts, nm, rows = m_
            # 2. the tops and bottoms to the logo's levels (from the word as it is now): first what they share, for the
            #    whole word at once (one shift and scale: straight strokes stay straight), then, in later rounds, only
            #    what is still off, point by point
            off_levels = [r for r in rows if r['what'].split(' (')[0] in ('top level', 'bottom level') and not r['ok']]
            # (only for a word placed from the reference, which sits higher or lower than the logo as a whole; the
            #  designer's drawing is the designer's own placement on their lines, not shifted as a block)
            if off_levels and not fitted[0] and self.opt('unified_recheck') and w.get('source', 'font') == 'font':
                a, b = PC.fit_levels(rows, U)
                rp0 = PC.level_paths(rp0, a, b, base, U); B['rp'] = rp0; fitted[0] = True
            else:
                moves = [(r['at'][0], r['at'][1], (r['new']-r['logo'])*U, r['what'].split()[0]) for r in off_levels]
                rp0 = PC.move_paths(rp0, moves, U); B['rp'] = rp0
            # 3. thickness: each direction brought towards the logo's (the logo's table over the word's, half a step
            #    at a time, carried from round to round: the measure answers unevenly)
            if any(r['what'].startswith('thickness at') or r['what'] in ('pen angle', 'median thickness') for r in rows if not r['ok']):
                tw = nm['table']['width']; nn = nm['table']['n']
                B['gain'] = [float(np.clip(g0*(np.sqrt(lw/max(nw, 1e-6)) if c >= 5 else 1.0), 0.8, 1.25))
                             for g0, lw, nw, c in zip(B.get('gain') or [1.0]*len(tw), m['table']['width'], tw, nn)]
            g, m_ = build_measure()
            hist.append(m_)
            if [(r['what'], r['new']) for r in hist[-1][4]] == [(r['what'], r['new']) for r in hist[-2][4]]:
                break                                                            # nothing moved: no further round helps
        clean = lambda rows: [{k: v for k, v in r.items() if k != 'at'} for r in rows]
        # the round with the fewest measures off is the result (a later round can undo an earlier one)
        best = min(range(len(hist)), key=lambda i: (sum(not r['ok'] for r in hist[i][4]), i))
        hist = hist[:best+1]
        g_last = unary_union([hist[-1][0]]+list(hist[-1][1])).buffer(0)
        open(self.f('word_final.wkt'), 'w').write(g_last.wkt); self._word_files(g_last, 'word_final')
        cv2.imwrite(self.f('word_recheck_table.png'), RCK.table_image(hist[0][4], hist[-1][4], 'new word', 'after applying'))
        cv2.imwrite(self.f('word_measures_before.png'), self._curve_sheet(hist[0][2], hist[0][3]))
        cv2.imwrite(self.f('word_measures_after.png'), self._curve_sheet(hist[-1][2], hist[-1][3]))
        out = dict(rounds=[dict(off=sum(not r['ok'] for r in h[4]), rows=clean(h[4])) for h in hist], path=geom_path(g_last),
                   moved_iou=round(g_last.intersection(first_geom).area/max(g_last.union(first_geom).area, 1e-9), 4), style='pieces')
        self.state['word_check'] = out; self.save()
        return out

    def _assemble_word(self, text, logo_text=None, dot_parts=None):
        """the new word from the letter library, each letter joined where its source word joined it; the reference
        only for what the library has not got"""
        full = self.state['full']; U = self.state['U']; base = self.baseline_for(full['parts'])
        lm = self.state.get('letters') or {}
        logo_text = logo_text or ''.join(n for n in (lm.get('names') or []) if n)
        dot_names = set((dot_parts or {}).values()) | set((lm.get('dots') or {}).keys())
        body = unary_union([self.polys[k] for k in full['parts'] if k not in dot_names])
        font = open(self.f(self.state['font']), 'rb').read()
        s, widen = CRV.placement(font, logo_text, body, U, base)
        L = CRV.ref_letters(font, text, U, base, s, widen, x_right=body.bounds[2])
        dps = {int(n): self.polys[k] for n, k in (dot_parts or {}).items() if k in self.polys}
        pool = LIB.entries(self)
        g, placed, sources, missing = ASM.assemble(text, pool, L, full['curves'], U, base, body.bounds[2], dot_parts=dps)
        g = smooth_geom(g, U)
        open(self.f('word.wkt'), 'w').write(g.wkt); self._word_files(g, 'word')
        own = unary_union([p['ink'] for p, s_ in zip(placed, [x for x in sources if x['source'] != 'none']) if s_['source'] != 'reference'] or [g.buffer(-1e9)])
        open(self.f('word_own.wkt'), 'w').write(own.wkt)
        self.state['word'] = dict(text=text, style='library', logo_text=logo_text, dot_parts=dot_parts, letter_sources=sources, missing=missing,
                                  letter_fit=self.letter_fit(font, logo_text, body, word=text), gate=None, widen=None, path=geom_path(g), odd={})
        self.state['word_check'] = None; self.save()
        return self.state['word']

    def _recheck_library(self):
        """a word assembled from the library measured against the logo and reported: its letters are the logo's own or
        the designer's approved ones, so nothing in them is redrawn; the thickness rules are checked on what the
        program drew from the reference (if anything), the levels and the dots on the whole word"""
        from shapely import wkt
        U = self.state['U']; full = self.state['full']; base = self.baseline_for(full['parts']); m = full['curves']
        g = wkt.loads(open(self.f('word.wkt')).read())
        body, dots = RCK.split_dots(g, U)
        parts = {'w%d' % i: q for i, q in enumerate(getattr(body, 'geoms', [body]))}
        polys, _, _ = self._pieces_setup(self.state['word'].get('dot_parts'))
        logo_full = CRV.full(CRV.measure(polys, U), U, base, m['table'], geom=unary_union(list(polys.values())))
        logo_full = dict(m, extremes=logo_full['extremes'], slant=logo_full['slant'])
        nm = CRV.full(CRV.measure(parts, U), U, base, m['table'], geom=body)
        own = wkt.loads(open(self.f('word_own.wkt')).read()) if os.path.exists(self.f('word_own.wkt')) else None
        drawn = body.difference(own.buffer(0.03*U)) if own is not None and not own.is_empty else None
        rows = CRV.full_compare(logo_full, nm, px=1.0/U)
        thick = lambda r: r['what'].startswith('thickness at') or r['what'] in ('pen angle', 'median thickness', 'swelling along the stroke (ends / middle)')
        dp = {'d%d' % i: q for i, q in enumerate(getattr(drawn, 'geoms', [drawn])) if q.area > 0.02*U*U} if drawn is not None and not drawn.is_empty else {}
        if dp:
            nt = CRV.measure(dp, U); rows_t = [r for r in CRV.full_compare(logo_full, dict(nt, extremes=[], slant=None), px=1.0/U) if thick(r)]
            rows = rows_t+[r for r in rows if not thick(r)]
        elif own is not None and not own.is_empty:
            for r in rows:
                if thick(r):
                    r['info'] = True; r['ok'] = True                          # every letter is the logo's own or the designer's
        for r in rows:
            if r['what'] == 'lean of the uprights':
                r['info'] = True; r['ok'] = True
        clean = lambda rows: [{k: v for k, v in r.items() if k != 'at'} for r in rows]
        open(self.f('word_final.wkt'), 'w').write(g.wkt); self._word_files(g, 'word_final')
        cv2.imwrite(self.f('word_recheck_table.png'), RCK.table_image(rows, rows, 'new word', 'reported (not redrawn)'))
        cv2.imwrite(self.f('word_measures_before.png'), self._curve_sheet(parts, nm)); cv2.imwrite(self.f('word_measures_after.png'), self._curve_sheet(parts, nm))
        out = dict(rounds=[dict(off=sum(not r['ok'] for r in rows), rows=clean(rows))], path=geom_path(g), moved_iou=1.0, style='library')
        self.state['word_check'] = out; self.save()
        return out

    def _word_files(self, g, name):
        b = g.bounds; pad = 0.2*self.state['U']
        cv2.imwrite(self.f(name+'.png'), render_png([(g, (25, 25, 25))], (b[0]-pad, b[1]-pad, b[2]+pad, b[3]+pad), scale=4))
        from shapely import affinity
        # fitted within 0.004 U (under a pixel at the logo's size): as few curves as the logo's own outline has
        open(self.f(name+'.svg'), 'w').write(polygon_svg(affinity.translate(g, -b[0]+5, -b[1]+5), (b[2]-b[0]+10, b[3]-b[1]+10), title=name,
                                                         tol_px=0.004*self.state['U']))

    # ---------- the new stage: the new word measured again, compared with the logo, the logo's numbers applied again
    def recheck(self, rounds=3, apply_lean=False):
        from shapely import wkt
        from .fullmeasure import sheet as fsheet
        if (self.state.get('word') or {}).get('style') == 'library':
            return self._recheck_library()
        if (self.state.get('word') or {}).get('style') == 'pieces':
            return self._recheck_pieces(max(rounds, 6), apply_lean=apply_lean)
        if (self.state.get('word') or {}).get('style') == 'curved':
            return self._recheck_curved()
        U, base = self.state['U'], self.baseline_for((self.state.get('full') or {}).get('parts') or [])
        g = wkt.loads(open(self.f('word.wkt')).read())
        body, dot_parts = self.logo_body()
        logo = dict(body, **{'dot%d' % i: d for i, d in enumerate(dot_parts)})
        _, logo_r = RCK.measure(logo, U, base)
        w = self.state['word']
        lmj = [j['top'] for j in (self.state.get('letters') or {}).get('joins', []) if j['bottom'] < 0.05]
        hist, odd = RCK.recheck(g, logo_r, U, base, rounds=rounds, gap_above=w['gap_above'], gap_below=w['gap_below'],
                                logo_body=unary_union(list(body.values())), bar_top=float(np.mean(lmj)) if lmj else None)
        first, last = hist[0], hist[-1]
        cv2.imwrite(self.f('word_measures_before.png'), fsheet(RCK._parts(first['geom']), first['measure'], U, base))
        cv2.imwrite(self.f('word_measures_after.png'), fsheet(RCK._parts(last['geom']), last['measure'], U, base))
        cv2.imwrite(self.f('word_recheck_table.png'), RCK.table_image(first['rows'], last['rows'], 'new word', 'after applying'))
        open(self.f('word_final.wkt'), 'w').write(last['geom'].wkt)
        self._word_files(last['geom'], 'word_final')
        clean = lambda rows: [{k: (v if k != 'at' else None) for k, v in r.items()} for r in rows]
        out = dict(rounds=[dict(off=sum(not r['ok'] for r in h['rows']), rows=clean(h['rows'])) for h in hist],
                   path=geom_path(last['geom']), moved_iou=round(last['geom'].intersection(first['geom']).area/last['geom'].union(first['geom']).area, 4))
        self.state['word_check'] = out; self.save()
        return out

    def _recheck_curved(self):
        """the curved word measured again (centre-lines and thickness), compared with the logo's rules, drawn again with
        them, measured again"""
        from shapely import wkt
        U = self.state['U']; logo_m = self.state['full']['curves']
        g = wkt.loads(open(self.f('word.wkt')).read())
        body, dots = RCK.split_dots(g, U)
        parts = {'w%d' % i: q for i, q in enumerate(getattr(body, 'geoms', [body]))}
        m0 = CRV.measure(parts, U); rows0 = CRV.compare(logo_m, m0, px=1.0/U)
        # a word from the logo's own pieces that already keeps every rule stays as it is (drawing it again with the
        # rules alone would lose the pieces' ends)
        body2 = CRV.reapply(m0, logo_m, U)
        parts2 = {'w%d' % i: q for i, q in enumerate(getattr(body2, 'geoms', [body2]))}
        m1 = CRV.measure(parts2, U); rows1 = CRV.compare(logo_m, m1, px=1.0/U)
        g2 = unary_union([body2]+dots).buffer(0)
        # drawing again with the rules can be worse than the word was: then the word stays as it was
        if sum(not r['ok'] for r in rows1) > sum(not r['ok'] for r in rows0):
            body2, parts2, m1, rows1, g2 = body, parts, m0, rows0, g
        open(self.f('word_final.wkt'), 'w').write(g2.wkt); self._word_files(g2, 'word_final')
        cv2.imwrite(self.f('word_recheck_table.png'), RCK.table_image(rows0, rows1, 'new word', 'after applying'))
        cv2.imwrite(self.f('word_measures_before.png'), CRV.check_sheet(parts, m0, U)[:0] if False else self._curve_sheet(parts, m0))
        cv2.imwrite(self.f('word_measures_after.png'), self._curve_sheet(parts2, m1))
        clean = lambda rows: [{k: v for k, v in r.items() if k != 'at'} for r in rows]
        rounds = [rows0] if rows1 is rows0 else [rows0, rows1]
        out = dict(rounds=[dict(off=sum(not r['ok'] for r in rr), rows=clean(rr)) for rr in rounds],
                   path=geom_path(g2), moved_iou=round(g2.intersection(g).area/max(g2.union(g).area, 1e-9), 4), style='curved')
        self.state['word_check'] = out; self.save()
        return out

    def _curve_sheet(self, parts, m):
        """the word with its centre-lines, coloured by thickness (thin blue to thick red)"""
        g = unary_union(list(parts.values())); b = g.bounds; U = self.state['U']; SC = 4
        im = render_png([(g, (225, 225, 225))], (b[0]-8, b[1]-8, b[2]+8, b[3]+8), scale=SC)
        lo, hi = m['width']['p10'], m['width']['p90']
        for st in m['strokes']:
            P = np.asarray(st['P']); W = st['W']
            for j in range(0, len(P)-1, 2):
                w = W[j]
                if w is None:
                    continue
                t = min(max((w-lo)/max(hi-lo, 1e-9), 0), 1); col = (int(255*(1-t)), 60, int(255*t))
                a = ((P[j]-[b[0]-8, b[1]-8])*SC).astype(int); c = ((P[min(j+2, len(P)-1)]-[b[0]-8, b[1]-8])*SC).astype(int)
                cv2.line(im, tuple(int(v) for v in a), tuple(int(v) for v in c), col, 3, cv2.LINE_AA)
        return im

    # ---------- step 6: reference
    def set_font(self, data, filename):
        ext = os.path.splitext(filename or 'font.ttf')[1].lower() or '.ttf'
        open(self.f('reference'+ext), 'wb').write(data); self.state['font'] = 'reference'+ext; self.save()

    def shape(self, text):
        fb = open(self.f(self.state['font']), 'rb').read()
        gl, upm = shape_word(fb, text)
        return fb, gl

    def reference(self, text, match_index, match_height_u, target_index, right_x):
        U = self.state['U']; base = self.state['baseline']
        fb, gl = self.shape(text)
        s, dx, dy = place(gl, match_index, match_height_u*U, target_index, right_x, base)
        glyph = to_logo(gl[target_index]['poly'], s, dx, dy)
        word = [to_logo(g['poly'], s, dx, dy) for g in gl if not g['poly'].is_empty]
        edges, nodes = centrelines(glyph, U, recentred=False, prune=0.08)
        L = lambda P: float(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1))/U)
        ref = dict(text=text, match_index=match_index, match_height_u=match_height_u, target_index=target_index, right_x=right_x, scale=s,
                   glyphs=[dict(index=g['index'], name=g['name'], char=g['char']) for g in gl],
                   glyph_path=geom_path(glyph), word_path=' '.join(geom_path(w) for w in word),
                   edges=[dict(id=i, P=e['P'].tolist(), ends=e['ends'], length=round(L(e['P']), 2)) for i, e in enumerate(edges)],
                   junctions=[[n['x'], n['y']] for n in nodes if n['kind'] == 'junction'])
        self.state['reference'] = ref; self.save()
        return ref

    # ---------- step 7: build
    def build(self, design):
        U = self.state['U']; ms = self.state['measure']; ref = self.state['reference']
        project = dict(polys=self.polys, glyph_edges=[dict(P=np.asarray(e['P'], float)) for e in ref['edges']], **design)
        full, made, checks = build(project, ms['spec'], ms['spans'], U)
        b = full.bounds
        self.state['design'] = design
        self.state['result'] = dict(path=geom_path(full), checks=checks, bounds=list(b),
                                    strokes=[dict(kind=m['kind'], P=np.asarray(m['P'])[::4].tolist(), W=np.asarray(m['W'])[::4].tolist()) for m in made])
        open(self.f('result.svg'), 'w').write(polygon_svg(full, self.state['size'], title='logo_with_new_letter'))
        im = render_png([(full, (25, 25, 25))], (0, 0, self.state['size'][0], self.state['size'][1]), scale=8)
        cv2.imwrite(self.f('result.png'), im)
        self.save()
        return self.state['result']

def list_projects():
    if not os.path.isdir(ROOT):
        return []
    out = []
    for d in sorted(os.listdir(ROOT), reverse=True):
        f = os.path.join(ROOT, d, 'state.json')
        if os.path.exists(f):
            s = json.load(open(f)); out.append(dict(id=d, step=s.get('step'), parts=len(s.get('parts', [])), created=s.get('created')))
    return out
