"""The letter library: forms from spelling, picking a letter by form, and joining two letters across."""
import numpy as np
from shapely.geometry import LineString
from logo_studio.core.forms import forms
from logo_studio.core.library import pick, anchors
from logo_studio.core import assemble as ASM


def test_forms_from_spelling():
    assert forms('فاطمة') == [('ف', 'initial'), ('ا', 'final'), ('ط', 'initial'), ('م', 'medial'), ('ة', 'final')]
    assert forms('موتنرو') == [('م', 'initial'), ('و', 'final'), ('ت', 'initial'), ('ن', 'medial'), ('ر', 'final'), ('و', 'isolated')]


def test_pick_same_form_first_then_another_said_so():
    pool = [dict(char='م', form='final', source='logo'), dict(char='م', form='medial', source='drawing')]
    e, exact = pick(pool, 'م', 'medial'); assert exact and e['source'] == 'drawing'
    e, exact = pick(pool + [dict(char='ش', form='medial', source='logo')], 'ش', 'initial'); assert e['form'] == 'medial' and not exact
    assert pick(pool, 'س', 'final') == (None, False)


def test_anchors_where_letters_touched():
    a = LineString([(10, 0), (5, 0)]).buffer(1); b = LineString([(5, 0), (0, 0)]).buffer(1)
    an = anchors([a, b], 10)
    assert an[0]['entry'] is None and an[1]['exit'] is None
    assert abs(an[0]['exit'][0]-5) < 0.5 and an[0]['exit'] == an[1]['entry']


def test_join_starts_on_the_letters_own_side():
    # a stroke that runs on past the anchor (at x=5): the join starts inside the letter (x>5), not on the stub beyond
    skel = [np.array([[0.0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 0]])]
    p, v, _ = ASM._toward(skel, np.array([5.0, 0]), 2.0, 10, inside=np.array([11.0, 0]))
    assert p[0] > 5 and v[0] < 0


def test_assembled_word_one_piece_from_library():
    # two letters, each a horizontal stroke with an anchor at its touching end, at different heights: joined into one
    U = 20.0
    def entry(ch, form, x0, x1, y, en, ex):
        ink = LineString([(x1, y), (x0, y)]).buffer(2)
        return dict(char=ch, form=form, source='drawing', word='x', ink=ink, skel=[np.array([[x, y] for x in np.linspace(x1, x0, 12)])],
                    entry=en, exit=ex, dots=None)
    pool = [entry('ل', 'initial', 0, 30, 50, None, [0, 50]), entry('م', 'final', 0, 30, 46, [30, 46], None)]
    m = dict(table=dict(width=[4.0]*12))
    ink, placed, sources, missing = ASM.assemble('لم', pool, [], m, U, 60, 100)
    assert not missing and [s['source'] for s in sources] == ['drawing', 'drawing']
    assert ink.geom_type == 'Polygon'
