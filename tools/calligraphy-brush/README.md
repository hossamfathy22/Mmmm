# فرشاة الشعار الخطية — Calligraphic brush from a logo

Single-file tool (`index.html`, no build, runs in the browser).

1. Upload a logo written with a calligraphy pen (dark on light, light on dark, or transparent PNG).
2. The tool skeletonises it, measures stroke width along the normal at every point, and fits the
   nib model `w(θ) = 2·√(a²·sin²(θ−φ) + b²·cos²(θ−φ))` → Angle φ, Roundness b/a, Size 2a
   (the three fields of Illustrator's *Calligraphic Brush Options*). The fit uses one median width per 5° of
   direction, all directions weighted equally, so the few hairline samples still decide the roundness.
3. Strokes are ordered as the calligrapher writes them: main strokes right to left, then dots and hamza.
   Round dots that thin to nothing get their own short pen mark. Each stroke becomes one spine path with few Bézier nodes plus a pressure profile (tapers),
   then the brush is refined against the original (IoU) and the logo is re-drawn stroke by stroke.
4. Refinement (button «تحسين الدقة», runs automatically after analysis, can be stopped):
   - global nib (angle, roundness, size) and per-stroke pressure gain;
   - designer-style nodes: anchors only at stroke ends and at horizontal/vertical extremes, handles there kept level/plumb;
   - fewest nodes: neighbouring segments are merged (and re-settled) while the drawing stays the same, usually 3–5 anchors per stroke as in the designer's paths;
   - per-stroke coordinate descent on node positions, handle angles/lengths and the pressure profile, scored against the original
     with a smoothness penalty (bending energy of the spine, ripples in the pressure) so lines stay calligraphic;
   - strokes that add almost nothing (a stray loop round a cursor, a speck) are removed;
   - per-stroke brushes: a stroke whose own width bins fit a clearly different nib (angle, roundness) gets its own brush,
     kept only if rendering with it matches the original better; near-identical brushes are merged;
   - node merges are accepted only while the stroke's ink changes by less than 2%;
   - steady hand: near-straight segments become exactly straight, handles at each node are made collinear,
     straight runs snap to level/plumb or to a shared slant.
   - per-band brushes: the logo is split into bands of writing separated by clear space (a word and a tagline); each band's nib is
     read on its own, including its size, the main brush comes from the band with the most ink, and a band keeps its own brush
     if its strokes are drawn better with it on the whole.
   - dots: each dot is one short push of the pen (a parallelogram); a dot may take its own pen angle when that draws it clearly
     better (diamond dots), and two touching dots are cut at their waist and drawn separately;
   - pruning scales with the stroke, so the small letters of a tagline are kept.
   Saved projects from an older engine are re-analysed on open.

Pen lifts and order (from the videos): a line is cut where it turns sharply (the angle between its two arms, read just outside the
bend, is over 75°, the arms are nearly straight, and the angle does not grow further out, so round curves, spirals and short flicks stay
whole); in Arabic lines a run along the line that turns into a tall upright is cut there, and uprights are written from the top.
Strokes are ordered line by line from the top: Arabic right to left with the pieces of one line kept together along the pen's path,
then detached marks (dots, damma, hamza); Latin lines (many separate letters of even height) left to right. Short strokes are left
alone by the steady-hand step.

Letters: inside each word part (one piece of ink) of an Arabic line, a column holding only the thin joining stroke on the baseline
(one run, on the baseline, no thicker than the joins, with enough ink on both sides) is a border between two letters, as in Arabic
OCR. Each stroke belongs to the letter where the pen starts it; main strokes are ordered word part by word part from the right,
letter by letter, and from the top inside a letter. The borders can be shown on the canvas.

Reading the pen: auto tries both the strict flat-pen reading (one median width per direction, as in the videos) and the first
engine's reading (every sample weighted, robust; a rounder nib with more pressure, better for designed lettering) and keeps the one
whose drawing matches the logo better; it can also be chosen by hand.

Final correction (as the designer does in FontLab after Expand Appearance): within a chosen reach of the drawing's edge the original
edge decides, further away the brush drawing stays. The result is traced into closed outlines with sharp corners at the pen's cut ends,
nodes at horizontal/vertical extremes with level/plumb handles, and curves fitted to a chosen tolerance; optional: fill the parts the
brush never reached. Typical match 98–99%. Exported as one SVG path (even-odd).

Screenshots: app bars (solid blocks touching the edge across the picture), frame and ruler lines are dropped, and only the biggest
shape and the shapes near it are kept, so a screenshot of Illustrator or a phone can be uploaded as it is.
5. Export: filled SVG outline, spine paths only grouped per brush (paste into Illustrator and apply each brush), or JSON project.

View: guides (baseline and top line when the logo has them, slant lines at the logo's slant), strokes outlined in their brush colour, node count in the header.

Rendering: each stroke is drawn as outline polygons (left edge forward, right edge back) between nib ellipses, split where the inner edge would fold on a tight curve, so wide strokes show no seams.

Built-in demo «أوسان» is drawn with a known brush (35°, 12%) so extraction can be verified.

Honest number: Illustrator's calligraphic brush has no pressure (without a tablet), so the header also shows «في Illustrator», the match
of the same paths drawn with a fixed nib, which is what pasting the spines and applying the brush gives. Typical gap: Turkiana 93.0%
with pressure, 77.3% with a fixed nib. Turning pressure off («كما في الفيديو») refits the paths for a fixed nib, as the designer draws
in the videos (Turkiana 81.2%, then 97.1% after the final correction). The spine export carries a warning with that number and, when
pressure is on, a faint outline guide group under the paths for the Width Tool.

Diagnostics card: the three numbers (with pressure, fixed nib, after correction) with what the gap between them means, the margin
between the two pen readings as a confidence, the three weakest regions (nib-sized cells ranked by mismatched pixels, numbered on the
canvas), and a notice while refining that the numbers are not final yet.

Tests: `node tests/run.js [images-dir]` draws the demo and each logo listed in tests/baseline.json that is found in the folder
(default tests/images, not committed: the logos belong to their owners), and fails if a number drops more than 0.5 points;
`--update` rewrites the baseline.

Fixed nib by default (as in the videos): the analysis is refined with pressure first (it settles where each stroke is thin), each
stroke's median pressure then becomes its own brush size (a fatha or a hairline gets a smaller brush), and the paths are refined again
for the fixed nib: ends are lengthened or shortened along the stroke. What the fixed nib cannot reach is left to the final correction,
as the designer does, rather than patched with short strokes (tried: they raised the match but broke the flow of the line). Measured on
the test logos, the number that Illustrator gives rose, e.g. Turkiana 77.3% → 86.8%, Thamania 75.5% → 86.9%. Pressure is still an option.

Truth benchmark: `node tests/truth.js [images-dir] [--n=4] [--update]` redraws real writing movements (the demo's strokes and the
spines read from each local logo) with a random brush of known angle, roundness and size, with and without pressure, and compares the
brush the tool reads with the true one. It showed angle within about 1°, size within a few percent, and roundness read too round
(median 23%) because refining let the match round the nib up; refining now keeps roundness within 5% and angle within 1.5° of the
first reading (roundness error about halved, at a cost of at most 0.4 points of match).

Reading the pen, revised: the brush is now read with the flat pen of the videos by default. Choosing between the two readings by how well
the drawing matches let the rounder reading win while pressure hid its error; on the truth benchmark (44 runs) the flat pen alone gives
roundness 11.7% median error (was 18.1%), angle 1.0° (was 1.3°). The aim of the tool is the right brush for any logo, not the closest
copy of one logo. The remaining large errors are very thin nibs (hairlines of 3–5 px), at the limit of the picture's resolution.

How many brushes: a designer draws a logo with one to three brushes per line, not one per stroke. After the first refining, the strokes
of each line (band) are grouped by brush (angle, roundness, size; long strokes weigh more): the main line keeps the main brush as read,
every distinct stroke brush is tried as the seed of a second and then a third brush, and a further brush stays only if the strokes it
changes get clearly better (the same test as pruning: a gain of a quarter of their own ink, or 0.4% of the whole). The paths are then
refined on those brushes. Truth benchmark, now with two-brush logos and per-stroke errors (44 runs): right number of brushes 25 (was 19),
mean brushes found 2.1 (was 2.6, true 1.5), per-stroke roundness error 12.8% (was 16.3%), angle 1.1° (0.9°), size 4.2% (3.4%).
Shape match costs 1–1.5 points on some logos.
