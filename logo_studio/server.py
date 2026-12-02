"""Logo Studio web server: one endpoint per step; the page in static/ drives them."""
import os, json
import numpy as np
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from .core.project import Project, list_projects, _np, ROOT
from .core.measure import CATS

app = FastAPI(title='Logo Studio')
HERE = os.path.dirname(__file__)

def P(pid):
    p = Project(pid)
    if not p.state:
        raise HTTPException(404, 'لا يوجد مشروع بهذا الرقم')
    return p

def J(o):
    return JSONResponse(_np(o))

@app.get('/api/categories')
def categories():
    return J(CATS)

@app.get('/api/projects')
def projects():
    return J(list_projects())

@app.post('/api/projects')
async def create(file: UploadFile = File(...)):
    data = await file.read()
    try:
        p = Project.create(data, file.filename)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return J(p.state)

@app.get('/api/projects/{pid}')
def get(pid: str):
    return J(P(pid).state)

@app.get('/api/projects/{pid}/picture')
def picture(pid: str):
    p = P(pid); return FileResponse(p.f(p.state['source']))

@app.post('/api/projects/{pid}/vectorize')
async def vec(pid: str, body: dict):
    p = P(pid)
    try:
        r = p.vectorize(box=body.get('box'))
    except ValueError as e:
        raise HTTPException(400, str(e))
    p.state['row_baselines'] = p.suggest_row_baselines()                     # one baseline per row (rows can be in two scripts)
    if '0' in (p.state['row_baselines'] or {}):
        p.state['baseline'] = p.state['row_baselines']['0']                   # one suggestion for the first row, not two
    p.state['step'] = max(p.state.get('step', 1), 2); p.save()
    return J(dict(report=r['report'], parts=[dict(name=q['name'], bbox=q['bbox'], row=q['row']) for q in r['parts']], crop=r['crop'], size=r['size'],
                  U=p.state['U'], baseline=p.state['baseline'], row_baselines=p.state['row_baselines']))

@app.get('/api/projects/{pid}/logo.svg')
def logo_svg(pid: str):
    return FileResponse(P(pid).f('logo.svg'), media_type='image/svg+xml')

@app.get('/api/projects/{pid}/parts')
def parts(pid: str):
    from .core.bezier import svg_d
    p = P(pid)
    return J([dict(name=q['name'], bbox=q['bbox'], row=q['row'], d=svg_d(q['outlines'])) for q in p.state.get('parts', [])])

@app.get('/api/options')
def options_list():
    from .core.options import DEFAULTS, NAMES
    return J([dict(key=k, default=v, name=NAMES.get(k, k)) for k, v in DEFAULTS.items()])

@app.post('/api/projects/{pid}/settings')
def settings(pid: str, body: dict):
    p = P(pid)
    for k in ('U', 'baseline'):
        if body.get(k) is not None:
            p.state[k] = float(body[k])
    if body.get('baseline') is not None:                                       # the logo's baseline is its first row's
        p.state.setdefault('row_baselines', {})['0'] = float(body['baseline'])
    for r_, y in (body.get('row_baselines') or {}).items():
        p.state.setdefault('row_baselines', {})[str(r_)] = float(y)
    if body.get('options'):                                                    # switches for new behaviour (core/options.py)
        from .core.options import DEFAULTS
        bad = [k for k in body['options'] if k not in DEFAULTS]
        if bad:
            raise HTTPException(400, 'خيار غير معروف: ' + '، '.join(bad))
        p.state.setdefault('options', {}).update({k: bool(v) for k, v in body['options'].items()})
    if 'rename' in body:
        for q in p.state['parts']:
            if q['name'] in body['rename']:
                q['name'] = body['rename'][q['name']]
    p.state['step'] = max(p.state.get('step', 1), 3); p.save()
    from .core.options import DEFAULTS
    return J(dict(U=p.state['U'], baseline=p.state['baseline'], row_baselines=p.state.get('row_baselines'),
                  options={k: (p.state.get('options') or {}).get(k, v) for k, v in DEFAULTS.items()}))

