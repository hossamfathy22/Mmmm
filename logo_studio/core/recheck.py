"""The new word measured again, with the same complete measurements as the logo, and every number compared with the
logo's; then the logo's numbers applied once more (edge directions, widths, corner radii, height levels) and the word
measured again, so the designer sees what was off and that it is right now."""
import numpy as np
from shapely.ops import unary_union
from .fullmeasure import full_measure
from . import outline as OL

def _parts(geom):
    gs = [g for g in getattr(geom, 'geoms', [geom]) if g.geom_type == 'Polygon' and not g.is_empty]
    gs.sort(key=lambda g: -g.bounds[2])
    return {'w%02d' % i: g for i, g in enumerate(gs)}

def measure(geom_or_parts, U, baseline):
    from .fullmeasure import levels as _levels
    parts = geom_or_parts if isinstance(geom_or_parts, dict) else _parts(geom_or_parts)
    meta = [dict(name=k, row=0, bbox=list(v.bounds)) for k, v in parts.items()]
    r = full_measure(parts, meta, U, baseline)
    body, _ = split_dots(unary_union(list(parts.values())), U)
    r['body_levels'] = _levels(_parts(body), U, baseline)                   # the dots' levels follow their letter, not the logo's
    return parts, r

def _near(v, cands):
    return min(cands, key=lambda c: abs(c-v)) if cands else None

def _ad(a, b):
    return abs(((a-b)+90) % 180-90)

def compare(logo, new, tol_angle=1.0, tol_width=0.01, tol_turn=8.0, tol_radius=0.012, tol_level=0.02, tol_cut=3.0, px=0.0):
    """every measured number of the new word next to the logo's: [{'what', 'logo', 'new', 'diff', 'ok'}]; px: one pixel of
    the logo's picture in U (no difference smaller than that is a difference)"""
    tol_radius = max(tol_radius, px); tol_width = max(tol_width, 0.6*px); tol_level = max(tol_level, px)
    rows = []
    lu, nu = logo['unified'], new['unified']
    la = [f['mean'] for f in lu['edge_angles']]
    for f in nu['edge_angles']:
        m = min(la, key=lambda a: _ad(a, f['mean'])); d = _ad(m, f['mean'])
        rows.append(dict(what='edge direction', new=f['mean'], logo=m, diff=round(d, 2), n=f['n'], ok=d <= tol_angle))
    lw = [f['mean'] for f in lu['edge_widths']]
    for f in nu['edge_widths']:
        m = _near(f['mean'], lw); d = abs(m-f['mean'])
        at = [q['at'] for q in new['outline']['pairs'] if f['min']-1e-6 <= q['width'] <= f['max']+1e-6]
        rows.append(dict(what='stroke width', new=f['mean'], logo=m, diff=round(d, 3), n=f['n'], ok=d <= tol_width, at=at))
    # corners: each against the logo's corner in the same place (edge directions in and out, a box corner or not);
    # where the logo has none in that place, against the family of its kind and turn
    places = logo['outline']['families'].get('corner_places') or []
    dd = lambda a, b: abs((a-b+180) % 360-180)
    rest = []
    for c in new['outline']['corners']:
        if c['kind'] == 'flat':
            continue
        same = [q for q in places if 'place' in c and q['kind'] == c['kind'] and q['boxy'] == c['place'][2] and dd(q['din'], c['place'][0]) <= 10 and dd(q['dout'], c['place'][1]) <= 10]
        if same:
            q = min(same, key=lambda q: (round(abs(q['turn']-c['turn'])/4), abs(q['radius']-c['radius'])))
            lr = q['radius']; d = abs(lr-c['radius'])
            rows.append(dict(what='corner %s %.0f° (same place in the logo): radius' % (c['kind'], q['turn']), new=c['radius'], logo=round(lr, 3),
                             diff=round(d, 3), n=1, ok=d <= max(tol_radius, 0.12*lr), at=[c['at']]))
        else:
            rest.append(c)
    for c in rest:
        cand = [h for h in lu['corner_families'] if h['kind'] == c['kind']]
        if not cand:
            rows.append(dict(what='corner %s %.0f°' % (c['kind'], c['turn']), new=None, logo=None, diff=None, n=1, ok=False, at=[c['at']])); continue
        h = min(cand, key=lambda h: abs(h['turn']['mean']-c['turn'])); dt = abs(h['turn']['mean']-c['turn'])
        m = _near(c['radius'], [r['mean'] for r in h['radii']]); d = abs(m-c['radius'])
        rows.append(dict(what='corner %s: turn' % c['kind'], new=c['turn'], logo=h['turn']['mean'], diff=round(dt, 1), n=1, ok=dt <= tol_turn, at=[c['at']]))
        rows.append(dict(what='corner %s %.0f°: radius' % (c['kind'], h['turn']['mean']), new=c['radius'], logo=m, diff=round(d, 3), n=1, ok=d <= tol_radius, at=[c['at']]))
    ll = [l['height'] for l in logo.get('body_levels', logo['levels'])]
    for l in new.get('body_levels', new['levels']):
        m = _near(l['height'], ll); d = abs(m-l['height'])
        rows.append(dict(what='height level', new=l['height'], logo=m, diff=round(d, 3), n=1, ok=d <= tol_level, at=[[None, l['y']]]))
    # counters: the white inside a letter, its height against the logo's
    lc = [c['height'] for c in logo['counters']]
    for c in new['counters']:
        m = _near(c['height'], lc)
        if m is not None:
            d = abs(m-c['height']); rows.append(dict(what='counter height', new=c['height'], logo=m, diff=round(d, 3), n=1, ok=d <= 0.03, at=[]))
    # end cuts are outline edges: their directions are in the edge directions above
    return rows

