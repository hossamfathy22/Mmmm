"""Makita with the switch learned_roles on: the rules are learnt from the logo's own word (Kufam beside the logo, letter
by letter), they are the logo's (the tooth comes down from the reference's height to the logo's; the kaf's rising stroke
takes the logo's 10 degrees; a box open on one side, the kaf's, is drawn much narrower than Kufam's, a closed box, the
meem's, a little), the honest test (each letter predicted from the rules of the others) is better on the whole and no
letter is much worse, and the new words come out of measure-and-apply with no more numbers off than without the
switch: «فاطمة» none (with the notch under its counters), «كتب» (teeth and a kaf, which the rules change) at most one,
where without the switch two stay off."""
import os, sys, json, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
os.environ.setdefault('LOGO_STUDIO_PROJECTS', tempfile.mkdtemp())
from fastapi.testclient import TestClient
from logo_studio.server import app

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')


def run(verbose=True):
    c = TestClient(app); say = print if verbose else (lambda *a: None)
    pid = c.post('/api/projects', files={'file': ('makita.jpg', open(os.path.join(DATA, 'makita.jpg'), 'rb'), 'image/jpeg')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json()
    c.post(f'/api/projects/{pid}/settings', json={'U': 59.9, 'baseline': 92.37, 'options': {'learned_roles': True}})
    arabic = [q['name'] for q in v['parts'] if q['bbox'][1] < 100]
    c.post(f'/api/projects/{pid}/full', json={'parts': arabic})
    c.post(f'/api/projects/{pid}/letters', json=json.load(open(os.path.join(DATA, 'makita_letters.json'))))
    c.post(f'/api/projects/{pid}/font', files={'file': ('Kufam.ttf', open(os.path.join(DATA, 'Kufam.ttf'), 'rb'), 'font/ttf')})
    w = c.post(f'/api/projects/{pid}/word', json={'text': 'فاطمة', 'minor': []}).json()
    rc = c.post(f'/api/projects/{pid}/recheck', json={'rounds': 3}).json()
    ro = w['roles']; R = ro['rules']
    say('فاطمة: off per round', [r['off'] for r in rc['rounds']])
    assert rc['rounds'][-1]['off'] == 0                                          # every number of the new word is the logo's
    assert sum(r['what'] == 'join detail (under a counter)' and r.get('applied') for r in rc['rounds'][-1]['rows']) >= 1   # the notch
    say('rules', R)
    for l in ro['letters']:
        say(l['name'], l['form'], l['kind'], 'before', l['before'], 'after', l['after'], 'own', l['own'], 'tops', l['tops'])
    say('mean before', ro['mean_before'], 'after', ro['mean_after'], 'own', ro['mean_own'], 'gate', w['gate'])
    tops = R['tops']['v']
    teeth = [p for p in tops if p[0] < 1.2]
    assert teeth and all(p[1] < p[0]-0.1 for p in teeth)                       # the tooth comes down to the logo's height
    assert any(abs(p[0]-p[1]) < 0.06 for p in tops if p[0] > 1.3)              # the alif stays the logo's tallest
    assert R['slant'] is not None and 8 < R['slant'] < 13                       # the kaf: the logo's 10 degrees
    assert R['widths']['bar'] < 0.8 and R['widths']['bar'] < R['widths']['counter'] < 1.0   # the kaf's box much narrower, the meem's a little
    # the honest test: better on the whole, and no letter much worse. (The alif after the meem loses a little: the
    # width the meem and the kaf give up is spread over the whole word, which lengthens its joining foot.)
    assert ro['mean_after'] > ro['mean_before']+0.01
    assert all(l['after'] >= l['before']-0.05 for l in ro['letters'])
    assert sum(l['after'] > l['before']+0.005 for l in ro['letters']) >= 4
    assert c.get(f'/api/projects/{pid}/file/roles.png').status_code == 200
    # a word the rules change: teeth and a kaf (and no alif: the reference sized as on the logo's word)
    w2 = c.post(f'/api/projects/{pid}/word', json={'text': 'كتب', 'minor': []}).json()
    rc2 = c.post(f'/api/projects/{pid}/recheck', json={'rounds': 3}).json()
    say('كتب: off per round', [r['off'] for r in rc2['rounds']], 'still off', [r['what'] for r in rc2['rounds'][-1]['rows'] if not r['ok']])
    assert rc2['rounds'][-1]['off'] <= 1
    return pid, ro


def test_learned_roles():
    run(verbose=False)


if __name__ == '__main__':
    run()