@app.post('/api/projects/{pid}/measure')
def measure(pid: str, body: dict):
    p = P(pid)
    marks = body.get('marks', [])
    if not marks:
        raise HTTPException(400, 'لا توجد علامات بعد: ارسم علامات الضربات في الخطوة ٣ أولاً. (للشعارات الهندسية والمنحنية تكفي القياسات الكاملة في الخطوة ٥)')
    r = p.measure(marks, overrides=body.get('overrides'), hairline_one=body.get('hairline_one', True))
    p.state['step'] = max(p.state.get('step', 1), 5); p.save()
    return J(r)

@app.post('/api/projects/{pid}/full')
def full(pid: str, body: dict):
    p = P(pid); r = p.full(body.get('parts') or None)
    p.state['step'] = max(p.state.get('step', 1), 6); p.save()
    return J({k: v for k, v in r.items()})

@app.post('/api/projects/{pid}/letters')
def letters(pid: str, body: dict):
    p = P(pid)
    if not body.get('paths'):
        raise HTTPException(400, 'ارسم مساراً واحداً داخل كل حرف أولاً')
    return J(p.letters(body['paths'], body.get('names'), body.get('dots'), body.get('parts')))

@app.post('/api/projects/{pid}/letters_propose')
def letters_propose(pid: str, body: dict):
    p = P(pid)
    try:
        return J(p.letters_propose(body.get('logo_text')))
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.post('/api/projects/{pid}/letters_confirm')
def letters_confirm(pid: str):
    p = P(pid)
    try:
        return J(p.letters_confirm())
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.get('/api/projects/{pid}/letters.png')
def letters_png(pid: str):
    return FileResponse(P(pid).f('letters.png'), media_type='image/png', filename='letters.png')

@app.post('/api/projects/{pid}/word')
def new_word(pid: str, body: dict):
    p = P(pid)
    try:
        return J(p.new_word(body['text'], body.get('minor'), logo_text=body.get('logo_text'), dot_parts=body.get('dot_parts')))
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.post('/api/projects/{pid}/pieces')
def pieces(pid: str, body: dict):
    p = P(pid)
    if not (p.state.get('full') or {}).get('curves'):
        raise HTTPException(400, 'قِس الشعار أولاً (الخطوة ٥)')
    return J(p.pieces(body.get('dot_parts')))

@app.post('/api/projects/{pid}/drawing')
async def drawing(pid: str, file: UploadFile = File(...)):
    p = P(pid)
    if not (p.state.get('full') or {}).get('curves'):
        raise HTTPException(400, 'قِس الشعار أولاً (الخطوة ٥)')
    try:
        return J(p.set_drawing(await file.read(), file.filename or ''))
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.post('/api/projects/{pid}/rank_fonts')
async def rank_fonts(pid: str, logo_text: str = Form(...), word: str = Form(''), files: list[UploadFile] = File(...)):
    p = P(pid)
    try:
        return J(p.rank_fonts({f.filename: await f.read() for f in files}, logo_text, word))
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.post('/api/projects/{pid}/compose')
def compose(pid: str, body: dict):
    p = P(pid)
    try:
        return J(p.compose_word(body['text'], logo_text=body.get('logo_text'), dot_parts=body.get('dot_parts'),
                                choice=body.get('choice'), pressure=bool(body.get('pressure')), source=body.get('source', 'font'),
                                pen_only=bool(body.get('pen_only'))))
    except ValueError as e:
        raise HTTPException(400, str(e))

@app.post('/api/projects/{pid}/recheck')
def recheck(pid: str, body: dict):
    p = P(pid)
    if not p.state.get('word'):
        raise HTTPException(400, 'ارسم الكلمة الجديدة أولاً')
    return J(p.recheck(int(body.get('rounds', 3)), apply_lean=bool(body.get('apply_lean'))))

@app.get('/api/projects/{pid}/file/{name}')
def project_file(pid: str, name: str):
    allowed = {'curves_check.png', 'pieces.png', 'word_pieces.png', 'word.png', 'word.svg', 'word_final.png', 'word_final.svg', 'word_measures_before.png', 'word_measures_after.png', 'word_recheck_table.png', 'roles.png'}
    if name not in allowed:
        raise HTTPException(404, 'لا يوجد ملف بهذا الاسم')
    return FileResponse(P(pid).f(name), filename=name)

@app.get('/api/projects/{pid}/redraw_check.png')
def redraw_png(pid: str):
    return FileResponse(P(pid).f('redraw_check.png'), media_type='image/png', filename='redraw_check.png')

