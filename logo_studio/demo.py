"""A ready project to try the new screens on: Makita with its letter map, its reference font, and the matching points
proposed and then corrected by the designer's points (tests/data/makita_matches.json; the same settings as the tests and the approved results).

    python -m logo_studio.demo            # then open the address it prints (the studio must be running)

It is made in the projects folder like any project, so it shows in the studio's list too."""
import os, sys, json


def makita(corrected=True):
    from fastapi.testclient import TestClient
    from .server import app
    data = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tests', 'data')
    c = TestClient(app)
    pid = c.post('/api/projects', files={'file': ('makita.jpg', open(os.path.join(data, 'makita.jpg'), 'rb'), 'image/jpeg')}).json()['id']
    v = c.post(f'/api/projects/{pid}/vectorize', json={}).json()
    c.post(f'/api/projects/{pid}/settings', json={'U': 59.9, 'baseline': 92.37})
    c.post(f'/api/projects/{pid}/full', json={'parts': [q['name'] for q in v['parts'] if q['bbox'][1] < 100]})
    c.post(f'/api/projects/{pid}/letters', json=json.load(open(os.path.join(data, 'makita_letters.json'))))
    c.post(f'/api/projects/{pid}/font', files={'file': ('Kufam.ttf', open(os.path.join(data, 'Kufam.ttf'), 'rb'), 'font/ttf')})
    c.post(f'/api/projects/{pid}/matches/propose', json={})
    if corrected:                                                                   # the designer's points (from the match page)
        D = json.load(open(os.path.join(data, 'makita_matches.json')))
        for m in D['letters']:
            r = c.post(f'/api/projects/{pid}/matches/{m["index"]}', json={'points': m['points']})
            assert r.status_code == 200, r.text
        if D.get('signature'):                                                      # the designer's answer: these are the logo's mark
            from .core.project import Project
            p = Project(pid); p.state['style'] = dict(signature=D['signature']); p.save()
    return pid


if __name__ == '__main__':
    port = sys.argv[1] if len(sys.argv) > 1 else '8765'
    print('يبني مشروع ماكيتا…')
    pid = makita()
    print('جاهز. افتح:')
    print('  نقاط المطابقة:  http://localhost:%s/match.html?pid=%s' % (port, pid))
    print('  الاستوديو:      http://localhost:%s/#%s' % (port, pid))
    print('  جدول الحروف:    http://localhost:%s/table.html' % port)
