"""The designer's approved results, kept so that no change can spoil them silently.

    python -m logo_studio.golden save  logo_studio/golden/approved            # the four logos as they are now
    python -m logo_studio.golden run   OUT  [--on option ...]                 # the same, with new switches on
    python -m logo_studio.golden compare logo_studio/golden/approved OUT SHEETS  # before / after, numbers that moved

Each logo goes through every route it has, with the settings it was worked with (unit, baselines, parts, fonts,
dots), in a fresh projects folder: Women Tech (marks, one letter), Makita (outline, letter map, the new word through
the logo's vocabulary), يشم (curved: reference with the logo's pen, the logo's pieces, the designer's drawing), موتنرو
(the blind logo: reference, pieces). Pictures are kept at most 1400 px wide; the numbers in numbers.json."""
import os, sys, json, shutil, tempfile, argparse
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'tests', 'data')
MOOT = os.path.join(DATA, 'mootanroo.jpg')
WIDE = 1400


def _client():
    from fastapi.testclient import TestClient
    from logo_studio.server import app
    return TestClient(app)


def _keep(c, pid, name, out, key):
    """a project file into the record, made no wider than WIDE"""
    import cv2
    r = c.get(f'/api/projects/{pid}/file/{name}') if not name.endswith(('redraw_check.png', 'letters.png', 'result.png', 'full_measures.png')) \
        else c.get(f'/api/projects/{pid}/{name}')
    if r.status_code != 200:
        return None
    im = cv2.imdecode(np.frombuffer(r.content, np.uint8), cv2.IMREAD_COLOR)
    if im is None:
        return None
    if im.shape[1] > WIDE:
        im = cv2.resize(im, (WIDE, int(im.shape[0]*WIDE/im.shape[1])), interpolation=cv2.INTER_AREA)
    path = os.path.join(out, key+'.png'); cv2.imwrite(path, im)
    return path


def _word_numbers(pid, U):
    """what a finished word is: its ink parts, its curves per unit, the rounds of measure-and-apply"""
    from shapely import wkt
    from logo_studio.core.project import Project
    p = Project(pid); out = {}
    for name in ('word', 'word_final'):
        f = p.f(name+'.wkt')
        if os.path.exists(f):
            g = wkt.loads(open(f).read())
            out[name+'_parts'] = int(sum(q.area > 0.45*U*U for q in getattr(g, 'geoms', [g])))
            svg = p.f(name+'.svg')
            if os.path.exists(svg):
                out[name+'_curves_per_U'] = round(open(svg).read().count('C')/max(g.length/U, 1e-9), 1)
    wc = p.state.get('word_check') or {}
    if wc:
        out['off_per_round'] = [r['off'] for r in wc['rounds']]
        out['checked'] = len(wc['rounds'][-1]['rows'])
        out['off_last'] = [r['what'] for r in wc['rounds'][-1]['rows'] if not r['ok']]
    lf = (p.state.get('word') or {}).get('letter_fit') or {}
    if lf:
        out['letter_fit_word'] = lf.get('word_mean'); out['letter_fit_all'] = lf.get('mean')
    return out


def _options(c, pid, on):
    if on:
        r = c.post(f'/api/projects/{pid}/settings', json={'options': {k: True for k in on}})
        assert r.status_code == 200, r.text


def women_tech(out, on):
    from logo_studio.tests import test_end_to_end as WT
    from logo_studio.core.project import Project
    c = _client()
    pid = WT.run(verbose=False)                       # marks, measure, reference, the letter built
    p = Project(pid); f = p.state.get('full') or {}
    n = dict(style=f.get('style'), straight=f.get('outline', {}).get('straight_share'),
             outline_redraw=[l['iou'] for l in f.get('redraw') or []], centre_redraw=[l['iou'] for l in f.get('curves_check') or []],
             match_vs_picture=(p.state.get('report') or {}).get('match_vs_picture'))
    imgs = {k: _keep(c, pid, k+'.png', out, k) for k in ('result', 'redraw_check')}
    imgs['curves_check'] = _keep(c, pid, 'curves_check.png', out, 'curves_check')
    return n, imgs


