# فاطمة: the reference (Kufam) decides the structure; the logo decides every number (outline families, levels,
# width, end cuts, corner radii) and how letters join (the letter map: joins are horizontal strokes on the join level).
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('LOGO_STUDIO_PROJECTS', os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'logo_studio', 'projects'))
import numpy as np, cv2
from shapely.ops import unary_union
from shapely import affinity
from logo_studio.core.project import Project
from logo_studio.core import translate as TR, outline as OL
from logo_studio.core.build import render_png, polygon_svg
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p = Project('20261128-035950-a4f7bf'); U = p.state['U']; base = p.state['baseline']
FONT = open(os.path.join(ROOT, 'logo_studio/tests/data/Kufam.ttf'), 'rb').read()
body = {k: p.polys[k] for k in ('part_01', 'part_02')}; logo_word = unary_union(list(body.values()))
voc = TR.vocabulary(body, U, base)
voc['join_levels'] = [0.155]                    # the letter map: م→ا and ك→ي join along the baseline (0..0.31)
voc['minor'] = []                               # the designer: every stroke of this word in the main directions (the ة's top level, not 16.6°)
# the logo's horizontal proportion: ماكيتا in the logo / ماكيتا in the reference at the same alif height
L0, s, _ = TR.word(FONT, 'ماكيتا', body, U, base, voc)
ref0 = unary_union([l['ref'] for l in L0]); WIDEN = (logo_word.bounds[2]-logo_word.bounds[0])/(ref0.bounds[2]-ref0.bounds[0])
L, s, _ = TR.word(FONT, 'فاطمة', body, U, base, voc, widen=WIDEN, x_right=logo_word.bounds[2])
word, odd = TR.finish(L, U, voc, base, floor=min(voc['edge_levels']))     # the logo has no ink below its baseline but dots
# dots: the logo's own dot bars (two dots; one dot = the two-dot bar cut along the lean), over the letter, at the
# letter map's gap (the logo's ت: 0.085 U above the letter's top), centred where the reference puts its dots
T = np.tan(np.radians(voc['lean'])); DOTS2 = p.polys['part_03']; GAP = 0.085*U
x0, y0, x1, y1 = DOTS2.bounds; yc = (y0+y1)/2
from shapely.geometry import Polygon
def lean_cut(g, keep):
    xc = x0+(x1-x0)*(1-keep); H = 60
    return g.intersection(Polygon([(xc-H*T, yc+H), (xc+H*T, yc-H), (x1+100, yc-H), (x1+100, yc+H)]))
DOT1 = lean_cut(DOTS2, 0.42)
dots = []
for l in L:
    n, side = TR.DOTS.get(l['char'], (0, 'above'))
    if not n:
        continue
    bar = DOTS2 if n >= 2 else DOT1
    if l['marks']:                                    # where the reference puts its dots
        mk = unary_union(l['marks']); cx = (mk.bounds[0]+mk.bounds[2])/2
    else:                                             # the reference glyph has none: over the middle of its letter
        cx = (l['body'].bounds[0]+l['body'].bounds[2])/2+(l['body'].bounds[1]-base+0.5*U)*0
    letter = unary_union([q for q in getattr(word, 'geoms', [word]) if q.intersects(l['body'].buffer(1))]).intersection(l['body'].buffer(0.2*U))
    top = letter.bounds[1]; b = bar.bounds
    # the bar's centre at the reference dots' centre, measured along the lean at the bar's height
    dots.append(affinity.translate(bar, cx-(b[0]+b[2])/2, (top-GAP)-b[3]))
final = unary_union([word]+dots)
m_final = OL.measure({'w': final}, U)
print('widen %.3f, scale %.3f' % (WIDEN, s))
print('letters', [(l['char'], l['name']) for l in L])
print('no family in the logo:', {k: len(v) for k, v in odd.items()}, json.dumps(odd, ensure_ascii=False, default=str)[:400])
print('result angles', [(f['mean'], f['n']) for f in m_final['families']['edge_angles']])
print('result widths', [(f['mean'], f['n']) for f in m_final['families']['widths']])
print('logo   widths', [(f['mean'], f['n']) for f in voc['families']['widths']])
# pictures
logo_all = unary_union([p.polys[k] for k in ('part_01', 'part_02', 'part_03', 'part_06')])
ref = unary_union([l['ref'] for l in L]+[mk for l in L for mk in l['marks']])
bx = (min(final.bounds[0], ref.bounds[0])-10, min(final.bounds[1], ref.bounds[1], logo_all.bounds[1])-30, max(final.bounds[2], ref.bounds[2])+10, max(final.bounds[3], ref.bounds[3], logo_all.bounds[3])+10)
SC = 4
def tile(geoms, lab, lines=None, b=bx):
    t = render_png(geoms, b, scale=SC)
    for P, col in (lines or []):
        cv2.polylines(t, [((np.asarray(P)-[b[0], b[1]])*SC).astype(np.int32)], False, col, 3, cv2.LINE_AA)
    cv2.putText(t, lab, (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 180), 2); return t
lb = (logo_all.bounds[0]-10, bx[1], logo_all.bounds[0]-10+(bx[2]-bx[0]), bx[3])
tiles = [tile([(ref, (200, 200, 200))], '1 the reference (Kufam): structure only', [(e['P'], (60, 60, 60)) for l in L for e in l['skeleton']]),
         tile([(ref, (228, 228, 228))], '2 its centre-lines in the logo directions, levels and joins', [(e['P'], (200, 60, 20)) for l in L for e in l['snapped']]),
         tile([(final, (25, 25, 25))], '3 FATIMA: drawn with the logo numbers'),
         tile([(logo_all, (25, 25, 25))], 'the logo', b=lb)]
W_ = max(t.shape[1] for t in tiles)
cv2.imwrite(os.path.join(ROOT, 'fatima_reference.png'), np.vstack([np.pad(t, ((0, 10), (0, W_-t.shape[1]), (0, 0)), constant_values=255) for t in tiles]))
open(os.path.join(ROOT, 'fatima_reference.svg'), 'w').write(polygon_svg(affinity.translate(final, -final.bounds[0]+5, -final.bounds[1]+5), (final.bounds[2]-final.bounds[0]+10, final.bounds[3]-final.bounds[1]+10), title='fatima'))