@app.get('/api/projects/{pid}/full_measures.png')
def full_png(pid: str):
    return FileResponse(P(pid).f('full_measures.png'), media_type='image/png', filename='full_measures.png')

@app.post('/api/projects/{pid}/font')
async def font(pid: str, file: UploadFile = File(...)):
    p = P(pid); p.set_font(await file.read(), file.filename); return J(dict(ok=True))

@app.post('/api/projects/{pid}/shape')
def shape(pid: str, body: dict):
    p = P(pid)
    if not p.state.get('font'):
        raise HTTPException(400, 'حمّل الخط المرجعي أولاً (الخطوة ٧)')
    fb, gl = p.shape(body['text'])
    return J([dict(index=g['index'], name=g['name'], char=g['char'], height=float(g['poly'].bounds[3]) if not g['poly'].is_empty else 0.0) for g in gl])

@app.post('/api/projects/{pid}/reference')
def reference(pid: str, body: dict):
    p = P(pid)
    r = p.reference(body['text'], int(body['match_index']), float(body['match_height_u']), int(body['target_index']), float(body['right_x']))
    p.state['step'] = max(p.state.get('step', 1), 8); p.save()
    return J(r)

@app.post('/api/projects/{pid}/build')
def build(pid: str, body: dict):
    p = P(pid)
    if not p.state.get('measure'):
        raise HTTPException(400, 'قِس الشعار أولاً')
    if not p.state.get('reference'):
        raise HTTPException(400, 'ضع الحرف المرجعي أولاً (الخطوة ٧)')
    r = p.build(body)
    p.state['step'] = max(p.state.get('step', 1), 9); p.save()
    return J(r)

@app.get('/api/projects/{pid}/result.svg')
def result_svg(pid: str):
    return FileResponse(P(pid).f('result.svg'), media_type='image/svg+xml', filename='logo_new_letter.svg')

@app.get('/api/projects/{pid}/result.png')
def result_png(pid: str):
    return FileResponse(P(pid).f('result.png'), media_type='image/png', filename='logo_new_letter.png')

@app.get('/api/projects/{pid}/report.json')
def report(pid: str):
    p = P(pid); s = p.state
    out = dict(curves=s.get('report'), unit_px=s.get('U'), baseline=s.get('baseline'), marks=s.get('marks'),
               unified=(s.get('measure') or {}).get('spec'), table=(s.get('measure') or {}).get('table'), test=(s.get('measure') or {}).get('gate'),
               reference={k: v for k, v in (s.get('reference') or {}).items() if k not in ('glyph_path', 'word_path', 'edges')},
               design=s.get('design'), checks=(s.get('result') or {}).get('checks'),
               complete_measurements=(s.get('full') or {}).get('unified'), levels=(s.get('full') or {}).get('levels'),
               redraw_check=(s.get('full') or {}).get('redraw'), style=(s.get('full') or {}).get('style'),
               curve_measures={k: v for k, v in ((s.get('full') or {}).get('curves') or {}).items() if k != 'strokes'} or None,
               curves_check=(s.get('full') or {}).get('curves_check'), row_baselines=s.get('row_baselines'),
               new_word={k: v for k, v in (s.get('word') or {}).items() if k != 'path'} or None,
               new_word_check=[dict(off=r_['off'], rows=r_['rows']) for r_ in (s.get('word_check') or {}).get('rounds', [])] or None,
               letter_map={k: v for k, v in (s.get('letters') or {}).items() if k != 'paths'})
    return Response(json.dumps(_np(out), ensure_ascii=False, indent=1), media_type='application/json',
                    headers={'Content-Disposition': 'attachment; filename="logo_report.json"'})

