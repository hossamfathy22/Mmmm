"""The designer's approved results must not move without the designer seeing it: the four logos are run through
every route with the switches as they are by default and compared with logo_studio/golden/approved. A change that
moves a number fails here; once the designer has seen the before/after sheets and approved, the record is saved
again (python -m logo_studio.golden save logo_studio/golden/approved)."""
import os, sys, json, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

def test_golden():
    from logo_studio import golden
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = tempfile.mkdtemp(prefix='golden_run_')
    golden.run(out)
    moved = golden.compare(os.path.join(here, 'golden', 'approved'), out, os.path.join(out, 'sheets'))
    assert not any(moved.values()), 'approved results moved (sheets in %s): %s' % (out, json.dumps(moved, ensure_ascii=False, default=float)[:2000])
