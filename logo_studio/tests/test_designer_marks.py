"""The designer's marks without categories (steps 3-4), on a drawn pen-like letter: a thin upright with a slanted cut on
its top and a thick bar along the baseline. The engine suggests each line's category (along an edge -> a cut edge;
across a horizontal -> its middle; across an upright -> its middle or bottom), measures, unifies by kind of place as
before, and also by the stroke's direction (the pen's law: thick across, thin along); the cut edges are unified by
family; the upright is read whole from its cut top to its bottom and rebuilt from the pen's law in the check."""
import os, sys, tempfile, io
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
os.environ.setdefault('LOGO_STUDIO_PROJECTS', tempfile.mkdtemp())
import numpy as np, cv2
from fastapi.testclient import TestClient
from logo_studio.server import app


def letter_png():
    """U = 100 px, baseline at y = 400: an upright 13 wide with its top cut at 35 degrees, on a bar 32 thick"""
    im = np.full((480, 520, 3), 255, np.uint8)
    up = np.array([[100, 259], [113, 250], [113, 380], [100, 380]], np.int32)        # 1.3 U tall; top edge: 9 over 13 px, 34.7 degrees
    bar = np.array([[100, 368], [420, 368], [420, 400], [100, 400]], np.int32)
    cv2.fillPoly(im, [up, bar], (20, 20, 20))
    return cv2.imencode('.png', im)[1].tobytes()


def test_marks_without_categories():
    c = TestClient(app)
    pid = c.post('/api/projects', files={'file': ('pen.png', letter_png(), 'image/png')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json()
    cx, cy = v['crop']
    c.post(f'/api/projects/{pid}/settings', json={'U': 100.0, 'baseline': 400.0-cy})
    P = lambda x, y: [x-cx, y-cy]
    marks = [dict(id='bar', p0=P(260, 355), p1=P(260, 412)),          # across the bar
             dict(id='bar2', p0=P(330, 355), p1=P(330, 412)),
             dict(id='mid', p0=P(92, 300), p1=P(121, 300)),            # across the upright
             dict(id='low', p0=P(92, 352), p1=P(121, 352)),            # across its lower part
             dict(id='top', p0=P(101, 258.3), p1=P(112, 250.7))]       # along the cut on its top
    m = c.post(f'/api/projects/{pid}/measure', json={'marks': marks}).json()
    cats = {k['id']: k['cat'] for k in c.get(f'/api/projects/{pid}').json()['marks']}
    assert cats['top'] == 'cut' and cats['bar'] == 'h_mid' and cats['mid'] == 'v_mid' and cats['low'] == 'v_bot', cats
    fam = m['by_direction']['families']
    assert abs(fam['H']['width']-0.32) < 0.03 and abs(fam['V']['width']-0.13) < 0.03, fam
    assert m['by_direction']['monoline'] is False and m['spec']['MONOLINE'] is False
    assert m['by_direction']['contrast'] > 2.0
    cut = m['cuts']['ends']['V'][0]
    assert abs(cut['edge_angle']-34.7) < 6 and cut['places'] == ['top end'], cut
    assert m['table']['h_mid']['n'] == 2                               # the old unify by kind of place is still there
    V = [g for g in m['gate']['strokes'] if g['kind'] == 'V']
    assert V and V[0]['start'] == 'top' and V[0]['iou'] > 0.8, m['gate']   # read whole from its cut top, rebuilt by the pen
