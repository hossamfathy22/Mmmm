# Arabic-specific glyph generation, calligraphy synthesis, and building a whole alphabet from a few letters (research notes, Dec 2026)

Scope note: this session's network allowed github.com, raw.githubusercontent.com and web search, but **blocked** unicode.org, wikipedia.org, arxiv.org, glyphsapp.com, design.tutsplus.com and english.arabisch.nu. Claims from those hosts come from search-result snippets only (marked "snippet"). Where a primary source could not be opened, this is flagged. To compensate, one first-hand check was run on the three OFL Arabic fonts already in the repo (Kufam, Marhey, Mirza) with fontTools, to see how real fonts reuse parts across letters (results in Q3).

---

## Q1. Arabic-specific research and open-source projects for generating glyphs and calligraphy (GAN, diffusion, handwriting synthesis)

### Takeaway
Arabic-specific generative work is thin and nearly all of it targets **handwriting words or calligraphy images**, not complete fonts. The best open project is Arabic-One-DM, a one-shot diffusion model for handwriting. It covers all four positional forms but needs a GPU and Stable-Diffusion parts. Calligraphy GANs (pix2pix, CycleGAN, StyleGAN2-ada) are raster, small-data and style-level. I found no published, open model that takes 3–8 letters of a printed or logo style and returns a full set of vector positional forms. For a CPU-only Python tool, the strongest Arabic-specific prior art is the older **concatenation / glyph-joining synthesis** line and the **stroke-annotated Calliar dataset**, not the deep generators.

