# Few-shot raster font generation (deep learning) as a way to draw a logo's missing Arabic letters

Research date: 2026-12-03. Access notes: arxiv.org, the FontDiffuser homepage (github.io) and the GitHub REST API were NOT reachable from this session; READMEs and LICENSE files were read directly from raw.githubusercontent.com, and paper facts come from search-result snippets, CVF/AAAI pages, or prior knowledge. Facts marked **[UNVERIFIED]** come from my prior knowledge of the papers and could not be re-checked this session (arXiv blocked); treat them as likely but confirm before relying on them.

## Q1. Method catalogue: what each does, references needed, I/O, repo, license, weights, training data, compute, CPU feasibility

### Takeaway
Every major few-shot font generator (2020–2026) is a raster model trained almost entirely on Chinese (some Korean/Thai) at 80–128 px (FontDiffuser 96 px [UNVERIFIED]). Most code is MIT-licensed, but released weights are Chinese/Korean-only or missing. None ships an Arabic model. Using one for Arabic means retraining it, and training needs a GPU. Inference on CPU is feasible for the GAN-family models and slow but possible for small diffusion models.

### Cited Findings

**Repository/licence facts checked this session (raw LICENSE/README files)**
- **DM-Font** (Cha et al., ECCV 2020; "dual memory", compositional scripts). Repo https://github.com/clovaai/dmfont. **MIT** ("except modules.py which is adopted from NVlabs/FUNIT"). Released checkpoints: **Korean-handwriting** and **Thai-printing** only. — [dmfont README](https://raw.githubusercontent.com/clovaai/dmfont/master/README.md), [LICENSE](https://raw.githubusercontent.com/clovaai/dmfont/master/LICENSE)
- **LF-Font** (Park et al., AAAI 2021; extended in TPAMI, DOI 10.1109/TPAMI.2022.3196675). Repo https://github.com/clovaai/lffont. **MIT** (same FUNIT exception). Reference glyphs are chosen through a config list `ref_unis`. Phase-1 training runs to 800,000 iterations (example resume path `800000-NAME_phase1.pth`). Training uses multi-GPU DDP. — [lffont README](https://raw.githubusercontent.com/clovaai/lffont/master/README.md)
- **MX-Font** (Park et al., ICCV 2021; multiple localized experts). Repo https://github.com/clovaai/mxfont. LICENSE: "MX-Font Copyright (c) 2021-present NAVER Corp." **MIT** text. — [mxfont LICENSE](https://raw.githubusercontent.com/clovaai/mxfont/main/LICENSE)
- **FFG-benchmarks** (unified code for DM/LF/MX-Font and others): https://github.com/clovaai/fewshot-font-generation. NTF and MSD-Font are built on top of it. — [NTF README](https://raw.githubusercontent.com/fubinfb/NTF/main/README.md), [MSD-Font repo](https://github.com/fubinfb/MSD-Font)
- **DG-Font** (Xie et al., CVPR 2021; unsupervised, deformable convolutions). Repo https://github.com/ecnuycxie/DG-Font. "the current repo only works with **80x80** resolution images". DGFont++ (arXiv 2212.14742) is announced for 128/256 px. Needs the DCNv2 CUDA extension. Training data: FounderType fonts, which are free for **non-commercial** use. **No LICENSE file found** on `main`. — [DG-Font README](https://raw.githubusercontent.com/ecnuycxie/DG-Font/main/README.md)
- **CF-Font** (Wang et al., CVPR 2023; content fusion of basis fonts, built on DG-Font). Repo https://github.com/wangchi95/CF-Font. Dataset layout is `Font_Seen240` / `Font_Unseen60`, i.e. 240 training fonts and 60 unseen fonts. Needs DCNv2. Evaluation uses pytorch-fid and lpips. **No LICENSE file found** on `main`. — [CF-Font README](https://raw.githubusercontent.com/wangchi95/CF-Font/main/README.md)
- **FsFont** (Tang et al., Baidu, CVPR 2022; cross-attention to fine-grained local styles). Repo https://github.com/tlc121/FsFont. **PaddlePaddle 2.3.2** implementation. LICENSE is MIT text, "Copyright (c) 2022-present Baidu Corp." You must hand-build a **content→reference mapping**, e.g. `{连: [转, 还]}`, using LF-Font's Chinese component decomposition. Every content char needs the same number of refs. — [FsFont README](https://raw.githubusercontent.com/tlc121/FsFont/main/README.md), [LICENSE](https://raw.githubusercontent.com/tlc121/FsFont/main/LICENSE)
- **VQ-Font** (Pan et al., ICCV 2023; VQ-VAE token prior plus similarity-guided global style). Repo https://github.com/awei669/VQ-Font. **MIT** (2023 Wei Pan). Example charset: 3,500 common Chinese chars split 3,000 train / 500 val. Inputs are "several style reference characters" plus content characters from a source font. — [VQ-Font README](https://raw.githubusercontent.com/awei669/VQ-Font/main/README.md), [LICENSE](https://raw.githubusercontent.com/awei669/VQ-Font/main/LICENSE)
- **NTF** (Fu, He, Wang, Qiao, CVPR **2023**; treats font generation as a continuous transformation embedded in a neural transformation field). Repo https://github.com/fubinfb/NTF. Built on FFG-benchmarks; tested with CUDA 12.1 wheels. **No LICENSE file found** on `main`. — [NTF README](https://raw.githubusercontent.com/fubinfb/NTF/main/README.md), [CVPR 2023 paper](https://openaccess.thecvf.com/content/CVPR2023/html/Fu_Neural_Transformation_Fields_for_Arbitrary-Styled_Font_Generation_CVPR_2023_paper.html)
- **MSD-Font** ("Generate Like Experts", Fu et al., CVPR 2024). The reverse diffusion is split into three stages: structure construction, font transfer, refinement. Repo https://github.com/fubinfb/MSD-Font; the README says MIT. **No MSD-Font weights are released**; only the base `v2-1_512-ema-pruned.ckpt` (Stable Diffusion 2.1) is linked. Stage 2 uses **model parallelism across 2 GPUs**. Needs "at least 80 epoches" to converge. Data comes from FounderType (Chinese, non-commercial), and the example folder is `chn`. No mention of Arabic. — [MSD-Font repo](https://github.com/fubinfb/MSD-Font), [CVPR 2024 paper](https://openaccess.thecvf.com/content/CVPR2024/html/Fu_Generate_Like_Experts_Multi-Stage_Font_Generation_by_Incorporating_Font_Transfer_CVPR_2024_paper.html)
- A survey notes that, being diffusion-based, MSD-Font has "a larger model size and demands more inference time" than GAN methods. — [Chinese font generation survey, arXiv 2508.06900](https://arxiv.org/html/2508.06900v1) (via search snippet)
- **IF-Font** (Chen, Ke, Guo, NeurIPS 2024). The glyph is generated by following an **Ideographic Description Sequence**: an autoregressive transformer over VQGAN tokens, using the CompVis f=8 VQ (Z=256, d=4) autoencoder. Repo https://github.com/Stareven233/IF-Font. **MIT** (2024 Noetu). Stack: PyTorch 2.2.1 + Lightning + CUDA 11.8. Trained on 3,500 common Chinese characters. — [IF-Font README](https://raw.githubusercontent.com/Stareven233/IF-Font/main/README.md), [LICENSE](https://raw.githubusercontent.com/Stareven233/IF-Font/main/LICENSE), [NeurIPS page](https://proceedings.neurips.cc/paper_files/paper/2024/hash/19ded4cfc36a7feb7fce975393d378fd-Abstract-Conference.html)
- **FontDiffuser** (Yang, Peng et al., AAAI 2024, vol. 38 pp. 6603–6611). One-shot diffusion with multi-scale content aggregation (MCA) and a style-contrastive refinement (SCR) module. Repo https://github.com/yeungchenwa/FontDiffuser. Weights for FontDiffuser and SCR are on Google Drive / Baidu. A Hugging Face Gradio demo exists at https://huggingface.co/spaces/yeungchenwa/FontDiffuser-Gradio. Sampling uses DPM-Solver++ with classifier-free guidance; "device: recommended GPU acceleration". The authors claim cross-lingual generation "such as Chinese to Korean". **No LICENSE file found** on `main`, so the code licence is unclear. — [FontDiffuser README](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/README.md), [AAAI page](https://ojs.aaai.org/index.php/AAAI/article/view/28482)
- **FontStudio** (Mu et al., arXiv 2406.08392, 2024): "shape-adaptive diffusion model for coherent and consistent **font effect** generation". It adds texture/effects to an existing glyph shape and does not generate letter shapes, so it is not relevant to drawing missing letters. — [survey snippet / citation](https://arxiv.org/pdf/2508.06900)
- **CG-GAN** (2022): integrates a Component-Aware Module for finer content/style disentanglement. — [survey snippet](https://arxiv.org/pdf/2508.06900). Repo and licence were not verified this session.

**From prior knowledge — [UNVERIFIED] this session**
- Typical reference counts: DM-Font needs refs covering all components (designed for Korean/Thai compositional scripts). LF-Font, MX-Font, FsFont, CF-Font, VQ-Font, NTF and MSD-Font are usually evaluated with **3–8 refs** (often 3 or 4 for FsFont/VQ-Font). FontDiffuser, Diff-Font and CG-GAN are **one-shot** (1 ref).
- Typical resolutions: DM-Font, LF-Font and MX-Font 128×128; DG-Font and CF-Font 80×80 (confirmed for DG-Font above); FontDiffuser 96×96. All output grayscale raster.
- **Diff-Font** (He et al., arXiv 2212.05895; later IJCV): one-shot diffusion that treats characters as predefined embedding tokens and extracts style from one reference image. A 2026 paper (arXiv 2606.16502, "Active Reference Acquisition in Few-Shot Font Generation") adapts it to the few-shot setting. — [search snippet](https://arxiv.org/html/2606.16502). Repo and licence not verified.
- **CG-GAN** (Kong et al., CVPR 2022, "Look Closer to Supervise Better: One-Shot Font Generation via Component-Based Discriminator") also reported cursive **English handwritten word** generation.
- **HFH-Font** (arXiv 2410.06488, SIGGRAPH Asia 2024): few-shot Chinese at higher resolution and faster speed, aimed at vector-quality output. — [listed in search](https://arxiv.org/pdf/2410.06488)

**2025–2026 successors seen in search results (titles/IDs only; abstracts not read)**
- DA-Font: Few-Shot Font Generation via Dual-Attention Hybrid Integration (arXiv 2509.16632). — [link](https://arxiv.org/pdf/2509.16632)
- GC-Font: few-shot font generation via global contextual … (BMVC 2025). — [link](https://bmva-archive.org.uk/bmvc/2025/assets/papers/Paper_38/paper.pdf)
- Few-Part-Shot Font Generation (arXiv 2509.10006). — [link](https://arxiv.org/pdf/2509.10006)
- One-Shot Multilingual Font Generation via ViT (arXiv 2412.11342). The abstract could not be fetched. — [link](https://arxiv.org/pdf/2412.11342)
- CoDeFont: One-Shot Font Generation via Multi-Scale Factor-Specific Representation Learning (arXiv 2610.21364). — [link](https://arxiv.org/pdf/2610.21364)
- Active Reference Acquisition in Few-Shot Font Generation (arXiv 2606.16502). — [link](https://arxiv.org/html/2606.16502)
- FontCrafter: element-driven artistic font creation with visual in-context generation (arXiv 2603.22054). — [link](https://arxiv.org/pdf/2603.22054)
- DiffCJK (arXiv 2404.05212); Font Style Interpolation with Diffusion Models (arXiv 2402.14311); FontTransformer (arXiv 2210.06301, stacked transformers, high-resolution Chinese). — [DiffCJK](https://arxiv.org/pdf/2404.05212), [interp](https://arxiv.org/pdf/2402.14311), [FontTransformer](https://arxiv.org/pdf/2210.06301)
- Vector-output neighbours: VecFusion (CVPR 2024, raster-then-vector cascaded diffusion), VecGlypher (arXiv 2602.21461, vector glyphs with language models), NIV: Neural Axis Variations for Variable Font Generation (arXiv 2606.05261), Open-Form Geometric Style Transfer (arXiv 2610.26820). — [VecFusion](https://arxiv.org/html/2312.10540v1), [VecGlypher](https://arxiv.org/pdf/2602.21461), [NIV](https://arxiv.org/pdf/2606.05261), [Open-Form](https://arxiv.org/pdf/2610.26820)
- Skeleton-based GAN for font structural style transfer with new metrics (2025). A snippet mentions Arabic calligraphy, but its Arabic evaluation is unclear. — [ResearchGate](https://www.researchgate.net/publication/395257832_Skeleton-based_Generative_Adversarial_Networks_and_Novel_Evaluation_Metrics_for_Font_Structural_Style_Transfer)

### Inferences
- **Licences.** MIT-safe code: DM-Font, LF-Font, MX-Font, FsFont (Paddle), VQ-Font, IF-Font, MSD-Font (README claim). Unclear (no LICENSE file): FontDiffuser, DG-Font, CF-Font, NTF. The training fonts behind released weights (FounderType) are non-commercial, so the **weights' usability for commercial logos is doubtful** even where the code is MIT.
- **CPU feasibility.**
  - Inference: the GAN-family models (MX-Font, LF-Font, DG-Font, CF-Font, VQ-Font) need one forward pass at 80–128 px, which should run on CPU in well under a second per glyph. FontDiffuser at 96 px with ~20 DPM-Solver++ steps should take seconds to tens of seconds on CPU. MSD-Font (SD-2.1-based latent diffusion) and IF-Font (autoregressive tokens) would be slow on CPU.
  - Training: every model needs a GPU (DCNv2 CUDA ops, multi-GPU DDP, 2-GPU model parallelism). **Training on CPU is not realistic.** These are estimates, not benchmarks.
- **Best candidates if pursued.** MX-Font needs no component labels at test time, is MIT, has an Arabic prep project (see Q2), and has a light inference path. FontDiffuser is the strongest one-shot diffusion baseline, but its licence is unclear. IF-Font and FsFont depend on Chinese IDS / component decomposition, which does not transfer to Arabic.

### Gaps
- Exact reference counts, resolutions and VRAM per paper could not be re-checked (arXiv blocked). Diff-Font and CG-GAN repo URLs and licences are unverified. The MX-Font README could not be read (wrong filename/branch).
- No published CPU inference timings were found for any of these models.

## Q2. Any training/evaluation on Arabic or cursive/context-dependent scripts? What breaks for Arabic?

### Takeaway
No peer-reviewed few-shot *font* generator has been trained or evaluated on Arabic glyphs. The closest work is a public, still-blocked Arabic MX-Font data-prep repo (no training run) and a one-shot Arabic *handwriting* diffusion model (Arabic-One-DM). Arabic breaks the core assumptions of these models: isolated square glyph cells, a component vocabulary, and no joins or shaping.

### Cited Findings
- **snaiko/arabic-font-research-prep** targets MX-Font (pinned commit 9d2b6ace…), but its runnable prototype is "not MX-Font, not merged with MX-Font" and outputs raster images, not TTF/OTF.
  - Data: 52 Google Fonts files from 20 families (OFL 1.1), giving 7,904 raster samples, 1,872 isolated crops and 1,732 HarfBuzz-shaped contextual cluster targets (238 multi-codepoint). Split by family: 14 train / 3 val / 3 test.
  - Status: "No training has been started", "Overall readiness is still **BLOCKED**", "there is no training-produced checkpoint". GSUB/GPOS shaping and vectorisation are listed as separate unfinished work.
  - Arabeyes GPL fonts are excluded from training for licence reasons.
  - — [repo](https://github.com/snaiko/arabic-font-research-prep)
- **Arabic-One-DM** ("One Stroke, One Shot: Diffusing a New Era in Arabic Handwriting Generation", Abushahla et al.) adapts One-DM (a one-shot diffusion model) to Arabic handwriting.
  - It handles "cursive structure, contextual letter forms, and diacritics".
  - Positional forms are made by "forc[ing] joining using a dummy letter (س)", with a joining heuristic for non-joiners (ا د ر ز و).
  - Data: pretraining on synthetic Khat² (font-rendered words); real data is IFN/ENIT + AlexU-Word + AHAWP + IESK-ArDB (62,437 words, 1,417 writers).
  - It is word-level handwriting, not a font. No metrics, licence or weights are on the README, and the venue is unconfirmed.
  - — [repo](https://github.com/7abushahla/Arabic-One-DM)
- An IJACSA 2025 review of **19 Arabic calligraphy generation papers (2009–2024)** finds GANs (DCGAN, VQ-GAN, style transfer) dominant and "no unified framework for evaluating Arabic calligraphy generation". — [IJACSA paper](https://thesai.org/Downloads/Volume16No3/Paper_81-Handwritten_Arabic_Calligraphy_Generation.pdf)
- Nastaliq calligraphy was generated with StyleGAN2-ada (Sarbandi, Pasquier, Tindale, 2024). This is artistic, unconditional generation, not few-shot glyph completion. — [ResearchGate](https://www.researchgate.net/publication/382420398_Unveiling_New_Artistic_Dimensions_in_Calligraphic_Arabic_Script_with_Generative_Adversarial_Networks)
- Cross-script results in the mainstream literature stop at CJK, Korean and Thai: DM-Font ships Korean and Thai weights ([dmfont README](https://raw.githubusercontent.com/clovaai/dmfont/master/README.md)), and FontDiffuser claims Chinese→Korean ([README](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/README.md)).
- A search for few-shot + Arabic + positional forms + diffusion found **no evaluation of positional-form correctness for generated Arabic glyphs**. — [search results incl. snaiko repo](https://github.com/snaiko/arabic-font-research-prep)

### Inferences (what breaks for Arabic)
- **Positional forms.** Models are conditioned on a codepoint or a source-font glyph image. Arabic needs form-specific targets: isolated, initial, medial and final, i.e. shaped glyphs or GSUB output, not codepoints. The snaiko and Arabic-One-DM work both had to add shaping/forced joins. For Logo Studio, the content image should be the *shaped* reference-font glyph for that form. This is already available, since Logo Studio stores forms per letter.
- **Joins and baseline.** Square cell normalisation (crop + centre + resize to 80–128 px) destroys the baseline position, the connection height and the exit/entry stroke positions. Generated connectors will not land at the logo's join height or kashida thickness. Joins must be fixed afterwards in vector space.
- **Dots (nuqta).** Small disconnected components at 80–128 px are often blurred, merged or dropped by GANs and diffusion. Dot count and position are letter identity in Arabic (ب ت ث ن ي). Inference: dots should be removed from targets and placed by rule, using Logo Studio's measured dot gaps.
- **Ligatures** (لا, لم, and calligraphic stacks) have no single-codepoint target, so they need cluster-level targets, as in snaiko's 1,732 HarfBuzz clusters.
- **Component priors.** LF-Font, FsFont, DM-Font and IF-Font rely on Chinese/Korean component decompositions or IDS. Arabic shares skeletons across letters (ب/ت/ث/ن, ج/ح/خ, د/ذ, ر/ز, س/ش, ص/ض, ط/ظ, ع/غ, ف/ق) through *rasm* plus dots. A rasm-based decomposition would have to be designed from scratch. MX-Font and FontDiffuser need no decomposition, so they are easier to port.
- **Extreme width variation** between forms (a medial ـهـ vs a final ـى or ـن with its bowl) squeezed into a square canvas changes the effective scale per glyph. Stroke-width fidelity is lost unless a fixed em-scale canvas is used.

### Gaps
- Whether the One-Shot Multilingual ViT paper (2412.11342) or the 2025 skeleton-GAN paper includes Arabic could not be checked (abstracts unreachable).
- No peer-reviewed Arabic few-shot font result exists to cite. This absence is itself the finding.

## Q3. Exact stroke thickness/style detail vs plausible look: metrics

### Takeaway
The field reports pixel and perceptual similarity (L1, SSIM, LPIPS, FID) plus user preference at low resolution. Nobody reports stroke-width error, contrast-axis angle or terminal geometry. A "good" FontDiffuser result still has L1 ≈ 0.39 and SSIM ≈ 0.42 on hard unseen sets [numbers need checking]. The outputs are plausible-looking, not measurement-exact.

### Cited Findings
- FontDiffuser (arXiv version, Table 1) reports FID / SSIM / LPIPS / L1 at easy / medium / hard complexity levels plus a user study. A row snippet for "Ours" reads 12.8973 / 0.5080 / 0.1418 / 0.3175 (easy), 11.6271 / 0.4117 / 0.1468 / 0.3926 (medium), 13.1228 / 0.3420 / 0.1600 / 0.4508 (hard), 8.5352 / 0.4206 / 0.1496 / 0.3870 (average), and a **47.15% user preference**. The paper says FID ranks only second on some splits.
  - Conflict: a third-party review quotes an average FID of 7.70 and a hard UFUC FID of 11.15 / LPIPS 0.1562. The arXiv and AAAI versions may differ. **Treat these numbers as unverified.**
  - — [search snippet of arXiv 2312.12142](https://arxiv.org/pdf/2312.12142), [AAAI](https://ojs.aaai.org/index.php/AAAI/article/view/28482); conflicting: [Liner review](https://liner.com/review/fontdiffuser-oneshot-font-generation-via-denoising-diffusion-with-multiscale-content)
- CF-Font's evaluation tooling is pytorch-fid and lpips, i.e. distribution and perceptual metrics. — [CF-Font README](https://raw.githubusercontent.com/wangchi95/CF-Font/main/README.md)
- DM-Font ships a dedicated `user-study-save` evaluation mode. — [dmfont README](https://raw.githubusercontent.com/clovaai/dmfont/master/README.md)
- The Arabic calligraphy review states there is no unified evaluation framework for Arabic generation. — [IJACSA](https://thesai.org/Downloads/Volume16No3/Paper_81-Handwritten_Arabic_Calligraphy_Generation.pdf)
- A 2025 skeleton-based GAN paper proposes "Novel Evaluation Metrics for Font **Structural** Style Transfer". It is a sign that standard metrics miss structure, but the metric details were not read. — [ResearchGate](https://www.researchgate.net/publication/395257832_Skeleton-based_Generative_Adversarial_Networks_and_Novel_Evaluation_Metrics_for_Font_Structural_Style_Transfer)

### Inferences
- At 80–128 px a 1 px error is ~1% of the em. For a logo pen whose thin/thick ratio is, say, 1:3, thin strokes are only 2–4 px wide in the raster, so measured thickness from model output is quantised to ±25–50%. **Thickness must come from Logo Studio's measured pen model, not from the network.**
- LPIPS and FID reward texture and plausibility. L1/SSIM around 0.3–0.5 / 0.3–0.5 means large pixel disagreement with the ground-truth glyph even in-domain. For a logo with 3–8 letters, and a domain shift from Chinese training to Arabic, errors would be larger.
- What these models *can* plausibly contribute is global proportion and curvature tendency: width/height, bowl roundness, how far tails sweep. Those are skeleton-level properties.

### Gaps
- No paper found that measures stroke-width or contrast-angle fidelity of few-shot generated glyphs.
- No metrics exist for any model on Arabic.

## Q4. Data/compute to retrain on Arabic; open Arabic font datasets

### Takeaway
Open Arabic font supply is small: about 58–59 Google Fonts families with the Arabic subset (OFL), against the 240–400+ font training sets used for Chinese. KAFD is a recognition dataset of scanned text, not glyph outlines. Retraining is a multi-day GPU job with a real risk of under-fitting style diversity. Nothing like that can run in Logo Studio's CPU-only environment.

### Cited Findings
- Google Fonts: one blog counted **58 of 1,959 families** with the Arabic subset on 30 Oct 2026 (29 sans, 15 serif, 13 display, 1 handwriting). Another counted **59 families tagged arabic** on 29 Nov 2026. Both are secondary sources; the Google Fonts directory was not reachable to confirm. — [search summary](https://www.lilachbullock.com/where-to-get-free-arabic-fonts/), [Kurdish font article](https://madegooddesigns.com/?p=193926)
  - An older Google Design article says "more than fourteen" Arabic families (outdated). — [Google Design](https://www.design.google/library/modernizing-arabic-typography-type-design)
- The snaiko prep project used 52 font files from 20 OFL families, yielding 7,904 raster samples. — [repo](https://github.com/snaiko/arabic-font-research-prep)
- **KAFD** (KFUPM + Qassim Univ.; Luqman, Mahmoud, Awaida, *Pattern Recognition* 2014):
  - 40 fonts × 10 sizes (8–24 pt) × 4 styles, as scanned/printed page and line images (~115k pages; line counts reported as 2.58M or 1.14M depending on source).
  - Distributed by LDC as **LDC2016T21**.
  - It is a font *recognition* corpus with no outlines. Download availability has been reported as flaky.
  - — [LDC catalogue](https://catalog.ldc.upenn.edu/LDC2016T21), [paper PDF](https://catalog.ldc.upenn.edu/docs/LDC2016T21/2014-J-KAFD%20Arabic%20Font%20Database_1-s2.0-S0031320313005463-main.pdf), [Arabic font classification blog](https://mhmoodlan.github.io/blog/arabic-font-classification)
- Chinese training scale for comparison:
  - CF-Font uses 240 seen + 60 unseen fonts ([README](https://raw.githubusercontent.com/wangchi95/CF-Font/main/README.md)).
  - VQ-Font and IF-Font use 3,500 characters per font ([VQ-Font](https://raw.githubusercontent.com/awei669/VQ-Font/main/README.md), [IF-Font](https://raw.githubusercontent.com/Stareven233/IF-Font/main/README.md)).
  - LF-Font phase-1 runs 800k iterations ([README](https://raw.githubusercontent.com/clovaai/lffont/master/README.md)).
  - MSD-Font needs ≥80 epochs on 2 GPUs ([repo](https://github.com/fubinfb/MSD-Font)).
- Synthetic Arabic word renders from many fonts (Khat²) were used to pretrain Arabic-One-DM. This is a precedent for font-rendered pretraining data. — [Arabic-One-DM](https://github.com/7abushahla/Arabic-One-DM)
- Arabeyes (GPL + font exception) fonts were excluded from ML training by snaiko for licence clarity. — [repo](https://github.com/snaiko/arabic-font-research-prep)

### Inferences
- **Arabic glyph inventory per font:** 28 base letters × up to 4 forms ≈ 100–130 shaped targets, plus lam-alef and other ligatures. That is roughly 25–35× fewer "characters" per font than the 3,500-char Chinese sets.
- **Total data:** ~60 families × ~130 shaped glyphs ≈ 8k images (consistent with snaiko's 7.9k). Adding weights/instances of variable families might reach ~20–40k images. That is small, and style diversity is low (dominated by Naskh/Kufi-sans; very few display/calligraphic styles of the kind logos use).
- **Overfitting risk:** few-shot style generalisation would likely overfit to text-face styles and fail on logo-like geometric or decorative styles.
- **Compute (rough estimate, unverified):** fine-tuning MX-Font or FontDiffuser on this scale is plausibly a 1-GPU job of hours to a few days. It cannot be done in the current CPU-only environment, and it would require a GPU machine or cloud job outside Logo Studio.
- **Synthetic augmentation:** existing glyph outlines could be stroke-rendered with Logo-Studio-style pens (varying pen angle, contrast, swelling). This is a cheap way to enlarge "style" diversity, because Logo Studio already has a parametric pen.

### Gaps
- Exact Google Fonts Arabic count is not confirmed from the primary directory. Other open Arabic outline collections (e.g. Arabeyes, SIL, Khaled Hosny's fonts, Noto variants) were not enumerated with counts.
- No published GPU-hour figures were found for any model; VRAM numbers are not stated in the READMEs read.

## Q5. Using raster output only as a "structure draft" (skeleton/centre-lines) and applying exact measurements

### Takeaway
This is the only sensible role for these models in Logo Studio. Treat the generated glyph as a proportion/curvature hint, skeletonise it, fit centre-line Béziers, and re-stroke with the logo's measured pen. Logo Studio already does the second half with reference-font centre-lines. A raster model would add value only where the logo's letters imply proportions that differ from the reference font.

### Cited Findings
- MSD-Font explicitly separates a **"structure construction"** stage from "font transfer" and "refinement" stages in the reverse diffusion. This suggests structure can be read out early, before style details are added. — [MSD-Font repo](https://github.com/fubinfb/MSD-Font), [CVPR 2024](https://openaccess.thecvf.com/content/CVPR2024/html/Fu_Generate_Like_Experts_Multi-Stage_Font_Generation_by_Incorporating_Font_Transfer_CVPR_2024_paper.html)
- VecFusion generates a raster glyph first and then a vector glyph conditioned on it (cascaded diffusion). This is a precedent for raster→vector pipelines. — [VecFusion](https://arxiv.org/html/2312.10540v1)
- Skeleton-based conditional GANs for font structural style transfer exist (2025). The skeleton is used as the structure carrier. — [ResearchGate](https://www.researchgate.net/publication/395257832_Skeleton-based_Generative_Adversarial_Networks_and_Novel_Evaluation_Metrics_for_Font_Structural_Style_Transfer)
- The snaiko Arabic prep lists "vectorization/OpenType work" as unfinished. Raster output still has to be vectorised and shaped separately. — [repo](https://github.com/snaiko/arabic-font-research-prep)

### Inferences (proposed pipeline; design reasoning, not tested)
1. **Content input:** the shaped reference-font glyph for the needed positional form, rendered on a fixed em-scale canvas, not crop-and-centre, so baseline and join height survive. **Style input:** the logo's 3–8 letters, de-dotted and rendered in the same canvas convention.
2. **Generate** at the model's native resolution (80–128 px). Optionally generate several samples (diffusion seeds) and take a consensus or median skeleton to cut noise.
3. **Skeletonise** (Zhang-Suen or medial axis, e.g. scikit-image). Prune spurs shorter than ~half the measured pen width. Snap the skeleton graph topology to the reference glyph's centre-line topology: same number of strokes, ends and junctions. Reject the draft if the topology differs, which flags hallucinated or merged strokes.
4. **Use only geometric deltas.** Compute a smooth warp from the reference centre-line to the generated skeleton, e.g. per-stroke affine plus low-order curvature changes, or thin-plate spline on matched points. Clamp it so changes stay within what the logo's existing letters show (lean, bowl width, tail length).
5. **Re-stroke** with Logo Studio's measured pen: thickness by direction, swelling along strokes, terminals. Place dots by the measured dot-gap rules. Re-attach joins at the logo's measured connection height. All output stays vector.
6. **Gate:** compare the drafted letter against the logo's existing letters with Logo Studio's existing recheck. If the warp does not improve the match over the plain reference centre-line, fall back to the reference.

- **Expected benefit is small to moderate.** The model's domain gap (Chinese training, no Arabic weights) and low resolution mean its structural suggestions may be no better than the reference font's centre-lines plus measured lean/levels, which Logo Studio already applies.
- **Lower-cost alternative with the same role:** nearest-neighbour or interpolated *reference* centre-lines (choose or blend reference fonts whose skeletons best match the logo's known letters). This needs no GPU and no training. It is consistent with Logo Studio's current "pick reference font by structure" step.

### Gaps
- No published work found that uses few-shot font generators purely as skeleton drafts for parametric re-stroking. The pipeline above is unvalidated design reasoning.
- No measurements exist of skeleton stability across diffusion seeds for font models.
