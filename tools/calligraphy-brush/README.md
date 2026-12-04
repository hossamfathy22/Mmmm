# فرشاة الشعار الخطية — Calligraphic brush from a logo

Single-file tool (`index.html`, no build, runs in the browser).

1. Upload a logo written with a calligraphy pen (dark on light, light on dark, or transparent PNG).
2. The tool skeletonises it, measures stroke width along the normal at every point, and fits the
   nib model `w(θ) = 2·√(a²·sin²(θ−φ) + b²·cos²(θ−φ))` → Angle φ, Roundness b/a, Size 2a
   (the three fields of Illustrator's *Calligraphic Brush Options*).
3. Each stroke becomes one spine path with few Bézier nodes plus a pressure profile (tapers),
   then the brush is refined against the original (IoU) and the logo is re-drawn stroke by stroke.
4. Export: filled SVG outline, spine paths only (paste into Illustrator and apply the brush), or JSON project.

Built-in demo «أوسان» is drawn with a known brush (35°, 12%) so extraction can be verified.