# ---------- matching points (static/match.html): which point of each logo letter is which point of the table's letter
def _match_view(p):
    """the logo's letters with their matching points, ready to draw: each letter's ink (pixels), the table letter set
    over it (its strokes by role, pixels), the points (proposed or corrected), and the table letter itself (table units)"""
    from .core import match as MT, table as TB
    LM, U, base, lean, alif = MT.project_letters(p)
    saved = {m['index']: m for m in (p.state.get('matches') or {}).get('letters', [])}
    def path(g):
        d = []
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'Polygon':
                continue
            for r in [q.exterior]+list(q.interiors):
                d.append('M' + ' L'.join('%.2f %.2f' % (x, y) for x, y in r.coords) + 'Z')
        return ' '.join(d)
    out = []
    for i, l in enumerate(LM):
        key = '%s/%s' % (l.get('name'), l.get('form')); g = TB.glyph(l.get('name') or '', l.get('form') or '')
        m = saved.get(i)
        item = dict(index=i, name=l.get('name'), form=l.get('form'), glyph=key, in_table=g is not None, ink=path(l['ink']),
                    bounds=[round(v, 2) for v in l['ink'].bounds], points=(m or {}).get('points'), prm=(m or {}).get('prm'), score=(m or {}).get('score'))
        if g is not None:
            item['table'] = g['strokes']
            if m and m.get('prm'):
                item['placed'] = [[[r, MT.transform(np.asarray(s_['P'])[s_['anchors'][a]:s_['anchors'][b]+1], m['prm'], base, lean).round(2).tolist()]
                                   for r, a, b in s_['roles']] for s_ in g['strokes']]
        out.append(item)
    return dict(letters=out, U=U, baseline=base, lean=lean)


@app.get('/api/projects/{pid}/matches')
def matches_get(pid: str):
    try:
        return J(_match_view(P(pid)))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post('/api/projects/{pid}/matches/propose')
def matches_propose(pid: str, body: dict):
    """the engine's proposal, for one letter (index) or all; the other letters keep what they had (corrections too)"""
    from .core import match as MT
    p = P(pid); only = body.get('index')
    try:
        new = MT.propose_all(p, only=only)
    except ValueError as e:
        raise HTTPException(400, str(e))
    cur = {m['index']: m for m in (p.state.get('matches') or {}).get('letters', [])}
    for m in new:
        if 'error' not in m:
            cur[m['index']] = m
    p.state['matches'] = dict(letters=[cur[k] for k in sorted(cur)]); p.save()
    return J(_match_view(p))


@app.post('/api/projects/{pid}/matches/{index}')
def matches_save(pid: str, index: int, body: dict):
    """the designer's points for one letter: each [stroke, anchor] with its logo point; those moved are the designer's"""
    p = P(pid); cur = {m['index']: m for m in (p.state.get('matches') or {}).get('letters', [])}
    if index not in cur:
        raise HTTPException(400, 'اقترح نقاط هذا الحرف أولاً')
    old = {(q['stroke'], q['anchor']): q for q in cur[index]['points']}
    pts = []
    for q in body.get('points') or []:
        k = (int(q['stroke']), int(q['anchor']))
        if k not in old or len(q.get('logo') or []) != 2:
            raise HTTPException(400, 'نقطة لا تعرفها هذه الضربة')
        o = dict(old[k]); moved = abs(o['logo'][0]-q['logo'][0]) > 0.5 or abs(o['logo'][1]-q['logo'][1]) > 0.5
        o['logo'] = [round(float(q['logo'][0]), 2), round(float(q['logo'][1]), 2)]
        if moved or q.get('by') == 'user':
            o['by'] = 'user'
        pts.append(o)
    if len(pts) != len(old):
        raise HTTPException(400, 'يجب إرسال كل نقاط الحرف')
    cur[index]['points'] = pts; p.state['matches'] = dict(letters=[cur[k] for k in sorted(cur)]); p.save()
    return J(_match_view(p))


# ---------- stage 3: what the logo does to each role, learnt from the matching points and tested honestly (core/style.py)
def _style_view(p):
    """the matching view with each letter's ink, only the letters with points; and the lean, the alif"""
    from .core import match as MT
    v = _match_view(p)
    LM, U, base, lean, alif = MT.project_letters(p)
    for L, m in zip(v['letters'], LM):
        L['_ink'] = m['ink']
    v['letters'] = [L for L in v['letters'] if L.get('points') and L.get('in_table')]
    if not v['letters']:
        raise HTTPException(400, 'صحّح نقاط المطابقة أولاً')
    return v, lean, alif


