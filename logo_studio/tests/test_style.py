"""Stage 3 on Makita (core/style.py): the handles learnt from the designer's matching points, tested honestly (each
letter drawn from the other letters only). What is checked: the pen chosen by redrawing the designer's lines is near
the ink; learning beats the table as it is on average and on the teeth (a role two letters share); a role only one
letter shows is said to be unsure, and the alif drawn two ways is asked about; marking it a signature stops it
teaching the others, and stops the question."""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
os.environ.setdefault('LOGO_STUDIO_PROJECTS', tempfile.mkdtemp())
from fastapi.testclient import TestClient
from logo_studio.server import app


def test_style_makita():
    from logo_studio import demo
    c = TestClient(app)
    pid = demo.makita()
    r = c.get(f'/api/projects/{pid}/style').json()                                 # the designer said: the last alif is a signature
    assert r['signature'] == [5] and 'twin' not in [q['kind'] for q in r['questions']]
    sig = r
    r = c.post(f'/api/projects/{pid}/style', json={'signature': []}).json()          # without that answer
    L = {(x['index']): x for x in r['letters']}
    assert r['mean_ceiling'] >= 0.78 and r['pen']['join'] == 'mitre'                 # the pen redraws the designer's lines
    assert r['mean_after'] > r['mean_before'] + 0.03                                  # learning helps, honestly
    for i in (3, 4):                                                                  # ya and ta: tooth and lift learnt from each other
        assert L[i]['after'] > L[i]['before'] + 0.1 and L[i]['anchor_err'] < 0.3, L[i]
    assert r['mean_fit'] >= r['mean_after'] and r['mean_ceiling'] >= r['mean_fit']    # seeing a letter helps; the designer's lines are the top
    for x in r['letters']:
        assert x['ceiling'] >= x['fit'] - 0.02, x
    assert 'loop' in L[0]['unsure']['role'] and 'd' in L[2]['unsure']['role']        # only the meem / the kaf show these
    kinds = [q['kind'] for q in r['questions']]
    assert kinds.count('twin') == 2 and kinds.count('role') == 2
    assert c.get(f'/api/projects/{pid}/style.png').status_code == 200
    assert sig['letters'][2]['fit'] > L[2]['fit']                                     # with it, the kaf is no longer bent by the flag
    assert sig['letters'][5]['signature'] and not sig['letters'][1]['signature']
