# Vector (SVG/Bezier) glyph generation and optimization-based shape fitting, for drawing an Arabic logo's missing letters in its own style (as of Dec 2026)

Research conditions: arxiv.org and some note sites could not be fetched from this session (DNS blocked). Search snippets and GitHub pages were reachable. Items marked **[prior knowledge, not re-verified]** come from the researcher's background knowledge (cutoff mid-2026). They were not confirmed by a page fetched in this session, so the report writer should treat them as likely but unverified. Everything else cites a page or search result seen in this session.

## Q1. Vector font generative models: inputs, few-shot ability, repo, license, weights, data, GPU, Arabic support

### Takeaway
No published vector font model (2019 to Dec 2026) was found that is trained on or evaluated for Arabic. They all target Latin and/or Chinese, need a GPU in practice, and output closed outlines (filled contours), not centre-line plus pen. Usable code and weights with permissive licenses exist for DeepVecFont-v2 (MIT), DualVector (MIT), VecGlypher (Apache-2.0 code; CVPR 2026, 1 to 8 reference images) and OmniSVG (Apache-2.0 code, NC dataset). The newest font-specific work (VecGlypher, FlowVecFont, VecFontLLM) is LLM or latent-flow based and large (0.8B to 70B parameters). For Logo Studio these are at best an optional structure source, never the exact step.

### Cited Findings

**Font-specific vector models**