def _style(p):
    from .core import style as ST
    import cv2
    v, lean, alif = _style_view(p)
    sig = (p.state.get('style') or {}).get('signature') or []
    res = ST.test(v, lean, alif, signature=sig)
    cv2.imwrite(p.f('style.png'), ST.sheet(v, res))
    out = {k: v_ for k, v_ in res.items() if k != 'letters'}
    out['letters'] = [{k: v_ for k, v_ in r.items() if not k.startswith('_')} for r in res['letters']]
    out['questions'] = ST.questions(res)
    return out


@app.get('/api/projects/{pid}/style')
def style_get(pid: str):
    """the honest test of the learnt handles: per letter before / after (from the others) / fit / ceiling, the pen,
    what is unsure and what to ask; the picture at style.png"""
    try:
        return J(_style(P(pid)))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post('/api/projects/{pid}/style')
def style_set(pid: str, body: dict):
    """the designer's answers: which letters are the logo's signature there (drawn as they are, teaching nothing)"""
    p = P(pid); st = p.state.get('style') or {}
    if 'signature' in body:
        st['signature'] = sorted({int(i) for i in body.get('signature') or []})
    p.state['style'] = st; p.save()
    try:
        return J(_style(p))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get('/api/projects/{pid}/style.png')
def style_png(pid: str):
    p = P(pid)
    if not os.path.exists(p.f('style.png')):
        _style(p)
    return FileResponse(p.f('style.png'), media_type='image/png')


# ---------- stage 4: the whole table in the logo's style, each glyph with its status (core/alphabet.py)
def _alphabet(p):
    from .core import alphabet as AB
    v, lean, alif = _style_view(p)
    sig = (p.state.get('style') or {}).get('signature') or []
    dots = {}
    for k, i in ((p.state.get('letters') or {}).get('dots') or {}).items():
        if k in p.polys:
            dots.setdefault(int(i), []).append(p.polys[k])
    res = AB.generate(v, lean, alif, signature=sig, dots=dots)
    font = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tests', 'data', 'Kufam.ttf')
    AB.sheet(res, font if os.path.exists(font) else None).save(p.f('alphabet.png'))
    return res


@app.get('/api/projects/{pid}/alphabet')
def alphabet_get(pid: str):
    """every glyph of the table drawn in the logo's style: its status (logo / tested / single / unseen), the roles it
    borrows, notes, its outline (SVG path, pixels, first anchor at x=0 on the baseline); the picture at alphabet.png"""
    from .core import alphabet as AB
    try:
        res = _alphabet(P(pid))
    except ValueError as e:
        raise HTTPException(400, str(e))
    gl = [dict({k: g[k] for k in ('letter', 'form', 'glyph', 'status', 'roles', 'unseen', 'single', 'notes', 'anchors')},
               path=AB.svg_path(g['body']), dots=AB.svg_path(g['dots']) if g['dots'] is not None else '') for g in res['glyphs']]
    return J(dict(glyphs=gl, count=AB.summary(res), pen=res['pen'], shown=res['shown'], U=res['U'], baseline=res['baseline']))


@app.get('/api/projects/{pid}/alphabet.png')
def alphabet_png(pid: str):
    p = P(pid)
    _alphabet(p)
    return FileResponse(p.f('alphabet.png'), media_type='image/png')


# ---------- the Naskh letter table and its editor (static/table.html): the chart stays on this machine
TABLE_DIR = os.path.join(ROOT, '_table')                                         # beside the projects (no state.json: not listed as one)
_chart = {'mtime': None, 'glyphs': None}


def _chart_path():
    return os.environ.get('LOGO_STUDIO_CHART') or os.path.join(TABLE_DIR, 'chart.pdf')


def _chart_glyphs():
    """the chart's letters (table units), read once and again only when the file changes; None without the chart"""
    from .core import table_build as TBB
    f = _chart_path()
    if not os.path.exists(f):
        return None
    m = os.path.getmtime(f)
    if _chart['mtime'] != m:
        _chart['glyphs'] = TBB.read_chart(f); _chart['mtime'] = m
    return _chart['glyphs']


@app.get('/api/table')
def table_get():
    from .core import table_build as TBB
    spec = TBB.load_spec(); t = json.load(open(TBB.TABLE, encoding='utf-8'))
    ch = _chart_glyphs() if os.path.exists(_chart_path()) else None
    status = {k: TBB.passes(k, c, t) if k in t['glyphs'] and 'error' not in c else None for k, c in t['check'].items()}
    return J(dict(roles=spec['roles'], glyphs=t['glyphs'], check=t['check'], status=status, spec=spec['glyphs'],
                  chart=ch is not None, in_chart=sorted(ch.keys()) if ch else []))


