"""The designer's own drawing of the new word (SVG, or an Illustrator/PDF file), drawn over the pieces picture: every
stroke is a centre-line of the new word, and its colour says which kind of logo piece builds it (the colours of the
pieces picture). Where the pieces picture is embedded in the drawing, the strokes are placed on the logo exactly;
otherwise the drawing is scaled so that its strokes are as thick as the logo's and sat on the baseline."""
import re, subprocess, tempfile, os
import numpy as np
from .pieces import COL

NUM = r'-?\d*\.?\d+(?:[eE][-+]?\d+)?'

def _matrix(t):
    m = re.search(r'matrix\(([^)]*)\)', t or '')
    if not m:
        return np.array([1, 0, 0, 1, 0, 0], float)
    return np.array([float(v) for v in re.findall(NUM, m.group(1))], float)

def _apply(M, P):
    a, b, c, d, e, f = M
    return np.c_[a*P[:, 0]+c*P[:, 1]+e, b*P[:, 0]+d*P[:, 1]+f]

def _path(d, step=24):
    """an SVG path (absolute M, L, C, Z; what Illustrator and pdftocairo write) as polylines"""
    out, cur, P = [], None, []
    toks = re.findall(r'[MLCZmlcz]|' + NUM, d)
    i = 0; cmd = None
    while i < len(toks):
        t = toks[i]
        if t in 'MLCZmlcz':
            cmd = t; i += 1
            if cmd in 'Zz':
                if P:
                    out.append(np.array(P)); P = []
            continue
        if cmd in 'Mm':
            if len(P) > 1:
                out.append(np.array(P))
            cur = np.array([float(toks[i]), float(toks[i+1])]); P = [cur]; i += 2; cmd = 'L'
        elif cmd in 'Ll':
            cur = np.array([float(toks[i]), float(toks[i+1])]); P.append(cur); i += 2
        elif cmd in 'Cc':
            c1, c2, e = (np.array([float(toks[i+2*k]), float(toks[i+2*k+1])]) for k in range(3)); i += 6
            t_ = np.linspace(0, 1, step)[1:, None]
            P.extend(list((1-t_)**3*cur+3*(1-t_)**2*t_*c1+3*(1-t_)*t_**2*c2+t_**3*e)); cur = e
        else:
            i += 1
    if len(P) > 1:
        out.append(np.array(P))
    return out

def _rgb(style, attrs):
    s = re.search(r'stroke="rgb\(([^)]*)\)"', attrs) or re.search(r'stroke:\s*rgb\(([^)]*)\)', style)
    if s:
        v = [float(x.strip().rstrip('%')) for x in s.group(1).split(',')]
        return tuple(int(round(x*2.55)) if '%' in s.group(1) else int(x) for x in v)
    s = re.search(r'stroke[=:]\s*"?#([0-9a-fA-F]{6})', attrs+style)
    if s:
        h = s.group(1); return tuple(int(h[k:k+2], 16) for k in (0, 2, 4))
    return None

def to_svg(data, filename=''):
    """the drawing as SVG text: an SVG as it is; an Illustrator (.ai, PDF-compatible) or PDF file through pdftocairo"""
    if data[:5] == b'%PDF-' or filename.lower().endswith(('.ai', '.pdf')):
        with tempfile.TemporaryDirectory() as d:
            src, dst = os.path.join(d, 'in.pdf'), os.path.join(d, 'out.svg')
            open(src, 'wb').write(data)
            subprocess.run(['pdftocairo', '-svg', src, dst], check=True, timeout=60)
            return open(dst).read()
    return data.decode('utf8', 'replace')

def read(svg):
    """strokes [{'P' (drawing units, y down), 'rgb', 'width'}], embedded pictures [{'w', 'h', 'M'}] and straight
    guide lines (their heights)"""
    strokes, guides, images = [], [], []
    sizes = {m.group(1): (float(m.group(2)), float(m.group(3)))
             for m in re.finditer(r'<image[^>]*id="([^"]+)"[^>]*width="(' + NUM + r')"[^>]*height="(' + NUM + r')"', svg)}
    for m in re.finditer(r'<use[^>]*xlink:href="#([^"]+)"[^>]*transform="([^"]*)"', svg):
        if m.group(1) in sizes:
            images.append(dict(w=sizes[m.group(1)][0], h=sizes[m.group(1)][1], M=_matrix(m.group(2))))
    for m in re.finditer(r'<image[^>]*width="(' + NUM + r')"[^>]*height="(' + NUM + r')"[^>]*transform="([^"]*)"', svg):
        images.append(dict(w=float(m.group(1)), h=float(m.group(2)), M=_matrix(m.group(3))))
    for m in re.finditer(r'<path([^>]*)>', svg):
        a = m.group(1)
        if 'clip-rule' in a:
            continue
        d = re.search(r' d="([^"]*)"', a); w = re.search(r'stroke-width="(' + NUM + ')"', a)
        if not d or not w or 'stroke="none"' in a:
            continue
        M = _matrix((re.search(r'transform="([^"]*)"', a) or re.match('', '')).group(1) if 'transform=' in a else '')
        col = _rgb('', a)
        for P in _path(d.group(1)):
            P = _apply(M, P); L = float(np.sum(np.linalg.norm(np.diff(P, axis=0), axis=1)))
            if L < 1e-6:
                continue
            if float(w.group(1)) < 2 and np.ptp(P[:, 1]) < 0.5:                 # a thin straight line across: a guide
                guides.append(float(P[:, 1].mean())); continue
            if float(w.group(1)) < 2:
                continue                                                         # frames, hairlines
            strokes.append(dict(P=P, rgb=col, width=float(w.group(1))*abs(M[0]) if abs(M[0]) > 0 else float(w.group(1))))
    return strokes, sorted(set(round(g, 2) for g in guides)), images

def kind_of(rgb, tol=70):
    """the kind of piece a colour stands for (the colours of the pieces picture), or None"""
    if rgb is None:
        return None
    best = min(COL.items(), key=lambda kv: sum((a-b)**2 for a, b in zip(kv[1][::-1], rgb)))
    return best[0] if sum((a-b)**2 for a, b in zip(best[1][::-1], rgb))**0.5 <= tol else None

def place_on_logo(strokes, images, sheet_box, SC, U, median_w, baseline):
    """the strokes in the logo's coordinates: through the embedded pieces picture when there is one (exact), otherwise
    scaled so that the strokes are the logo's thickness and their lowest point sits on the baseline"""
    pic = [im for im in images if abs(im['w']-(sheet_box[2]-sheet_box[0])*SC) < 3 and abs(im['h']-(sheet_box[3]-sheet_box[1])*SC) < 3]
    if pic:
        a, b, c, d, e, f = pic[0]['M']; Minv = np.linalg.inv(np.array([[a, c], [b, d]]))
        def T(P):
            px = (Minv @ (np.asarray(P)-[e, f]).T).T                             # drawing -> picture pixels
            return px/SC+[sheet_box[0], sheet_box[1]]                            # picture pixels -> logo
        kw = float(abs(np.linalg.det(Minv))**0.5)/SC; how = 'picture'
    else:
        k = median_w*U/max(np.median([s['width'] for s in strokes]), 1e-9)
        y1 = max(s['P'][:, 1].max() for s in strokes); x1 = max(s['P'][:, 0].max() for s in strokes)
        T = lambda P: (np.asarray(P)-[x1, y1])*k+[sheet_box[2], baseline]
        kw = k; how = 'thickness'
    return [dict(s, P=T(s['P']), width_U=s['width']*kw/U) for s in strokes], T, how
