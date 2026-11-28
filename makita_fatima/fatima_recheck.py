# the new stage: فاطمة measured again with the logo's complete measurements, compared number by number, the logo's
# numbers applied once more (directions, widths, corner radii, height levels), and measured again
import os, sys, runpy, io, contextlib, json
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
with contextlib.redirect_stdout(io.StringIO()):
    g = runpy.run_path(os.path.join(HERE, 'fatima_reference.py'))
import numpy as np, cv2
from shapely import affinity
from logo_studio.core.fullmeasure import full_measure, sheet
from logo_studio.core import recheck as RC
from logo_studio.core.build import polygon_svg
p, U, base = g['p'], g['U'], g['base']
logo = {k: p.polys[k] for k in ('part_01', 'part_02', 'part_03', 'part_06')}
_, logo_r = RC.measure(logo, U, base)                                   # the logo's complete measurements (its body levels apart)
# the logo's dot gaps from the letter map: two dots above the ت 0.085 U over it, two below the ي 0.037 U under it
from shapely.ops import unary_union as _uu
# join details from the logo's word bodies (the bar that carries the word: baseline to 0.313, the letter map's joins)
hist, odd = RC.recheck(g['final'], logo_r, U, base, rounds=3, gap_above=0.085, gap_below=0.037,
                       logo_body=_uu([p.polys['part_01'], p.polys['part_02']]), bar_top=0.313)
for i, h in enumerate(hist):
    off = [r for r in h['rows'] if not r['ok']]
    print('round %d: %d measures, %d off' % (i, len(h['rows']), len(off)))
    for r in off:
        print('    off:', r['what'], 'new', r['new'], 'logo', r['logo'], 'diff', r['diff'], 'at', [(None if a[0] is None else round(a[0]/U, 2), round((base-a[1])/U, 2)) for a in r.get('at', [])][:6])
first, last = hist[0], hist[-1]
cv2.imwrite(os.path.join(ROOT, 'fatima_measures_before.png'), sheet(RC._parts(first['geom']), first['measure'], U, base))
cv2.imwrite(os.path.join(ROOT, 'fatima_measures_after.png'), sheet(RC._parts(last['geom']), last['measure'], U, base))
cv2.imwrite(os.path.join(ROOT, 'fatima_recheck_table.png'), RC.table_image(first['rows'], last['rows'], 'FATIMA before', 'after applying'))
from logo_studio.core.build import render_png
fin = last['geom']; b = fin.bounds
cv2.imwrite(os.path.join(ROOT, 'fatima_final.png'), render_png([(fin, (25, 25, 25))], (b[0]-10, b[1]-10, b[2]+10, b[3]+10), scale=4))
open(os.path.join(ROOT, 'fatima_final.svg'), 'w').write(polygon_svg(affinity.translate(fin, -b[0]+5, -b[1]+5), (b[2]-b[0]+10, b[3]-b[1]+10), title='fatima'))
iou = fin.intersection(first['geom']).area/fin.union(first['geom']).area
print('the word moved by applying again: IoU %.4f' % iou)
for d in hist[-1].get('joins', []):
    print('window x %.2f gap %.2f counter %s bar goes on %s -> %s' % (d['x']/U, d['gap'], d['counter'], d.get('on_left'), 'notch' if d.get('applied') else '-'))
