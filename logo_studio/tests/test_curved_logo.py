"""A curved logo (brush lettering, يشم): the program must see it is curved and measure it on centre-lines and
thickness (by direction, pressure, swelling), and those numbers must draw the word back."""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
os.environ.setdefault('LOGO_STUDIO_PROJECTS', tempfile.mkdtemp())
from fastapi.testclient import TestClient
from logo_studio.server import app

IMG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'yashm.jpg')

def run(verbose=True):
    c = TestClient(app); say = print if verbose else (lambda *a: None)
    pid = c.post('/api/projects', files={'file': ('yashm.jpg', open(IMG, 'rb'), 'image/jpeg')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json()
    assert v['report']['match_vs_picture'] > 0.98
    say('row baselines suggested', v.get('row_baselines'))
    c.post(f'/api/projects/{pid}/settings', json={'U': 80.125, 'row_baselines': {'1': 278.0}})     # the Latin x-height; the Arabic row's baseline
    arabic = [q['name'] for q in v['parts'] if q.get('row') == 1]
    fm = c.post(f'/api/projects/{pid}/full', json={'parts': arabic}).json()
    cv = fm['curves']; ck = {l['level']: l for l in fm['curves_check']}
    say('style', fm['style'], 'straight share', fm['outline']['straight_share'])
    say('thickness', cv['width'], 'contrast', cv['contrast'], 'pen', cv['pen'])
    for l in fm['curves_check']:
        say(l['level'], l['name'], l['iou'], l['max_off'])
    assert fm['style'] == 'curved'
    assert 55 <= cv['pen']['angle'] <= 80 and cv['pen']['thick'] > cv['pen']['thin']        # thick rising at ~66 deg, thin falling
    assert abs(cv['pen']['thick']-max(cv['table']['width'])) < 0.01 and abs(cv['pen']['thin']-min(cv['table']['width'])) < 0.01   # the pen agrees with the table
    assert ck[1]['iou'] > 0.88                                                               # the measurement draws the word
    assert ck[5]['iou'] > 0.82 and ck[5]['iou'] > ck[2]['iou']                               # the rules (direction, pressure, swelling) draw most of it
    assert c.get(f'/api/projects/{pid}/file/curves_check.png').status_code == 200
    # a new word in the logo's hand: Marhey's centre-lines (curved), the logo's thickness; the logo's dot strokes
    font = os.path.join(os.path.dirname(IMG), 'Marhey.ttf')
    c.post(f'/api/projects/{pid}/font', files={'file': ('Marhey.ttf', open(font, 'rb'), 'font/ttf')})
    dots = {'3': 'part_07', '2': 'part_06'}
    w = c.post(f'/api/projects/{pid}/word', json={'text': 'فاطمة', 'logo_text': 'يشم', 'dot_parts': dots}).json()
    say('new word', w['text'], w['style'], 'scale', w['scale'], 'widen', w['widen'])
    say('letter by letter', w['letter_fit'])
    assert [l['char'] for l in w['letter_fit']['letters']] == ['م', 'ش', 'ي']          # every letter of the logo hidden in turn and predicted
    assert [l['char'] for l in w['letter_fit']['letters'] if l['relevant']] == ['م']    # of them only م says something about فاطمة
    assert set(w['letter_fit']['unjudged']) == {'ف', 'ا', 'ط', 'ة'} and not w['letter_fit']['too_heavy']
    from shapely import wkt
    from logo_studio.core.project import Project
    g = wkt.loads(open(Project(pid).f('word.wkt')).read())
    assert sum(q.area > 0.45*80.125**2 for q in getattr(g, 'geoms', [g])) == 2    # فا and طمة: the letters the reference joins, joined
    rc = c.post(f'/api/projects/{pid}/recheck', json={}).json()
    say('recheck off per round', [r['off'] for r in rc['rounds']])
    for r in rc['rounds'][-1]['rows']:
        say('   ', r['what'], r['logo'], r['new'], 'ok' if r['ok'] else 'OFF')
    say('gate: يشم rebuilt from Marhey with the logo numbers', w['gate'])
    # approved (2 December): the reference route is drawn by the pieces machinery, every stroke with the logo's pen,
    # and measured and applied completely (levels, lean held, dots, thickness)
    assert w['style'] == 'pieces' and w.get('pen_only') and rc['rounds'][-1]['off'] == 0
    assert len(rc['rounds'][0]['rows']) > 25                                  # the whole measurement, not the thickness alone
    assert all(x['source'] == 'reference' for x in w['letter_sources'])       # no confirmed letter map: nothing from the logo's letters
    assert w['gate'] is not None and w['gate'] < 0.4                       # no font has this lettering's structure: the gate says so
    for f in ('word.png', 'word_final.svg', 'word_measures_after.png', 'word_recheck_table.png'):
        assert c.get(f'/api/projects/{pid}/file/{f}').status_code == 200
    # the same word from the logo's own pieces: its strokes cut where they meet the bar, laid on the reference's pieces,
    # thickness by the logo's pen; the program proposes the recipe and the designer overrides it
    pc = c.post(f'/api/projects/{pid}/pieces', json={'dot_parts': dots}).json()['pieces']
    kinds = {q['id']: q['kind'] for q in pc}
    say('pieces', [(q['id'], q['kind'], q['length']) for q in pc])
    assert 'loop' in kinds.values() and 'stem' in kinds.values() and 'tooth' in kinds.values()   # the م head, the ي stroke, the ش teeth
    w = c.post(f'/api/projects/{pid}/compose', json={'text': 'فاطمة', 'logo_text': 'يشم', 'dot_parts': dots}).json()
    say('recipe', [(r['ref'], r['letter'], r['kind'], r['piece']) for r in w['recipe']])
    assert w['style'] == 'pieces'
    alef = [r for r in w['recipe'] if r['letter'] == 'ا']
    assert alef and kinds.get(alef[0]['piece']) == 'stem'                  # the alef is the logo's upright
    assert sum(r['letter'] in ('مط', 'اف', 'ةم') for r in w['recipe']) >= 2   # the joined letters are tied
    rc = c.post(f'/api/projects/{pid}/recheck', json={}).json()
    say('pieces recheck off', [r['off'] for r in rc['rounds']])
    whats = {r['what'] for r in rc['rounds'][0]['rows']}
    assert {'lean of the uprights', 'top level', 'bottom level', 'swelling along the stroke (ends / middle)'} <= whats   # the whole measurement
    assert rc['rounds'][-1]['off'] == 0                                     # the logo's measurements applied until nothing is off
    # the designer overrides one piece: the alef drawn with the logo's pen instead
    w2 = c.post(f'/api/projects/{pid}/compose', json={'text': 'فاطمة', 'logo_text': 'يشم', 'dot_parts': dots, 'choice': {alef[0]['ref']: ''}}).json()
    assert [r for r in w2['recipe'] if r['ref'] == alef[0]['ref']][0]['piece'] is None
    for f in ('pieces.png', 'word_pieces.png'):
        assert c.get(f'/api/projects/{pid}/file/{f}').status_code == 200
    # the designer's own drawing of the word (Illustrator, over the pieces picture; the colour of each stroke is the kind
    # of piece): the structure from the drawing, the pieces and the thickness from the logo
    drw = os.path.join(os.path.dirname(IMG), 'fatima_drawing.ai')
    d = c.post(f'/api/projects/{pid}/drawing', files={'file': ('fatima.ai', open(drw, 'rb'), 'application/pdf')}).json()
    say('drawing', d)
    assert d['strokes'] == 6 and d['placed_by'] == 'picture' and set(d['kinds']) == {'arch', 'loop', 'tail'}
    assert abs(d['guides'][0]-1.0) < 0.05                                   # the designer's top line is the logo's top
    w3 = c.post(f'/api/projects/{pid}/compose', json={'text': 'فاطمة', 'dot_parts': dots, 'source': 'drawing'}).json()
    say('drawing recipe', [(r['ref'], r['letter'], r['kind'], r['piece']) for r in w3['recipe']])
    assert [r['letter'] for r in w3['recipe']] == ['ف', 'ا', 'ط', 'ط', 'م', 'ة']
    assert all(kinds[r['piece']] == r['kind'] for r in w3['recipe'])        # every stroke from a piece of its colour
    rc = c.post(f'/api/projects/{pid}/recheck', json={}).json()
    say('drawing recheck off', [r['off'] for r in rc['rounds']])
    assert rc['rounds'][0]['off'] > 0 and rc['rounds'][-1]['off'] == 0     # the drawing's levels brought to the logo's
    last = {r['what']: r for r in rc['rounds'][-1]['rows']}
    assert last['lean kept as drawn']['ok'] and last['lean of the uprights'].get('info')   # the lean is the designer's: kept, not applied
    assert any('(your guide)' in r['what'] for r in rc['rounds'][-1]['rows'])           # the designer's guide lines hold its levels together
    svg = c.get(f'/api/projects/{pid}/file/word_final.svg').text
    g = wkt.loads(open(Project(pid).f('word_final.wkt')).read())
    assert svg.count('C')/(g.length/80.125) < 8                                      # about as few curves as the logo's own outline
    return pid

def test_curved_logo():
    run(verbose=False)

if __name__ == '__main__':
    run()
