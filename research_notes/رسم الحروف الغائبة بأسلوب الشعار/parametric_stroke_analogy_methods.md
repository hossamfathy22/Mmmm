# Parametric, skeleton/stroke, rule-based and analogy-based glyph generation (non-DL / light learning) — for drawing missing letters of an Arabic logo in its own style

Scope note: research done 2026-12-03. Legend used throughout:
- **[V]** = verified this session from the cited page (search result or fetched page).
- **[U]** = unverified this session (cited to the canonical/primary URL from prior knowledge; the report writer should treat as "likely, check before relying").
- **EXACT** = the quantity is measured from the logo itself; **INFERRED** = it comes from a reference font, a learned prior, or a guess.
- Network limits: GitHub REST API for most third-party repos was blocked in this session; hongbofu.people.ust.hk (FlexyFont PDF) was not reachable. License facts below come from fetching github.com pages directly where marked [V].

---

## 1. Parametric font systems — what parameters capture a style, and how to fit them to a few sample letters

### Takeaway
Parametric systems (METAFONT/MetaPost, Prototypo, Metapolator, Metaflop, AlQalam, DigitalKhatt) all model a glyph as **skeleton (centre-line/key points) + pen/nib + a small set of global style parameters** — exactly Logo Studio's existing model — but none of them ships a "fit parameters from 3–8 sample letters" routine; fitting has to be written by Logo Studio itself as a least-squares/robust fit of pen, contrast, levels and lean to the logo's measured letters. For Arabic, there is real prior art (AlQalam, CurExt, DigitalKhatt) showing that METAFONT-style skeleton+pen meta-design is workable for Naskh-like letters, including kashida stretching.

