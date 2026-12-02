"""The Naskh letter table (core/table.py, data/naskh_table.json): every letter and form is whole and coherent, its
lines lie on the chart's letter, its dots are the letter's, and the forms of a word are the right ones."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from logo_studio.core import table as TB

DOTS = {'ب': (1, 'below'), 'ت': (2, 'above'), 'ث': (3, 'above'), 'ج': (1, 'below'), 'خ': (1, 'above'), 'ذ': (1, 'above'),
        'ز': (1, 'above'), 'ش': (3, 'above'), 'ض': (1, 'above'), 'ظ': (1, 'above'), 'غ': (1, 'above'), 'ف': (1, 'above'),
        'ق': (2, 'above'), 'ن': (1, 'above'), 'ي': (2, 'below')}


def test_glyphs_whole():
    T = TB.load()
    assert len(T['glyphs']) >= 100
    for key, g in T['glyphs'].items():
        letter, form = key.split('/')
        assert form in TB.FORMS and g['strokes'], key
        if letter in TB.NON_JOINING:                                         # never joins the letter after: no initial, no medial
            assert form in ('isolated', 'final'), key
        for s in g['strokes']:
            A = s['anchors']; n = len(s['P'])
            assert A[0] == 0 and A[-1] == n-1 and all(a < b for a, b in zip(A[:-1], A[1:])), key
            prev = 0
            for r, a, b in s['roles']:                                       # roles from the vocabulary, one after another, covering the stroke
                assert r in TB.ROLES and a == prev and b > a, (key, r)
                prev = b
            assert prev == len(A)-1, key
        # where it joins: the letter before (medial, final) and the letter after (initial, medial)
        assert ('entry' in g) == (form in ('medial', 'final')), key
        assert ('exit' in g) == (form in ('initial', 'medial')), key
        want = DOTS.get(letter, (0, None))
        assert g['dots']['n'] == want[0] and (g['dots']['side'] == want[1] or want[0] == 0), (key, g['dots'])


def test_lines_on_the_letters():
    """each line lies in the chart's letter, and the letter's ink lies near its lines. A closed head with almost no
    counter (the medial ain, the isolated meem) is a solid shape more than a stroke: its line goes round it"""
    T = TB.load()
    for key, c in T['check'].items():
        loop = any(r == 'loop' for s in T['glyphs'][key]['strokes'] for r, _, _ in s['roles'])
        assert c['inside'] >= (0.9 if loop else 0.95), (key, c)
        assert c['cover'] >= (0.75 if loop else 0.85), (key, c)
        assert c['dots_ok'], (key, c)


def test_roles_where_expected():
    g = TB.glyph('م', 'initial'); assert [r for r, _, _ in TB.parts(g)] == ['loop', 'join']
    g = TB.glyph('ك', 'initial'); assert [r for r, _, _ in TB.parts(g)][0] == 'd'
    assert {r for r, _, _ in TB.parts(TB.glyph('ن', 'isolated'))} == {'tooth', 'bowl_low'}
    assert TB.glyph('ب', 'isolated')['bottom'] > -0.1 and TB.glyph('ن', 'isolated')['bottom'] < -0.2   # on / below the baseline


def test_whole_alphabet():
    """every letter of the alphabet, in every form it takes"""
    have = set(TB.load()['glyphs'])
    for c in 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي':
        forms = ('isolated', 'final') if c in TB.NON_JOINING else TB.FORMS
        for f in forms:
            assert '%s/%s' % (c, f) in have, (c, f)


def test_forms_of_word():
    assert [f for _, f in TB.forms_of_word('ماكيتا')] == ['initial', 'final', 'initial', 'medial', 'medial', 'final']
    assert [f for _, f in TB.forms_of_word('فاطمة')] == ['initial', 'final', 'initial', 'medial', 'final']
    assert [f for _, f in TB.forms_of_word('كتب')] == ['initial', 'medial', 'final']
    assert [f for _, f in TB.forms_of_word('دار')] == ['isolated', 'isolated', 'isolated']   # dal and alif never join the letter after