- **DeepVecFont-v2 (CVPR 2023)**:
  - Repo: https://github.com/yizhiwang96/deepvecfont-v2, **MIT license**. PyTorch 1.13.1 with CUDA 11.7, Python 3.9; commands use a single GPU (`CUDA_VISIBLE_DEVICES=0`). No VRAM figure is given — [GitHub](https://github.com/yizhiwang96/deepvecfont-v2)
  - Data is English and Chinese only. Chinese fonts are from Founder and "CANNOT be used for any commercial uses without permission from Founder" — [GitHub](https://github.com/yizhiwang96/deepvecfont-v2)
  - Few-shot input: 4 reference glyphs for English, 8 for Chinese (set by `ref_char_ids`). Pretrained English and Chinese checkpoints (epochs 500/550/600) are on OneDrive/Baidu — [GitHub](https://github.com/yizhiwang96/deepvecfont-v2)
  - Failure mode: it samples several candidates with noise and ranks them by IOU. The author says IOU "sometimes fails to pick the best result" and suggests manual review — [GitHub](https://github.com/yizhiwang96/deepvecfont-v2)
  - Paper: [arXiv 2303.14585](https://arxiv.org/pdf/2303.14585)
- **DeepVecFont v1 (SIGGRAPH Asia 2021)**: repo https://github.com/yizhiwang96/deepvecfont — [GitHub listing in search](https://github.com/yizhiwang96/deepvecfont). **[prior knowledge, not re-verified]** It is dual-modality (image plus sequence) and uses a DiffVG-based refinement step after generation to align outlines with the synthesized raster. Its license was not checked.
- **DualVector (CVPR 2023)**:
  - Repo: https://github.com/thuliu-yt16/dualvector, **MIT license** (per README). Pretrained models for reconstruction and generation were released Oct 2023. Needs Python 3.8, PyTorch 1.9.0, and diffvg with a required file swap — [search summary of GitHub README](https://github.com/thuliu-yt16/dualvector)
  - It is trained from glyph images without vector supervision, and outputs can be converted to TrueType — [arXiv 2305.10462](https://arxiv.org/pdf/2305.10462); [CVF paper](https://openaccess.thecvf.com/content/CVPR2023/papers/Liu_DualVector_Unsupervised_Vector_Font_Synthesis_With_Dual-Part_Representation_CVPR_2023_paper.pdf)
  - **[prior knowledge]** It represents a glyph as the union of positive closed parts minus negative parts, on Latin data.
- **VecFontSDF (CVPR 2023)**: reconstructs and synthesizes vector fonts through SDFs whose primitives convert to quadratic Bezier curves; few-shot style transfer was tested — [arXiv 2303.12675](https://arxiv.org/html/2303.12675v2). No code or license was found in this session.
- **VecFusion (CVPR 2024)**: a cascaded raster-then-vector diffusion model. The search found no code repository or software license — [arXiv 2312.10540](https://arxiv.org/html/2312.10540v2)
- **HFH-Font (SIGGRAPH Asia 2024)**: few-shot Chinese; generates high-resolution glyph *images* which are then vectorized (raster-first, not native vector). No code or license was found — [arXiv 2410.06488](https://arxiv.org/html/2410.06488v1)
- **VecGlypher (CVPR 2026, arXiv 2602.21461)**:
  - A multimodal LLM writes SVG path tokens directly, "without raster-to-vector post-processing". Inputs are either text style tags or **1 to 8 reference glyph images** plus a target character — [project page](https://xk-huang.github.io/VecGlypher/); [search summary](https://arxiv.org/pdf/2602.21461); [CVF paper](https://openaccess.thecvf.com/content/CVPR2026/papers/Huang_VecGlypher_Unified_Vector_Glyph_Generation_with_Language_Models_CVPR_2026_paper.pdf)
  - Repo: https://github.com/xk-huang/VecGlypher, **Apache-2.0**. Weights are linked from huggingface.co/VecGlypher. The landing page states no sizes, hardware or script coverage — [GitHub](https://github.com/xk-huang/VecGlypher)
  - Secondary sources say it fine-tunes Gemma 3, was trained on 39K+2.5K fonts, and that 27B and 70B variants beat 4B — [emergentmind summary](https://www.emergentmind.com/papers/2602.21461); [papernotes summary](https://en.papernotes.org/CVPR2026/image_generation/vecglypher_unified_vector_glyph_generation_with_language_models/). These are secondary and not checked against the paper.
  - One secondary source calls it a two-stage pipeline, which conflicts with the single-model framing — [search summary](https://lacuna.tiptreesystems.com/work/vecglypher-unified-vector-glyph-generation-with-language-models/wrk_d9115407073d44e4160f346252621528)
- **FlowVecFont (arXiv 2611.32327, Fujioka & Tanaka, late 2026)** — [arXiv](https://arxiv.org/html/2611.32327); [summary](https://syncai.news/article/flowvecfont-scalable-vector-font-generation-via-latent-flow-matching-881683):
  - A Transformer VAE encodes glyphs to fixed-length latent tokens, and flow matching runs in that latent space, conditioned on character and font style.
  - An 800M-parameter model is reported to beat DeepVecFont-v2 and DesigNet and to be competitive with 27B VecGlypher on Latin glyphs.
  - It was trained on about 5M glyphs from Google Fonts **including non-Latin characters**.
  - The authors also release "TorchFont", an ML library for vector fonts.
  - Code URL and license were not found.
- **VecFontLLM (arXiv 2607.17251, Yuan, Luo, Chen, Lian, 2026)**: few-shot **Chinese** vector font synthesis in three stages: build an anchor scaffold, refine it, then complete Bezier control points. One source says it is based on StarCoder-1B — [arXiv](https://arxiv.org/abs/2607.17251); [SSRN](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7472390). No code or license was found.
- **Other 2025–2026 font papers seen**, all raster or unclear:
  - DA-Font (ACM MM 2025): raster, 4 references — [arXiv 2509.16632](https://arxiv.org/pdf/2509.16632)
  - Few-Part-Shot Font Generation: works from *partial shapes*; raster vs vector is unclear — [arXiv 2509.10006](https://arxiv.org/abs/2509.10006)
  - DRG-Font — [arXiv 2604.13797](https://arxiv.org/pdf/2604.13797)
  - CoDeFont, one-shot — [arXiv 2610.21364](https://arxiv.org/pdf/2610.21364)
  - Global-aware autoregressive multimodal few-shot — [arXiv 2601.01593](https://arxiv.org/pdf/2601.01593)
  - DeepCalliFont, Chinese calligraphy — [arXiv 2312.10314](https://arxiv.org/pdf/2312.10314)
  - NIV: Neural Axis Variations for Variable Font Generation — [arXiv 2606.05261](https://arxiv.org/pdf/2606.05261). Only the title was seen.
- **Arabic**:
  - Targeted searches for Arabic few-shot glyph generation and for neural Arabic calligraphy Bezier/SVG generation found **no academic paper** in 2025–2026. Only a marketing page for "AI Arabic calligraphy generators" turned up, which is not a research source — [search result](https://thearabicnamegenerator.com/ai-arabic-calligraphy-generator-2025-tradition-tech/)
  - Few-shot font papers in 2025 did not report Arabic tests — [search results, e.g. SSRN stroke-prompt paper](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=5131758)

**General SVG generators** (icons and illustrations, not fonts)

- **OmniSVG (NeurIPS 2025)** — [GitHub org](https://github.com/OmniSVG); [HF](https://huggingface.co/OmniSVG/OmniSVG); [project](https://omnisvg.github.io); [arXiv 2504.06263](https://arxiv.org/html/2504.06263v3):
  - Built on Qwen2.5-VL with an SVG tokenizer.
  - Code is **Apache-2.0**; the MMSVG dataset is **CC BY-NC-SA 4.0**.
  - Weights: 3B (OmniSVG) and 4B/8B (OmniSVG1.1) on Hugging Face.
  - An ecosyste.ms index lists MIT, which looks stale.
- **StarVector (CVPR 2025)**: image or text to SVG code; 1B and 8B models on Hugging Face — [README](https://raw.githubusercontent.com/joanrod/star-vector/main/README.md); [arXiv 2312.11556](https://arxiv.org/html/2312.11556v4). No authoritative license was found; the only Apache-2.0 mention is in a third-party HF Space.
- **Others named in search results**: NeuralSVG (ICCV 2025), Text-to-Vector with Neural Path Representation (CVPR 2025), SVGen — [search summary](https://arxiv.org/pdf/2508.09168). Also Chat2SVG, which combines LLM and image diffusion — [ResearchGate](https://www.researchgate.net/publication/394643692_Chat2SVG_Vector_Graphics_Generation_with_Large_Language_Models_and_Image_Diffusion_Models). Also "A Scalable Vector Graphics Latent Space" (2026) — [arXiv 2608.21893](https://arxiv.org/pdf/2608.21893)
- **[prior knowledge, not re-verified]** Older general models:
  - **DeepSVG** (NeurIPS 2020): hierarchical Transformer VAE over SVG commands, latent interpolation between icons. Repo github.com/alexandre01/deepsvg, believed MIT.
  - **SVG-VAE** (Lopes et al., ICCV 2019, Google Magenta): *infers a style vector from glyph images and decodes other glyphs as SVG*, on Latin fonts.
  - **IconShop** (SIGGRAPH Asia 2023): autoregressive text-to-SVG icons.
  - **SVGformer** (CVPR 2023): no public code known.

### Inferences
- None of these models covers the Arabic layer Logo Studio needs: the four positional forms, joins at the baseline, kashida, and dots as separate marks. Codepoint-conditioned models trained from font `cmap` tables would most likely see only isolated Arabic forms, because positional forms come through OpenType GSUB substitution, not separate codepoints. This is an inference from how OpenType Arabic works, not a claim found in any paper.
- FlowVecFont (Google Fonts, non-Latin included) and VecGlypher (39K+ fonts) are the only candidates whose training data *might* include Arabic. Even then, a logo's 3 to 8 letters fall outside any font distribution, and both are large GPU models.
- All of these models emit **outlines**, so there is no stroke-width parameter to keep constant. Pen-thickness laws and swelling would have to be measured back from the output and re-imposed. The practical role for any of them is a *rough structure proposal* (topology, proportions), which a deterministic fitting step then replaces with the logo's own pen model.
- Licenses that are realistically usable in a product: DeepVecFont-v2 code (MIT, but its Chinese data and weights are non-commercial), DualVector (MIT), VecGlypher code (Apache-2.0; weight license not checked), OmniSVG code (Apache-2.0; dataset NC). Word-As-Image is NC (see Q2).

### Gaps
- Code, licenses and weights for VecFusion, VecFontSDF, HFH-Font, FlowVecFont/TorchFont and VecFontLLM: none found.
- Whether VecGlypher's or FlowVecFont's data includes Arabic: the pages could not be fetched (arxiv.org blocked).
- The VecGlypher weight license and VRAM needs were not stated on the repo landing page.
- No 2024–2026 "diffusion over Bezier control points" font model with public code was confirmed, beyond VecFusion (no code) and FlowVecFont (latent flow; code unknown).
- The license of DeepVecFont v1 was not checked.

## Q2. Differentiable rasterization: could we fit a skeleton+pen letter model to a target image by gradient descent on CPU?

### Takeaway
Yes, technically. DiffVG (Apache-2.0) has a CPU path when built with `DIFFVG_CUDA` off, and supports open strokes with width. But it is old and hard to build, and every downstream method (LIVE, Word-As-Image, VectorFusion, SVGDreamer) expects a GPU and diffusion models. For Logo Studio's scale (one letter, tens of control points, a known target), a small hand-written PyTorch or SciPy objective on CPU is the more robust choice: sample the centre-line Bezier, offset it by the pen model, and score against a distance transform of the target. DiffVG's differentiable rendering is not needed.

### Cited Findings
- **DiffVG** — [GitHub](https://github.com/BachiLi/diffvg):
  - Repo https://github.com/BachiLi/diffvg, **Apache-2.0**.
  - Install: git submodules plus `python setup.py install` (conda or Poetry); about 44 commits and 62 open issues.
  - Example apps such as `painterly_rendering.py` take a `--max_width` stroke option.
- **DiffVG CPU build** — [search summary of LIVE/DiffSketcher setup files](https://huggingface.co/spaces/CVPR/LIVE/blob/main/setup.py); [CMakeLists](https://huggingface.co/spaces/CVPR/LIVE/blob/28958dc11741f0ef27f7e884e5a9421d79824ffd/CMakeLists.txt); [DiffSketcher setup.py](https://huggingface.co/jree423/diffsketcher/blob/main/DiffSketcher/setup.py):
  - CMake exposes `DIFFVG_CUDA` ("Build diffvg with GPU code path?", default ON). setup.py auto-detects a GPU and can be overridden with the `DIFFVG_CUDA` env var.
  - Downstream projects wrap `pydiffvg.set_use_gpu(...)` in try/except and fall back to `set_use_gpu(False)` for CPU rendering.
- **Reported pydiffvg install problems**:
  - "Permission denied" while compiling — [HF discussion](https://huggingface.co/spaces/yaelvinker/CLIPasso/discussions/1)
  - `ModuleNotFoundError: No module named 'pydiffvg'` after a failed build — [Word-As-Image HF Space runtime error](https://huggingface.co/spaces/SemanticTypography/Word-As-Image)
  - Windows supports PyTorch only — [setup file](https://huggingface.co/spaces/ma-xu/LIVE/discussions/2/files)
- **Word-As-Image (SIGGRAPH 2023)** — [GitHub](https://github.com/Shiriluz/Word-As-Image):
  - Repo https://github.com/Shiriluz/Word-As-Image, **CC BY-NC-SA 4.0 (non-commercial)**.
  - Builds on LIVE and diffvg. Uses Stable Diffusion through `diffusers==0.8` with an HF token, plus PyTorch 1.12.1/CUDA 11.3 (GPU implied).
  - Takes any `.ttf`; examples are English only, and Arabic and non-Latin scripts are not mentioned.
  - Losses: L_acap (keeps letter structure while deforming; weight α) and L_tone (low-pass filter with σ that limits deviation from the original).
  - **[prior knowledge]** ACAP is computed on a Delaunay triangulation of the control points.
- **Bezier Splatting (NeurIPS 2025, arXiv 2503.16424, Liu, Zhou, Zhao, Huang)** — [arXiv](https://arxiv.org/html/2503.16424v3); [NeurIPS](https://neurips.cc/virtual/2025/poster/117178):
  - Samples 2D Gaussians along Bezier curves, which gives positional gradients at boundaries.
  - Reported 30x (forward) and 150x (backward) faster per step than DiffVG for **open curves**.
  - Output is compatible with standard SVG.
  - Limitation: closed curves are forced convex with Xing loss and need more Gaussians.
  - Project page: bezier-splatting.github.io. Repo license not confirmed.
  - **[prior knowledge]** It relies on a CUDA Gaussian-splatting rasterizer, so it is a GPU method.
- **[prior knowledge, not re-verified]**
  - **LIVE** (CVPR 2022, layer-wise image vectorization): repo Picsart-AI-Research/LIVE-Layerwise-Image-Vectorization; adds paths one by one with DiffVG.
  - **Im2Vec** (CVPR 2021): vector shapes from rasters without vector supervision, shown on fonts and emojis.
  - **VectorFusion** (CVPR 2023) and **SVGDreamer** (CVPR 2024): text-to-SVG through score distillation (SDS) on DiffVG. Diffusion-model GPU workloads; not useful for exact fitting.

### Inferences
- **Recommended CPU design (inference, not from a source).** Parameterize a letter as centre-line Beziers plus the existing pen model (thickness by direction, swelling profile). For the loss:
  - (a) Chamfer/distance-transform loss: sample points on the offset outline and on the centre-line, and look up `scipy.ndimage.distance_transform_edt` of the target letter's outline and skeleton.
  - (b) Hard or penalty terms for the logo's measurements: pen angle, levels/baselines, lean, dot gaps.
  - Solve with `scipy.optimize.least_squares`, or SLSQP for equality constraints, or with PyTorch autograd on CPU.
  - With 10 to 60 parameters per letter this converges in well under a second to a few seconds on CPU, and it keeps exact control of stroke width because width is a model parameter, not something rendered.
  - DiffVG adds value only if a pixel-level (anti-aliased area) loss is wanted. A soft-raster of the pen outline in PyTorch (sigmoid of signed distance) is easy to write and avoids the build issues.
- Word-As-Image's ACAP and tone losses are a useful *pattern* for regularizing deformation of a reference letter toward a style. Its SDS objective and NC license make the code itself unusable.
- Bezier splatting's speed gain matters for large scenes on GPU, not for one-letter CPU fits.

### Gaps
- No measured CPU timings for DiffVG on a letter-sized problem were found.
- The Bezier Splatting repo license and any CPU path were not confirmed.
- No source was found that uses differentiable rendering with an explicit *skeleton + pen* letter model, as opposed to outlines.

## Q3. Latent-space font interpolation / style-vector inference from a few glyphs

### Takeaway
"Infer a style code from k glyphs, then decode the rest" is the core setup of DeepVecFont (v1/v2), DualVector, VecGlypher (1 to 8 images), FlowVecFont (style-conditioned latent flow), VecFontLLM (Chinese) and, earlier, SVG-VAE and DeepSVG. All work with 4 to 8 references inside a font distribution like their training data. None is shown on Arabic or on logo lettering, and their outputs need human selection (DeepVecFont-v2 ranks candidates by IOU, which sometimes fails).

### Cited Findings
- **DeepVecFont-v2**: 4 (English) or 8 (Chinese) references give a style; it samples `n_samples` candidates with noise and ranks them by IOU, which "sometimes fails"; manual review is advised — [GitHub](https://github.com/yizhiwang96/deepvecfont-v2)
- **VecGlypher**: 1 to 8 exemplar glyph images plus the target character; reported to beat dedicated vector-font baselines on image-referenced generation — [project page](https://xk-huang.github.io/VecGlypher/); [search summary](https://arxiv.org/pdf/2602.21461)
- **FlowVecFont**: conditioned on character and font style in a VAE latent; at 800M parameters it beats DeepVecFont-v2 and DesigNet — [arXiv](https://arxiv.org/html/2611.32327)
- **VecFontLLM**: few-shot Chinese with an anchor scaffold, then Bezier completion — [arXiv](https://arxiv.org/abs/2607.17251)
- **VecFontSDF**: few-shot style transfer was tested — [arXiv](https://arxiv.org/html/2303.12675v2)
- **FlexyFont**: synthesizes a complete typeface consistent with a small given set of glyphs by learning transfer rules (a parts-based, non-deep approach) — [abstract record](https://ersearch2.cvtisr.sk/vufind/SummonRecord/FETCH-LOGICAL-c4693-b6feefd75d85678c192e76ff845c65016cb37b58a79907fe09e92b32b2422fcf3/Details). **[prior knowledge]** It was published at Pacific Graphics 2015 (CGF) by Phan, Fu and Chan. The record's mention of an IEEE TIP 2020 DOI conflicts with this and is unverified.
- **[prior knowledge, not re-verified]**
  - Campbell & Kautz, "Learning a Manifold of Fonts" (SIGGRAPH 2014): a GPLVM over aligned Latin outlines, supporting interpolation and projection of new glyphs.
  - SVG-VAE (ICCV 2019): style vector from one or a few glyph images.
  - DeepSVG: smooth latent interpolation of icons.

### Inferences
- A learned latent style space needs training data from the same script. Without an Arabic vector-font model, the style code from 3 to 8 logo letters cannot be learned off-the-shelf.
- The realistic alternative is an **explicit, low-dimensional "style vector"**, which Logo Studio already measures: pen angle and contrast, swelling profile, x-height and other levels, lean, terminal shapes, dot size and gap. Treat these as the style code, and use a reference Arabic font as the "decoder" for structure. This is the FlexyFont / Campbell-Kautz philosophy, without deep learning.
- If a learned model is ever wanted, training a small DeepSVG- or DeepVecFont-style model on open Arabic fonts would be needed. Many open-license Arabic families exist on Google Fonts **[prior knowledge]**, and the training must cover positional forms (render through HarfBuzz shaping, not `cmap`). That is a GPU research project.

### Gaps
- No quantitative few-shot results on Arabic or on logo-like inputs exist in the sources found.
- No paper measures how far style codes from fewer than 4 glyphs generalize.

## Q4. Simpler non-neural optimization: warp a reference font's centre-lines to the logo's letters, then apply the same warp family to missing letters

### Takeaway
This is the most practical route for Logo Studio, but the literature support is mostly older graphics work, with no Arabic-specific study found. The approach: fit a low-dimensional, constrained deformation (affine, then per-stroke-class parameters, then a small thin-plate-spline (TPS) or as-rigid-as-possible (ARAP) residual) from the reference font's centre-lines to the logo's existing letters, using correspondences from the existing letter library. Then apply the *shared* parameters (not the per-letter residual) to the missing letters' reference centre-lines, and stroke them with the measured pen.

### Cited Findings
- **StrokeStyles** (Berio, Leymarie, Asente, Echevarria; ACM TOG 2022) segments fonts into stroke-based parts. Its supplement shows 103 segmented fonts, including non-Latin scripts — [supplementary PDF](https://research.gold.ac.uk/id/eprint/31944/3/supplementa-optl.pdf)
- **FlexyFont**: few-glyph to full typeface by learned part-transfer rules — [abstract](https://ersearch2.cvtisr.sk/vufind/SummonRecord/FETCH-LOGICAL-c4693-b6feefd75d85678c192e76ff845c65016cb37b58a79907fe09e92b32b2422fcf3/Details)
- **Word-As-Image's L_acap** is a published example of an ARAP-like angle-preservation regularizer for deforming glyph control points — [GitHub](https://github.com/Shiriluz/Word-As-Image)
- **[prior knowledge, not re-verified]** Related tools and work:
  - SciPy `RBFInterpolator(kernel="thin_plate_spline", smoothing=λ)` gives a TPS warp from point correspondences on CPU (BSD license).
  - POT (Python Optimal Transport, MIT) gives Sinkhorn/EMD correspondences between sampled point sets when explicit correspondences are missing.
  - ARAP 2D shape manipulation (Igarashi et al. 2005) is a standard rigidity regularizer.
  - Suveeranont & Igarashi, "Example-based automatic font generation" (2010), builds a full font from one example glyph by blending skeleton+outline templates.
  - Balashova et al., "Learning a stroke-based representation for fonts" (CGF 2019), fits a stroke template to glyphs.

### Inferences
- **The failure to avoid**: a single global TPS fitted on 3 to 8 letters will extrapolate badly to letters whose strokes sit outside the convex hull of the fitted landmarks. Examples are descending tails like ع ج ي and tall ascenders like ا ل ط if no ascender is present. Ways to prevent it:
  - (i) Fit the warp per **stroke class** (horizontal baseline run, vertical stem, bowl, tail, tooth/sinn, dot), not per letter, so that a missing letter inherits from the classes it is made of.
  - (ii) Use heavy smoothing or regularization; keep the TPS residual small and fall back to affine plus measured levels.
  - (iii) Snap the warped result to the measured levels (baseline, x-height, ascender, descender) and lean as *hard constraints* afterwards.
- **Correspondences**: Logo Studio already has the letter library by form, reference-font centre-lines, and stroke pieces. Use arc-length-parameterized resampling of matched stroke pieces, or Hungarian/OT matching on (position, tangent) features, to get landmarks.
- **Pen**: keep the pen model separate from the warp. Warp the centre-line only, then apply the measured thickness-by-direction law. This guarantees stroke-width consistency, which outline models cannot.
- **Validation**: run leave-one-out on the logo's own letters. Hide one existing letter, generate it from the rest, and score it (Hausdorff or chamfer distance on centre-lines; pen width error). This is the same blind-test idea the project already uses.

### Gaps
- No published Arabic-specific evaluation of TPS/ARAP warp transfer for missing-letter synthesis was found.
- SciPy and POT details and the classic-paper details are from prior knowledge; they were not fetched this session.

## Q5. How exact are outputs (coordinate fidelity, stroke-width consistency)? Known failure modes

### Takeaway
Neural vector-font outputs are approximate. Typical problems are quantized coordinates, imperfect or self-intersecting contours, wrong candidate selection, and no notion of constant pen width. They need post-hoc cleaning and cannot be trusted to enforce measurements. Optimization-based fitting with explicit constraints is the only route here that can make measurements exact by construction.

### Cited Findings
- DeepVecFont-v2 needs multi-sample generation plus IOU ranking, which sometimes picks wrong, so manual review is advised — [GitHub](https://github.com/yizhiwang96/deepvecfont-v2)
- Bezier Splatting forces closed curves convex (Xing loss), which "may slightly reduce the capacity" of vector representations — [arXiv](https://arxiv.org/html/2503.16424v3)
- HFH-Font and VecFusion go raster first, so their precision is bounded by raster resolution and the vectorizer — [HFH-Font](https://arxiv.org/html/2410.06488v1); [VecFusion](https://arxiv.org/html/2312.10540v2)
- VecGlypher's selling point is "direct one-pass SVG output without raster-to-vector post-processing". Its coordinate normalization is not described on the repo page — [GitHub](https://github.com/xk-huang/VecGlypher)
- Word-As-Image deliberately limits drift from the original glyph through L_tone (low-pass σ) and L_acap. Without them, deformation breaks letter structure — [GitHub](https://github.com/Shiriluz/Word-As-Image)
- **[prior knowledge, not re-verified]** LLM/token SVG models (StarVector, OmniSVG, IconShop) quantize coordinates to a fixed grid, typically a few hundred units, and can emit invalid or overlong path code. DiffVG-based SDS methods tend to produce many tangled, redundant paths.

### Inferences
- For Logo Studio's "clean vectors" requirement, any neural output should be used only as a topology or proportion hint. It would be re-traced into centre-lines and then re-stroked by the logo's pen through the constrained fitter (Q2/Q4).
- Acceptance gate: levels within tolerance, pen-width law residual, smooth joins (G1 at stroke junctions), dot-gap equality, and leave-one-out error on existing letters.

### Gaps
- No published numeric coordinate error and no stroke-width variance figures were found for any of the neural models.
- Fetching arxiv.org to read the evaluation sections failed (host not allowed in this session).
