"""Logo Studio web server: one endpoint per step; the page in static/ drives them."""
import os, json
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

@app.get('/api/projects/{pid}/library')
def library(pid: str):
    return J(P(pid).library())

@app.post('/api/projects/{pid}/library_add_word')
def library_add_word(pid: str):
    p = P(pid)
    try:
        return J(p.library_add_word())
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
    allowed = {'curves_check.png', 'library.png', 'pieces.png', 'word_pieces.png', 'word.png', 'word.svg', 'word_final.png', 'word_final.svg', 'word_measures_before.png', 'word_measures_after.png', 'word_recheck_table.png'}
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

app.mount('/', StaticFiles(directory=os.path.join(HERE, 'static'), html=True), name='static')
