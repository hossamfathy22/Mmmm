// node tests/videolearn.node.mjs VIDEO t0 t1 "x,y,w,h" "r,g,b" tol — runs the browser InkTracker on ffmpeg frames
import { spawnSync } from 'child_process';
import { InkTracker } from '../js/videolearn.js';
const [video, t0 = '2.5', t1 = '4.6', crop = '0,0.33,1,0.27', ink = '180,10,10', tol = '90'] = process.argv.slice(2);
const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', video]).stdout.toString().trim().split(',');
const [VW, VH] = [+probe[0], +probe[1]];
const fps = eval(probe[2]);
const [cx, cy, cw, ch] = crop.split(',').map(Number);
const w = Math.round(VW * cw), h = Math.round(VH * ch);
const W = +(process.env.W || 360), H = Math.round(h * W / w / 2) * 2;
const raw = spawnSync('ffmpeg', ['-v', 'error', '-ss', t0, '-to', t1, '-i', video, '-vf', `crop=${w}:${h}:${Math.round(VW * cx)}:${Math.round(VH * cy)},scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 30 }).stdout;
const n = Math.floor(raw.length / (W * H * 4));
const tr = new InkTracker(W, H, { ink: ink.split(',').map(Number), tol: +tol });
const T = Date.now();
for (let i = 0; i < n; i++) tr.push(raw.subarray(i * W * H * 4, (i + 1) * W * H * 4), +t0 + i / fps);
const r = tr.result();
console.log(JSON.stringify({ frames: n, size: [W, H], strokes: r.strokes.length, samples: r.samples.length, nib: r.nib, ms: Date.now() - T }));
