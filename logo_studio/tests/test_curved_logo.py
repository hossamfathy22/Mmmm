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
    rc = c.post(f'/api/projects/{pid}/recheck', json={}).json()
    say('recheck off per round', [r['off'] for r in rc['rounds']])
    for r in rc['rounds'][-1]['rows']:
        say('   ', r['what'], r['logo'], r['new'], 'ok' if r['ok'] else 'OFF')
    say('gate: يشم rebuilt from Marhey with the logo numbers', w['gate'])
    assert w['style'] == 'curved' and rc['rounds'][-1]['off'] == 0
    assert w['gate'] is not None and w['gate'] < 0.4                       # no font has this lettering's structure: the gate says so
    for f in ('word.png', 'word_final.svg', 'word_measures_after.png', 'word_recheck_table.png'):
        assert c.get(f'/api/projects/{pid}/file/{f}').status_code == 200
    return pid

def test_curved_logo():
    run(verbose=False)

if __name__ == '__main__':
    run()