def split_dots(geom, U, max_area=0.45):
    """the word's body and its dots (small separate parts)"""
    parts = [g for g in getattr(geom, 'geoms', [geom]) if g.geom_type == 'Polygon']
    dots = [g for g in parts if g.area < max_area*U*U and len(g.interiors) == 0]
    body = unary_union([g for g in parts if g not in dots])
    return body, dots

def _dot_letter(body, d, mid=0.96, n=13):
    """the letter a dot belongs to and the gap to it: short rays straight down and straight up from across the dot's
    middle; a ray that starts inside ink (a tall stroke beside the dot) does not count; the nearest ink hit is the
    letter. Returns (where: 'above' the letter / 'below' it, gap in drawing units) or None"""
    from shapely.geometry import LineString, Point
    x0, y0, x1, y1 = d.bounds; cx, hw = (x0+x1)/2, (x1-x0)*mid/2
    best = {}
    for x in np.linspace(cx-hw, cx+hw, n):
        for where, y, far in (('above', y1, 1e5), ('below', y0, -1e5)):
            # the ray starts at the dot's own outline at this x (its bottom or top there), not at its box
            col = d.intersection(LineString([(x, -1e5), (x, 1e5)]))
            if col.is_empty:
                continue
            ys = [c[1] for g in getattr(col, 'geoms', [col]) for c in g.coords]
            y = max(ys) if where == 'above' else min(ys)
            if body.contains(Point(x, y+(0.5 if where == 'above' else -0.5))):
                continue
            hit = body.intersection(LineString([(x, y), (x, far)]))
            if hit.is_empty:
                continue
            hy = [c[1] for g in getattr(hit, 'geoms', [hit]) for c in g.coords]
            gap = (min(hy)-y) if where == 'above' else (y-max(hy))
            if gap >= -0.5 and (where not in best or gap < best[where]):
                best[where] = gap
    return min(best.items(), key=lambda t: t[1]) if best else None

def dot_gaps(body, dots, U):
    """for each dot: above or below its letter, and the gap to the letter (the ink straight under / over it)"""
    out = []
    for d in dots:
        r = _dot_letter(body, d)
        if r is None:
            continue
        x0, y0, x1, y1 = d.bounds
        out.append(dict(where=r[0], gap=round(r[1]/U, 3), at=[(x0+x1)/2, (y0+y1)/2]))
    return out

def place_dots(body, dots, U, gap_above, gap_below):
    """each dot at the logo's gap from its letter (it moves with the letter)"""
    from shapely import affinity
    out = []
    for d in dots:
        r = _dot_letter(body, d)
        if r is None:
            out.append(d); continue
        want = gap_above if r[0] == 'above' else gap_below
        if want is None:
            out.append(d); continue
        out.append(affinity.translate(d, 0, (r[1]-want*U) if r[0] == 'above' else (want*U-r[1])))
    return out

