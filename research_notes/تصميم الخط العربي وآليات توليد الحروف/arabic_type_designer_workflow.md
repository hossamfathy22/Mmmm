# How Professional Arabic Type Designers Build a Full Typeface (and Extend a Wordmark into an Alphabet)

> **Method note (read first).** In this session every page fetch failed with DNS blocks: glyphsapp.com, type-together.com, typotheque.com, khtt.net, commarts.com and design.google could not be reached. All "Cited Findings" below come from **search-engine result summaries** of the cited URLs, not from reading the full pages. The URLs are real search hits. The wording in the summaries can be paraphrased, so a claim that matters to the software should be re-checked against the page once those hosts are allowed. Anything I add from my own background knowledge is labelled **[UNVERIFIED – from memory]**.

## Q1. Which letters are drawn first (control/key glyphs), and in what order is the rest derived?

### Takeaway
Practitioners start from a small "decision set" built around the **beh boat (ٮ dotless beh)**, which acts like Latin "n". They add **alef** (sets the ascender) and **hah** (sets the descender/bowl), for about five letters in total, and treat the **medial beh** as the spacing reference. The rest of the alphabet is built by reusing shared dotless skeletons (rasm groups) as components and adding dots and marks separately.

### Cited Findings
- Azza Alameddine (TypeTogether, Bree Arabic) "usually start[s] with five letters in Arabic"; the most important is **beh**, "the equivalent of an n … in Latin." In its isolated form it "looks like a boat, it's an elongated shape and this letter sets a lot of the proportions for the future letters." — [TypeTogether interview: Azza Alameddine](https://www.type-together.com/interview-azza-alameddine); [TypeTogether blog: Learn the essence of each letter](https://www.typetogether.com/blog/azza-alameddine-learn-the-essence-of-each-letter)
- The other named starting letters are **alef** (ascender) and **hah** (descender). "Within these five glyphs, you try to cover most of the decisions in your typeface." The search summary does not name the remaining two of the five. — [TypeTogether interview](https://www.type-together.com/interview-azza-alameddine)
- "The **medial form** is very important because it sets the **spacing** of the typeface … in Arabic spacing is within the letter. Unlike Latin, spacing is not just set in units." — [TypeTogether interview](https://www.type-together.com/interview-azza-alameddine)
- In the Glyphs tutorial, the first glyph drawn is the **dotless beh**, and the entry/exit anchors go on it, "since the other connecting letters reuse that shape as a component." Changes to it "shine through immediately to the medial forms of beh, teh, noon, and others." — [Glyphs: Creating an Arabic font](https://glyphsapp.com/learn/arabic)
- An academic model of detachable shapes treats **Baa (U+0628) as the first shape designed**. — search summary pointing to [Anatomy of an Arabetic Type Design (CUNY Academic Works)](https://academicworks.cuny.edu/cgi/viewcontent.cgi?params=/context/bb_pubs/article/1049/&path_info=anatomy_arabetic.pdf) (attribution of this exact claim to this PDF is uncertain; the summary did not name which result it came from)
- **Skeleton (rasm) groups:** with dots and marks removed, about **18 base shapes** build all 28 letters. Groups include Bāʾ (ب ت ث), Jīm (ج ح خ), Sīn (س ش) and Fāʾ (ف ق). — [Qalam: Rasm](https://qalam.design/entry/rasm-skeleton); [Qalam visual guide](https://qalam.design/)
- Medial ـبـ ـتـ ـثـ ـنـ ـيـ have the same skeleton, so they differ only by dots. The rasm has 18 elements, not counting lam-alif, which is treated as its own unit. — [Wikipedia: Rasm](https://en.wikipedia.org/wiki/Rasm) (search summary)
- Sīn is described as "a baseline with three short vertical teeth rising above," and shīn is the same skeleton plus three dots. — [Grokipedia: List of Arabic letter components](https://grokipedia.com/page/List_of_Arabic_letter_components) (AI-generated encyclopedia, low authority)
- A software implementation (meanderaw PR) draws **every letter's dotless skeleton in all four positional forms**. It names stems as skeleton-group plus form (e.g. `behInitial`) and redrew any forms whose first drafts "shared ink" with other forms. — [GitHub PR #1206](https://github.com/Organizzolini/codebase/pull/1206)
- FontCreator's Arabic tutorial: sketch the letter body, convert it to contours, then draw **marks such as dots as separate glyphs placed with mark anchors**. Ligatures are separate glyphs named with underscores (e.g. `lam_alef`) so the feature code can be generated. — [High-Logic: Arabic font design (Erwin Denissen, 2020)](https://www.high-logic.com/font-editor/fontcreator/tutorials/arabic-font-design)
- Lam-alef ligatures are **mandatory** in Arabic OpenType fonts. — [Microsoft: Developing OpenType fonts for Arabic script](https://learn.microsoft.com/en-us/typography/script-development/arabic)
- A calligraphy-learning exercise suggests drawing the missing letters by "inferring their shape from the other letters, as they are made up of parts that can be found in them." — [Tuts+: Creative Arabic Calligraphy – Designing the Letters](https://design.tutsplus.com/tutorials/creative-arabic-calligraphy-designing-the-letters--cms-23037)
- **[UNVERIFIED – from memory]** Typical derivation chains in practice:
  - dotless beh (medial/initial) → tooth reused for ـنـ ـيـ ـتـ ـثـ and for sīn's three teeth;
  - final/isolated nūn bowl (ں) → reused as the tail of final ل, ق, ي (and of ص/ض/س in some designs);
  - alef stem → stem of ل, ك, ط/ظ;
  - hah/jīm bowl → ع/غ lower bowl in some designs;
  - ص/ض counter → ط/ظ body;
  - ف/ق head → و/م-type loops (sizes differ);
  - ر → ز, و-tail.
  The common sequence for a test set is beh, alef, nūn, hah, dal, reh, sīn, ʿayn, mīm, wāw, yeh, then heh in all its forms. None of these is a sourced statement.
- **[UNVERIFIED]** The test words "هبنا" and "منهم" from the brief did **not** appear in any source found. A search for them as proof words returned nothing. — (negative result, [search attempt summary; e.g. Luc Devroye Arabic page](https://luc.devroye.org/arab.html))

### Inferences
- For Logo Studio, a minimal "control set" fits practice: **boat/tooth (ٮ in init/medi/fina/isol), alef, a deep bowl (ح or ن), plus the medial form as spacing reference**. If a logo is missing one of these, recover it before drawing anything else.
- Glyph generation should be organised by **rasm group × positional form**. Draw or derive one skeleton per group, then add dots as separate mark glyphs with anchors. This mirrors both Glyphs' component workflow and the rasm theory.

### Gaps
- I could not confirm the full five-letter list from Alameddine, or a published canonical derivation tree from a named designer (Sarkis, Chahine, Nemeth, Izadpanah). The full-page reads that would settle this were blocked.
- I found no source for "هبنا"/"منهم" as standard proof words.

## Q2. How are vertical levels, contrast, pen angle, dots, connections and spacing set and kept consistent?

### Takeaway
Arabic has **several reference heights**: tooth height, loop/eye height, ascender, descender, and the joining (kashida) height. These replace Latin's single x-height. Naskh-style faces may use up to about 12 levels, Kufi-style faces 4–5. Contrast follows from a **nib angle** (about 45° for Naskh). Dot size is tied to the nib in calligraphy, though some designers doubt it is precise enough to use as a proportion unit. Connections use **entry/exit anchors placed on the sidebearings**, so spacing lives inside the letter.

### Cited Findings
- **Multiple levels:** Latin has one x-height, while Arabic can use tooth-height, loop-height and eye-height. "A humanistic typeface inspired by cursive Naskh scripts may use up to **twelve** imaginary typographic levels, whereas a geometric Kufic-based typeface may need only **four or five**." — [29LT: Arabic Type Anatomy & Typographic Terms](https://blog.29lt.com/2015/07/30/arabic-type-anatomy-typographic-terms/)
- **Definitions:** "Tooth-height is the distance from the baseline to the height of letters with teeth. Loop-height is the distance from the baseline to the height of a letter with a loop." Because these heights can differ, "the design can have more than one ascender." — [Janbi, PANOSE-A PhD thesis, Concordia 2016](https://spectrum.library.concordia.ca/id/eprint/981753/1/Janbi_PhD_F2016.pdf)
- **Bowl:** "the elliptical or round stroke of letterforms, such as in Haa ح and Ayn ع." — [Janbi thesis](https://spectrum.library.concordia.ca/id/eprint/981753/1/Janbi_PhD_F2016.pdf); Qalam also uses "bowl" for the enclosed space — [Qalam](https://qalam.design/)
- Arabic typography still lacks standardised anatomical terminology. — [Janbi thesis](https://spectrum.library.concordia.ca/id/eprint/981753/1/Janbi_PhD_F2016.pdf)
- **Pen angle and contrast:** a designer quoted in Communication Arts studies the calligraphic pen angle to understand contrast and modulation. In that account Naskh is written with a nib cut at **45°** and uses **pen lift**, while pen rotation is more typical of Nastaʿlīq. The same designer prefers Ottoman penmanship over the **rhombic dot system**, which "does not seem accurate enough to serve as a reference for proportions." — [Communication Arts: Basic Principles of Arabic Type Design](https://www.commarts.com/features/basic-principles-of-arabic-type-design) (author not visible in the summary)
- **Rhombic dot system:** a proportion system based on a dot drawn with the same nib as the letters. The alif is measured in dots, a system attributed to Ibn Muqla (d. 940). Even within the system, dots are "loosely placed around or within the letters." — [PMC: Mathematical concepts in Arabic calligraphy – proportions of the ʾAlif](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7255603/)
- Exact nib angles vary by script and teacher, and some Naskh models use steeper angles for certain strokes. — [Kalimah: Naskh guide](https://kalimah-center.com/naskh-arabic-calligraphy/)
- Pascal Zoghbi: beauty "is linked to the correct proportions of the letters, the contrast applied in the modulation of the pen's stroke, and the rhythm and communication between the different typographic layers." — [29LT: Interview with Khatt](https://blog.29lt.com/2011/09/12/interview-with-khatt-love-your-letters-they-are-your-babies/); [Khatt: Love your letters](https://www.khtt.net/en/page/17603/love-your-letters-they-are-your-babies)
- **Connections (Glyphs):** **entry on the right, exit on the left**, with their horizontal positions matched to the sidebearings. Exit anchors go on every glyph that connects onward (initial and medial forms). Helper anchors such as `#entry`/`#exit` align components without producing cursive feature code. The mekkablue "Entry-Exit Manager" script manages the anchors in bulk. — [Glyphs: Creating an Arabic font](https://glyphsapp.com/learn/arabic); [Glyphs forum: Using exit/entry anchors in RTL](https://forum.glyphsapp.com/t/using-exit-entry-anchors-in-rtl/36016)
- **Kashida:** the stretched connecting stroke (tatweel), used for justification and in place of kerning and tracking, which "are not applicable in Arabic typefaces because of the joined nature of the characters." — search summary of [29LT anatomy](https://blog.29lt.com/2015/07/30/arabic-type-anatomy-typographic-terms/) / [Qalam](https://qalam.design/) (the summary does not say exactly which of the two)
- **Spacing:** "spacing is within the letter" and is set by the medial form. — [TypeTogether interview](https://www.type-together.com/interview-azza-alameddine)
- **Non-connecting letters:** Kristyan Sarkis (Thuraya) says forcing calligraphic rules and proportions onto type was not the right approach. The key is "to find a balance between all the possible downstrokes and upstrokes," and he discusses the letters that do not connect on the baseline. — [Typotheque: Arabic Calligraphy and Type Design (Sarkis)](https://www.typotheque.com/articles/arabic-calligraphy-and-type-design) (summary only; full argument not read)
- **[UNVERIFIED – from memory]** Common production rules:
  - one joining height and one joining-stroke thickness across all joining glyphs (the medial beh's connection is the reference);
  - overlap the connection a few units past the sidebearing to avoid hairline gaps;
  - dots as a single component (one, two and three-dot arrangements) with fixed spacing between dots and a fixed clearance above or below the letter body; the same dot reused for ب ت ث ن ي ف ق ج خ ش ز ذ غ ظ ض;
  - round and pointed forms overshoot the baseline and tooth line slightly, as in Latin.

### Inferences
- Logo Studio's "levels" should be a **set**: baseline, tooth, loop/eye, ascender (alef), descender (bowl depth), joining height. The set should hold about 4–5 levels for Kufi-like logos and many more for Naskh-like ones. It should not be a single x-height.
- Measuring the logo's pen model gives the contrast rule for new letters: thickness by direction, which implies a nib angle; whether the pen lifts or rotates; and dot size relative to stroke width.
- Treat the dot as a **separate mark glyph** whose size and shape are measured once and anchored per letter. Do not redraw dots per letter.

### Gaps
- I found no sourced numeric conventions: dot size as a fraction of stem, dot gap, overshoot amounts, or joining-stroke thickness relative to stem.
- I found no sourced statement on how deep bowls are set relative to each other (ن vs ح vs ع vs final ي).

## Q3. How do designers test consistency (proof strings, spacing strings), and what mistakes do they look for?

### Takeaway
Very little sourced detail was reachable. The sources confirm that designers test **letters in combination**: they draw each letter separately and then check that joined text "looks like they were drawn together." They also proof every positional form and the mandatory lam-alef, and use shaping-aware proofing tools. A specific Arabic spacing-string convention was **not** found in any source.

### Cited Findings
- Designers draw each letter separately, and "for Arabic fonts, we test how these letters combine to ensure it looks like they were drawn together." — [Communication Arts](https://www.commarts.com/features/basic-principles-of-arabic-type-design)
- FontCreator workflow: type Arabic into the OpenType Designer preview to see the letters join live, and use the Proofing window to see which lookup shaped each glyph. Most letters come in all four forms, so proof text must exercise isolated, initial, medial and final shapes. — [High-Logic: Arabic font design](https://www.high-logic.com/font-editor/fontcreator/tutorials/arabic-font-design)
- Lam-alef is mandatory, so it must be in proofs. — [Microsoft: Arabic OpenType](https://learn.microsoft.com/en-us/typography/script-development/arabic)
- Usage-level mistakes (secondary sources): applying letter-spacing/tracking to Arabic breaks joins; synthetic slanting ("fake italic") distorts connections; Arabic usually needs about 10–15% more line height than Latin. — [7 Common Arabic Typography Mistakes](https://arabiccalligraphyfonts.com/blog/common-arabic-typography-mistakes); [GLDS: Arabic typography best practices 2026](https://gaellelamirault.com/blog/arabic-typography-best-practices) (blogs, low authority)
- **[UNVERIFIED – from memory]** Common designer checks:
  - spacing strings that put a letter's isolated or final form between non-joiners, e.g. ا and د, the Arabic analogue of "nnonn/HHOHH" (e.g. «ابا ادا اسا»), and medial forms between two beh-teeth («ببب ـبهـ ـبعـ»);
  - real-word texts checked for even texture and colour;
  - a waterfall at small sizes to judge dot legibility;
  - all-form tables per letter.
  Typical errors: inconsistent joining height or thickness; teeth of different heights; bowls of mixed depths; dots of different sizes or clashing with neighbouring descenders and ascenders; final forms too wide; uneven "colour" from medial forms that are too dark; heh and meem counters filling in.

### Inferences
- For automated QA, Logo Studio can generate strings per rasm group and form, e.g. `ا X ا` for isolated/final forms and `ـبـXـبـ`-style contexts for medial forms. It can then measure joining height and thickness continuity, tooth-height variance, bowl-depth variance, dot size and gap variance, and ink density (colour) per glyph against logo-derived tolerances.

### Gaps
- No primary source in reach documented a named Arabic proof-string set (e.g. from TypeTogether, Khatt or Glyphs) or a checklist of common type-design errors. This needs page access to Glyphs, TypeTogether and Khatt.

## Q4. Workflows for matching Latin and for extending a logo/lettering into a typeface

### Takeaway
Bi-script matching is done by **aligning the shared levels**: baseline to baseline, and Arabic ascender to Latin cap height or Arabic body to Latin x-height. Each project chooses its mapping. Designers echo the Latin's stroke emphasis and adjust width with kashida. The documented "logo → typeface" cases go **from the logotype outward**: the logo is drawn first and becomes the seed for a custom font. No source documents the step-by-step letter extrapolation.

### Cited Findings
- **Khatt principle:** similar letter proportions are essential to single-style multi-script fonts, and widths should be similar too, either through shape or letter spacing. Readability depends mainly on the zone between the Latin x-height and the Arabic loop height. — [Khatt: Letter proportions in dual-script fonts](https://www.khtt.net/en/page/1562/letter-proportions-in-dual-script-fonts.)
- **Case studies with different mappings:**
  - **BigVesta Arabic** pushed the Arabic body as high as Kufi conventions allow, to approach the large Latin x-height, and kept ascenders and descenders short — [Khatt: BigVesta Arabic](https://www.khtt.net/en/page/585/bigvesta-arabic-legibility-in-monumental-proportions);
  - **Fresco Arabic** matched the body height to the Latin x-height and made descenders the same as the Latin — [Khatt: Fresco Arabic](https://www.khtt.net/en/page/587/fresco-arabic-western-latin-meets-western-kufi);
  - **Fedra Arabic** kept baseline, ascender and descender identical to the Latin, with **two middle heights** that differ from the Latin x-height — [Khatt: Fedra Arabic](https://www.khtt.net/en/page/586/fedra-arabic-balancing-legibility-with-simplicity);
  - **Bilingua** (Kambiz Shafei) found new x-height and tooth-height proportions to balance legibility and colour — [Khatt: Bilingua](https://www.khtt.net/en/page/5713/bilingua).
- **Bree Arabic:** letters kept low, with focus on horizontal proportions to match the size of the Latin. The upright-italic, handwritten feel of the Latin was "translated" into Arabic. — [TypeTogether: Bree Arabic process](https://www.type-together.com/bree-arabic-process); [TypeTogether interview](https://www.type-together.com/interview-azza-alameddine)
- **Balenciaga Arabic logo (Pascal Zoghbi, 29LT):**
  - the client rejected calligraphic options; Zoghbi analysed the Latin, proposed three typographic routes, and refined the one chosen;
  - he aligned the Arabic baseline to the Latin baseline and the Arabic ascender height to the Latin cap height;
  - he emphasised vertical pen strokes to echo the Latin stems; the word has no descenders and is mostly vertical strokes;
  - he tested baseline elongation options and placed a kashida after the sīn so that Arabic yaʾ lines up with Latin "L" and baʾ with "I".
  — [29LT: Balenciaga Arabic Logo](https://blog.29lt.com/2019/05/13/balenciaga-arabic-logo/)
- **Balmain Arabic logo:** the lam-meem ligature made the word narrow, so a cursive kashida was added to widen it, without forcing equal width with the Latin. — [29LT: Balmain Arabic Logo](https://blog.29lt.com/2023/03/22/balmain-arabic-logo/)
- **afikra:** the Latin moved to 29LT Zarid Text, and the Arabic was fully redrawn in a Naskh style to suit the serif Latin. — [29LT: afikra Logo](https://blog.29lt.com/2023/12/07/afikra-logo/)
- **Majarra:** the logotype was built from the letters of مجرّة using a "Simplified Letterforms" approach. — [29LT: Majarra logo](https://blog.29lt.com/2021/03/01/majarra-logo/)
- **Logo → font:**
  - 29LT describes a bespoke project where Zoghbi was asked to create an Arabic/Latin font for a museum identity "**starting with the logotype**" — [29LT Bespoke fonts](https://29lt.com/bespoke-fonts/?project=noto-naskh-arabic) (museum not named in the summary);
  - in another case, a customised 29LT Okaso was made for a wordmark and identity, i.e. an existing font tailored to the logo rather than a new face extrapolated from it — [Granshan: 29LT](https://granshan.com/supporting-foundries/29lt).
- Abu-Shaqra's MDes thesis (OCAD 2020) has a "Haleeb" logotype case study, with figures titled "Enhancing Type Guidelines" and "Final 'Haleeb' logotypes". Only the table of contents was visible. — [OCAD: Arabic Type Classification System](https://openresearch.ocadu.ca/id/eprint/3076/1/Abu-Shaqra_Darin_2020_MDes_INCD_MRP.pdf)
- **General lettering practice (Latin, low authority):** build the skeleton first, then add thickness and decoration; set guides so all letters share the same axis; let round letters overshoot the guides. — [Lettershoppe: hand-lettered logo process](https://www.lettershoppe.com/blogs/news/my-process-for-a-hand-lettered-logo-design); perfect individual letters before joining them — [Staedtler: hand lettering](https://www.staedtler.com/intl/en/discover/hand-lettering-fonts-alphabets-words-and-compositions/)
- **[UNVERIFIED – from memory]** A typical lettering-to-font workflow:
  1. digitise the logo letters;
  2. extract the "DNA": stem width, contrast axis, terminal shape, curve tension, joining height and thickness, dot shape;
  3. draw the control set first (Latin: n o H O; Arabic: the boat/tooth, alef, a bowl and the medial spacing form);
  4. regularise the logo letters, since logos usually contain optical cheats and one-off ligatures that must be normalised before reuse;
  5. derive by rasm group and component;
  6. space and proof in real words;
  7. keep the logo's special ligatures or swashes as alternates, not defaults.

### Inferences
- In Logo Studio, a "bi-script/level mapping" step should let the user choose which logo level maps to which (ascender ↔ cap height, body ↔ x-height, two middle heights). Khatt's cases show there is no single rule.
- Kashida is the designer's main **width-tuning** tool in logos. Generated letters should use the logo's measured kashida thickness and height, and widths should be adjustable through kashida rather than by scaling letters.
- Logo letters are often **ligated or simplified** (e.g. lam-meem in Balmain, simplified letterforms in Majarra). The library should flag measurements taken from ligatures so they do not become the rule for the plain letter.

### Gaps
- I found no published, step-by-step case study (blog, talk or thesis) of extending a 3–8-letter Arabic wordmark into a full alphabet. The closest material is the 29LT bespoke museum font "starting with the logotype" and the Haleeb thesis case study, neither of which was readable here.
- Interviews and texts by Nadine Chahine, Titus Nemeth (*Arabic Type-Making in the Machine Age*), Borna Izadpanah, Lara Captan, Khajag Apelian, Wael Morcos and Kameel Hawa, and Huda AbiFarès's *Arabic Typography*, were not reachable. No claims are made from them.

## Q5. How construction changes by style (Naskh, Kufi/geometric, Ruqʿah-like, modern low-contrast)

### Takeaway
**Naskh-based** faces are governed by a reed pen: an angled nib, contrast from the pen, many reference levels and pen-lift behaviour. **Kufi/geometric** faces are governed by a grid: few levels, modular units, and square Kufi has no curves at all. Modern headline Naskh variants simplify pen strokes, lower the contrast and open the counters. No sourced type-design account of Ruqʿah construction was found.

### Cited Findings
- Cursive scripts such as Naskh and Thuluth are governed by the movement of a cut reed pen, while Kufi is governed by a grid. — [Kalimah: Kufic guide](https://kalimah-center.com/kufic-arabic-calligraphy/)
- Square Kufi is built from unit squares on a grid, "no curves, no diagonals, only right angles." Each composition is custom-fitted to its own grid. — [Kalimah](https://kalimah-center.com/kufic-arabic-calligraphy/); [kufi-square.com tutorial](https://www.kufi-square.com/learn.html)
- Khatt's **Kufin** project treats square Kufi as a modular, geometric system on a strict grid with a 1:1 black-to-white ratio, traditionally with no word spacing. — [Khatt: Kufin](https://www.khtt.net/en/page/17600/kufin-%C2%A0visually%C2%A0interpreting-the-modularity-of-language)
- Naskh typefaces may need up to about 12 reference levels, Kufic-based ones 4–5. — [29LT anatomy](https://blog.29lt.com/2015/07/30/arabic-type-anatomy-typographic-terms/)
- Naskh uses a 45° nib with pen lift; Nastaʿlīq uses more pen rotation. — [Communication Arts](https://www.commarts.com/features/basic-principles-of-arabic-type-design)
- Zoghbi describes a **Naskh-mastari headline font** with "simplified pen strokes, low contrast and open counters." — [29LT: Interview with Khatt](https://blog.29lt.com/2011/09/12/interview-with-khatt-love-your-letters-they-are-your-babies/)
- Sarkis's Thuraya (Diwani-based display face, TypeMedia thesis, Typotheque 2011) sets out to treat a complex calligraphic style in a contemporary way while keeping its calligraphic features. He says copying the calligraphy's rules and proportions directly was the wrong approach. — [Khatt: Thuraya](https://www.khtt.net/en/page/17604/thuraya-an-imperial-font-s-new-face); [Typotheque article](https://www.typotheque.com/articles/arabic-calligraphy-and-type-design)
- **[UNVERIFIED – from memory]** Ruqʿah-like styles are short and flat. Most letters sit on or near the baseline with almost no descending bowls. Teeth are often reduced to a flat stroke (sīn without teeth), dots are frequently merged into dashes, and contrast is low to moderate. Modern low-contrast or monoline faces replace the nib model with a near-constant stroke and some optical thinning at joins.

### Inferences
- Logo Studio should first **classify the logo's construction model**, then pick the matching generator:
  - pen-model (Naskh-like): thickness depends on direction;
  - grid-model (Kufi): snap to modules, few levels;
  - monoline/low-contrast: constant stroke with thinning at joins.
  The rules for missing letters differ by model: nib-angle rotation versus grid snapping versus offset curves.

### Gaps
- No primary, sourced type-design treatment of Ruqʿah-style typefaces, or of how designers adapt the tooth, bowl and dot system for monoline Arabic, was reachable.
