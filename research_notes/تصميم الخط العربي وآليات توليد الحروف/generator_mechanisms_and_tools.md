# How few-shot glyph generators draw missing letters: mechanisms, tools, and what Logo Studio can borrow without a GPU

Research pass dated 2026-12-03. **Access note:** in this session the paper hosts were blocked by the network policy: openaccess.thecvf.com, arxiv.org, ar5iv, export.arxiv, openreview.net, ojs.aaai.org, proceedings.neurips.cc, huggingface.co, semanticscholar, project pages on github.io, and every tool website. Two kinds of source could be reached:
(a) **Primary source code and READMEs** on raw.githubusercontent.com. For FontDiffuser and CF-Font the mechanism was checked by reading the actual model code. For IF-Font the full NeurIPS preprint PDF was read; it is stored in the repo.
(b) **Search-engine snippets** of the papers and secondary summaries.
Items marked **[unverified]** come from snippets, secondary summaries or prior knowledge and were not checked against the primary text in this pass.

Plain-language glossary used below:
- **Content:** which letter it is, usually given as the same letter drawn in a plain "source" font, or as a character code.
- **Style:** how this font draws letters (stroke weight, contrast, terminals and so on), taken from the few reference glyphs.
- **Encoder:** a network that turns an image into a feature map or vector.
- **Decoder / generator:** turns features back into an image or outline.

---

## 1. Raster models: how they extract style from a few references and combine it with the target letter's content

### Takeaway
Every raster model uses the same skeleton. A content encoder reads the target letter as drawn in a standard font. A style encoder reads 1–8 reference glyphs of the new font. A generator combines the two. The models differ in where style is taken from and how the content is bent to fit it:
- one global style vector (DG-Font, CF-Font)
- one style per component (DM-Font, LF-Font)
- one style per learned "expert" or local region (MX-Font)
- one style per spatial location through cross-attention (FontDiffuser)
- one style per structural part, picked by structural similarity (VQ-Font, IF-Font)

Two of these ideas need no learning at all and map directly onto Logo Studio's measurements:
- **CF-Font: blend the content of several basis fonts, weighted by a softmax over distances.**
- **FontDiffuser RSI / DG-Font: a deformation field that warps the content structure toward the reference structure.**

### Cited Findings

