"""Where each letter of an Arabic word stands: isolated, initial, medial or final. It comes from the spelling: a letter
joins its next neighbour unless it is one of the letters that never join forward (ا أ إ آ د ذ ر ز و ؤ ة ى ء), and joins its
previous neighbour if that one joins forward. The drawing is not asked: the spelling is certain."""

NO_FORWARD = set('اأإآٱدذرزوؤةىء')
NO_JOIN = set('ء')                     # joins neither way
FORM_AR = dict(isolated='منفصل', initial='أول', medial='وسط', final='آخر')


def forms(text):
    """the form of every letter of text (spaces and marks skipped): [(char, form)]"""
    L = [c for c in text if c.strip() and not ('ً' <= c <= 'ٟ') and c != 'ـ']
    out = []
    for i, c in enumerate(L):
        prev = L[i-1] if i > 0 else None
        nxt = L[i+1] if i+1 < len(L) else None
        joins_prev = prev is not None and prev not in NO_FORWARD and c not in NO_JOIN
        joins_next = nxt is not None and c not in NO_FORWARD and nxt not in NO_JOIN
        out.append((c, 'medial' if joins_prev and joins_next else 'initial' if joins_next else 'final' if joins_prev else 'isolated'))
    return out
