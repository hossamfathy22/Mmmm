"""Stage 4 on Makita (core/alphabet.py): the whole table drawn in the logo's style. Every glyph of the table is drawn,
on the logo's baseline, with the logo's pen; the logo's own letters come from the designer's points; the statuses
follow what the logo shows (the ba and nun shapes share the ya's tooth: tested; a bowl the logo never draws: unseen);
two dots are the logo's dash."""
import os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
os.environ.setdefault('LOGO_STUDIO_PROJECTS', tempfile.mkdtemp())
from fastapi.testclient import TestClient
from logo_studio.server import app


def test_alphabet_makita():
    from logo_studio import demo
    c = TestClient(app)
    pid = demo.makita()
    r = c.get(f'/api/projects/{pid}/alphabet').json()
    G = {g['glyph']: g for g in r['glyphs']}
    assert len(G) == 100 and all(g['path'] for g in G.values())
    assert sum(r['count'].values()) == 100
    for k in ('م/initial', 'ا/final', 'ك/initial', 'ي/medial', 'ت/medial'):
        assert G[k]['status'] == 'logo', k
    for k in ('ب/initial', 'ب/medial', 'ن/initial', 'ث/medial'):
        assert G[k]['status'] == 'tested', (k, G[k])
    assert G['ب/isolated']['status'] == 'unseen' and 'bowl' in G['ب/isolated']['unseen']
    assert G['ت/initial']['dots'] and G['ب/medial']['dots'] and not G['ا/isolated']['dots']
    B, U = r['baseline'], r['U']
    for k in ('ب/medial', 'ل/initial', 'ن/initial'):                                  # sits on the baseline band
        ys = [a[1] for a in G[k]['anchors']]
        assert abs(max(ys)-B) < 0.4*U, (k, ys)
    assert c.get(f'/api/projects/{pid}/alphabet.png').status_code == 200