### Cited Findings
- **Arabic METAFONT meta-design exists:** the AlQalam project (Sherif & Fahmy) meta-designs Arabic letters in METAFONT "in the way Computer Modern is designed"; parameterized Arabic glyphs allow more flexible joining and smoother letter extensions; focus is Naskh. [V] — [TUGboat 29:1 Sherif](https://TUG.org/TUGboat/tb29-1/tb91sherif.pdf); [TUGboat 29:3 Sherif](https://TUG.org/TUGboat/tb29-3/tb93sherif.pdf)
- **CurExt (Lazrek, Cadi Ayyad Univ.)** generates curvilinear extensible Arabic symbols/letters via METAFONT, by calling METAFONT repeatedly for each stretch; the group later argued METAFONT lacks run-time dynamism and moved to PostScript Type 3 "dynamic fonts" where the drawing procedure runs at render time. [V] — [TUGboat 24:3 Lazrek](https://TUG.org/TUGboat/tb24-3/lazrek.pdf); [TUGboat 25:0 Lazrek font](https://TUG.org/TUGboat/tb25-0/lazrek-font.pdf); [Towards a Dynamic Font Respecting the Arabic Calligraphy (IGI)](https://www.igi-global.com/chapter/towards-dynamic-font-respecting-arabic/46276)
- **DigitalKhatt** uses a METAFONT/MetaPost-based dynamic font to produce an OpenType **variable** font that stretches/shrinks Arabic glyphs via parameters for justification. [V, via search summary] — [TUGboat 42:3 Anane, variable font](https://TUG.org/TUGboat/tb42-3/tb132anane-variable.pdf). (The repo URL github.com/DigitalKhatt/mpgui returned 404 this session; repo location/license **[U]**.)
- **Metapolator**: parametric font tool (built on METAFONT ideas, skeleton + pen), **GPL-3.0**, "not an official Google project". [V] — [github.com/metapolator/metapolator](https://github.com/metapolator/metapolator)
- **Prototypo**: parametric web font tool; GitHub metadata lists **MPL-2.0**, but its LICENSE says some asset files (.css/.scss/.svg/.png) are property of Prototypo SAS; last push May 2021, listed Inactive on Open Hub. Parametric typeface sources such as `john-fell.ptf` exist. [V] — [awesome.ecosyste.ms entry for byte-foundry/prototypo](https://awesome.ecosyste.ms/projects/github.com%2Fbyte-foundry%2Fprototypo); [openhub.net/p/prototypo](https://openhub.net/p/prototypo); [byte-foundry/john-fell.ptf](https://www.github.com/byte-foundry/john-fell.ptf)
- **Metaflop**: web front-end to METAFONT parametric fonts (repo metaflop/metaflop-www). [V existence only; license U] — [github.com/metaflop/metaflop-www](https://fr.github.com/metaflop/metaflop-www)
- **METAFONT/MetaPost pen model** (Knuth): a glyph is drawn by moving a pen (circular, elliptical, or polygonal/"razor" nib, possibly rotated) along paths defined by key points with direction/tension; style = global parameters (stem widths, pen angle, x-height, slant, "superness", etc.). [U] — Knuth, *The METAFONTbook* (Addison-Wesley 1986), [CTAN metafont](https://ctan.org/pkg/metafont); [MetaPost (LGPL) on CTAN](https://ctan.org/pkg/metapost)
- **Spiro** (Raph Levien): clothoid-based splines with **only on-curve points**, point types G2, G4, corner, left/right constraint, anchor/handle; converts to Béziers. libspiro repo is **GPL-3.0** (original components GPL2+); only C and Java interfaces documented (no Python binding listed). [V] — [github.com/fontforge/libspiro](https://github.com/fontforge/libspiro)
- **Variable fonts / designspace in fontTools**: `varLib.models` has an `extrapolate` option ("If the extrapolate argument is set to True, then values are extrapolated outside the axis range"); fontTools 4.38.0 made extrapolation work for 2-master models with one master at default. The `instancer` restricts/pins axes and can drop regions outside the new range. [V] — [fontTools instancer source](https://fonttools.readthedocs.io/en/stable/_modules/fontTools/varLib/instancer.html); [fontTools varLib models (mirror)](https://dawn2.umd.edu/cwrf-bias-correction-env/lib/python3.1/site-packages/fontTools/varLib/models.py); [fonttools 4.38.0 tag](https://fuchsia.googlesource.com/third_party/fonttools/+/refs/tags/4.38.0)
- A TypeDrawers user claims GPOS cannot be extrapolated regardless of tooling, and that FontLab 7 / FontCreator can extrapolate beyond outer masters in GUI (forum opinion, not documentation). [V as a forum claim] — [typedrawers.com comment](https://typedrawers.com/discussion/comment/58121)
- fontTools license MIT; fontmake / ufo2ft (Google Fonts) build UFO/designspace to binary. [U] — [github.com/fonttools/fonttools](https://github.com/fonttools/fonttools); [github.com/googlefonts/fontmake](https://github.com/googlefonts/fontmake)

### Inferences
- **Parameters that capture a logo's style (map to Logo Studio's measurements):** (a) pen model — nib width/height and angle, or the measured "thickness-by-direction table" (EXACT, from logo); (b) swelling/contrast profile along a stroke (EXACT for stroke types present, INFERRED for absent types); (c) levels — baseline, tooth height, ascender, descender, loop height (EXACT if a letter in the logo touches that level, else INFERRED from reference proportions scaled by measured levels); (d) lean/slant (EXACT); (e) terminal shapes (EXACT only for terminal types present); (f) kashida/join height and join thickness (EXACT if any join is present); (g) dot size/gap (EXACT if any dotted letter is present).
- **Fitting to 3–8 letters** = inverse parametric design: take the reference font's skeleton for the letters the logo *has*, render with candidate parameters, and minimise outline/skeleton distance to the logo letters (e.g., scipy least_squares over pen angle, nib size, contrast exponent, levels, slant). The residual per letter tells which parameters are well-constrained (EXACT) vs. unconstrained (INFERRED, fall back to reference). This is a natural extension of Logo Studio's "gate" step.
- **Designspace extrapolation route:** if two masters of the reference Arabic font exist (e.g., Light/Bold), the logo's fitted location along (weight, width, contrast) can be computed from the present letters and then applied to all glyphs, including extrapolation beyond masters with `extrapolate=True`. This only captures style *within* the reference family's axis space — INFERRED for anything stylistically outside it (e.g., unusual terminals).
- Spiro/clothoid centre-lines are a good intermediate representation for Arabic skeletons (on-curve only, curvature-continuous), but libspiro is GPL-3.0; an MIT/Apache-licensed reimplementation would be needed for a non-GPL tool **[U whether one exists in Python]**.
- METAFONT/MetaPost as a runtime is not needed: Logo Studio already does "pen along skeleton"; the value of the METAFONT literature is the *vocabulary* of parameters and the Arabic meta-design precedents (AlQalam, DigitalKhatt) for letter skeleton definitions with kashida.

### Gaps
- Could not verify a maintained Python METAFONT/MetaPost binding ("pymetafont") — none found; treat as non-existent.
- DigitalKhatt repo URL and license not verified (404 on guessed URL).
- No published method found that fits METAFONT parameters to a handful of sample glyphs automatically (only Suveeranont/Igarashi-style blend-weight fitting; see §3).
- Prototypo's effective license for reuse is ambiguous (MPL-2.0 code vs. proprietary assets).

---

## 2. Skeleton + stroke rendering for font generation (Chinese stroke-based research, brush models)

### Takeaway
The strongest non-DL precedent is Zhouhui Lian's line (FontSL 2016 → EasyFont TOG 2018): extract strokes from a few handwritten samples by **non-rigid point-set registration (Coherent Point Drift)** against a reference skeleton, learn per-stroke shape and layout, then render all other characters — i.e., "correspond reference strokes to the sample's strokes, then carry the deformation to unseen characters". Deep systems (SCFont, StrokeGAN, FontRNN) follow the same "trajectory first, render second" split but need hundreds of samples and GPUs; for 3–8 Arabic letters, the stroke-correspondence + per-stroke-type transfer idea is usable, the networks are not.

### Cited Findings
- **Lian, Zhao, Xiao, "Automatic generation of large-scale handwriting fonts via style learning", SIGGRAPH Asia 2016 Technical Briefs**: stroke extraction uses reference data from a trained font skeleton manifold, then matches target and reference characters with **non-rigid point set registration**, citing **Coherent Point Drift** (Myronenko & Song, IEEE TPAMI 2010). [V] — [history.siggraph.org entry](https://history.siggraph.org/?p=114481)
- **EasyFont (Lian, Zhao, Chen, Xiao, ACM TOG 2018)**: synthesises a full personal handwriting font by learning style from a small, carefully selected subset (reported ~1% of the character set). [V] — [EasyFont project page (PKU)](https://www.icst.pku.edu.cn/zlian/EasyFont/); [bohrium summary](https://bohrium.dp.tech/paper/arxiv/64e993253fda6d7f06ce5719)
- AAAI-19 SCFont paper notes the earlier FontSL learned stroke shape and layout separately without human intervention, but its composition rules assumed a reference font style that fit handwriting poorly. [V] — [SCFont AAAI PDF](https://ojs.aaai.org/index.php/AAAI/article/view/4294/4172)
- **SCFont (Jiang, Lian, Tang, Xiao, AAAI 2019, vol. 33, pp. 4015–4022)**: splits generation into writing-trajectory synthesis and style rendering; a Skeleton Transformation Network predicts a dense skeleton flow from the mean trajectory to the target. No official code repo found. [V] — [AAAI article page](https://ojs.aaai.org/index.php/AAAI/article/view/4294)
- **FontRNN (Tang, Wang, Lian et al., Pacific Graphics 2019)**: represents characters as point sequences (writing trajectories), RNN with monotonic attention; learns from a few hundred samples (training set of 775) and synthesises thousands; **Apache-2.0**, TensorFlow-GPU 1.11 / Python 3.6; bundled font data research-only. [V] — [github.com/ShusenTang/FontRNN](https://github.com/ShusenTang/FontRNN); [Eurographics DL](https://diglib.eg.org/items/29d9fc44-5b7d-4aab-be06-13eb835ed099/full)
- **StrokeGAN (Zeng et al., AAAI 2021)**: adds a one-bit-per-stroke-type encoding to CycleGAN to reduce mode collapse; **StrokeGAN+ (2022)** adds few-shot semi-supervision with a few paired samples. No code link found. [V] — [arXiv 2012.08687](https://arxiv.org/abs/2012.08687v2); [arXiv 2211.06198](https://arxiv.org/abs/2211.06198v1)
- Stroke instance segmentation datasets/benchmarks for Chinese stroke extraction exist (2022). [V existence] — [arXiv 2210.13826](https://arxiv.org/pdf/2210.13826)
- **Brush models (physics/geometry, no learning):**
  - Wong & Ip, "Virtual Brush: A Model-based Synthesis of Chinese Calligraphy" (Computers & Graphics 2000): parameterised model of brush 3D geometry, hair properties, and ink deposition variation along a stroke. [V] — [Magdeburg NPR bibliography entry](https://isgwww.cs.uni-magdeburg.de/~stefans/npr/entry-Wong-2000-VBM.html)
  - Chu & Tai, "An Efficient Brush Model for Physically-Based 3D Painting" (PG 2002): brush = skeleton + surface deformed by constrained energy minimisation; real-time. [V] — [HKUST PG02 PDF](https://cse.hkust.edu.hk/VCB/PG02.pdf); [Virtual Chinese Brush project](https://cse.hkust.edu.hk/VCB/)
  - Baxter et al.: spring-mass particle skeleton + subdivision-surface brush; haptic version 2004. [V] — [Baxter–Lin PG04](https://gamma.cs.unc.edu/BRUSH/Baxter-Lin-PG04-Submission.pdf)
  - Solid-model virtual hairy brush (Science in China F, 2005): brush geometry, dynamics, ink diffusion, 6-DOF control. [V] — [HKU PDF](https://i.cs.hku.hk/~fcmlau/papers/brush-sic.pdf)
  - Bézier brush-stroke model for robotic calligraphy (Int. J. Comput. Intell. Syst., 2024). [V existence] — [Springer s44196-024-00499-4](https://link.springer.com/article/10.1007/s44196-024-00499-4)
- **Balashova et al., "Learning A Stroke-Based Representation for Fonts" (CGF 2019)** — stroke-based template fitting to fonts. [U; found only as a link in a search result list] — [TAU PDF](https://www.cs.tau.ac.il/%7Eamberman/fontRep.pdf)

### Inferences
- **Plug-in to Logo Studio (exact vs inferred):**
  1. *Stroke correspondence:* register the reference font's centre-line of each logo letter to the logo's extracted centre-line (CPD affine then deformable, or graph matching on Logo Studio's stem/loop/tooth/tail/arch/join pieces). Output per-piece deformation = EXACT for pieces present.
  2. *Per-piece-type style statistics:* for each piece type (e.g., "tooth", "bowl/loop", "tail"), learn deformation stats (scale, curvature change, length ratio, end-angle) from all instances in the logo — EASY-Font's "stroke shape + layout" split. Apply to the same piece types in the missing letter's reference skeleton. EXACT if that piece type occurs in the logo; INFERRED (identity/average) if not.
  3. *Rendering:* Logo Studio already renders with the logo's pen table and swelling — this replaces both the DL "style rendering network" (SCFont) and the brush models. A brush model (Wong & Ip-style: pressure → width, tip shape at entry/exit) is useful only if the logo is brush-calligraphic and its entry/exit terminals need simulating; parameters fittable from the logo's terminals (EXACT for terminal kinds present).
- Arabic advantage over Chinese: far fewer stroke/piece types (teeth, bowls, tails, loops, alef stems, kashida), so 3–8 letters often cover most types — making per-type transfer more EXACT than in the Chinese case.
- DL methods (SCFont, StrokeGAN, FontRNN) are not practical: they need hundreds of samples and GPU training; only their *decomposition idea* transfers.

### Gaps
- No SCFont/StrokeGAN official code or license found.
- "Easy-to-hard" stroke-order/curriculum work mentioned in the brief could not be located in the time available.
- No Arabic-specific stroke-extraction-by-registration paper found in this session.

---

## 3. Component-based and rule-based construction; example-based font completion from few glyphs

### Takeaway
Two non-DL academic methods target exactly "complete a font from a few example glyphs": **Suveeranont & Igarashi (2010)** — skeleton + outline ("skin") blending of template fonts with weights fitted to one example — and **FlexyFont (Phan, Fu, Chan, PG 2015)** — decompose example glyphs into semantic parts and reassemble them for missing glyphs using learned transfer rules (which part of which given glyph to copy into which missing glyph). Type-design tools (Glyphs smart components, FontForge references) supply the mechanism for parameterised reusable parts but not the automatic style transfer.

### Cited Findings
- **Suveeranont & Igarashi, "Example-Based Automatic Font Generation" (Smart Graphics 2010)**: from a user's example outline, extract a skeleton as topological structure; generate the font as a weighted blend of outlines and skeletons of template fonts. [V] — [Springer chapter](https://link.springer.com/chapter/10.1007/978-3-642-13544-6_12)
- Companion **"Feature-Preserving Morphable Model for Automatic Font Generation" (SIGGRAPH Asia 2010 sketch)**: input = database of sample fonts + one character outline; model fits skeleton and skin separately. [V via search summary] — [Igarashi lab PDF](https://www-ui.is.s.u-tokyo.ac.jp/~takeo/papers/rapee_sasia2010_font.pdf)
- Criticism by later work: treating a glyph as a blend of same-character glyphs cannot capture styles far from the database. [V via search summary] — [arXiv 1701.05703 (Automatic Generation of Typographic Font from a Small Font Subset)](https://ar5iv.labs.arxiv.org/html/1701.05703)
- **FlexyFont (Phan, Fu, Chan, CGF 34(7) 245–256, 2015)**: decompose given glyphs into semantic parts, reassemble under learned transferring rules to reconstruct missing glyphs; style = vector of pairwise part similarities; a distribution (BGPLVM) learned over a font database predicts a novel typeface's rules from few examples; learned rules beat retrieval-based rules. [V] — [Eurographics DL](https://diglib.eg.org/items/21ed60b7-23de-499c-8e1e-ac6e112d6242/full); [dblp](https://dblp.org/rec/journals/cgf/PhanFC15)
- **Campbell & Kautz, "Learning a Manifold of Fonts" (ACM TOG 33(4), SIGGRAPH 2014)**: dense outline correspondences across fonts via an energy encouraging consistent curvature/normal variation plus elastic regularisation, coarse-to-fine; then a probabilistic low-dimensional manifold (GPLVM) learned from 46 fonts generates new fonts. [V] — [Kautz PDF](https://jankautz.com/publications/LearningFonts_SIG14.pdf); [UCL Discovery (open access)](https://discovery.ucl.ac.uk/id/eprint/1470588/)
- **Glyphs Smart Components**: variation axes local to a component glyph (like multiple masters but per component); properties have min/max; 0–1 acts as toggle; layers need not cover all extremes; in Glyphs 4 smart properties became axes in the Axes sidebar with intermediate layers. API: `GSGlyph.axes`, `GSComponent.pieceSettings`, `valueForAxis:`. [V] — [Glyphs handbook: Smart Components](https://handbook.glyphsapp.com/components/smart/); [Glyphs tutorial](https://glyphsapp.com/learn/smart-components); [GSComponent.pieceSettings docs](https://docu.glyphsapp.com/Core/GlyphsCore/GSComponent/pieceSettings/document.md); [Glyphs forum, Glyphs 4 change](https://forum.glyphsapp.com/t/smart-glyph-settings-in-glyphs-4/36795)
- FontForge references (glyph built from referenced glyphs with affine transforms) — standard feature. [U] — [FontForge docs](https://fontforge.org/docs/)
- Hu & Hersch, "Parameterizable fonts based on shape components" (IEEE CG&A 2001); Shamir & Rappoport, feature-based font design with constraints (1998) — parametric component fonts. [U, from prior knowledge; not fetched]

### Inferences
- **Arabic is unusually component-friendly:** many letters share a body (rasm) and differ by dots (ب ت ث ن-medial ي-medial; ج ح خ; د ذ; ر ز; س ش; ص ض; ط ظ; ع غ; ف ق-initial/medial). A rule table "missing letter = existing logo body + dot pattern" gives an **EXACT** result whenever the logo contains a letter of the same rasm group in the same form (the dot shape/gap are also measured from the logo). This is the highest-value, lowest-risk rule and should run before any inference.
- **FlexyFont-style part transfer for Arabic:** parts = Logo Studio's pieces (stem/loop/tooth/tail/arch/join). Rules: e.g., ن-final tail ← ي/ى/ل-final tail; ق-final bowl ← ن-final bowl scaled; ع head ← ء/غ; ف/ق head loop ← و/م loop; ك/ل stem ← ا stem; teeth of س/ش ← teeth of ب/ت/ن in the logo. Part copied = EXACT shape, its *placement/scale in the new letter* = INFERRED from the reference font skeleton. With 3–8 letters, a hand-written rule table is more reliable than a learned BGPLVM (no Arabic logo database exists).
- **Suveeranont/Igarashi blend fitting** maps to "choose/blend several reference Arabic fonts' skeletons with weights fitted to the logo letters present, then apply the same weights to the missing letter" — INFERRED, but bounded to plausible Arabic shapes. Logo Studio already ranks reference fonts by structure; extending to a convex blend of top-k fonts' skeletons (requires point correspondence, e.g., by arc-length resampling per piece) is a small step.
- Smart components inform a data structure: each piece type with local axes (length, curvature, thickness) whose values are set EXACT from the logo where measured.

### Gaps
- FlexyFont full PDF could not be fetched (host blocked); details of part segmentation (skeleton-based or outline-based) not confirmed.
- No shape-grammar for Arabic letterforms found in this session.
- No IDS-like formal component description for Arabic letters located (Unicode IDS is Han-only).

---

## 4. Example/analogy-based synthesis and non-rigid registration (image analogies, patch synthesis, text-effects transfer, TPS/CPD)

### Takeaway
Analogy methods (A:A'::B:B') fit the problem framing directly: A = reference-font letter present in the logo, A' = logo's version, B = reference-font missing letter, B' = output. The vector/skeleton version — estimate a non-rigid warp (CPD or thin-plate spline) from reference→logo on shared letters/pieces and apply it to the missing letter — is CPU-cheap with pycpd (MIT, NumPy). Raster patch methods (Image Analogies, PatchMatch, Shuai Yang's text-effects transfer) are better for texture/ornament than for clean vector logos.

### Cited Findings
- **pycpd**: pure-NumPy Coherent Point Drift with (1) scale+rigid, (2) affine, (3) Gaussian-regularised non-rigid (deformable) registration; **MIT** license. [V] — [github.com/siavashk/pycpd](https://github.com/siavashk/pycpd)
- CPD original: Myronenko & Song, "Point Set Registration: Coherent Point Drift", IEEE TPAMI 2010 (cited by Lian 2016). [V citation] — [history.siggraph.org](https://history.siggraph.org/?p=114481)
- **Shuai Yang et al., "Awesome Typography: Statistics-Based Text Effects Transfer" (CVPR 2017)**: MATLAB implementation (`text_stylization.m`), built on Jia-Bin Huang's PatchMatch and FLANN; **MIT** license. [V] — [github.com/williamyang1991/Text-Effects-Transfer](https://github.com/williamyang1991/Text-Effects-Transfer)
- Hertzmann et al., "Image Analogies" (SIGGRAPH 2001): learn filter from A→A' and apply to B. [U] — [NYU MRL project page](https://mrl.cs.nyu.edu/projects/image-analogies/)
- Barnes et al., PatchMatch (SIGGRAPH 2009). [U] — [Princeton project page](https://gfx.cs.princeton.edu/pubs/Barnes_2009_PAR/)
- Thin-plate spline warps: available as `scipy.interpolate.RBFInterpolator(kernel='thin_plate_spline')` (BSD-3) and `skimage.transform.ThinPlateSplineTransform` (scikit-image ≥0.24 **[U version]**, BSD-3). [U] — [SciPy RBFInterpolator docs](https://docs.scipy.org/doc/scipy/reference/generated/scipy.interpolate.RBFInterpolator.html); [scikit-image transform docs](https://scikit-image.org/docs/stable/api/skimage.transform.html)

### Inferences
- **Vector analogy recipe for Logo Studio (CPU, seconds):**
  1. For every logo letter that also exists in the reference font, resample both centre-lines by arc length per piece (Logo Studio already has pieces → gives correspondences for free; CPD only needed as a fallback when piece matching fails).
  2. Normalise per letter (baseline, levels from logo = EXACT).
  3. Fit a *per-piece-type* warp (affine + small TPS, heavy regularisation) from reference→logo using all instances of that piece type.
  4. Apply the warp of each piece type to the missing letter's reference pieces; join with logo's measured join rules; render with logo pen.
  - Warps are EXACT on the training pieces; on the missing letter they are an INFERRED extrapolation. **A single global TPS across letters is risky**: TPS extrapolates poorly far from control points; prefer per-piece-type affine + residual curvature stats.
- **Validation (leave-one-out):** hide each present logo letter in turn, regenerate it from the others, measure distance — gives an honest error estimate and an EXACT/INFERRED confidence score per missing letter. This is the standard way analogy methods should be gated with only 3–8 samples.
- Raster Image Analogies / Shuai Yang's method are relevant only for logos with texture/gradient/ornament effects (apply after vector letter is built, using the logo's own letters as the A' exemplar); MATLAB code needs porting.

### Gaps
- Did not verify scikit-image's TPS class version/availability.
- No published work applying CPD/TPS analogy specifically to Arabic letter completion was found.

---

## 5. Handwriting synthesis adapted to calligraphy; Python libraries, licenses, CPU feasibility

### Takeaway
Graves-style RNN handwriting synthesis has a pretrained, style-primed TensorFlow implementation, but it is Latin-online-handwriting-only and needs pen-trajectory data; it does not transfer to Arabic logo calligraphy from 3–8 letters without new training data. The practical library stack is all permissive and CPU-friendly: fontTools (MIT), pycpd (MIT), scikit-image skeletonize (BSD-3), SciPy (BSD-3), skia-pathops (BSD-3), with GPL-only exceptions to avoid (libspiro GPL-3.0, Metapolator GPL-3.0).

### Cited Findings
- **sjvasquez/handwriting-synthesis**: TensorFlow implementation of Graves (2013) "Generating Sequences with Recurrent Neural Networks" handwriting experiments; pretrained model included; `Hand.write()` takes numeric `styles` priming; license not shown on page. [V] — [github.com/sjvasquez/handwriting-synthesis](https://github.com/sjvasquez/handwriting-synthesis)
- Graves 2013 paper. [U] — [arXiv 1308.0850](https://arxiv.org/abs/1308.0850)
- FontRNN (Apache-2.0, TF 1.11 GPU) — see §2. [V] — [github.com/ShusenTang/FontRNN](https://github.com/ShusenTang/FontRNN)
- pycpd MIT, NumPy only. [V] — [github.com/siavashk/pycpd](https://github.com/siavashk/pycpd)
- libspiro GPL-3.0, C/Java only. [V] — [github.com/fontforge/libspiro](https://github.com/fontforge/libspiro)
- Metapolator GPL-3.0. [V] — [github.com/metapolator/metapolator](https://github.com/metapolator/metapolator)
- Text-Effects-Transfer MIT, MATLAB. [V] — [github.com/williamyang1991/Text-Effects-Transfer](https://github.com/williamyang1991/Text-Effects-Transfer)
- fontTools (MIT) [U license; extrapolation feature V above] — [github.com/fonttools/fonttools](https://github.com/fonttools/fonttools)
- skia-pathops (BSD-3, Python bindings to Skia path ops: union/remove-overlap) [U] — [github.com/fonttools/skia-pathops](https://github.com/fonttools/skia-pathops)
- scikit-image `skeletonize`/`medial_axis` (BSD-3) [U] — [scikit-image morphology docs](https://scikit-image.org/docs/stable/api/skimage.morphology.html)

### Inferences
- Recommended CPU stack (no GPU, no training): scikit-image (skeleton) → Logo Studio piece graph → pycpd/SciPy (correspondence + warps) → own pen renderer → skia-pathops (union outlines) → fontTools (UFO/OTF export, optional designspace with `extrapolate`). All permissive.
- RNN/diffusion handwriting models: not recommended for this tool (data and GPU needs; Latin-only checkpoints). A "light learning" alternative is a per-piece-type Gaussian over (length, curvature, end-angle, thickness) fitted from the logo with priors from the reference font — Bayesian shrinkage toward the reference when the logo has few examples. This is the honest version of "inferred".
- **Priority order suggested for Logo Studio (most EXACT first):** (1) same-rasm copy + logo dots; (2) FlexyFont-style piece transfer from other logo letters (EXACT pieces, INFERRED placement); (3) reference skeleton warped by per-piece-type analogy from the logo (INFERRED, validated leave-one-out); (4) parametric fit of global pen/level/lean to reference skeleton (current method; INFERRED shape, EXACT pen); (5) multi-font skeleton blend (Suveeranont/Igarashi) when the reference font fits poorly.

### Gaps
- sjvasquez/handwriting-synthesis license not confirmed.
- No CPU-friendly diffusion handwriting model for Arabic calligraphy found; no Arabic online calligraphy trajectory dataset verified this session.
- Licenses of fontTools/skia-pathops/scikit-image are from prior knowledge (GitHub API was blocked for those repos this session).
