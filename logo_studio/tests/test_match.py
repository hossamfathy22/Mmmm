"""Matching points on Makita (core/match.py, static/match.html): every letter of the logo gets the table's letter set
over it, every anchor a point in the logo letter's ink; the designer's corrections are kept as theirs, and proposing
again for one letter leaves the others' corrections alone."""
import os, sys, json, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
os.environ.setdefault('LOGO_STUDIO_PROJECTS', tempfile.mkdtemp())
from fastapi.testclient import TestClient
from logo_studio.server import app

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')


def test_matching_points():
    from shapely.geometry import Point
    from logo_studio.core.project import Project
    from logo_studio.core import match as MT
    c = TestClient(app)
    pid = c.post('/api/projects', files={'file': ('makita.jpg', open(os.path.join(DATA, 'makita.jpg'), 'rb'), 'image/jpeg')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json()
    c.post(f'/api/projects/{pid}/settings', json={'U': 59.9, 'baseline': 92.37})
    c.post(f'/api/projects/{pid}/full', json={'parts': [q['name'] for q in v['parts'] if q['bbox'][1] < 100]})
    assert c.get(f'/api/projects/{pid}/matches').status_code == 400                     # no letter map yet
    c.post(f'/api/projects/{pid}/letters', json=json.load(open(os.path.join(DATA, 'makita_letters.json'))))
    r = c.post(f'/api/projects/{pid}/matches/propose', json={}).json()
    L = r['letters']; U = r['U']
    assert [l['glyph'] for l in L] == ['م/initial', 'ا/final', 'ك/initial', 'ي/medial', 'ت/medial', 'ا/final']
    LM = MT.project_letters(Project(pid))[0]
    for l, m in zip(L, LM):
        n = sum(len(s['anchors']) for s in l['table'])
        assert len(l['points']) == n and l['score'] > 0.5, l['glyph']
        inside = [m['ink'].buffer(0.2*U).contains(Point(*q['logo'])) for q in l['points']]
        assert sum(inside) >= len(inside)-1, (l['glyph'], inside)                         # on the letter (one point may need the designer)
    assert len(LM[0]['ink'].interiors) == 1                                               # the meem's counter is not ink
    # the designer moves one point of the meem; proposing again for the kaf keeps it
    pts = L[0]['points']; pts[2]['logo'] = [pts[2]['logo'][0]+5, pts[2]['logo'][1]-3]
    r = c.post(f'/api/projects/{pid}/matches/0', json={'points': pts}).json()
    assert sum(q['by'] == 'user' for q in r['letters'][0]['points']) == 1
    r = c.post(f'/api/projects/{pid}/matches/propose', json={'index': 2}).json()
    assert sum(q['by'] == 'user' for q in r['letters'][0]['points']) == 1
    assert c.post(f'/api/projects/{pid}/matches/0', json={'points': pts[:-1]}).status_code == 400
    assert c.get(f'/match.html').status_code == 200