### Cited Findings
**Diffusion (handwriting)**
- *One Stroke, One Shot: Diffusing a New Era in Arabic Handwriting Generation* (Abushahla, Panopio, Elfattal, Zualkernan) adapts the One-DM few-shot diffusion framework to Arabic. It generates writer-specific handwriting from **a single reference sample**. Its parts are a ResNet-18 style encoder pretrained on a synthetic dataset ("Khat²", words rendered in many fonts), an OCR/HTR network, and a **Stable Diffusion v1.5 VAE**. The repo page links to IEEE Xplore but leaves the venue and DOI blank, and states **no license**. — [GitHub: 7abushahla/Arabic-One-DM](https://github.com/7abushahla/Arabic-One-DM)
- Its training data is a merge of ALEX-U Words (25,092 words, 109 unique, 906 writers), IFN/ENIT (26,459 words, 937 unique, 411 writers), AHAWP words (8,137 / 10 unique / 82 writers) and IESK-ArDB words (2,749 / 364 unique / 18 writers). The total is about **62,437 words, 1,412 unique, 1,417 writers**. The page gives slightly different counts in places. — [Arabic-One-DM](https://github.com/7abushahla/Arabic-One-DM)
- **Positional forms:** the content glyph for every letter's isolated, initial, medial and final form is rendered from **GNU Unifont at 16×16**. To force a join, a dummy **س** is placed next to the letter. A joining heuristic with a list of non-joining letters (ا د ر و …) picks the form, and `arabic_reshaper` + `bidi` handle shaping. The evaluation words were chosen to cover all positional variants. The page shows no quantitative scores. — [Arabic-One-DM](https://github.com/7abushahla/Arabic-One-DM); search snippet of the same page
- No diffusion paper on **printed Arabic font generation** with positional forms turned up. The general font-diffusion papers found were VecFusion (vector fonts, arXiv 2312.10540), DiffCJK (2404.05212) and a Korean text-conditioned model (2504.21325), none Arabic-specific. — [VecFusion](https://arxiv.org/html/2312.10540v1), [DiffCJK](https://arxiv.org/pdf/2404.05212) (snippets)
- Recent general few-shot font-generation work (DA-Font 2025, FontAnimate ICCV 2025, GC-Font BMVC 2025, HQ-Font 2025, DRG-Font arXiv 2604.13797, CoDeFont arXiv 2610.21364) is CJK/Latin-centred. HQ-Font claims generalisation "across different linguistic scripts", but no Arabic evaluation was confirmed. — [DA-Font](https://arxiv.org/html/2509.16632), [FontAnimate](https://openaccess.thecvf.com/content/ICCV2025/papers/Fu_FontAnimate_High_Quality_Few-shot_Font_Generation_via_Animating_Font_Transfer_ICCV_2025_paper.pdf), [HQ-Font](https://www.researchsquare.com/article/rs-7876044/v1), [DRG-Font](https://arxiv.org/pdf/2604.13797) (snippets)

**GANs (calligraphy)**
- Hadj Azzem, Moussaoui, Berrimi (2023), *Arabic Calligraphy Generation Through Image-to-Image Translation Using GANs* (IEEE EICEEAI, DOI 10.1109/EICEEAI.2023.10590292). Pix2Pix and CycleGAN translate Arial-rendered text into **Ruq'ah, Diwani and Farsi**. The paired dataset was built from a book, with augmentation. The code is under the **MIT** license. The README gives no dataset size, no resolution, no positional-form handling and no numeric metrics (FID is only a tag). — [GitHub repo](https://github.com/Yousra-Chahinez/generate_Arabic_calligraphy_GANs); [ResearchGate](https://www.researchgate.net/publication/382379955_Arabic_Calligraphy_Generation_Through_Image-to-Image_Translation_Using_Generative_Adversarial_Networks_GANs)
- Ahmed & Ali (2021, 3ICT, DOI 10.1109/3ICT53449.2021.9581388) tested CycleGAN, Pix2pix and DCGAN for Arabic calligraphy generation and style transfer. One report says CycleGAN turned **skeleton letters into Naskh and Thuluth styles** and DCGAN produced realistic letters (snippet). — [Semantic Scholar](https://www.semanticscholar.org/paper/Generative-Adversarial-Networks-(GAN)-for-Arabic-Ahmed-Ali/6c2e50249eefc5557c1be7ed048c8fd60956e507)
- *Unveiling New Artistic Dimensions in Calligraphic Arabic Script with GANs* (ACM, 2024, DOI 10.1145/3664210). It uses StyleGAN2-ada on custom **Nas4-60k / Nas4-60k-aug** datasets (Nastaliq), rendered with the **Mirza** typeface in Illustrator. The authors report the network captures initial, medial and final forms "with proper connections" (snippet). This is unconditional image generation, not few-shot style transfer. — [ACM DL](https://dl.acm.org/doi/10.1145/3664210)
- Other small DCGAN letter-generation theses exist (e.g., University of Ouargla). These are lower-tier sources. — [Ouargla thesis PDF](https://dspace.univ-ouargla.dz/jspui/bitstream/123456789/21930/1/Generating%20Arabic%20Letters%20using%20Generative.pdf)

**Handwriting synthesis by concatenation, and GAN augmentation**
- Elarian et al., *An Arabic handwriting synthesis system* (Pattern Recognition 48(3), 2015). It builds words by **joining character-shape glyphs** (per positional form). Synthetic data raised word recognition by about 16%, with a top WRR of 70.13% (snippet). — [KFUPM PDF](https://faculty.kfupm.edu.sa/ee/malek/research/PR-48-3-J15.pdf); [ScienceDirect](https://www.sciencedirect.com/science/article/abs/pii/S0031320314003744)
- A two-stage GAN synthesiser generates IFN/ENIT-style text to rebalance character distributions for HTR. Its authors report around 90% word accuracy in some configurations when trained on generated text (snippet). — [PMC8802770](https://pmc.ncbi.nlm.nih.gov/articles/PMC8802770/)
- No KHATT- or Muharaf-based **generation** model was found. Work on those datasets is recognition, for example HATFormer (CER 8.6% on Arabic-only Muharaf). Muharaf has 24,495 transcribed historical line images. — [HATFormer](https://arxiv.org/html/2410.02179.pdf), [Muharaf/KHATT warm-up study](https://arxiv.org/html/2608.22316) (snippets)

**Datasets relevant to letter structure**
- **Calliar** (ARBML) is an **online** (stroke-sequence) Arabic calligraphy dataset with 2,500 JSON samples. Splits: train 2,000 samples / 6,065 words / 24,722 chars / 36,561 strokes; valid 250 / 738 / 2,946 / 4,410; test 250 / 753 / 3,052 / 4,601. It is annotated at stroke, character, word and sentence level. Composite letters (e.g., ت) are mapped to **primitive strokes** (`chars.py`). It also comes as an RDP-simplified `.npz`. License **MIT**. No generation baseline. Positional-form labels are not described. — [GitHub ARBML/Calliar](https://github.com/ARBML/Calliar); [paper arXiv 2106.10745](https://arxiv.org/pdf/2106.10745)
- HICMA (styles incl. Thuluth, Diwani, Muhaqqaq, Naskh, Kufic) and DuwatBench (1.27K samples, six styles, Thuluth/Diwani-heavy) are for identification and evaluation, not generation. — [HICMA ACL 2023](https://aclanthology.org/2023.arabicnlp-1.3.pdf), [DuwatBench](https://arxiv.org/pdf/2601.19898) (snippets)

### Inferences
- None of the deep models fits "3–8 logo letters → rest of the alphabet as vector strokes, Python, CPU". Arabic-One-DM is the closest in spirit: one-shot, handles positional forms and joins. But it outputs raster handwriting, needs SD-VAE/GPU, has no stated license, and was trained on handwriting, not geometric or logo lettering. GAN works are raster, style-level and data-hungry.
- Two pieces of Arabic-specific prior art are worth borrowing. First, the **content-glyph conditioning** trick: render each positional form from a neutral font, forcing joins with a dummy س. This is exactly what Logo Studio's reference-font centre-lines already do. Second, **concatenation synthesis**: per-form glyph library + join rules (Elarian 2015). That is Logo Studio's current architecture, so the field offers no better non-learned method to switch to.
- Calliar's stroke-level primitives (MIT) could seed a **stroke-decomposition table** (letter → ordered primitive strokes). Its labels were not verified here.

### Gaps
- Could not open arXiv to confirm the Arabic-One-DM paper's arXiv id, venue and metrics. The GitHub page lists none.
- No paper found on Arabic **vector** font generation, or few-shot printed Arabic font completion, with positional forms. This may exist on arXiv but could not be searched directly ("ArabicDiffusion" gave no hits).
- Nas4-60k availability and license not confirmed.

---

## Q2. Rasm (dotless skeleton) families per positional form, and where isolated/final forms differ

### Takeaway
The 28 letters reduce to about **18–19 skeletons**. Unicode encodes these as **joining groups** in ArabicShaping.txt. In **initial/medial** position the skeletons merge further. ب ت ث ن ي (and ئ) become one "tooth" shape, and ف ق become one "head". They split again in **final/isolated** position, where ن gets a bowl, ي/ى a returning tail, and ق a deep bowl. Right-joining letters (ا د ذ ر ز و ة) have only isolated and final forms.

### Cited Findings
- Unicode ArabicShaping-19.0.0 assigns each letter a **joining type** (D = dual-joining, R = right-joining, U = non-joining, C = join-causing) and a **joining group** "based schematically on character names". For U+0621–064A: — [ArabicShaping.txt (Unicode 19.0, via GitHub mirror)](https://raw.githubusercontent.com/unicode-org/unicodetools/main/unicodetools/data/ucd/dev/ArabicShaping.txt)
  - ALEF (R): ا آ أ إ
  - BEH (D): ب ت ث (ت is named "DOTLESS BEH WITH 2 DOTS ABOVE", ث "… 3 DOTS ABOVE")
  - NOON (D): ن (its own group)
  - YEH (D): ي ى ئ (ئ = "DOTLESS YEH WITH HAMZA ABOVE")
  - HAH (D): ج ح خ
  - DAL (R): د ذ
  - REH (R): ر ز
  - SEEN (D): س ش
  - SAD (D): ص ض
  - TAH (D): ط ظ
  - AIN (D): ع غ
  - FEH (D): ف, and QAF (D): ق (separate groups)
  - KAF (D): ك
  - LAM (D): ل
  - MEEM (D): م
  - HEH (D): ه, and TEH MARBUTA (R): ة (separate group)
  - WAW (R): و ؤ
  - Hamza ء: U, no group. Tatweel ـ: C.
  - (Persian/Urdu extras: GAF, FARSI YEH.)
- About 18 base shapes underlie the 28 letters, with dots distinguishing them. — [Jaber the Typesetter](https://jaber.ca/an-arabic-logotype-drawn-from-the-latins-own-strokes/) (snippet); Tuts+ anatomy lesson: "28 letters vs 18 distinct letterforms" — [Tuts+](https://design.tutsplus.com/tutorials/creative-arabic-calligraphy-anatomy-of-the-letterforms--cms-22320) (snippet)
- "When isolated and in the final position, the 18 letters are visually distinct. However, in the initial and medial positions, certain letters that are distinct otherwise are not differentiated visually." Noon's initial/medial forms "should look exactly like those of a dotless bāʾ while the isolated and final forms should look like those of a dotless nūn" (Wikipedia *Rasm*, snippet; page blocked). — [Wikipedia: Rasm](https://en.wikipedia.org/wiki/Rasm)
- Rasm is used in NLP: *Dotless Arabic Text for NLP* (Computational Linguistics 2025) and the `tnqeet` tool add or remove dots. Their mapping tables could not be opened (arXiv blocked). — [ACL Anthology CL 2025](https://aclanthology.org/2025.cl-2.5.pdf), [GitHub MagedSaeed/tnqeet](https://github.com/MagedSaeed/tnqeet)
- **First-hand verification in real fonts** (fontTools on the repo's OFL test fonts; script reads cmap + GSUB `isol/init/medi/fina` and lists composite components). Files: `/home/user/Mmmm/logo_studio/tests/data/{Kufam,Marhey,Mirza}.ttf`
  - **Marhey and Kufam** build ب ت ث in **all four forms**, plus **ن and ي in initial/medial**, from one dotless-beh component (`uni066E`, `.init`, `.medi`, `.fina`) plus a dot component.
  - **Final/isolated ن** uses `uni06BA` (ں, dotless noon) + dot. Final/isolated ي uses `uni0649` (ى) + two dots. So these three really do split in final/isolated forms.
  - **ق initial/medial** = dotless-feh `uni06A1.init/.medi` + two dots (the same head as ف). **ق final/isolated** = dotless-qaf `uni066F` (ٯ) + two dots, a separate deep bowl.
  - ش = س + three dots, ض = ص + dot, ظ = ط + dot, غ = ع + dot, خ = ح + dot, ج = ح + dot (Marhey/Kufam), ذ = د + dot, ز = ر + dot. This holds in every form where the font composes it.
  - Composite share of the 100 positional glyphs of the 28 letters: Marhey 56/100, Kufam 49/100. Mirza: 26 of 70 positional glyphs found via single substitutions. Mirza builds most initial/medial forms by another lookup type, so its count is lower.
  - Dots: Marhey reuses `dotabovear` 28×; Kufam reuses `dotabove_ar` 21× and `dotar` 8×.

### Inferences
- **Practical skeleton table for Logo Studio** (dots handled separately). Each row lists one skeleton and the letters it yields:
  - Initial/medial: tooth = {ب ت ث ن ي ئ}; {ج ح خ}; {س ش}; {ص ض}; {ط ظ}; {ع غ}; head = {ف ق}; {ك}; {ل}; {م}; {ه}.
  - Isolated/final:
    - {ب ت ث} share one form.
    - ن is its own bowl, ى/ي its own tail, ف and ق differ.
    - {ج ح خ}, {د ذ}, {ر ز}, {س ش}, {ص ض}, {ط ظ}, {ع غ} each share a skeleton.
    - ة = final/isolated ه skeleton + two dots. Visual convention, not stated by Unicode, which gives it its own group: inferred.
    - ا, ك, ل, م, و each stand alone.
- So one designed **initial or medial ب** in a logo yields **12 positional glyphs** for free (ب ت ث ن ي × init/medi, plus ب ت ث fina/isol if the logo has a final ب), provided dots are generated from the logo's measured dot size and gap. Each dotted pair (س/ش, ص/ض, ط/ظ, ع/غ, ح/ج/خ, د/ذ, ر/ز) is free once one member is known.
- Regional caveat: Maghrebi convention puts ف's dot below and ق's one dot above. Rasm families stay the same but the dot recipe changes. (Common knowledge, not sourced here: flag.)

### Gaps
- Could not open Wikipedia's *Rasm* table or Unicode Core Spec ch. 9 to quote the canonical per-position rasm chart. The per-position grouping above is assembled from ArabicShaping groups, the Wikipedia snippet and the fontTools check.
- Ligature behaviour (لا, لم, لح, and stacked Naskh/Thuluth forms) changes skeleton sharing and is not covered.

---

## Q3. Shared components across letters (tooth, bowl, loop/eye, alif upright, heads) and how fonts and tools exploit them

### Takeaway
Type designers treat Arabic as **a small set of bodies (heads) and tails** plus dots. Design a **core group** of letters that holds every building block (alif, nun bowl, waw loop, dal, jim, mim, sin teeth, sad loop, ain head, kaf), then derive the rest. Open fonts confirm this only at the **letter-skeleton + dots** level (composite glyphs). Sub-letter part sharing (tooth, bowl, loop) is a **design discipline**: in compiled fonts these parts are redrawn, not stored as components.

### Cited Findings
- Tuts+ "Creative Arabic Calligraphy" series, via search snippets (pages blocked):
  - "The building blocks of the alphabet, the bodies and tails, are few in number, and in theory it's enough to design them to have the full alphabet. In practice, I don't recommend working on them as disembodied parts… work on a core group of letters that together contain all of these building blocks."
  - Assignment of blocks: **Dal = box and hook; Nun = bowl; Waw = loop and half-bowl; Jim = notch and returning tail; Mim = specialised loop with short/undefined tail.**
  - "**Sîn** is made up of… three teeth, the last of which flows right into a bowl. It can even be said that it's made of **two teeth plus a whole Nûn**." Also: "any letter that has a bowl will follow the shape of the Nûn."
  - "**Lam** is… basically an **Alif attached to a Nûn**", and it is one of only two letters as tall as the alif.
  - Nun is "a tooth in its connected form."
  - Waw and Ra tails are not true descenders.
  - "The width of the Alif defines our measuring unit."
  - [Tuts+ Designing the Letters](https://design.tutsplus.com/tutorials/creative-arabic-calligraphy-designing-the-letters--cms-23037), [Tuts+ Anatomy](https://design.tutsplus.com/tutorials/creative-arabic-calligraphy-anatomy-of-the-letterforms--cms-22320)
- TypeTogether's Arabic type anatomy proposes standard part names drawn from human anatomy: **head, body, eye, tooth, neck, cup**. It notes that calligraphy books use inconsistent terms. — [TypeTogether: Arabic type anatomy](https://www.type-together.com/arabic-type-anatomy) (snippet)
- An Arabic type-classification thesis (OCAD) defines **bowl** as "the elliptical or round stroke… such as in Haa ح and Ayn ع" and **loop** as the part that encloses a counter. It notes that designers commonly start with free-standing (isolated) letters and derive the others. — [Abu-Shaqra, OCAD MDes 2020](https://openresearch.ocadu.ca/id/eprint/3076/1/Abu-Shaqra_Darin_2020_MDes_INCD_MRP.pdf) (snippet)
- In digital type, "components… are pen strokes that are used to create several letters". — search snippet, [Jaber the Typesetter](https://jaber.ca/an-arabic-logotype-drawn-from-the-latins-own-strokes/). That article describes building an Arabic logotype from a Latin logo's own strokes, which is close to Logo Studio's problem.
- PANOSE-A (Janbi) classifies Arabic fonts by design characteristics. It is a potential measurement vocabulary for matching a logo to a reference font. — [core.ac.uk PDF](https://pdf.core.ac.uk/corefilesystem/pdf/340/211519310.pdf) (snippet)
- Thomas Milo (DecoType) defines an **archigrapheme** as "the common element(s) between two or more graphemes, minus the marker(s) that disambiguate them." DecoType's ACE (Arabic Calligraphic Engine, later Tasmeem in InDesign ME) is built on an explicit "script grammar". — [Nuqta: Arabic Script Tutorial](https://www.nuqta.com/kb/arabic-script-tutorial), [Milo, TUGboat 24:3](https://www.tug.org/TUGboat/tb24-3/milo.pdf), [Graphemic ambiguous queries (LT-DHA 2019)](https://aclanthology.org/W19-9001.pdf) (snippets)
- Amiri (Khaled Hosny):
  - revival of the 1905 Bulaq/Amiriya Naskh
  - sources moved to **Glyphs format** in v0.900 (2022), no longer FontForge
  - all forms of U+06BA (ں) are dotless
  - development considered complete at v1
  - OFL
  — [Amiri NEWS.md (CTAN)](https://tug.ctan.org/fonts/amiri/NEWS.md), [aliftype/amiri](https://www.github.com/aliftype/amiri). Its source component structure could not be inspected: the GitHub API was not enabled for that repo in this session.
- First-hand check (see Q2): Kufam, Marhey and Mirza use components for **dotless skeleton + dot glyph**, not for sub-letter parts. In all three, ل, ك, م, ه, ع, ص, ط, س and ح are simple outlines, not composites. Paths as in Q2.

### Inferences
- **A component inventory usable by Logo Studio** (synthesised from the sources above; no single published canonical inventory was found):
  1. **Alif upright**: reused as the upright of ل, ك (Naskh), ط/ظ, and the stems of initial/medial ل and ك.
  2. **Tooth (sinn)**: ب-family init/medi, ن/ي init/medi, the teeth of س/ش, ئ.
  3. **Nun bowl**: ن final/isolated. Also the tail of final/isolated س/ش, ص/ض, ل, and (deeper) ق. Final ي/ى is a returning-tail variant.
  4. **Loop/eye on the baseline**: ف/ق head (init/medi), و/ؤ head, م head. The ص/ض and ط/ظ loop is a flattened horizontal variant.
  5. **Hah/jim body** (notch + returning tail): ج ح خ. The ع/غ head is a related open "cup/eye".
  6. **Dal box/hook**: د ذ. Also the base for initial ك in some Kufi styles (inferred).
  7. **Reh tail**: ر ز, and the tail of و.
  8. **Heh forms**: ه in all four positions, and ة in final/isolated.
  9. **Dots**: one dot glyph, laid out as 1, 2 horizontal, 2 vertical or 3, above, below or centred.
- Practical consequence:
  - Given a logo with, say, **ن fina + ب init + و + ا**, Logo Studio can supply the bowl, tooth, loop and upright. That covers ب-family, ن, ي init/medi, ف/ق init/medi (loop + connector), ل (alif + bowl), س/ش (teeth + bowl), ص/ض fina (flattened loop + bowl), with dots from the measured dot.
  - Missing blocks (hah body, ain head, kaf, mim, heh) still need the reference-font centre-line route.
- This matches the Tuts+ advice: the "core letters" to request from a designer, or to prefer when choosing what to extract, are roughly **ا ب ن و د ج م س ص ع ك ه**. With these, every block is covered.

### Gaps
- No published, authoritative **component inventory of Arabic script** (letter → parts with geometry) was found. TypeTogether, Tuts+ and Milo give the vocabulary but not a machine-readable table.
- Could not verify how Noto Naskh/Kufi or Amiri sources use Glyphs smart components or FontForge references for sub-letter parts (GitHub API and glyphsapp.com blocked).
- No source found on Kufi **geometric** (grid) construction rules for the component set.

---

## Q4. Proportion systems: Ibn Muqla's dot (nuqta) system, and whether a few measurements predict the rest

### Takeaway
Classical "proportioned script" (al-khatt al-mansub) rests on three units: the **rhombic dot** made by the pen nib, the **alif height** in dots, and a **circle whose diameter equals the alif**. Every letter is then sized against them. Sources disagree on exact dot counts (Naskh alif about 5, up to 7; Thuluth about 7; Muhaqqaq about 8–9), and I found no reliable per-letter width table online. So "measure dot + alif in the logo, predict everything else" is supported **in principle** for calligraphic Naskh/Thuluth logos. The per-letter coefficients would have to come from a reference font or manual, not from a public table.

### Cited Findings
- Ibn Muqla's system reduces lettering to three measurements: the dot (rhombic, made by the nib), the alif height, and a circle with diameter equal to the alif height. Letter proportions are measured in dots, and the circle checks curves. Attribution is debated: he or his brothers originated *al-khatt al-mansub*, perfected by Ibn al-Bawwab. — [New Lines Magazine](https://newlinesmag.com/essays/calligraphy-as-identity-defining-arabness-in-script/), [Wikipedia: Ibn Muqla](https://en.wikipedia.org/wiki/Ibn_Muqla) (snippets)
- Alif height varies by source. Naskh "about five dots"; "typically 5 to 7"; a university document says "7 dots high and 1 dot wide" (internally inconsistent). Wikipedia: "usually between five and ten dots, depending on the script". Thuluth 7 vs Muhaqqaq 8–9 (Grokipedia, low reliability). Alif width = 1 dot. — [Kalimah Center: Naskh](https://kalimah-center.com/naskh-arabic-calligraphy/), [UAC document](https://uacalligraphy.ac/web/content/10810?unique=download%3Dtrue&access_token=19d79793-3ed0-499c-9978-70a9c60421cf), [Wikipedia: Naskh](https://en.wikipedia.org/wiki/Naskh_(script)), [Grokipedia: Muhaqqaq](https://grokipedia.com/page/Muhaqqaq) (snippets; conflicting)
- "The width of the ba, the depth of the nun, and the curve of the ha all relate back to these units", but no numeric values are given. — [Kalimah Center: Arabic alphabet calligraphy](https://kalimah-center.com/arabic-alphabet-calligraphy/) (snippet)
- A paper on the mathematics of the alif's proportions exists: *Mathematical concepts in Arabic calligraphy: The proportions of the ʾAlif*. — [ResearchGate](https://www.researchgate.net/publication/341718553_Mathematical_concepts_in_Arabic_calligraphy_The_proportions_of_the_Alif) (not opened)
- Arabisch.nu cites Khatibi & Sijelmassi's *The Splendour of Islamic Calligraphy* for alif-unit proportions (page blocked). — [arabisch.nu](https://english.arabisch.nu/alif-unit-proportion/)
- The Tuts+ series uses "the width of the Alif" as the measuring unit for modern display lettering, and has a separate "Proportions and spacing" lesson (blocked). — [Tuts+ Proportions & Spacing](https://design.tutsplus.com/tutorials/creative-arabic-calligraphy-proportions-and-spacing--cms-22732) (snippet)

### Inferences
- For Logo Studio: the logo's **pen thickness ≈ 1 dot**, and its **alif/lam height in pen widths** play the role of the nuqta ratio. Measure **alif_height / dot** in the logo, then compute every letter's height, width and descender depth from a **reference font normalised to the same ratio**. In practice this is a per-letter "dot-unit" table derived automatically from the chosen reference font. It is a defensible, traditional rationale for the current approach of scaling reference centre-lines to the logo's levels.
- This works for pen-made (Naskh/Thuluth/Ruq'ah-like) logos. Geometric Kufi and modern display logos do not follow nuqta proportions, so the logo's own measured levels (baseline, tooth height, x-height-like "body", ascender, descender) are the better predictor.

### Gaps
- No reliable per-letter dot table (e.g., "ب = N dots wide") for Naskh, Thuluth or Ruq'ah was found online. Printed manuals (Hashem al-Baghdadi's *Qawa'id al-Khatt al-'Arabi*; Khatibi & Sijelmassi) are the likely sources but could not be checked.
- Ruq'ah's proportion system: no source found.

---

## Q5. Kashida/joins and rules for building positional forms

### Takeaway
Rules for positional forms are formalised in **joining types** (Unicode) and **OpenType features** (`isol/init/medi/fina`). Rules for **kashida** (elongation) are style-specific and poorly documented. Building forms from the isolated form ("cut the tail, add an exit; add an entry") is design practice, not a written standard.

### Cited Findings
- OpenType Arabic shaping maps the four forms to features `isol`, `init`, `medi`, `fina` per joining type. — [Microsoft: Developing OpenType Fonts for Arabic Script](https://learn.microsoft.com/en-us/typography/script-development/arabic) (snippet)
- Joining types (Unicode 19.0): D letters take all four forms; **R letters (ا د ذ ر ز و ة + hamza-carriers أ إ آ ؤ) only join to the preceding letter**, so they have isolated and final forms only. ء is non-joining. Tatweel ـ is join-causing. — [ArabicShaping.txt](https://raw.githubusercontent.com/unicode-org/unicodetools/main/unicodetools/data/ucd/dev/ArabicShaping.txt)
- Arabic-One-DM forces each form by placing a dummy **س** beside the letter. A practical way to extract init/medi/fina centre-lines from any reference font. — [Arabic-One-DM](https://github.com/7abushahla/Arabic-One-DM)
- OpenITI `contextual_forms` (Python) converts letters to and from their Presentation-Forms-B code points. Useful as a lookup table. — [GitHub OpenITI/contextual_forms](https://github.com/OpenITI/contextual_forms) (snippet)
- Kashida:
  - Arabic justification lengthens letters (kashida/madd/tatwil) rather than widening spaces.
  - "The rules for kashida insertion are to an extent style-specific." Naskh vs Nastaliq differences are poorly documented.
  - aliftype's **Raqim** kashida library ships 4 built-in patterns: 3 Arabic (Naskh, Nastaliq, simple-forms) + 1 Syriac. One widely used rule set traces to Microsoft's IE CSS justification rules, believed to come from Al-Ahram newspaper composers of the 1950s–60s.
  - Scribes had more alternatives than computer kashida (e.g., swash or alternate forms).
  - [Reading TypoArabic: On Arabic justification](https://research.reading.ac.uk/typoarabic/on-arabic-justification-part-1/), [Aliftype: Introducing Raqim Kashida](https://aliftype.com/blog/introducing-raqim-kashida/english), [On Arabic Justification PDF](https://centaur.reading.ac.uk/91240/8/On%20Arabic%20Justification.pdf) (snippets)

### Inferences
- Derivation rules suitable for Logo Studio, synthesised from the fonts and part vocabulary above and verified only loosely:
  - **Initial** = isolated body with its tail/bowl removed, plus an exit stroke on the baseline joining leftward. For the ب family this leaves just a tooth. ن and ي become a tooth too.
  - **Medial** = entry stroke + body + exit stroke.
  - **Final** = entry stroke + isolated body + tail.
  - For R-type letters the final form is the isolated form plus an entry stroke.
  - Bowl letters (ن س ص ق ل ي) keep the shared bowl/tail only in final/isolated forms.
- The connector's height and thickness should come from the logo's measured baseline stroke and kashida thickness (the logo's horizontal pen thickness). Kashida length is a free parameter, and the logo's own joins give its range.

### Gaps
- No authoritative written source found for "derive positional forms from the isolated form" as a rule set. The Microsoft and Glyphs Arabic tutorials probably cover it but could not be opened.
- The letter-level list of which joins accept kashida (per Naskh rule set) was not retrieved. Raqim's source on GitHub (aliftype) would have it.

---

## Q6. Open Arabic font corpora for learning letter relationships

### Takeaway
Google Fonts is the practical corpus: dozens of **OFL** Arabic families, readable in Python with fontTools. One third-party count gives 58 families with the Arabic subset as of Oct 2026. Positional forms are recoverable from cmap + GSUB (`init/medi/fina`), and composite structure shows which letters each font builds from shared skeletons.

### Cited Findings
- Google Fonts lists about 1,959 families, **58 with the Arabic subset**, per a third-party check on 30 Oct 2026. This is unverified: not an official figure. — search snippet, [Lilach Bullock](https://www.lilachbullock.com/where-to-get-free-arabic-fonts/)
- **Noto Naskh Arabic** (modulated "serif" Naskh, about 1,598 glyphs per Google; counts vary) and **Noto Kufi Arabic** (unmodulated Kufi, 733 glyphs, multiple weights) are both **OFL**. — [Google METADATA Noto Naskh](https://raw.githubusercontent.com/google/fonts/2796410152d4f9524b68ed46e69c1b60f8e0f7c3/ofl/notonaskharabic/METADATA.pb), [METADATA Noto Kufi](https://raw.githubusercontent.com/google/fonts/2796410152d4f9524b68ed46e69c1b60f8e0f7c3/ofl/notokufiarabic/METADATA.pb), [Fontsource Noto Kufi](https://fontsource.org/fonts/noto-kufi-arabic/about) (snippets)
- Other commonly used Google Arabic families include Amiri, Noto Sans Arabic, El Messiri, IBM Plex Sans Arabic, Cairo and Reem Kufi. — [Lilach Bullock](https://www.lilachbullock.com/where-to-get-free-arabic-fonts/), [Google Fonts: Reem Kufi](https://fonts.google.com/specimen/Reem+Kufi/about) (snippets)
- Amiri: OFL; Glyphs-format sources since v0.900. — [Amiri NEWS](https://tug.ctan.org/fonts/amiri/NEWS.md)
- The repo already holds **Kufam, Marhey, Mirza** test fonts. The fontTools component extraction works on them (Q2). Script logic: read `cmap`, collect `GSUB` single substitutions under `init/medi/fina/isol`, and for each glyph list `glyf[g].components`. Scratch script location: `/tmp/claude-0/-home-user-Mmmm/039d9313-867b-5a26-a74d-07f8024a7ca0/scratchpad/comp/comp.py`.
- Typotheque and Luc Devroye's index list commercial and free Arabic families, useful for style coverage but mostly not open. — [Luc Devroye: Arabic](https://luc.devroye.org/arab.html), [Typotheque Arabic](https://typotheque.com/fonts/arabic) (snippets)

### Inferences
- A CPU-friendly "letter-relationship model" can be learned **from Google Fonts' OFL Arabic set**:
  - For each font, extract centre-lines per positional form.
  - Normalise by pen width and alif height (Q4).
  - Fit, per target letter, a regression from the features of the letters a logo *does* have (tooth height, bowl depth/width, loop size, alif height, dot size and gap, lean) to the missing letter's parameters.
  - Composite data identifies exact-sharing pairs (rasm families) that need no model.
- About 58 fonts is small for deep learning but plenty for per-letter linear or PCA models and nearest-font retrieval, which Logo Studio already does for reference-font choice.

### Gaps
- The official count of Arabic families on Google Fonts and the license of every family were not confirmed. Most are OFL; some Google families are Apache/UFL, so check each METADATA.pb.
- Did not verify whether Kufam, Marhey and Mirza are OFL in the copies held in the repo (they are Google Fonts families, likely OFL: flag).