def recheck(new_geom, logo_measure, U, baseline, rounds=2, gap_above=None, gap_below=None, logo_dots=None, logo_body=None, bar_top=None):
    """measure the new word, compare, apply the logo's numbers again (directions, widths, corner radii, horizontal
    strokes onto the logo's levels by role; dots at the logo's gap from their letter), measure and compare again.
    logo_measure: full_measure of the logo (with 'outline' and 'levels'); logo_dots: the logo's dot gaps
    (from the letter map), else measured on the logo."""
    def rows_of(geom, r):
        rows = compare(logo_measure, r, px=1.0/U)
        body, dots = split_dots(geom, U)
        for g in dot_gaps(body, dots, U):
            ref = gap_above if g['where'] == 'above' else gap_below
            if ref is not None:
                d = abs(g['gap']-ref); rows.append(dict(what='dot gap %s' % g['where'], new=g['gap'], logo=ref, diff=round(d, 3), n=1, ok=d <= 0.02, at=[g['at']]))
        return rows
    def body_levels(geom):
        body, _ = split_dots(geom, U); return body
    parts, r0 = measure(new_geom, U, baseline)
    hist = [dict(rows=rows_of(new_geom, r0), measure=r0, geom=unary_union(list(parts.values())))]
    lm = logo_measure['outline']
    levels = [l['height'] for l in logo_measure.get('body_levels', logo_measure['levels'])]
    pol = OL.hpairs(lm, U, baseline)
    geom = hist[0]['geom']; odd = None
    for _ in range(rounds):
        body, dots = split_dots(geom, U)
        shapes, m, odd = OL.apply(_parts(body), lm, U, levels=levels, baseline=baseline, pairs_of_levels=pol)
        body = unary_union(list(shapes.values())).buffer(0)
        if dots:                                                             # dots: the logo's directions, widths and corners, not its levels
            ds, _, _ = OL.apply({'d%d' % i: d for i, d in enumerate(dots)}, lm, U)
            dots = [g for g in ds.values() if not g.is_empty]
        if gap_above is not None or gap_below is not None:
            dots = place_dots(body, dots, U, gap_above if gap_above is not None else 0.085, gap_below if gap_below is not None else 0.04)
        geom = unary_union([body]+dots).buffer(0)
        parts, r = measure(geom, U, baseline)
        hist.append(dict(rows=rows_of(geom, r), measure=r, geom=geom))
        if sum(not x['ok'] for x in hist[-1]['rows']) == 0:
            break
    # the join details: under the bar, between the strokes standing on it, what the logo leaves out (the V notch under
    # the م's counter) is left out of the new word at the windows of the same role and a near width; then measured again
    if logo_body is not None and bar_top is not None:
        from . import joins as JN
        temps = JN.templates(logo_body, U, baseline, bar_top, logo_corners=logo_measure['outline']['corners'])
        body, dots = split_dots(geom, U)
        body, done = JN.apply(body, temps, U, baseline, bar_top)
        geom = unary_union([body]+dots).buffer(0)
        parts, r = measure(geom, U, baseline)
        rows = rows_of(geom, r)
        for d in done:
            if d.get('applied') is not None:
                rows.append(dict(what='join detail (%s)' % ('under a counter' if d['counter'] else 'between letters'), new=d['gap'], logo=d.get('template_gap'),
                                 diff=None, n=1, ok=True, at=[[d['x'], baseline]], applied=d['applied'], depth=d.get('depth')))
        hist.append(dict(rows=rows, measure=r, geom=geom, joins=done, templates=[{k: v for k, v in t.items() if k != 'shape'} for t in temps]))
    return hist, odd

def table_image(rows_before, rows_after, title_before='before', title_after='after', W=1500):
    """the comparison as a picture: each measure, the logo's number, the word's before and after, and whether it fits"""
    import cv2
    keyf = lambda r: (r['what'], round(r['logo'], 2) if isinstance(r['logo'], (int, float)) else str(r['logo']))
    after = {}
    for r in rows_after:
        after.setdefault(keyf(r), r)
    lines = []
    for r in rows_before:
        a = after.get(keyf(r))
        lines.append((r['what'], r['logo'], r['new'], r['ok'], a['new'] if a else None, a['ok'] if a else None))
    for r in rows_after:                                     # what only the corrected word has
        if keyf(r) not in {keyf(x) for x in rows_before}:
            lines.append((r['what'], r['logo'], None, None, r['new'], r['ok']))
    H = 60+28*len(lines); im = np.full((H, W, 3), 255, np.uint8)
    cols = [10, 520, 700, 900, 1080, 1280]
    for x, t in zip(cols, ['measure', 'logo', title_before, '', title_after, '']):
        cv2.putText(im, t, (x, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2, cv2.LINE_AA)
    f = lambda v: '-' if v is None else ('%.3f' % v if isinstance(v, float) else str(v))
    for i, (w, lg, b, bok, a, aok) in enumerate(lines):
        y = 60+28*i
        cv2.putText(im, w, (cols[0], y), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (40, 40, 40), 1, cv2.LINE_AA)
        cv2.putText(im, f(lg), (cols[1], y), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (40, 40, 40), 1, cv2.LINE_AA)
        for x, v, ok in ((cols[2], b, bok), (cols[4], a, aok)):
            col = (40, 40, 40) if ok is None else ((30, 140, 30) if ok else (30, 30, 210))
            cv2.putText(im, f(v)+('' if ok is None else ('  ok' if ok else '  off')), (x, y), cv2.FONT_HERSHEY_SIMPLEX, 0.6, col, 2 if ok is False else 1, cv2.LINE_AA)
    return im
