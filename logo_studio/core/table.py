"""The Naskh letter table inside the engine: what each letter is, in each of its forms, as the engine reads it.

logo_studio/data/naskh_table.json is built by tools/naskh_table.py from logo_studio/data/naskh_spec.json (written by
hand: strokes in writing order, a few anchors each, the role of each part) laid onto the letters of Dr. Mamoun
Sakkal's Arabic Alphabet Chart. Table units: alif = 1, baseline y = 0, y up, x = 0 at the letter's body's right edge,
x negative to the left.

For each letter and form: its strokes (centre-line P in writing order, its anchors as indices into P, its roles as
[role, from anchor, to anchor]), where the letter before joins it (entry) and where it joins the letter after (exit),
its dots (count, side, where), its width, top and bottom. The table says WHAT is written; the logo says HOW (the
logo is always the main reference, the table the second)."""
import os, json
import numpy as np

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'naskh_table.json')
FORMS = ('isolated', 'initial', 'medial', 'final')
# letters that never join the letter after them: the next one starts again (initial or isolated)
NON_JOINING = set('اأإآدذرزوؤةء')
ROLES = ('v', 'h', 'd', 'tooth', 'bowl', 'bowl_low', 'loop', 'open_head', 'jaw', 'cup', 'neck', 'tail', 'join')

_table = None


def load(path=None):
    """the whole table: {'roles', 'glyphs': {'ب/initial': {...}}, 'check'}"""
    global _table
    if path is not None:
        return json.load(open(path, encoding='utf-8'))
    if _table is None:
        _table = json.load(open(PATH, encoding='utf-8'))
    return _table


def glyph(letter, form):
    """one letter in one form, or None when the table does not have it yet"""
    return load()['glyphs'].get('%s/%s' % (letter, form))


def letters():
    return sorted({k.split('/')[0] for k in load()['glyphs']})


def parts(g):
    """a glyph's parts by role, in writing order: [(role, stroke index, polyline)]"""
    out = []
    for si, s in enumerate(g['strokes']):
        P = np.asarray(s['P'], float); A = s['anchors']
        for r, a, b in s['roles']:
            out.append((r, si, P[A[a]:A[b]+1]))
    return out


def forms_of_word(text):
    """each letter's form in a word, by whether it joins the letter before and the letter after (Arabic joining):
    [(letter, form)]; spaces and other characters break the word"""
    chars = list(text); out = []
    for i, c in enumerate(chars):
        prev_joins = i > 0 and chars[i-1] not in NON_JOINING and _arabic(chars[i-1])
        next_ok = i+1 < len(chars) and _arabic(chars[i+1])
        joins_next = c not in NON_JOINING and next_ok
        form = {(False, False): 'isolated', (False, True): 'initial', (True, True): 'medial', (True, False): 'final'}[(bool(prev_joins), bool(joins_next))]
        out.append((c, form) if _arabic(c) else (c, None))
    return out


def _arabic(c):
    return 'ء' <= c <= 'ي'