@app.post('/api/table/chart')
async def table_chart(file: UploadFile = File(...)):
    """the chart (Sakkal's Arabic Alphabet Chart, vector PDF): kept on this machine only, then every letter is laid again"""
    from .core import table_build as TBB
    data = await file.read()
    os.makedirs(TABLE_DIR, exist_ok=True)
    tmp = os.path.join(TABLE_DIR, 'chart_new.pdf'); open(tmp, 'wb').write(data)
    try:
        TBB.read_chart(tmp)
    except Exception as e:
        os.remove(tmp)
        raise HTTPException(400, 'ليس هذا جدول الحروف المتوقع: %s' % e)
    os.replace(tmp, os.path.join(TABLE_DIR, 'chart.pdf'))
    spec = TBB.load_spec(); table, report = TBB.build(spec, _chart_glyphs()); TBB.save(spec, table, report)
    return table_get()


@app.get('/api/table/ink/{letter}/{form}')
def table_ink(letter: str, form: str):
    """the chart's letter as an SVG path in table units (y up), for the editor's background"""
    ch = _chart_glyphs()
    key = '%s/%s' % (letter, form)
    if not ch or key not in ch:
        raise HTTPException(404, 'حمّل جدول الحروف أولاً')
    g = ch[key]; d = []
    for q in getattr(g, 'geoms', [g]):
        for r in [q.exterior]+list(q.interiors):
            c = list(r.coords); d.append('M' + ' L'.join('%.4f %.4f' % (x, y) for x, y in c) + 'Z')
    return J(dict(d=' '.join(d), bounds=list(g.bounds)))


@app.post('/api/table/glyph/{letter}/{form}')
def table_glyph(letter: str, form: str, body: dict):
    """a letter's description as corrected in the editor: kept (the old one saved beside, to go back to), laid onto
    the chart's letter, checked; the letters sharing its description are laid again too"""
    import time
    from .core import table_build as TBB, table as TB
    key = '%s/%s' % (letter, form); g = body.get('glyph') or {}
    roles = set(TBB.load_spec()['roles'])
    if 'same_as' not in g:
        ss = g.get('strokes') or []
        if not ss:
            raise HTTPException(400, 'لا ضربة في الحرف')
        for s in ss:
            A = s.get('anchors') or []; R = s.get('roles') or []
            if len(A) < 2 or any(len(a) != 2 for a in A):
                raise HTTPException(400, 'كل ضربة نقطتان على الأقل')
            prev = 0
            for r in R:
                if r[0] not in roles or r[1] != prev or r[2] <= r[1]:
                    raise HTTPException(400, 'أدوار الضربة يجب أن تغطيها كلها بالترتيب')
                prev = r[2]
            if prev != len(A)-1:
                raise HTTPException(400, 'أدوار الضربة يجب أن تغطيها كلها بالترتيب')
    spec = TBB.load_spec()
    os.makedirs(os.path.join(TABLE_DIR, 'history'), exist_ok=True)
    if key in spec['glyphs']:
        json.dump({key: spec['glyphs'][key]}, open(os.path.join(TABLE_DIR, 'history', '%d_%s_%s.json' % (time.time()*1000, letter, form)), 'w',
                                                   encoding='utf-8'), ensure_ascii=False)
    keep = {k: g[k] for k in ('strokes', 'entry', 'exit', 'marks', 'same_as') if k in g}
    spec['glyphs'][key] = keep
    t = json.load(open(TBB.TABLE, encoding='utf-8')); ch = _chart_glyphs()
    for k in [key]+[k for k, v in spec['glyphs'].items() if v.get('same_as') == key]:
        if ch is not None and k not in ch:
            continue
        t['glyphs'][k], t['check'][k] = TBB.build_one(k, spec, ch)
    TBB.save(spec, t['glyphs'], t['check'])
    TB._table = None                                                             # read again next time
    return J(dict(glyph=t['glyphs'][key], check=t['check'][key], status=TBB.passes(key, t['check'][key], t)))


app.mount('/', StaticFiles(directory=os.path.join(HERE, 'static'), html=True), name='static')