def makita(out, on):
    c = _client(); n = {}; imgs = {}
    pid = c.post('/api/projects', files={'file': ('makita.jpg', open(os.path.join(DATA, 'makita.jpg'), 'rb'), 'image/jpeg')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json(); n['match_vs_picture'] = v['report']['match_vs_picture']
    c.post(f'/api/projects/{pid}/settings', json={'U': 59.9, 'baseline': 92.37}); _options(c, pid, on)
    arabic = [q['name'] for q in v['parts'] if q['bbox'][1] < 100]
    fm = c.post(f'/api/projects/{pid}/full', json={'parts': arabic}).json()
    n.update(style=fm['style'], straight=fm['outline']['straight_share'], outline_redraw=[l['iou'] for l in fm['redraw']],
             centre_redraw=[l['iou'] for l in fm['curves_check']])
    lm = json.load(open(os.path.join(DATA, 'makita_letters.json')))
    r = c.post(f'/api/projects/{pid}/letters', json=lm).json()
    n['joins'] = [[round(j['bottom'], 2), round(j['top'], 2), round(j['width'], 3)] for j in r['joins']]
    c.post(f'/api/projects/{pid}/font', files={'file': ('Kufam.ttf', open(os.path.join(DATA, 'Kufam.ttf'), 'rb'), 'font/ttf')})
    c.post(f'/api/projects/{pid}/word', json={'text': 'فاطمة', 'minor': []})
    c.post(f'/api/projects/{pid}/recheck', json={'rounds': 3})
    n['word'] = _word_numbers(pid, 59.9)
    for k in ('redraw_check', 'letters'):
        imgs[k] = _keep(c, pid, k+'.png', out, k)
    for k in ('word', 'word_final', 'word_recheck_table'):
        imgs['fatima_'+k] = _keep(c, pid, k+'.png', out, 'fatima_'+k)
    return n, imgs


def _curved_routes(c, pid, U, text, logo_text, dots, out, imgs, n, drawing=None):
    """the curved routes in turn, each one's pictures and numbers kept before the next overwrites them"""
    routes = [('reference', 'word', {'text': text, 'logo_text': logo_text, 'dot_parts': dots}),
              ('pieces', 'compose', {'text': text, 'logo_text': logo_text, 'dot_parts': dots})]
    if drawing:
        routes.append(('drawing', 'compose', {'text': text, 'dot_parts': dots, 'source': 'drawing'}))
    for tag, ep, body in routes:
        if tag == 'drawing':
            c.post(f'/api/projects/{pid}/drawing', files={'file': (os.path.basename(drawing), open(drawing, 'rb'), 'application/pdf')})
        r = c.post(f'/api/projects/{pid}/{ep}', json=body)
        if r.status_code != 200:
            n[tag] = {'error': r.text[:200]}; continue
        c.post(f'/api/projects/{pid}/recheck', json={})
        n[tag] = _word_numbers(pid, U)
        src = (r.json() or {}).get('letter_sources')
        if src:
            n[tag]['sources'] = [[x['char'], x['source']] for x in src]
        for k in ('word', 'word_final', 'word_recheck_table'):
            imgs['%s_%s' % (tag, k)] = _keep(c, pid, k+'.png', out, '%s_%s' % (tag, k))


def yashm(out, on):
    c = _client(); n = {}; imgs = {}
    pid = c.post('/api/projects', files={'file': ('yashm.jpg', open(os.path.join(DATA, 'yashm.jpg'), 'rb'), 'image/jpeg')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json(); n['match_vs_picture'] = v['report']['match_vs_picture']
    c.post(f'/api/projects/{pid}/settings', json={'U': 80.125, 'row_baselines': {'1': 278.0}}); _options(c, pid, on)
    arabic = [q['name'] for q in v['parts'] if q.get('row') == 1]
    fm = c.post(f'/api/projects/{pid}/full', json={'parts': arabic}).json()
    n.update(style=fm['style'], straight=fm['outline']['straight_share'], outline_redraw=[l['iou'] for l in fm['redraw']],
             centre_redraw=[l['iou'] for l in fm['curves_check']], pen=fm['curves']['pen'], contrast=fm['curves']['contrast'])
    imgs['curves_check'] = _keep(c, pid, 'curves_check.png', out, 'curves_check')
    c.post(f'/api/projects/{pid}/font', files={'file': ('Marhey.ttf', open(os.path.join(DATA, 'Marhey.ttf'), 'rb'), 'font/ttf')})
    _curved_routes(c, pid, 80.125, 'فاطمة', 'يشم', {'2': 'part_06', '3': 'part_07'}, out, imgs, n, drawing=os.path.join(DATA, 'fatima_drawing.ai'))
    return n, imgs


def mootanroo(out, on):
    c = _client(); n = {}; imgs = {}
    pid = c.post('/api/projects', files={'file': ('mootanroo.jpg', open(MOOT, 'rb'), 'image/jpeg')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json(); n['match_vs_picture'] = v['report']['match_vs_picture']
    c.post(f'/api/projects/{pid}/settings', json={'U': 52.875, 'row_baselines': {'0': 90.0}}); _options(c, pid, on)
    arabic = [q['name'] for q in v['parts'] if q.get('row') == 0]
    fm = c.post(f'/api/projects/{pid}/full', json={'parts': arabic}).json()
    n.update(style=fm['style'], straight=fm['outline']['straight_share'], outline_redraw=[l['iou'] for l in fm['redraw']],
             centre_redraw=[l['iou'] for l in fm['curves_check']], pen=fm['curves']['pen'], contrast=fm['curves']['contrast'])
    imgs['curves_check'] = _keep(c, pid, 'curves_check.png', out, 'curves_check')
    c.post(f'/api/projects/{pid}/font', files={'file': ('Kufam.ttf', open(os.path.join(DATA, 'Kufam.ttf'), 'rb'), 'font/ttf')})
    from logo_studio.core.options import DEFAULTS
    if 'own_letters' in on or DEFAULTS.get('own_letters'):
        # the proposed letter map, confirmed: its م and و (the letters فاطمة takes from the logo) were checked by eye;
        # its ن/ر boundary is wrong, which فاطمة does not use
        r = c.post(f'/api/projects/{pid}/letters_propose', json={'logo_text': 'موتنرو'}).json()
        c.post(f'/api/projects/{pid}/letters_confirm')
        n['letter_map'] = [[l['name'], l['form']] for l in r['letters']]
        imgs['letter_map'] = _keep(c, pid, 'letters.png', out, 'letter_map')
    _curved_routes(c, pid, 52.875, 'فاطمة', 'موتنرو', {'2': 'part_02'}, out, imgs, n)
    return n, imgs


LOGOS = {'womentech': women_tech, 'makita': makita, 'yashm': yashm, 'mootanroo': mootanroo}


def run(out, on=(), only=None):
    os.makedirs(out, exist_ok=True)
    os.environ['LOGO_STUDIO_PROJECTS'] = tempfile.mkdtemp(prefix='golden_')     # never the designer's own projects
    summary = {}
    for name, fn in LOGOS.items():
        if only and name not in only:
            continue
        d = os.path.join(out, name); os.makedirs(d, exist_ok=True)
        n, imgs = fn(d, list(on))
        n['_options_on'] = list(on)
        json.dump(n, open(os.path.join(d, 'numbers.json'), 'w'), ensure_ascii=False, indent=1, default=float)
        summary[name] = n
        print(name, json.dumps(n, ensure_ascii=False, default=float)[:600], flush=True)
    return summary


def _flat(d, pre=''):
    out = {}
    for k, v in (d or {}).items():
        if isinstance(v, dict):
            out.update(_flat(v, pre+k+'.'))
        else:
            out[pre+k] = v
    return out


def compare(old, new, sheets):
    """for every logo: each picture before (left) and after (right), and every number that moved"""
    import cv2
    os.makedirs(sheets, exist_ok=True); report = {}
    for name in LOGOS:
        a, b = os.path.join(old, name), os.path.join(new, name)
        if not (os.path.isdir(a) and os.path.isdir(b)):
            continue
        na = _flat(json.load(open(os.path.join(a, 'numbers.json')))); nb = _flat(json.load(open(os.path.join(b, 'numbers.json'))))
        moved = {k: (na.get(k), nb.get(k)) for k in sorted(set(na) | set(nb)) if k != '_options_on' and na.get(k) != nb.get(k)}
        report[name] = moved
        rows = []
        for f in sorted(set(os.listdir(a)) & set(os.listdir(b))):
            if not f.endswith('.png'):
                continue
            ia, ib = cv2.imread(os.path.join(a, f)), cv2.imread(os.path.join(b, f))
            same = ia.shape == ib.shape and not np.any(cv2.absdiff(ia, ib) > 8)
            h = max(ia.shape[0], ib.shape[0]); W = 700
            fit = lambda im: cv2.copyMakeBorder(cv2.resize(im, (W, int(im.shape[0]*W/im.shape[1]))), 0, max(0, int(h*W/max(ia.shape[1], ib.shape[1]))-int(im.shape[0]*W/im.shape[1])), 0, 0, cv2.BORDER_CONSTANT, value=(255, 255, 255))
            A, Bm = fit(ia), fit(ib); H = max(A.shape[0], Bm.shape[0])
            A = cv2.copyMakeBorder(A, 0, H-A.shape[0], 0, 0, cv2.BORDER_CONSTANT, value=(255, 255, 255))
            Bm = cv2.copyMakeBorder(Bm, 0, H-Bm.shape[0], 0, 0, cv2.BORDER_CONSTANT, value=(255, 255, 255))
            head = np.full((40, 2*W+20, 3), 255, np.uint8)
            cv2.putText(head, '%s   BEFORE  |  AFTER   %s' % (f[:-4], '(unchanged)' if same else '(CHANGED)'), (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8,
                        (60, 60, 60) if same else (0, 0, 200), 2)
            rows.append(np.vstack([head, np.hstack([A, np.full((H, 20, 3), 200, np.uint8), Bm])]))
        txt = ['numbers that moved (before -> after):'] + ['  %s: %s -> %s' % (k, json.dumps(v[0], ensure_ascii=False, default=float), json.dumps(v[1], ensure_ascii=False, default=float))[:150] for k, v in moved.items()] or ['no number moved']
        tb = np.full((30*len(txt)+20, 2*700+20, 3), 255, np.uint8)
        for i, t in enumerate(txt):
            cv2.putText(tb, t.encode('ascii', 'replace').decode(), (10, 30+30*i), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0) if i else (0, 0, 160), 1 if i else 2)
        if rows:
            cv2.imwrite(os.path.join(sheets, name+'.png'), np.vstack([tb]+rows))
    json.dump(report, open(os.path.join(sheets, 'moved.json'), 'w'), ensure_ascii=False, indent=1, default=float)
    return report


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(HERE))
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['save', 'run', 'compare'])
    ap.add_argument('paths', nargs='+')
    ap.add_argument('--on', nargs='*', default=[])
    ap.add_argument('--only', nargs='*', default=None)
    a = ap.parse_args()
    if a.cmd in ('save', 'run'):
        run(a.paths[0], a.on, a.only)
    else:
        r = compare(*a.paths[:3])
        for k, v in r.items():
            print(k, len(v), 'numbers moved')
