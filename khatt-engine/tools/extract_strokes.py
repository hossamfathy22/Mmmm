#!/usr/bin/env python3
"""
استخلاص مسار القلم (الدكتس) من فيديوهات الرسم — Learning pen trajectories from drawing videos.

The idea: in a screen-recorded drawing video, ink appears progressively along the
path of the pen. By differencing consecutive frames we get the "new ink" added in
each frame. The centroid of every new-ink chunk, ordered in time, is a sample of
the pen trajectory (with direction!). The amount of new ink divided by the
distance travelled is the stroke width in that direction; fitting
w(phi) = d * sqrt(sin^2(phi-theta) + r^2 cos^2(phi-theta)) over all chunks gives
the nib width d, nib angle theta and roundness r that the calligrapher used.

Only numpy + Pillow + ffmpeg are required.

usage:
  extract_strokes.py VIDEO --t0 2.5 --t1 7 --ink 180,0,0 --tol 90 \
      [--crop x,y,w,h (fractions)] [--out strokes.json] [--bg auto]
"""
import argparse, json, subprocess, math, sys
import numpy as np
from PIL import Image


def read_frames(video, t0, t1, crop, scale_w):
    probe = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                            'stream=width,height,r_frame_rate', '-of', 'csv=p=0', video],
                           capture_output=True, text=True, check=True).stdout.strip().split(',')
    W, H = int(probe[0]), int(probe[1])
    num, den = probe[2].split('/')
    fps = float(num) / float(den)
    cx, cy, cw, ch = crop
    x, y, w, h = int(W * cx), int(H * cy), int(W * cw), int(H * ch)
    ow = scale_w if scale_w else w
    oh = int(round(h * ow / w / 2) * 2)
    vf = f"crop={w}:{h}:{x}:{y},scale={ow}:{oh}"
    cmd = ['ffmpeg', '-v', 'error', '-ss', str(t0), '-to', str(t1), '-i', video, '-vf', vf,
           '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (ow * oh * 3)
    frames = np.frombuffer(raw, dtype=np.uint8)[:n * ow * oh * 3].reshape(n, oh, ow, 3)
    return frames, fps


def erode(m, r=1):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out &= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def dilate(m, r=1):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def opening(m, r=1):
    return dilate(erode(m, r), r)


def components(mask, min_area):
    """Tiny connected-components labelling (4-neighbour, iterative)."""
    H, W = mask.shape
    lab = np.zeros((H, W), np.int32)
    comps = []
    ys, xs = np.nonzero(mask)
    cur = 0
    for y0, x0 in zip(ys, xs):
        if lab[y0, x0]:
            continue
        cur += 1
        stack = [(y0, x0)]
        lab[y0, x0] = cur
        pts = []
        while stack:
            y, x = stack.pop()
            pts.append((y, x))
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = cur
                    stack.append((ny, nx))
        if len(pts) >= min_area:
            a = np.array(pts)
            comps.append({'area': len(pts), 'cy': float(a[:, 0].mean()), 'cx': float(a[:, 1].mean()),
                          'pts': a})
    return comps


def principal_axis(pts):
    c = pts.mean(0)
    d = pts - c
    cov = d.T @ d / max(1, len(pts))
    w, v = np.linalg.eigh(cov)
    major = v[:, 1]  # (dy, dx)
    return math.atan2(-major[0], major[1]), math.sqrt(max(w[1], 1e-9)) * 2, math.sqrt(max(w[0], 1e-9)) * 2


def fit_nib(samples):
    """samples: list of (phi, width). Fit width = d*sqrt(sin^2(phi-th)+r^2cos^2(phi-th))."""
    if len(samples) < 4:
        return None
    best = None
    phis = np.array([s[0] for s in samples])
    ws = np.array([s[1] for s in samples])
    for th_deg in range(0, 180, 1):
        th = math.radians(th_deg)
        for r in np.linspace(0.0, 0.5, 26):
            base = np.sqrt(np.sin(phis - th) ** 2 + (r ** 2) * np.cos(phis - th) ** 2)
            d = float((base @ ws) / max(1e-9, base @ base))
            err = float(np.median(np.abs(ws - d * base)))
            if best is None or err < best[0]:
                best = (err, th_deg, float(r), d)
    err, th, r, d = best
    return {'angle_deg': th, 'roundness': round(r, 3), 'width_px': round(d, 2), 'median_err_px': round(err, 2)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video')
    ap.add_argument('--t0', type=float, default=0)
    ap.add_argument('--t1', type=float, default=1e9)
    ap.add_argument('--ink', default='0,0,0')
    ap.add_argument('--tol', type=float, default=80)
    ap.add_argument('--crop', default='0,0,1,1')
    ap.add_argument('--scale', type=int, default=0)
    ap.add_argument('--min-area', type=int, default=12)
    ap.add_argument('--jump', type=float, default=0.18, help='new stroke if centroid jumps > jump*diag')
    ap.add_argument('--out', default='')
    ap.add_argument('--debug', default='')
    a = ap.parse_args()
    ink = np.array([float(v) for v in a.ink.split(',')])
    crop = [float(v) for v in a.crop.split(',')]
    frames, fps = read_frames(a.video, a.t0, a.t1, crop, a.scale)
    H, W = frames.shape[1:3]
    diag = math.hypot(W, H)
    masks = []
    for f in frames:
        dist = np.sqrt(((f.astype(np.float32) - ink) ** 2).sum(-1))
        masks.append(opening(dist < a.tol, 1))
    events = []
    acc = masks[0].copy()
    for i in range(1, len(masks)):
        new = masks[i] & ~dilate(acc, 2)
        new = opening(new, 1)
        comps = components(new, a.min_area)
        # Keep the largest component (the leading edge of the pen); others are usually noise
        if comps:
            comps.sort(key=lambda c: -c['area'])
            c = comps[0]
            ang, L, Wd = principal_axis(c['pts'].astype(np.float32))
            events.append({'frame': i, 't': round(a.t0 + i / fps, 3), 'x': round(c['cx'], 2),
                           'y': round(c['cy'], 2), 'area': c['area'], 'axis_deg': round(math.degrees(ang), 1),
                           'len': round(L, 2), 'wid': round(Wd, 2), 'pts': c['pts']})
        acc |= masks[i]
    # segment into strokes
    strokes, cur = [], []
    for e in events:
        if cur:
            p = cur[-1]
            if math.hypot(e['x'] - p['x'], e['y'] - p['y']) > a.jump * diag or e['frame'] - p['frame'] > 4:
                strokes.append(cur)
                cur = []
        cur.append(e)
    if cur:
        strokes.append(cur)
    # width samples: area / travelled distance, direction of travel
    samples = []
    for s in strokes:
        for j in range(1, len(s)):
            dx, dy = s[j]['x'] - s[j - 1]['x'], s[j]['y'] - s[j - 1]['y']
            dist = math.hypot(dx, dy)
            if dist > 3 and s[j]['area'] > 40:
                phi = math.atan2(-dy, dx)
                # extent of the new-ink chunk along the travel direction
                u = np.array([dy / dist, dx / dist])  # (y, x) components of the unit travel vector
                proj = s[j]['pts'] @ u
                L = float(proj.max() - proj.min()) + 1.0
                if L > 2:
                    samples.append((phi, s[j]['area'] / L))
    nib = fit_nib(samples)
    out = {'video': a.video.split('/')[-1], 'fps': fps, 'size': [W, H], 'crop': crop,
           'strokes': [[{k: e[k] for k in ('t', 'x', 'y', 'area')} for e in s] for s in strokes if len(s) >= 2],
           'nib_estimate': nib}
    js = json.dumps(out, ensure_ascii=False, indent=1)
    if a.out:
        open(a.out, 'w').write(js)
    print(f"frames={len(frames)} events={len(events)} strokes={len(out['strokes'])} nib={nib}")
    if a.debug:
        img = Image.fromarray(frames[-1]).convert('RGB')
        from PIL import ImageDraw
        d = ImageDraw.Draw(img)
        cols = [(0, 160, 255), (0, 200, 0), (255, 140, 0), (200, 0, 200), (0, 0, 0), (120, 80, 0)]
        for k, s in enumerate(out['strokes']):
            col = cols[k % len(cols)]
            pts = [(e['x'], e['y']) for e in s]
            d.line(pts, fill=col, width=2)
            d.ellipse([pts[0][0] - 4, pts[0][1] - 4, pts[0][0] + 4, pts[0][1] + 4], outline=col, width=2)
            d.text((pts[0][0] + 5, pts[0][1] - 12), str(k + 1), fill=col)
            ex, ey = pts[-1]
            d.rectangle([ex - 3, ey - 3, ex + 3, ey + 3], fill=col)
        img.save(a.debug)


if __name__ == '__main__':
    main()
