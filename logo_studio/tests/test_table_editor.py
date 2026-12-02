"""The table editor's endpoints (static/table.html), on copies of the table: a corrected letter is kept with the old one
beside it, the letters sharing its description follow it, a broken description is refused, a new letter can be
described. (The chart is not in the repository: here the anchors' own line is kept, nothing is laid or checked.)"""
import os, sys, json, shutil, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


def test_table_editor(monkeypatch):
    tmp = tempfile.mkdtemp()
    from logo_studio.core import table_build as TBB
    shutil.copy(TBB.SPEC, os.path.join(tmp, 'spec.json')); shutil.copy(TBB.TABLE, os.path.join(tmp, 'table.json'))
    monkeypatch.setattr(TBB, 'SPEC', os.path.join(tmp, 'spec.json')); monkeypatch.setattr(TBB, 'TABLE', os.path.join(tmp, 'table.json'))
    from logo_studio import server
    monkeypatch.setattr(server, 'TABLE_DIR', os.path.join(tmp, '_table'))
    monkeypatch.setenv('LOGO_STUDIO_CHART', os.path.join(tmp, 'no_chart.pdf'))
    from fastapi.testclient import TestClient
    c = TestClient(server.app)
    r = c.get('/api/table').json()
    assert not r['chart'] and len(r['spec']) >= 60
    g = json.loads(json.dumps(r['spec']['ب/isolated'])); g['strokes'][0]['anchors'][2] = [-0.57, 0.08]
    out = c.post('/api/table/glyph/ب/isolated', json={'glyph': g}).json()
    assert out['glyph']['strokes'][0]['roles'] == g['strokes'][0]['roles']
    spec = json.load(open(TBB.SPEC, encoding='utf-8'))
    assert spec['glyphs']['ب/isolated']['strokes'][0]['anchors'][2] == [-0.57, 0.08]
    assert len(os.listdir(os.path.join(tmp, '_table', 'history'))) == 1                      # the old one kept
    t = json.load(open(TBB.TABLE, encoding='utf-8'))
    assert t['glyphs']['ت/isolated']['strokes'][0]['P'] == t['glyphs']['ب/isolated']['strokes'][0]['P']   # follows the shared description
    assert c.post('/api/table/glyph/ب/isolated', json={'glyph': {'strokes': [{'anchors': [[0, 0]], 'roles': []}]}}).status_code == 400
    assert c.post('/api/table/glyph/ب/isolated', json={'glyph': {'strokes': [{'anchors': [[0, 0], [-0.5, 0]], 'roles': [['v', 0, 2]]}]}}).status_code == 400
    new = {'strokes': [{'anchors': [[-0.1, 0.3], [-0.05, 0.08], [-0.3, 0.05]], 'roles': [['v', 0, 1], ['join', 1, 2]]}]}
    assert c.post('/api/table/glyph/د/isolated', json={'glyph': new}).status_code == 200
    assert 'د/isolated' in json.load(open(TBB.SPEC, encoding='utf-8'))['glyphs']
    assert c.get('/table.html').status_code == 200 and c.get('/table.js').status_code == 200