**FontDiffuser (AAAI 2024), checked against its code**
- **What it is.** A one-shot denoising-diffusion model with three named parts: Multi-scale Content Aggregation (MCA), Reference-Structure Interaction (RSI) and Style Contrastive Refinement (SCR). It can generate unseen characters and styles, and the README says it "can be extended to cross-lingual generation, such as Chinese to Korean" — [FontDiffuser README](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/README.md); [GitHub](https://github.com/yeungchenwa/fontdiffuser)
- **Forward pass (from `src/model.py`).** Three feature streams are computed and passed to a UNet denoiser together:
  - style features from the reference image, through the style encoder;
  - multi-scale content features of the source-font glyph, through the content encoder;
  - the reference image run through the content encoder as well, giving the reference's own "structure" features (`style_content_res_features`).

  The UNet returns the predicted noise plus an `offset_out_sum` — [model.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/model.py)
- **MCA, in plain terms (from `unet_blocks.py`, `MCADownBlock2D`).** At every down-sampling scale of the UNet, the content feature map for that scale is concatenated to the UNet's hidden state. It passes through a `ChannelAttnBlock`, a squeeze-and-excitation channel gate that decides which content channels matter at that scale. Then cross-attention to the style features follows (`style_attn(hidden_states, context=style_feature)`). The result is that coarse layout and fine stroke detail of the target letter are both injected, scale by scale — [unet_blocks.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/unet_blocks.py)
- **RSI, in plain terms (from `StyleRSIUpBlock2D` and `OffsetRefStrucInter`).** It works on the up-sampling path, at each skip connection:
  1. Cross-attention between the reference's structure features and the skip-connection features of the content. The query is projected to `2*3*3 = 18` channels per pixel, which is an (x, y) offset for each tap of a 3×3 kernel.
  2. A `torchvision.ops.DeformConv2d` uses these offsets to *resample the content skip features at displaced positions*. This is a learned local warp of the content structure toward the reference's structure.
  3. The mean absolute offset (`offset_sum`) is returned and used to penalise large warps.

  — [unet_blocks.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/unet_blocks.py); [attention.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/attention.py). Search summaries likewise describe RSI as deformable convolution handling the structural mismatch between source and reference — [search summary of the arXiv paper](https://arxiv.org/pdf/2312.12142) [snippet-level]
- **SCR, in plain terms (from `scr.py`).** A separate style-embedding network acts as a critic:
  - It is built on a frozen VGG backbone (`StyleExtractor`) with projection heads over 6 layers.
  - The generated glyph is the anchor. A glyph of the *same style* (random resized crop) is the positive. Glyphs of *other styles* are the negatives.
  - An InfoNCE contrastive loss with temperature and paired negatives pulls the output's style embedding toward the positive and away from the negatives.
  - It is pre-trained first, then used in "phase 2" training.

  — [scr.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/scr.py); [README phase 1/phase 2](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/README.md)
- **Other losses (`criterion.py`).** A VGG-16 perceptual content loss is used, computed as MSE on the first 3 VGG blocks. Training also uses classifier-free guidance dropout (`drop_prob`) — [criterion.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/criterion.py); [README](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/README.md)

**CF-Font (CVPR 2023): content fusion, checked against its code and scripts**
- **Core idea.** CF-Font does not take content from one source font. It *projects the content feature into the linear space spanned by the content features of several "basis fonts"*. The basis fonts are chosen after the base network (DG-Font-based) converges: the content features of all training fonts are clustered and the cluster centres are taken. Each target font gets fusion weights from its similarity to the basis fonts — [arXiv abstract/HTML via search](https://arxiv.org/abs/2303.14017); [CVF PDF via search](https://openaccess.thecvf.com/content/CVPR2023/papers/Wang_CF-Font_Content_Fusion_for_Few-Shot_Font_Generation_CVPR_2023_paper.pdf) [snippet-level]
- **The exact weight formula (from `cal_cf_weight.py`).** For each reference character of the target font:
  1. Compute `get_logits_dis(tgt, basis, opt='l1')`, which is the **negative mean absolute difference** between the target font's content feature and each basis font's content feature for the same character.
  2. Average over the reference characters.
  3. Divide by **temperature 0.01**.
  4. Apply a **softmax** to get one weight per basis font. The script uses **10 basis fonts** (`basis_n=10`), 80×80 images, and 16-shot data folders (`FS16`).

  Inner-product and L2 distances are also implemented as options — [cal_cf_weight.py](https://raw.githubusercontent.com/wangchi95/CF-Font/main/cal_cf_weight.py); [03d_cal_cf_weights.sh](https://raw.githubusercontent.com/wangchi95/CF-Font/main/scripts/03d_cal_cf_weights.sh)
- **Choosing the basis fonts.** Content embeddings are collected, then `scripts/basis/get_basis_simple.py` selects the 10 basis fonts by clustering. The README recommends that the basis "better contain a standard font, like `song`", and also allows manual selection — [03b_cluster_get_cf_basis.sh](https://raw.githubusercontent.com/wangchi95/CF-Font/main/scripts/03b_cluster_get_cf_basis.sh); [CF-Font README](https://raw.githubusercontent.com/wangchi95/CF-Font/main/README.md)
- **Projected Character Loss (PCL).** The 1-D projections of a glyph image (row and column ink profiles) are treated as probability distributions, and a distance between distributions is used as the reconstruction loss. This stresses the global shape more than pixel L1/L2 does. The evaluation set has 300 fonts × 6.5k characters — [arXiv via search](https://arxiv.org/html/2303.14017v3) [snippet-level]
- **Iterative Style-vector Refinement (ISR).** At inference, the style vector is polished by optimisation. The exact update rule was not retrieved — [search summary](https://www.aimodels.fyi/authors/arxiv/Weiwei%20Xu?page=2) [unverified]
- **Built on DG-Font.** CF-Font requires DCNv2 deformable convolution, and its repo has a DG-Font inference script — [CF-Font README](https://raw.githubusercontent.com/wangchi95/CF-Font/main/README.md)

**DG-Font (CVPR 2021): unsupervised, deformable**
- It is built on TUNIT. Its distinctive part is deformable convolution: per the paper, a "feature deformation skip connection" warps the content encoder's low-level features using offsets predicted from content and style. It works at 80×80 only, and DG-Font++ is planned — [DG-Font README](https://raw.githubusercontent.com/ecnuycxie/DG-Font/main/README.md). The FDSC name and details come from prior knowledge of the paper [unverified]

**DM-Font (ECCV 2020): dual memory, for compositional scripts**
- **Mechanism.** It has "memory components and global-context awareness". It targets compositional scripts in which each glyph is decomposed into components. It was evaluated on **Korean handwriting and Thai printing** fonts. For Thai, rendering errors were rectified with libraqm, a complex-shaping library — [DM-Font README](https://raw.githubusercontent.com/clovaai/dmfont/main/README.md)
- **Plain-terms mechanism.** The encoder writes the style features of each *component* seen in the references into a memory, keyed by component. To draw a new glyph, the generator reads the stored features of its components and assembles them. It needs component labels and cannot do Chinese without code changes — [unified repo README](https://raw.githubusercontent.com/clovaai/fewshot-font-generation/main/README.md); the memory details come from prior knowledge [unverified]

**LF-Font (AAAI 2021): localized, factorized**
- **Style per component.** It learns component-wise ("localized") style instead of one universal style. A target script can have many components (over 200 for Chinese), so per-component styles cannot all be seen in 8 references.
- **Low-rank factorization.** Component-wise style is written as a **product of a component factor and a style factor**. Unseen component×style combinations are filled in this way. It works with 8 references and without strokes, skeleton or location supervision — [LF-Font README/abstract](https://raw.githubusercontent.com/clovaai/lffont/main/README.md)
- It still requires component labels at generation time — [unified repo README](https://raw.githubusercontent.com/clovaai/fewshot-font-generation/main/README.md)

**MX-Font (ICCV 2021): multiple localized experts**
- **Mechanism.** A multi-headed encoder in which each head ("expert") learns to represent a different local concept, such as a left-side sub-glyph, *without explicit component-label conditioning*. Weak supervision from component and style classifiers drives the disentanglement. The experts share their first five blocks.
- **Labels.** Component labels are needed only for training, which is what enables zero-shot cross-lingual transfer (Chinese → Korean) — [ar5iv/arXiv via search](https://ar5iv.arxiv.org/html/2104.00887); [ICCV supplement via search](https://openaccess.thecvf.com/content/ICCV2021/supplemental/Park_Multiple_Heads_Are_ICCV_2021_supplemental.pdf) [snippet-level]; [unified repo table](https://raw.githubusercontent.com/clovaai/fewshot-font-generation/main/README.md)
- **Follow-up.** MX-Font++ (2025) uses heterogeneous aggregation experts and a content-style homogeneity loss, and reports gains for cross-lingual generation to low-resource languages — [arXiv 2503.02799 via search](https://arxiv.org/abs/2503.02799) [snippet-level]

**VQ-Font (AAAI 2024 per prior knowledge; README checked)**
- **Token prior.** A VQGAN is pre-trained to hold a "font token prior" in a codebook. Synthesized glyphs are then refined *through the codebook*, which snaps their features to codes learned from real strokes. This removes the "domain gap between synthesized and real-world strokes".
- **Structure-aware enhancement.** It uses the ~12 Chinese structure types (structure tags 0–11) to recalibrate fine-grained style at the structure level.
- **Reference selection.** Each content character is mapped to 3 reference characters from a ~100-character reference set (C-R mapping, after Fs-Font) — [VQ-Font README](https://raw.githubusercontent.com/Yaomingshuai/VQ-Font/main/README.md)

**IF-Font (NeurIPS 2024), full preprint read**
- **Content by description, not by image.** IF-Font *drops the source glyph image*. Content is given as an **Ideographic Description Sequence (IDS)**, a prefix-notation structural description such as ⿰犭⿱艹⿴口十.
- **Pipeline.**
  1. Reference glyphs are tokenised with a frozen VQGAN (f=8, codebook 256).
  2. An IDS Hierarchical Analysis (IHA) module encodes the target's IDS.
  3. A similarity module `Esim` scores how structurally similar each reference character's IDS is to the target's IDS.
  4. A Structure-Style Aggregation (SSA) block fuses the reference features, weighted by that similarity, into the style feature.
  5. A decoder predicts the target's VQ tokens **autoregressively (next-token prediction)**.
  6. The VQGAN decodes the tokens to an image.

  — [IF-Font preprint](https://raw.githubusercontent.com/Stareven233/IF-Font/main/data/assets/preprint.pdf); [NeurIPS page](https://proceedings.neurips.cc/paper_files/paper/2024/hash/19ded4cfc36a7feb7fce975393d378fd-Abstract-Conference.html)
- **Uses.** Users can write new IDSs to create non-existent characters, such as Japanese kokuji. The authors claim that autoregression over IDS "implicitly contains the order of writing" — [IF-Font preprint](https://raw.githubusercontent.com/Stareven233/IF-Font/main/data/assets/preprint.pdf)
- **Training set.** It trains on 3,500 common characters split in two. Using more characters, so that more components are covered, improves results — [IF-Font README](https://raw.githubusercontent.com/Stareven233/IF-Font/main/README.md)

**HFH-Font (SIGGRAPH Asia 2024, Li & Lian)**
- It is diffusion-based with component-aware conditioning. It outputs **1024×1024** glyph images so that vectorization is easy, and can give good results in as few as **one sampling step**.
- It was evaluated with a professional-designer user study against Diff-Font and FontDiffuser. The authors claim it is the first automatic generation of large-scale Chinese vector fonts at quality comparable to professional hand-made ones — [arXiv 2410.06488 via search](https://arxiv.org/pdf/2410.06488); [2025 survey via search](https://arxiv.org/html/2508.06900) [snippet-level]

### Inferences
- **What "style code" means in practice.** In every model it is a set of statistics of the references, gathered either globally (DG-Font, CF-Font) or per part (LF-Font, MX-Font, DM-Font, IF-Font). The trend since 2021 is to make style *local*: per component, per expert, or per position through attention. Global style blurs details that differ between, for example, a bowl and a tooth.
- **CF-Font is a learned version of "blend reference fonts".** The weights are just `softmax(-mean|f_target - f_basis| / T)` over the letters both share. Logo Studio can compute the same thing from its own measurements; see section 6.
- **RSI and DG-Font are a learned version of non-rigid registration.** A per-location displacement field moves content structure toward the reference's structure, and the size of the displacement is penalised.

### Gaps
- The CF-Font ISR update rule and the exact PCL distance (Wasserstein or another) were not retrieved; the paper hosts were blocked.
- The DG-Font FDSC equations, the DM-Font memory read/write details and the MX-Font number of experts were not checked against the primary text.
- The VQ-Font venue (AAAI 2024) comes from prior knowledge; the README does not state it.

---

## 2. Vector models: how they write outlines rather than pixels

### Takeaway
There are four ways vector models produce an outline:
1. **Sequence models** (FontRNN, DeepVecFont v1/v2) emit drawing commands one at a time. They are unstable, so they **sample many candidates and keep the one that best matches a parallel raster prediction**, then **refine the control points by differentiable rendering** against that raster.
2. **Shape-algebra models** (DualVector) describe a glyph as union and subtraction of closed shapes and then fit contours to a raster.
3. **LLM models** (VecGlypher) write SVG path text directly.
4. **Latent generative models** (FlowVecFont) generate in a learned latent space of outlines.

"Generate several candidates → rank against a raster or recheck → refine points toward the raster" is the most transferable pattern for a CPU tool.

### Cited Findings

**DeepVecFont (SIGGRAPH Asia 2021)**
- **Dual modality.** It uses both raster images and vector outline sequences: "image synthesis, sequence modeling and differentiable rasterization" — [arXiv 2110.06688 via search](https://arxiv.org/pdf/2110.06688) [snippet-level]
- **Refinement at test time.** The pipeline includes a pretrained neural rasterizer and an image super-resolution model. At test time it uses **diffvg** to refine the generated vector glyphs, with `--candidate_nums 20`, and has an option `init_svgbbox_align2img` to first align the SVG bounding box to the raster when they disagree — [DeepVecFont README](https://raw.githubusercontent.com/yizhiwang96/deepvecfont/master/README.md)
- **Plain-terms mechanism [unverified, prior knowledge].**
  1. Image and sequence encoders of the references are fused into one latent style code.
  2. An image decoder draws the target raster.
  3. An LSTM sequence decoder with a mixture-density output samples drawing commands.
  4. Many samples are drawn, the one closest to the raster prediction is kept, and its control points are optimised with diffvg so that its rendering matches the (super-resolved) raster.

**DeepVecFont-v2 (CVPR 2023)**
- **Candidates.** At test time it "run[s] the model for `n_samples` times to generate multiple candidates, and in each time a random noise is injected". It "currently use[s] **IOU** as the metric to pick the candidate, which sometimes cannot find the best result. You can manually check all the candidates."
- **Settings.** Defaults are 20 samples for English and 50 for Chinese; `MAX_SEQ_LEN` is 50 for English and 70 for Chinese. References are 8-shot for Chinese (`--ref_char_ids 0,1,2,3,26,27,28,29`).
- **Data prep.** It includes a "Relaxation Processing and Calculating Auxiliary Bezier Points" step.
- **Checkpoints.** English and Chinese checkpoints are released — [DeepVecFont-v2 README](https://raw.githubusercontent.com/yizhiwang96/deepvecfont-v2/main/README.md)
- **Plain-terms mechanism [unverified, prior knowledge].** The LSTM is replaced by Transformers. *Relaxation* lets the start and end points of neighbouring Bézier segments be predicted separately, with a loss that ties them back together. *Auxiliary points* are extra points sampled along each predicted Bézier curve and supervised against the ground-truth curve, so the shape is supervised, not just the control points. A context-based self-refinement module then improves the sequence.

**DualVector (CVPR 2023)**
- **Representation.** Each glyph is a **collection of closed "positive" and "negative" path pairs**: the shape is the union of positives minus negatives, so a counter is a subtracted shape. It is learned from glyph images alone, without vector supervision.
- **Contour refinement.** A refinement step "aligns the contour with an image representation" using differentiable rasterization — [arXiv 2305.10462 via search](https://arxiv.org/pdf/2305.10462) [snippet-level]
- **Pipeline (from the repo).**
  - It trains first with "latent guidance" from a reconstruction model (`generation_latent_guide.yaml`), then the full generator.
  - At test it produces an initial SVG plus a raster, then runs `post_refinement.py` (diffvg) to refine.
  - It also supports multi-reference generation and sampling new fonts.
  - It uses the DeepVecFont dataset, re-rendered at 1536×1024, and needs closed paths (a `forceZ` patch to svgpathtools) — [DualVector README](https://raw.githubusercontent.com/thuliu-yt16/dualvector/main/README.md)

**FontRNN (Computer Graphics Forum 2019)**
- **Glyphs as writing trajectories.** It treats Chinese characters as **sequences of points**, then uses an RNN with **monotonic attention** to map the trajectory of a reference-font character to the target-font trajectory. It learns from "as few as hundreds of training samples" (775 in the demo) and synthesises thousands more. The code is derived from Sketch-RNN — [FontRNN README](https://raw.githubusercontent.com/ShusenTang/FontRNN/master/README.md)
- **[unverified, prior knowledge]** A separate CNN then adds stroke contour and thickness to the generated skeleton.

**VecGlypher (CVPR 2026)**
- **What it does.** It treats glyph generation as **language modelling over SVG path tokens**. One multimodal LLM supports two modes: text-referenced (style tags plus target character) and image-referenced (reference glyph images plus target character). It outputs SVG directly in one pass, with no raster-to-vector step — [VecGlypher README](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/README.md)
- **Why general LLMs fail at glyphs.** The authors note that general LLMs that can draw icons "still struggle to draw valid glyphs", likely because font data lives in binary .ttf/.otf rather than as SVG text in pretraining corpora — [VecGlypher README](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/README.md)
- **Training data.**
  - Google Fonts; Envato Fonts for style descriptions, not released; MyFonts tags as an alternative.
  - Datasets are built for **alphanumeric** characters and **Latin diacritics**, each in absolute and relative coordinate variants.
  - A "ref_img" dataset is built, and outputs are OCR-filtered with Qwen3-VL.
  - Released weights: VecGlypher-27b-it (Gemma-3-27B base); Qwen3-4B variants are also trained — [data.md](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/docs/public/data.md); [inference.md](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/docs/public/inference.md)
- **Prompt format.** The system prompt is "You are a specialized vector glyph designer creating SVG path elements … Output ONLY valid SVG elements". An example instruction: "Font design requirements: wordspace quality, humanist sans-serif, 600 weight, calm, … Text content: X" — [inference.md](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/docs/public/inference.md)
- **Image references.** 1–8 references are rendered at 192×192, centred with uniform padding — [search snippet of arXiv 2602.21461](https://arxiv.org/abs/2602.21461) [snippet-level]
- **Evaluation.** Outputs are rendered at 192×192 and scored with image metrics using CLIP ViT-B/32, DINOv2, Inception (FID) and VGG16 (LPIPS), plus OCR and point-cloud metrics — [evaluation.md](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/docs/public/evaluation.md)
- **Reported comparison.** Clear gains over DeepVecFont-v2 and DualVector in the image-referenced mode. A third-party note says GPT-5.2 and StarVector "fail completely" — [emergentmind/papernotes via search](https://en.papernotes.org/CVPR2026/image_generation/vecglypher_unified_vector_glyph_generation_with_language_models/) [unverified secondary]

**FlowVecFont (arXiv 2611.32327, Nov 2026, Fujioka & Tanaka)**
- A Transformer VAE compresses glyph outline sequences into fixed-length continuous latent tokens. Conditional **flow matching** generates in that latent space, conditioned on class labels or reference glyphs.
- The 800M-parameter model is reported to beat DeepVecFont-v2 and DesigNet on Latin and to be competitive with the 27B VecGlypher. It was trained on 5M Google Fonts glyphs, "including non-Latin characters". It releases the TorchFont library — [search snippets / mirror sites](https://arxiv.org/abs/2611.32327) [unverified: only secondary summaries were reachable]

### Inferences
- **The vector models are Latin- (and some Chinese-) only.** VecGlypher's data scripts cover alphanumerics and Latin diacritics only. None of the vector models has shaping or contextual (init/medi/fina) awareness, so for Arabic they offer *patterns*, not usable models.
- **The reusable pattern is "make N candidates, pick by IoU with a raster, refine by fitting".** DeepVecFont-v2 openly says IoU-based picking sometimes fails. Logo Studio's recheck, built on structural measurements, is a richer ranking score than IoU.

### Gaps
- The DeepVecFont-v2 auxiliary-point and relaxation equations, the DualVector loss and the number of path pairs, and VecGlypher's quantitative tables could not be read; the hosts were blocked.
- FlowVecFont is only seen through mirrors. Whether its "non-Latin" data includes Arabic is unknown.

---

## 3. Behaviour beyond the training script (cross-lingual) and any Arabic, Indic, Thai or cursive results

### Takeaway
Cross-script results that have been reported are almost all **CJK → Korean** (MX-Font, FontDiffuser), plus FTransGAN-style Chinese↔Latin style transfer. Thai appears in DM-Font as an in-script test. No reviewed model reports Arabic, Devanagari or connected-cursive generation.

The one public Arabic few-shot effort found:
- is a 2026 data-preparation repo with **no trained model** that names MX-Font as its upstream;
- states that native MX-Font cannot take its data without audited Arabic decomposition labels;
- shows that Arabic needs *shaped contextual clusters* (HarfBuzz) as targets, not isolated glyphs.

### Cited Findings
- **MX-Font.** Trained on Chinese, it generates unseen Korean zero-shot. The authors report "especially large performance leap in the cross-lingual scenario", because the experts are not tied to target-language component labels — [ar5iv via search](https://ar5iv.arxiv.org/html/2104.00887) [snippet-level]
- **FontDiffuser.** It "can be extended to cross-lingual generation, such as Chinese to Korean" — [README](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/README.md)
- **DM-Font.** Evaluated on Korean handwriting and **Thai printing**; Thai renders were rectified with raqm, a shaping engine — [DM-Font README](https://raw.githubusercontent.com/clovaai/dmfont/main/README.md)
- **FTransGAN.** Few-shot font style transfer *between different languages* (WACV 2021); its dataset is supported by the clovaai unified repo — [unified repo README](https://raw.githubusercontent.com/clovaai/fewshot-font-generation/main/README.md)
- **IF-Font.** Restricted to CJK. The authors say it could handle other character sets "by expanding the vocabulary and incorporating relevant data" — [IF-Font preprint](https://raw.githubusercontent.com/Stareven233/IF-Font/main/data/assets/preprint.pdf)
- **Arabic, the snaiko/arabic-font-research-prep repo (status 2026-11-19).**
  - **Data:** 52 OFL Google Fonts files in 20 families; 1,872 isolated glyph crops; 1,732 HarfBuzz-shaped contextual cluster crops; episodes of 4 same-font isolated references → 1 contextual target.
  - **Model:** a separate 20.1M-parameter raster prototype trained with pixel L1 plus edge loss at 128×128. It is "not MX-Font", and **no training has been run**.
  - **MX-Font route:** "blocked by its native data contract and missing audited Arabic decomposition labels".
  - **Output:** raster only; vectorization and OpenType/GSUB are not done.

  — [snaiko/arabic-font-research-prep README](https://raw.githubusercontent.com/snaiko/arabic-font-research-prep/main/README.md)
- **Arabic GAN work.** A GAN study on Nastaliq calligraphy (datasets Nas4-60k and Nas4-60k-aug) notes that most font-generation work targets "Latin and East-Asian scripts with block letter structures … less suitable for the cursive nature of Arabic script with varying positional letterforms" — [ResearchGate entry via search](https://www.researchgate.net/publication/352832088_Few-Shot_Font_Generation_with_Deep_Metric_Learning) [unverified: the search tool attributed this to a ResearchGate page whose URL title differs; full text not seen]
- **Other recent one-shot work.** CoDeFont (arXiv 2610.21364, one-shot, multi-scale factor-specific representations) appeared in search; no script coverage was seen — [arXiv via search](https://arxiv.org/pdf/2610.21364) [unverified]

### Inferences
- **What carries across scripts.** Transfer works when the model's style unit is *not tied to the training script's component list*: MX-Font's experts and FontDiffuser's attention and deformation, as opposed to LF-Font and DM-Font component labels.
- **Arabic's specific problems.** Arabic adds two difficulties none of these models handle: (1) letter shape depends on joining position, and (2) letters connect along a baseline, so a glyph is not a self-contained box. Any borrowed idea must work on **joining-form-specific skeletons** and must keep the **connection stroke height and thickness** fixed. Logo Studio already does both.
- **The Arabic equivalent of "components".** For Arabic, these are the shared rasm skeleton classes (ب/ت/ث/ن-tooth body, ح/ج/خ, د/ذ, ر/ز, س/ش, ص/ض, ط/ظ, ع/غ, ف/ق) plus dots. This is a far smaller set than Chinese's 200+ components, so per-component style (LF-Font) is very tractable without learning.

### Gaps
- No peer-reviewed few-shot generation results for Arabic, Devanagari or connected cursive were found. The Nastaliq GAN paper could not be opened.
- Whether FlowVecFont's "non-Latin" Google Fonts data includes Arabic is unknown.

---

## 4. Evaluation: how outputs are judged and how they typically fail

### Takeaway
Standard practice:
- pixel metrics (**L1, RMSE, SSIM**)
- perceptual metrics (**LPIPS**, with VGG or AlexNet)
- distribution realism (**FID**, from Inception v3 with 2048-d features)
- a **user study**, because "aesthetics is inherently subjective"

Vector papers add IoU (to pick candidates), CLIP or DINO similarity, OCR readability and point-cloud distances.

Typical failures:
- missing or extra components (topology)
- distorted or broken strokes
- blurry thin strokes
- trouble with decorative, extremely narrow or flat, heavily curved and calligraphic styles
- domain-gap artefacts ("synthesized vs real strokes")

### Cited Findings
- **IF-Font metrics.** FID, L1, LPIPS, RMSE and SSIM plus a user study. FID uses Inception v3 with 2048-d features. The authors warn that preprocessing and metric implementation (glyph size and so on) inflate or deflate reported numbers, so they re-ran all baselines with the same data and metrics — [IF-Font preprint](https://raw.githubusercontent.com/Stareven233/IF-Font/main/data/assets/preprint.pdf)
- **IF-Font failure cases.** "fancy and irregular font styles, including those with decorations, extremely flat or narrow layouts, excessively curved strokes, and calligraphic writings". Even so, it "continues to preserve the correct character structure". VQGAN reconstruction error also limits fidelity. IHA reduces the "missing components" failure of the baseline — [IF-Font preprint](https://raw.githubusercontent.com/Stareven233/IF-Font/main/data/assets/preprint.pdf)
- **VQ-Font motivation.** Earlier methods' outputs "exhibit visible artifacts, such as missing details and distorted strokes" — [VQ-Font README](https://raw.githubusercontent.com/Yaomingshuai/VQ-Font/main/README.md)
- **VecGlypher evaluation.** Renders to 192×192; image metrics with CLIP ViT-B/32, DINOv2-base, Inception (FID) and VGG16; OCR scoring with Qwen3-VL; point-cloud evaluation utilities — [evaluation.md](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/docs/public/evaluation.md); [README repo map](https://raw.githubusercontent.com/xk-huang/VecGlypher/main/README.md)
- **DeepVecFont-v2 candidate picking.** IoU is used, which "sometimes cannot find the best result" — [README](https://raw.githubusercontent.com/yizhiwang96/deepvecfont-v2/main/README.md)
- **CF-Font metrics.** Pixel L1 is replaced by a projection-profile loss because L1/L2 under-weights global shape — [arXiv via search](https://arxiv.org/html/2303.14017v3) [snippet-level]
- **HFH-Font.** Uses a user study with professional font designers — [arXiv via search](https://arxiv.org/pdf/2410.06488) [snippet-level]

### Inferences
- **Fit for logos.** Pixel metrics need ground truth, which a logo's missing letters never have. For Logo Studio the useful analogues are:
  - CF-Font's **projection-profile** comparison (row and column ink histograms) as a cheap shape check;
  - SCR-style **"closer to the logo than to the reference fonts"** style checks;
  - **topology checks** (component count, number of holes/counters, dot count and placement), which target the most common failure, wrong topology.
- **Arabic failure risks.** Arabic logos are often decorative and calligraphic, which is exactly where IF-Font and others report failure. This argues for rule-based construction from measured parts over learned generation.

### Gaps
- The FontDiffuser, CF-Font and MX-Font numeric tables were not retrieved; the paper hosts were blocked.

---

## 5. Online and commercial tools that "write in the same style", and font identifiers

### Takeaway
Very few of these tools *generate* missing glyphs in a given style:
- **Handwriting-to-font services** (Calligraphr-type) **digitise glyphs the user drew**. They do not infer missing ones.
- **Font editors** (Glyphs, FontLab, Fontself) are drawing and assembly tools.
- **Identifiers** (WhatTheFont, WhatFontIs, Matcherator) match an image to *existing* fonts.

Arabic support in AI generators is mostly marketing claims ("YoFont"), or text-to-image calligraphy that does not produce a font. Searches found **no evidence** that WhatTheFont or WhatFontIs identify Arabic.

### Cited Findings
- **YoFont** says it builds an installable Arabic font from a text description, with a "From handwriting" route (photo of a filled sheet → font). It offers TTF/OTF/WOFF2, three weights and editable glyphs, with the first font free at 100 glyphs. Joining and ligature quality is undemonstrated — [yofont.com/arabic-font-generator via search](https://yofont.com/arabic-font-generator) [unverified vendor claim]
- **arabicfontgenerator.dev and bylo.ai "AI font generator"** were found as vendor pages; their mechanism is unknown — [arabicfontgenerator.dev](https://arabicfontgenerator.dev/); [bylo.ai](https://bylo.ai/features/ai-font-generator) [unverified]
- **Arabic "calligraphy generators"** (OpenArabic: 12 free fonts covering Naskh, Kufi, Ruqʿah, Nastaʿliq and others; Andalusi) render text as *images* in existing fonts or styles. They do not produce new fonts or infer glyphs — [OpenArabic](https://openarabic.org/arabic-calligraphy-generator/); [Andalusi](https://andalusi.app/en/features/arabic-calligraphy) [snippet-level]
- **Text-to-handwriting tools:** Handify lists Arabic RTL but only renders text with existing handwriting fonts; AssignmentAI and aitoolsynergy say Arabic is on their roadmap — [handify.in](https://handify.in/); [assignmentai.in](https://www.assignmentai.in/); [aitoolsynergy](https://aitoolsynergy.com/handwriting-generator-for-assignments/) [snippet-level]
- **Font identification.** No source confirming Arabic support in WhatTheFont or WhatFontIs was found. A research blog notes that real Arabic font-image datasets are scarce, which limits automatic Arabic font recognition — [mhmoodlan blog via search](https://mhmoodlan.github.io/blog/arabic-font-classification) [snippet-level]
- **Font-editor background for Arabic.** Contextual forms are handled through OpenType features isol/init/medi/fina, with glyph names such as `teh-arab.init`. Lam-alef is the one mandatory ligature — [FontCreator Arabic tutorial via search](https://www.high-logic.com/font-editor/fontcreator/tutorials/arabic-font-design); [Microsoft Arabic script dev](https://learn.microsoft.com/en-us/typography/script-development/arabic)
- **Prior-knowledge descriptions, not re-checked this pass [unverified]:**
  - **Calligraphr:** printable templates → scan → one glyph per cell, with optional multiple variants per character. It has no style inference of missing characters.
  - **Fontself:** an Illustrator/Photoshop extension that turns the user's drawn shapes into a font. It does not infer glyphs.
  - **Glyphs and FontLab:** professional editors. Their automation is components, smart components, interpolation/variable masters and auto-hinting/kerning, not generative drawing.
  - **Adobe:** Illustrator "Retype" identifies fonts in raster or outlined text and makes it editable, at launch for Latin.
  - **Font Squirrel Matcherator, WhatTheFont, WhatFontIs:** identify the nearest existing commercial or free font; they do not generate.

### Inferences
- **No off-the-shelf generator.** None of these tools offers "draw the missing Arabic letters in this logo's style". The useful practical pattern among them is **identify the nearest existing font, then adapt**. That is already Logo Studio's "pick a reference font by anatomy and structure" step.
- **Interpolation as a precedent.** Glyphs and FontLab interpolation between masters is the professional analogue of CF-Font content fusion. Blending compatible outlines from several fonts is standard practice, provided point structures are compatible.

### Gaps
- The Calligraphr, Fontself, Glyphs, FontLab, Adobe Retype, WhatTheFont and WhatFontIs Arabic-support statements could not be checked: the tool websites were unreachable, and searches returned nothing tool-specific.
- No Arabic-specific online font identifier was confirmed.

---

## 6. For each mechanism: can Logo Studio build a lightweight CPU version from its own measurements?

### Takeaway
Yes for most of them, because each "learned" module has a classical equivalent:
- **CF-Font content fusion** = softmax-weighted blend of several reference fonts' skeletons. Weights come from how well each font's *present* letters match the logo's measurements.
- **RSI / DG-Font deformable alignment** = non-rigid registration (thin-plate spline or coherent point drift). Fit it on the letters the logo has, apply it to the missing letter's reference skeleton, and penalise warp magnitude.
- **LF-Font factorisation** = per-component multipliers (component factor × logo style factor).
- **DM-Font memory / VQ-Font codebook** = the logo's own piece library, with snap-to-nearest-piece.
- **IF-Font IDS** = a structural recipe (rasm class + dots + joining form) used to pick which logo letters to borrow from.
- **DeepVecFont candidate sampling** = generate N variants, rank them by the recheck, refine control points by fitting to a target raster with scipy instead of diffvg.
- **SCR** = a contrastive *check*: the output must be closer to the logo's style statistics than to any reference font.
- **HFH** = render at high resolution, then vectorise.

### Cited Findings (the mechanism facts these mappings rest on)
- **CF-Font weights** = `softmax( -mean|f_target − f_basis| / 0.01 )` over 10 basis fonts, averaged across the shared reference characters. Basis fonts are chosen by clustering, ideally including one standard font — [cal_cf_weight.py](https://raw.githubusercontent.com/wangchi95/CF-Font/main/cal_cf_weight.py); [CF-Font README](https://raw.githubusercontent.com/wangchi95/CF-Font/main/README.md)
- **RSI** predicts per-pixel 3×3-kernel (x, y) offsets from the reference structure and the content features, applies them with deformable convolution, and penalises the mean absolute offset — [unet_blocks.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/unet_blocks.py); [attention.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/attention.py)
- **MCA** injects content at every scale, with channel gating — [unet_blocks.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/unet_blocks.py)
- **SCR** uses InfoNCE with same-style positives and other-style negatives over multi-layer VGG features — [scr.py](https://raw.githubusercontent.com/yeungchenwa/FontDiffuser/main/src/modules/scr.py)
- **LF-Font factorisation:** component-wise style = component factor × style factor — [LF-Font README](https://raw.githubusercontent.com/clovaai/lffont/main/README.md)
- **VQ-Font:** snap features to a codebook learned from real strokes, plus structure-type-aware recalibration — [VQ-Font README](https://raw.githubusercontent.com/Yaomingshuai/VQ-Font/main/README.md)
- **IF-Font:** a structural description replaces the source image, and references are weighted by structural similarity to the target — [IF-Font preprint](https://raw.githubusercontent.com/Stareven233/IF-Font/main/data/assets/preprint.pdf)
- **DeepVecFont-v2:** N noisy candidates, pick by IoU; **DeepVecFont v1:** refine with diffvg, align bounding box first — [DVF-v2 README](https://raw.githubusercontent.com/yizhiwang96/deepvecfont-v2/main/README.md); [DVF README](https://raw.githubusercontent.com/yizhiwang96/deepvecfont/master/README.md)
- **DualVector:** union of positive shapes minus negative shapes, then contour refinement against a raster — [DualVector README](https://raw.githubusercontent.com/thuliu-yt16/dualvector/main/README.md); [arXiv via search](https://arxiv.org/pdf/2305.10462)
- **FontRNN:** glyph = ordered point trajectory (skeleton), then stroke rendering — [FontRNN README](https://raw.githubusercontent.com/ShusenTang/FontRNN/master/README.md)
- **HFH-Font:** generate at 1024² so that vectorisation is clean — [arXiv via search](https://arxiv.org/pdf/2410.06488) [snippet-level]

### Inferences (design proposals for Logo Studio; these are our own reasoning, not sourced claims)

1. **CF-Font-style reference blending (high value, low cost).**
   - For each candidate Arabic reference font *k*, compute a distance `d_k` between the logo's measured feature vectors and font *k*'s features for the **same letters in the same joining forms**. Useful features: normalised stroke widths, contrast ratio, x-height/baseline ratios, bowl widths, tooth heights, terminal angles, curvature histograms, and the CF-style row/column projection profiles.
   - Set `w_k = softmax(−d_k / T)` and keep the top 2–4 fonts.
   - Build the missing letter's **centreline skeleton** as `Σ w_k · skeleton_k`. This requires correspondence: resample each stroke of the shared recipe by arc length to the same number of points (the "compatible masters" requirement of font interpolation).
   - Tune *T* so the weights are not degenerate. CF-Font's 0.01 is for its feature scale; ours must be scaled to our distance units. Then apply the logo's thickness law on top.
   - Precondition: references must share the letter's **topology** (same stroke recipe). Otherwise, drop that font from the blend.
2. **RSI / DG-Font-style deformable alignment = non-rigid registration (high value).**
   - Fit a smooth 2-D warp (thin-plate spline with a bending-energy penalty, or coherent point drift) that maps the reference font's skeletons of the *present* letters onto the logo's measured skeletons of the same letters. Fit per joining form, or with shared baseline anchors.
   - Apply the same warp to the reference skeleton of the *missing* letter.
   - The bending penalty plays the role of RSI's offset-magnitude loss: the larger the warp needed to fit the present letters, the less it should be trusted on the new one.
   - Use only nearby or similar letters as anchors. This is IF-Font's similarity weighting: for a missing ق, weight ف and the shared bowl classes more heavily.
3. **LF-Font factorisation as per-component multipliers.**
   - For each Arabic component class (tooth, bowl, loop, descender tail, ascender stem, dot, connection bar), estimate across several reference fonts the *ratio* of the component's measurement to the font's global measurement. For example, bowl stroke width ÷ stem width, or tail depth ÷ x-height.
   - The missing component's value = the logo's global value × the median component ratio (component factor × style factor).
   - This fills components the logo never shows, such as a descending tail when the logo has no ي/ن final.
4. **DM-Font memory / VQ-Font codebook = snap to the logo's own pieces.**
   - After constructing the new letter, replace each of its components with the **nearest matching real piece** from the logo's stroke/letter library when the match distance is below a threshold. This is quantisation to "real strokes" and removes the "synthetic vs real stroke" domain gap that VQ-Font targets.
   - This is what the existing `own_letters` route does. The literature supports making it the default whenever a piece of the same component class exists.
5. **IF-Font IDS = structural recipes.**
   - Describe each Arabic letter form as a sequence such as `[rasm-class: tooth-body][dots: 2 below][form: medial][joins: R+L]`.
   - Pick references and anchors by recipe overlap rather than by Unicode identity. This also gives a principled way to **create forms the logo lacks** from forms it has: compose the recipe, then fetch the parts.
6. **DeepVecFont candidates → rank → refine.**
   - Generate several candidates (different reference fonts or weight mixes, *T* values, warp regularisation strengths, piece choices).
   - Rasterise each, and rank by the existing recheck: thickness law, baseline and joins, topology counts, plus projection-profile and SCR-style closeness to the logo.
   - Optionally refine control points with `scipy.optimize` to minimise a chamfer or distance-transform error against a high-resolution target raster. This is the CPU equivalent of diffvg refinement; distance transforms make it smooth enough without differentiable rendering.
   - Use more than IoU. DVF-v2 states that IoU alone sometimes picks badly.
7. **SCR as a check, not a loss.**
   - Compute the new letter's style statistics: stroke-width histogram, contrast, terminal shapes, corner-rounding radius.
   - Require that its distance to the logo's statistics is smaller than its distance to every reference font's statistics, with some margin. This is a triplet test that flags letters which "look like the reference font, not the logo".
8. **DualVector union/subtraction and HFH high resolution.**
   - Build letters as unions of positive shapes (stroke bodies) minus negative shapes (counters, notches) using shapely or pyclipper boolean operations.
   - If any raster stage is used, render at ≥1024 px before tracing (potrace) to avoid blurry thin strokes.
9. **DeepVecFont-v2 auxiliary points.**
   - In the recheck and in any fitting, compare **points sampled along the curves** (for example every 1–2% of arc length), not only Bézier control points. Different control-point layouts can draw the same curve, and vice versa.
10. **MCA multi-scale content.**
    - Construct coarse-to-fine:
      1. global layout: advance width, baseline, x-height and ascender/descender from the logo;
      2. skeleton;
      3. stroke thickness;
      4. terminals and joins.
    - Re-check after each level. This mirrors MCA injecting content at every scale.

What is **not** borrowable without training:
- learned style encoders (VGG/InfoNCE features);
- diffusion or autoregressive generation;
- MX-Font's learned experts;
- the VecGlypher LLM: there are no Arabic training data, and it is 27B parameters;
- FlowVecFont.

Their role is replaced by explicit measurements plus registration and blending.

### Gaps
- No published work found validates classical (non-learned) registration or blending for *Arabic* glyph completion. The proposals above are untested reasoning based on the mechanisms.
- The temperature and number of basis fonts for a measurement-based CF-style blend must be found empirically on Logo Studio's golden-baseline logos.
