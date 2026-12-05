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
   - optional: a separate nib angle per stroke.
5. Export: filled SVG outline, spine paths only (paste into Illustrator and apply the brush), or JSON project.

Rendering: each stroke is drawn as outline polygons (left edge forward, right edge back) between nib ellipses, split where the inner edge would fold on a tight curve, so wide strokes show no seams.

Built-in demo «أوسان» is drawn with a known brush (35°, 12%) so extraction can be verified.
