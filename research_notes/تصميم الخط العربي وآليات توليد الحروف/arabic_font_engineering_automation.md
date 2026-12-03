# Arabic font engineering and glyph-construction automation (what Logo Studio can borrow), as of Dec 2026

Method note: researched 2026-12-03. learn.microsoft.com (the OpenType spec and Arabic script-development pages), tug.org (TUGboat papers), and the Glyphs website all failed to resolve from this session, so those pages were **not read**. OpenType behaviour is cited from primary code and specs that were read instead: the Adobe AFDKO feature-file spec, the HarfBuzz Arabic shaper source, ufo2ft's feature writers, and font sources on raw.githubusercontent.com. Claims about the Microsoft spec that come from background knowledge are marked **[unverified]**. A local experiment (fontTools 4.69.1 + uharfbuzz 0.57.0, which are already installed in this environment) checked several claims against real font binaries. The probe script is `/tmp/claude-0/-home-user-Mmmm/039d9313-867b-5a26-a74d-07f8024a7ca0/scratchpad/curs_probe.py`.

## Q1. OpenType for Arabic: positional forms, ligatures, contextual alternates, curs, mark/mkmk, kashida. How does curs compare with Logo Studio's entry/exit assembly?

### Takeaway
Arabic shaping happens in two stages. (1) GSUB: a joining state machine in the shaper tags each character as isol/init/medi/fina, then the font's own lookups (ccmp → isol/fina/medi/init → rlig → calt/rclt → liga/clig → mset) swap in glyphs. (2) GPOS: `curs` glues the exit anchor of one glyph to the entry anchor of the next, and `mark`/`mkmk` place dots and harakat on named anchors. Logo Studio's entry/exit assembly is the same model as `curs`. If the library stores each letter's entry and exit points as UFO anchors named `entry` and `exit`, existing tools generate a real `curs` feature with no extra work, and HarfBuzz can then assemble words independently, which gives Logo Studio a second implementation to check its own joins against.

### Cited Findings
**Joining and feature order (HarfBuzz is the reference implementation)**
- HarfBuzz gives every character a joining type: U (non-joining), L, R (right-joining, e.g. alef/dal/reh/waw), D (dual-joining), C (=D, join-causing), T (transparent; marks are skipped). A 7-state table then chooses an action for the previous glyph and the current one (e.g. state 2 "prev was D/L in ISOL form, willing to join" + an R letter → previous becomes INIT, current becomes FINA). — [hb-ot-shaper-arabic.cc](https://raw.githubusercontent.com/harfbuzz/harfbuzz/main/src/hb-ot-shaper-arabic.cc)
- HarfBuzz's Arabic feature order, from the code: `stch` (then a pause where stretch glyphs are recorded) → `ccmp`, `locl` → each of `isol, fina, fin2, fin3, medi, med2, init` in its own stage → `rlig` (with a built-in fallback for fonts that have no GSUB) → `calt` → (`rclt` if present) → `liga`, `clig` → `mset`. `cswh` is deliberately **not** on by default. All of these run with "manual ZWJ", because in Arabic a ZWJ must also block ligation. — [hb-ot-shaper-arabic.cc](https://raw.githubusercontent.com/harfbuzz/harfbuzz/main/src/hb-ot-shaper-arabic.cc)
- When the font has no Arabic GSUB, HarfBuzz falls back to Unicode presentation forms (U+FExx) through `hb-ot-shaper-arabic-fallback.hh`. — [hb-ot-shaper-arabic-fallback.hh](https://raw.githubusercontent.com/harfbuzz/harfbuzz/main/src/hb-ot-shaper-arabic-fallback.hh)
- HarfBuzz enables `stch` and keeps a `stch_advance` variable. This is the Syriac-style stretching mechanism, and it is the only built-in "stretch" support. There is no `jalt` logic in the Arabic shaper source. — [hb-ot-shaper-arabic.cc](https://raw.githubusercontent.com/harfbuzz/harfbuzz/main/src/hb-ot-shaper-arabic.cc)
- **[unverified, spec not reachable]** The Microsoft Arabic script-development spec lists `jalt` (justification alternates) as a feature that applications apply under user or justification control, not by default.

**curs: how the anchors are defined and generated**
- The FEA syntax is `position cursive <glyph> <entry anchor> <exit anchor>;`. The spec's example is `position cursive meem.medial <anchor 500 20> <anchor 0 -20>;`. An end form uses `<anchor NULL>` for its missing exit. "A glyph may have a defined entry point, exit point, or both." — [AFDKO OpenType Feature File Spec §6.c](https://raw.githubusercontent.com/adobe-type-tools/afdko/develop/docs/OpenTypeFeatureFileSpecification.md)
- ufo2ft's `CursFeatureWriter` builds `curs` automatically from glyph anchors named `entry` and `exit`. It also pairs `entry.X`/`exit.X`, which allows several parallel cursive systems, and accepts explicit `.RTL`/`.LTR` suffixes. RTL lookups get `lookupflag IgnoreMarks RightToLeft`. "anchors names 'entry' and 'exit' will be used to connect the 'entry' anchor of a glyph with the 'exit' anchor of the preceding glyph." — [ufo2ft cursFeatureWriter.py](https://raw.githubusercontent.com/googlefonts/ufo2ft/main/Lib/ufo2ft/featureWriters/cursFeatureWriter.py)
- How anchors sit in practice (Qahiri source, RTL): `behDotless-ar.medi` is 120 units wide with `entry` at (120,0) (right edge, where the pen arrives from the previous letter) and `exit` at (0,0) (left edge). It also has `top` (44,300) and `bottom` (46,-35) for dots. Its width is linked to the initial form with `metricWidth = "=behDotless-ar.init"`. — [Qahiri behDotless-ar.medi.glyph](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/glyphs/behD_otless-ar.medi.glyph)
- In Qahiri the `curs` feature's code is just `# Automatic Code`: Glyphs/glyphsLib generate the lookup from the anchors. — [Qahiri fontinfo.plist](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/fontinfo.plist)
- mekkablue's "Exit-Entry Manager" script inserts `exit`/`entry` anchors (or the `#exit`/`#entry` variants) at sidebearings, at the outermost selected nodes, or "automatically for positional glyphs (.init/.medi/.fina)", direction-aware for LTR and RTL. — [mekkablue Glyphs-Scripts README](https://raw.githubusercontent.com/mekkablue/Glyphs-Scripts/master/README.md)
- **[unverified]** In Glyphs, anchors prefixed `#` are not exported into the font. They are used only to align components (mekkablue's Quote Manager uses `#exit`/`#entry` "for auto-alignment"). — [mekkablue README](https://raw.githubusercontent.com/mekkablue/Glyphs-Scripts/master/README.md)
- **[unverified, MS spec not reachable]** OpenType GPOS LookupType 3: with the RightToLeft lookup flag, the last glyph in a cursive chain keeps its baseline position and the earlier glyphs are moved vertically so that each exit meets the next glyph's entry. Without the flag, the first glyph stays fixed.
- **Local experiment (verified on the binaries):**
  - Rakkas has a `curs` lookup covering 337 glyphs (267 with entry, 255 with exit). Shaping فاطمة gives y-offsets of 30, 249 and 22 on the medial and initial glyphs, while the final `uniFE94` (teh marbuta) stays at y=0. This is the "cascading" baseline the Rakkas README describes, and it matches the RightToLeft behaviour above. Amiri: `curs` with 228 glyphs. Qahiri: `curs` with 42 glyphs, whose anchors sit at y=0, so the joins only adjust x.
  - Reem Kufi, Kufam, Marhey and Lalezar have **no `curs`** lookup: their letters join by touching edges (the advance width ends exactly where the connecting stroke ends).
  - Source: local run of `curs_probe.py` on the fonts in the scratchpad `kufi_fonts/` and `script_fonts/` folders. Rakkas's README says it "cascades vertically, giving the user an opportunity to play with wordshaping" — [Rakkas README](https://raw.githubusercontent.com/zeynepakay/Rakkas/master/README.md)

**mark/mkmk (dots and harakat)**
- Mark-to-base: `markClass [acute grave] <anchor 150 -10> @TOP_MARKS; position base [a e o u] <anchor 250 450> mark @TOP_MARKS ...`. Mark-to-ligature (LookupType 5) has one anchor set per ligature component (`ligComponent`). Mark-to-mark is LookupType 6. — [AFDKO FEA spec §6.d–6.f](https://raw.githubusercontent.com/adobe-type-tools/afdko/develop/docs/OpenTypeFeatureFileSpecification.md)
- ufo2ft's `MarkFeatureWriter` generates mark/mkmk from anchor pairs: `top` on the base and `_top` on the mark, `top_1`/`top_2` on ligatures. The same naming appears in Qahiri's `dotabove-ar`, which has `_top` (17,0) to attach to a base, `top` (32,139) so a further mark can stack on it, and `_top.alt` for an alternative attachment. — [ufo2ft markFeatureWriter.py](https://raw.githubusercontent.com/googlefonts/ufo2ft/main/Lib/ufo2ft/featureWriters/markFeatureWriter.py); [Qahiri dotabove-ar.glyph](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/glyphs/dotabove-ar.glyph)
- Ligature mark anchors must run RTL: "it sometimes happens that top_1 is left of top_2, but it should be the other way around, otherwise your mark2liga will mess up." — [mekkablue README](https://raw.githubusercontent.com/mekkablue/Glyphs-Scripts/master/README.md)

**Contextual alternates and ligatures in a real Kufic font (Qahiri)**
- Qahiri uses `rclt` for context rules. Examples:
  - A medial beh between two beh-family letters becomes `behDotless-ar.medi.high` (alternating tooth heights).
  - `lam-ar.init alef-ar.fina` becomes `lam_alef-ar`. Lam-alef is formed in `rclt`, not `rlig`.
  - `rlig` holds the "Allah" sequence (`alef lam.init' lookup lellah lam.medi' lookup lellah heh.fina`) and an isolated heh.
  - `clig` uses temporary glyph classes plus a reverse-chaining substitution (`rsub`) to shorten lam/tah ascenders before hah.
  - An `InsertKashida` lookup inserts a `kashida-ar.half` after dots-below.
  - [Qahiri fontinfo.plist](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/fontinfo.plist)
- Rakkas: "there are three different initial behs; depending on the proceeding letter, the appropriate allograph is shown" (calt). — [Rakkas README](https://raw.githubusercontent.com/zeynepakay/Rakkas/master/README.md)

**Kashida and justification (DigitalKhatt)**
- DigitalKhatt tried three justification methods:
  1. An extended HarfBuzz with a new justification table syntax and two per-glyph variables, `lefttatweel` and `righttatweel`.
  2. Standard OpenType only: "for each expandable glyph, multiple alternates having different widths are generated into the font", with justification rules written as standard OpenType features.
  3. Justification logic outside the font: the client chooses which character to extend and by how much.
  - The extended method outputs "OpenType CFF2 Extended". The other two output standard CFF2.
  - [VisualMetaFont README](https://raw.githubusercontent.com/DigitalKhatt/VisualMetaFont/master/README.md)
- DigitalKhatt's mark anchors are **computed by C++ functions**, not stored. Example: `<anchor function defaultbaseanchorforlow>`, where a functor regenerates the glyph with the current `lefttatweel`/`righttatweel` and returns (width·0.5 + adjust.x, height + adjust.y). The feature language is extended with Perl regexes over glyph names (`/^lam\.medi/`), `{min,max}` repetition, and `if … else` blocks. — [VisualMetaFont README](https://raw.githubusercontent.com/DigitalKhatt/VisualMetaFont/master/README.md)

### Inferences
- `curs` and Logo Studio's entry/exit assembly are the same idea: a per-glyph entry point and exit point, with glyphs translated until exit(N) = entry(N+1).
  - The differences: OpenType keeps one anchor pair per glyph per lookup (several systems need `entry.X`/`exit.X`); it moves glyphs only by translation (no rotation or scaling); and it ignores marks during the join.
  - With the RightToLeft flag, the word's last letter sets the baseline. If Logo Studio aligns from the first letter (the right-most), its vertical drift will differ from HarfBuzz on cascading styles.
- Two joining strategies exist in the wild:
  - (a) touching sidebearings, no `curs`: Kufam, Reem Kufi, Marhey, Lalezar. This suits flat-baseline Kufi and display logos.
  - (b) explicit `curs` anchors: Qahiri, Rakkas, Amiri.
  - Logo Studio's 3–8-letter flat logos match (a). Cascading Ruqaa-like logos need (b).
- A cheap win: write each library letter as a UFO glyph with `entry`/`exit`/`top`/`bottom` anchors, compile it with ufo2ft, shape the target word with uharfbuzz, and compare HarfBuzz's positions with Logo Studio's own assembly. This checks both the anchors and the positional-form selection.

### Gaps
- The exact Microsoft spec wording for the RightToLeft flag, `jalt`, `curs` and the Arabic feature table could not be read because learn.microsoft.com is blocked. The claims above marked [unverified] rest on background knowledge plus the Rakkas experiment.
- No reliable source was found for how HarfBuzz or browsers apply `jalt` during justification. Application support is generally reported as limited [unverified].

## Q2. Glyph-construction automation: composites, smart components, GlyphData, FontForge references, glyphConstruction, fontmake, mekkablue, open recipe tables

### Takeaway
Two construction patterns dominate open Arabic fonts:
- **(A) Composite glyphs**: e.g. `beh-ar.init = aBaa.init + dotbelow-ar` placed by a transform (Amiri).
- **(B) Decomposing in the shaping layer**: `ccmp` rewrites `beh-ar → behDotless-ar + dotbelow-ar` before positional forms are chosen, so only the dotless skeletons (rasm) get init/medi/fina forms and dots are attached by GPOS mark anchors (Qahiri, Reem Kufi).

Qahiri's `ccmp` block is effectively a complete, open (OFL) recipe table mapping each Arabic letter to skeleton + mark. Pattern B needs the fewest drawn glyphs, which suits Logo Studio's "draw the missing letters" goal.

### Cited Findings
- **Qahiri recipe table** (`ccmp` feature, OFL). Each line maps a letter to skeleton + mark, so the whole table is effectively a recipe list:
  - **beh family:** `beh-ar → behDotless-ar dotbelow-ar`; `teh-ar → behDotless-ar twodotshorizontalabove-ar`; `theh → behDotless + threedotsupabove`; `peh → behDotless + threedotsdownbelow`; `tteh → behDotless + tahabove`.
  - **hah family:** `jeem → hah + dotbelow`; `khah → hah + dotabove`; `tcheh → hah + threedotsdownbelow`.
  - **dal/reh/seen/sad/tah/ain:** `thal → dal + dotabove`; `zain → reh + dotabove`; `jeh → reh + threedotsupabove`; `sheen → seen + threedotsupabove`; `dad → sad + dotabove`; `zah → tah + dotabove`; `ghain → ain + dotabove`.
  - **feh/qaf/kaf/noon:** `feh → fehDotless + dotabove`; `veh → fehDotless + threedotsupabove`; `qaf → qafDotless + twodotshorizontalabove`; `keheh → kaf`; `gaf → kaf`; `noon → noonghunna + dotabove`.
  - **teh marbuta, yeh, hamza and madda forms:** `tehMarbuta → ae-ar + twodotshorizontalabove`; `yeh → alefMaksura + twodotshorizontalbelow`; `alefHamzaabove → alef + hamzaabove`; `alefMadda → alef + madda`; `wawHamzaabove → waw + hamzaabove`; `yehHamzaabove → alefMaksura + hamzaabove`.
  - **Shared positional skeletons:** the `init`/`medi` features then map dotless letters to positional skeletons and reuse them across letters: `noonghunna-ar → behDotless-ar.init`, `alefMaksura-ar → behDotless-ar.init` (so initial noon/yeh/beh share one tooth), and `qafDotless-ar → fehDotless-ar.init`.
  - [Qahiri fontinfo.plist](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/fontinfo.plist)
- Qahiri's glyph list contains **no dotted letter glyphs at all**, only skeletons with positional variants and numbered alternates. For example: `behDotless-ar{,.fina,.fina.1,.medi,.medi.1,.medi.high,.medi.high.1,.medi.yeh,.init,.init.hah}`, `seen-ar.init…init.6`, and `heh-ar.medi…medi.7`, plus dot marks (`dotabove-ar`, `dotbelow-ar`, `twodotsverticalabove-ar`, …, each with `.alt1`). In total 514 glyphs. — [Qahiri order.plist](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/order.plist)
- Local shaping confirms the pattern. Qahiri and Reem Kufi output 7 glyphs for the 5 letters of فاطمة (skeletons + `dotabove-ar` + `twodotsverticalabove-ar` as marks with x/y offsets). Kufam, Marhey and Lalezar output 5 precomposed glyphs (`uniFED3`, `uni0641.init`…). — local `curs_probe.py` run.
- **Amiri (pattern A):** `beh-ar.init` has components `aBaa.init` + `dotbelow-ar` with transform `{1,0,0,1,83,-239}`. `behDotless-ar.init` is the single component `aBaa.init`. Both carry the custom anchors `TaaAbove`, `TashkilAbove` and `TashkilBelow` (legacy names left over from Amiri's FontForge era). 5041 of Amiri's 5729 TTF glyphs are composites. — [Amiri beh-ar.init.glyph](https://raw.githubusercontent.com/aliftype/amiri/main/sources/Amiri.glyphspackage/glyphs/beh-ar.init.glyph); [behDotless-ar.init.glyph](https://raw.githubusercontent.com/aliftype/amiri/main/sources/Amiri.glyphspackage/glyphs/behD_otless-ar.init.glyph); local probe.
- **Composite counts in other binaries (local probe):** Kufam 831/1294, Reem Kufi 177/447, Marhey 260/593, Lalezar 229/806, Rakkas 399/720, Qahiri 69/330.
- **glyphConstruction** (typemytype, MIT, © 2014 Frederik Berlaen) is a human-readable recipe language plus a Python module (`Lib/glyphConstruction.py`) that builds glyphs in a font.
  - Syntax:
    - `Aacute = A + acute@center,top`
    - Positioning by numbers (`@100,100`), percentages, a transformation matrix, or a reference.
    - Reference lookup order: double anchor (`_<anchorName>`), a single anchor, local guide, global guide, font dimension (`descender`, `xHeight`, …), then calculated positions (`top`, `bottom`, `left`, `right`, `innerLeft`, `innerRight`, `center`, `origin`, `width`).
    - Flipping with `~`, formulas in backticks (`top+10`), horizontal stacking `ffi = f & f & i`, kerning-aware stacking `&\`, variables `$name`, unicodes `| 00C1`, and a suffix fallback (`acute.cap` is ignored if missing).
  - Rule files are `*.glyphConstruction` and "can be shared between fonts".
  - [GlyphConstruction README](https://raw.githubusercontent.com/typemytype/GlyphConstruction/master/README.md); [LICENSE](https://raw.githubusercontent.com/typemytype/GlyphConstruction/master/LICENSE)
- **GlyphData (Glyphs):** the public `GlyphsInfo/GlyphData.xml` (MIT, © 2016 Georg Seifert) has 30,377 entries with the attributes `name, unicode, category, subCategory, script, production, altNames, description`. It includes Arabic positional names such as `beh-ar.init` (production `uniFE91`), `behDotless-ar` (U+066E), and `lam_alef-ar` (ligature, `uniFEFB`). This "basic subset" has **no decomposition or anchor attributes**. The naming rule: "a hyphen+script tag is appended… For common scripts like Arabic … a short version is used (-ar)". — [GlyphsInfo README](https://raw.githubusercontent.com/schriftgestalt/GlyphsInfo/master/README.md); [GlyphData.xml](https://raw.githubusercontent.com/schriftgestalt/GlyphsInfo/master/GlyphData.xml); [LICENSE](https://raw.githubusercontent.com/schriftgestalt/GlyphsInfo/master/LICENSE)
- **mekkablue Glyphs-Scripts (Apache-2.0)**, Arabic-relevant scripts:
  - Exit-Entry Manager (auto entry/exit for .init/.medi/.fina).
  - Fix Arabic Anchor Ordering in Ligatures.
  - Propagate Components and Mark Anchoring (copy component and anchor setup across masters, "useful for complex Arabic ligature marks").
  - Build rtlm Alternates.
  - Mark Maker, which draws marks parametrically "from a few measurements: thinnest and thickest stroke, distance… dot shapes".
  - [mekkablue README](https://raw.githubusercontent.com/mekkablue/Glyphs-Scripts/master/README.md)
- **Build pipeline used by Khaled Hosny's fonts:**
  - `.glyphspackage` → `glyphs2ufo --minimal --generate-GDEF` → UFO + designspace → `fontmake` with `--flatten-components`, `--overlaps-backend pathops`, and filters `alifTools.filters::ClearPlaceholdersFilter()` and `FontVersionFilter`.
  - Variable output (`--output=variable`) for Reem Kufi and Raqq.
  - Shaping regression tests: `tests/shaping.yaml` → `shaping.json` → HTML reports.
  - [reem-kufi Makefile](https://raw.githubusercontent.com/aliftype/reem-kufi/main/Makefile); [raqq Makefile](https://raw.githubusercontent.com/aliftype/raqq/main/Makefile); [aref-ruqaa Makefile](https://raw.githubusercontent.com/aliftype/aref-ruqaa/main/Makefile); [amiri Makefile](https://raw.githubusercontent.com/aliftype/amiri/main/Makefile)
- **Pinned Python dependencies** (2025–26): fontmake 3.12.2, fonttools 4.68.0, glyphslib 6.17.2, ufo2ft 3.11.0, ufolib2 0.19.1, uharfbuzz 0.57.0, booleanoperations 0.10.0, aliftools 0.1.12, blackrenderer 0.8.2 (for COLR color fonts). — [reem-kufi requirements.txt](https://raw.githubusercontent.com/aliftype/reem-kufi/main/requirements.txt); [raqq requirements.txt](https://raw.githubusercontent.com/aliftype/raqq/main/requirements.txt)
- **FontForge references and Glyphs "smart components":** not researched from primary sources in this session (the Glyphs handbook site was unreachable). **[unverified]** Smart components in Glyphs are parametric components whose shape interpolates between designer-defined "properties" layers (e.g. a stretchable kashida or tooth). This is the closest equivalent in Glyphs to Logo Studio's stroke library.

### Inferences
- For Logo Studio, Qahiri's pattern B maps directly onto the library:
  - Store **rasm skeletons by positional form** (about 17 skeleton families × 4 forms) plus **one set of dot marks** (1, 2 horizontal, 2 vertical, 3 up, 3 down, plus hamza, madda and small tah).
  - Turn each target letter into skeleton + mark using a Qahiri-style recipe table. The table above can be transcribed as data: it is OFL, and the mapping itself is a linguistic fact, not artwork.
  - Consequence: one logo letter such as ب initial yields ت/ث/ن/ي initial for free if dots are separate, and one ح yields ج/خ.
- glyphConstruction's grammar (anchor-referenced placement with `@anchor`, `_anchor` double anchors and formulas) is a good model for Logo Studio's "recipe table" UI. Its parser is MIT-licensed and can be vendored or used as a library (it needs a font object with an anchors/bounds API, e.g. defcon/ufoLib2-like).

### Gaps
- No open, script-complete "Arabic glyph recipe list" in glyphConstruction format was found. Qahiri's ccmp block, Amiri's composites and GlyphData's names are the best open substitutes.
- Glyphs' private GlyphData (with decompositions and anchors for Arabic) is not in the public GlyphsInfo repo. Whether Glyphs ships built-in Arabic decomposition recipes could not be checked.
- The FontForge reference/anchor-class workflow was not researched.

## Q3. Open-source Arabic fonts: source organisation, component reuse, anchor naming, licences; Khaled Hosny / aliftype

### Takeaway
Every target font is SIL OFL 1.1, which allows studying, extracting and modifying it, with Reserved Font Name and no-sale-alone conditions. Khaled Hosny's aliftype fonts (Qahiri, Reem Kufi, Aref Ruqaa, Raqq, Amiri) share one stack: a Glyphs `.glyphspackage` source, glyph names in the `-ar.init/.medi/.fina` style, `entry`/`exit` + `top`/`bottom`/`_top` anchors (except legacy Amiri), feature code kept inside the source, and a fontmake build with HarfBuzz shaping tests. Qahiri is the clearest small Kufic example of the dotless-skeleton approach.

### Cited Findings
- **Licences** (Google Fonts METADATA.pb, `license: "OFL"` for all) and repositories, all on [google/fonts ofl/*/METADATA.pb](https://raw.githubusercontent.com/google/fonts/main/ofl/amiri/METADATA.pb):

| Font | Repository | Designers |
|---|---|---|
| Amiri | googlefonts/amiri | Khaled Hosny, Sebastian Kosch |
| Reem Kufi | googlefonts/reem-kufi | Khaled Hosny, Santiago Orozco |
| Aref Ruqaa | aliftype/aref-ruqaa | Abdullah Aref, Khaled Hosny, Hermann Zapf |
| Kufam | originaltype/kufam | Original Type, Wael Morcos, Artur Schmal |
| Marhey | googlefonts/Marhey | Nur Syamsi, Bustanul Arifin |
| Mirza | Tarobish/Mirza | KB Studio |
| Rakkas | googlefonts/Rakkas | Zeynep Akay |
| Lalezar | BornaIz/Lalezar | Borna Izadpanah |
| Noto Kufi/Naskh Arabic | notofonts/arabic | Google |
| Alkalami | googlefonts/font-alkalami | SIL International |

  - Same pattern for rakkas, lalezar, kufam, marhey, mirza, notokufiarabic, notonaskharabic, reemkufi, arefruqaa and alkalami.
- Qahiri is "a Kufic typeface based on the modernized and regularized old manuscript Kufic calligraphy style of … Mohammad Abdul Qadir", under OFL 1.1. — [Qahiri README](https://raw.githubusercontent.com/aliftype/qahiri/main/README.md)
- Reem Kufi is based on early Kufic (Mushafi) "retrofitted to the Fatimid Kufic grid". It has `cv01`, `cv02`… character variants and ships as a variable font (weight) plus Fun (COLRv0) and Ink (COLRv1) colour versions. — [Reem Kufi README](https://raw.githubusercontent.com/aliftype/reem-kufi/main/README.md); [Makefile](https://raw.githubusercontent.com/aliftype/reem-kufi/main/Makefile)
- Amiri was developed 2008–2022. v1 is considered mature; "maintaining Amiri is increasingly time and effort-consuming due to … decisions taken early on due to software limitations". Its source is now `sources/Amiri.glyphspackage`, with 6,204 entries in the glyph order list. — [Amiri README](https://raw.githubusercontent.com/aliftype/amiri/main/README.md); [Amiri order.plist](https://raw.githubusercontent.com/aliftype/amiri/main/sources/Amiri.glyphspackage/order.plist)
- Raqq is a manuscript Kufic (3rd-century AH Qur'an style) with 361 glyphs. Its build runs `update-overhang-fea.py`, a script that generates feature code from glyph geometry. — [Raqq README](https://raw.githubusercontent.com/aliftype/raqq/main/README.md); [Raqq Makefile](https://raw.githubusercontent.com/aliftype/raqq/main/Makefile)
- Aref Ruqaa comes in Regular/Bold plus Ink colour (COLRv1) versions. Its Latin part is based on AMS Euler. — [Aref Ruqaa README](https://raw.githubusercontent.com/aliftype/aref-ruqaa/main/README.md)
- Kufam: Glyphs sources `Kufam_Arabic_Latin_Roman_Master.glyphs` and `Kufam_Latin_Italic_Master.glyphs`, with the Arabic set shared between them. Variable `wght` axis, 100–900. Inspired by 7th-century Kufi inscriptions. — [Kufam README](https://raw.githubusercontent.com/originaltype/kufam/master/README.md)
- Alkalami (SIL, Rubutun Kano style) uses "a UFO-based design and production workflow, with all sources in open formats and a completely open-source build toolkit". — [Alkalami README](https://raw.githubusercontent.com/silnrsi/font-alkalami/master/README.md)
- Noto Arabic (Kufi, Naskh and others) is built by GitHub Actions with `make build/test/proof`, FontBakery QA, and shaping checks. — [notofonts/arabic README](https://raw.githubusercontent.com/notofonts/arabic/main/README.md)
- Rakkas uses Ruq'ah from Egyptian 1950s–60s movie posters, contextual alternates, vertical cascading, and "dot marks… significantly smaller… as they do not share the thickness of the stroke". — [Rakkas README](https://raw.githubusercontent.com/zeynepakay/Rakkas/master/README.md)
- Lalezar is a revival of 1960s–70s Iranian "Film-Farsi" poster lettering. — [Lalezar README](https://raw.githubusercontent.com/BornaIz/Lalezar/master/README.md)
- **Anchor naming in practice:**
  - Qahiri: `entry`, `exit`, `top`, `bottom`, `top.alt`, and `_top`/`_top.alt` on marks.
  - Amiri: `TaaAbove`, `TashkilAbove`, `TashkilBelow`, with a custom curs.
  - Glyph naming follows GlyphData `-ar` names.
  - [Qahiri glyphs](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/glyphs/behD_otless-ar.medi.glyph); [Amiri glyphs](https://raw.githubusercontent.com/aliftype/amiri/main/sources/Amiri.glyphspackage/glyphs/beh-ar.init.glyph)

### Inferences
- Reference fonts already in Logo Studio's test data (Kufam, Marhey) are the "precomposed + touching-edges" type. Qahiri and Reem Kufi (both locally available in the scratchpad) are better structural references for "draw missing letters", because their skeleton/mark split and their alternates encode how one stroke family covers many letters.
- Reading a reference font's structure needs no Glyphs licence: a `.glyphspackage` is plain OpenStep plist text (each glyph file shows anchors, components and transforms), and glyphsLib/openstep-plist parse it in Python.

### Gaps
- The source trees of Mirza (Tarobish/Mirza), Marhey, Lalezar and Rakkas were not inspected. The README paths tried returned 404 or were not attempted, and github.com tree pages are blocked by the session proxy.
- Noto Kufi Arabic's source layout was not inspected.
- aliftools' README path returned 404. Its filters (ClearPlaceholdersFilter etc.) are known only from Makefile usage.

## Q4. Parametric and variable Arabic: DigitalKhatt, AlQalam, Lazrek CurExt, DecoType ACE/Tasmeem, kashida axes

### Takeaway
Parametric Arabic research (METAFONT/MetaPost) treats the letter as a program with stretch parameters. DigitalKhatt is the mature open example: MetaPost glyphs with `lefttatweel`/`righttatweel` parameters, generated anchors, and output to CFF2 variable fonts. DecoType's ACE (commercial) models script behaviour beyond the four positional forms. For Logo Studio, the useful idea is that a letter is a parameterised skeleton whose joins and marks are *computed* from parameters, not stored as fixed points.

### Cited Findings
- **DigitalKhatt / VisualMetaFont (MIT code; fonts OFL 1.1):**
  - A font project is MetaPost files + `features.fea` + `parameters.json` + C++ classes (`src/automedina`, e.g. `OldMadina`, `IndoPak`).
  - Glyphs are drawn by tracing scanned Mushaf images. The Alef height is set to 600–700 UPEM and a `lineheight` baseline variable is used.
  - The build produces OpenType CFF2, in either "Extended" or "Standard" form. `ttx` is used for post-processing and WOFF2.
  - [VisualMetaFont README](https://raw.githubusercontent.com/DigitalKhatt/VisualMetaFont/master/README.md); [digitalkhatt.org README](https://raw.githubusercontent.com/DigitalKhatt/digitalkhatt.org/master/README.md)
- **Lazrek's CurExt** "generates curvilinear stretching of Arabic characters through repeated calls of Metafont". A kashida's length is one variable: `draw (0,0){dir -56} .. {dir 30} (50 + extension,0)` with extension = 0, 50, 100. — search-result snippets of [TUGboat 24:3 Lazrek](https://TUG.org/TUGboat/tb24-3/lazrek.pdf) (PDF not fetchable; tug.org blocked)
- **AlQalam (Sherif & Fahmy)** is a parameterised METAFONT Arabic font for "joining glyphs together and rendering words with imperceptible junctions and smoother letter extensions". — search snippet of [TUGboat 29:1 Sherif](https://TUG.org/TUGboat/tb29-1/tb91sherif.pdf) (not fetched)
- **DigitalKhatt variable font** for LuaLaTeX: "the DigitalKhatt OpenType variable font produced from a METAFONT-based dynamic font". — search snippet of [TUGboat 42:3 Anane](https://TUG.org/TUGboat/tb42-3/tb132anane-variable.pdf) (not fetched)
- **DecoType (secondary sources):**
  - Thomas Milo co-founded DecoType in Amsterdam in 1985. ACE (Arabic Calligraphic Engine) was built first for Ruqaa, then for Naskh. ACE is the engine of WinSoft's Tasmeem plug-in for InDesign ME, and Milo received the Peter Karow award for it.
  - A wooden "Arabic Letter Box" prototype (1982, with Mirjam Somers) is reported. The date is inconsistent with the 1985 founding.
  - [TUGboat 24:3 Milo](https://TUG.org/TUGboat/tb24-3/milo.pdf) (not fetched); [Aramco World 2007](https://archive.aramcoworld.com/issue/200704/keyboard.calligraphy.htm); [fontke on Karow award](https://m.fontke.com/article/1770)
- **Variable axes in open Arabic fonts:** Kufam `wght` 100–900 ([Kufam README](https://raw.githubusercontent.com/originaltype/kufam/master/README.md)); Reem Kufi variable weight ([Reem Kufi README](https://raw.githubusercontent.com/aliftype/reem-kufi/main/README.md)); Raqq built with `--output=variable` ([Raqq Makefile](https://raw.githubusercontent.com/aliftype/raqq/main/Makefile)).
- Qahiri implements kashida as discrete glyphs (`kashida-ar`, `kashida-ar.half`) inserted by GSUB, not through an axis. — [Qahiri fontinfo.plist](https://raw.githubusercontent.com/aliftype/qahiri/main/sources/Qahiri.glyphspackage/fontinfo.plist)

### Inferences
- DigitalKhatt's "anchor = function(glyph, params)" is the pattern to copy if Logo Studio lets letters stretch: compute entry/exit/mark anchors from the stretched skeleton instead of storing them.
- Its standard-OpenType fallback (pre-generated width alternates) is how a logo-derived font could support kashida in ordinary apps.
- No open Arabic font with a registered kashida or width axis was confirmed in this session.

### Gaps
- The TUGboat PDFs (Lazrek, Sherif/Fahmy AlQalam, Anane DigitalKhatt-variable, Milo) could not be fetched. Details of AlQalam's parameter set and ACE's letter-block model come only from search snippets and secondary sources.
- The AlQalam repo (MohamedIbrahim/AlQalam) returned 404. Its current location is unknown.
- DecoType's archigrapheme / letter-block model is not documented in any primary source reached here.

## Q5. Python libraries for Logo Studio: licences and what each gives

### Takeaway
The whole stack Logo Studio needs is permissive (MIT, Apache-2.0 or BSD), pure Python or with prebuilt wheels, CPU-only, and **fontTools 4.69.1 and uharfbuzz 0.57.0 are already installed** in this environment. The minimal useful chain:
- ufoLib2 (store the letter library as a UFO with entry/exit/top/bottom anchors);
- ufo2ft or fontmake (compile to TTF, auto-generating `curs`/`mark`/`mkmk`);
- uharfbuzz (shape any word and read back the glyph positions);
- fontTools (read reference fonts' GSUB/GPOS/components, use pens, run varLib);
- skia-pathops (remove overlaps from assembled words).

### Cited Findings
- **fontTools:** MIT ("Copyright (c) 2017 Just van Rossum"). Covers TTX, pens, varLib, ufoLib, feaLib and table read/write. Logo Studio can use it for:
  - writing a font;
  - reading GPOS/GSUB;
  - checking whether a glyph is a composite (the local probe read curs EntryExitRecords and composite counts with it).
  - [fontTools LICENSE](https://raw.githubusercontent.com/fonttools/fonttools/main/LICENSE); local probe
- **uharfbuzz:** Apache-2.0. Cython bindings that bundle minimal HarfBuzz sources, so no system HarfBuzz is needed. API: `hb.Blob.from_file_path → hb.Face → hb.Font`, `buf.add_str(text); buf.guess_segment_properties(); hb.shape(font, buf, features)`, then `glyph_infos` and `glyph_positions` (x_advance, x_offset, y_offset). — [uharfbuzz README](https://raw.githubusercontent.com/harfbuzz/uharfbuzz/main/README.md); [LICENSE](https://raw.githubusercontent.com/harfbuzz/uharfbuzz/main/LICENSE)
- **ufoLib2:** Apache-2.0. "A thin representation of the UFO 3 data model, intended for programmatic manipulation and fast batch processing", API-compatible with defcon where possible. — [ufoLib2 README](https://raw.githubusercontent.com/fonttools/ufoLib2/main/README.md); [LICENSE](https://raw.githubusercontent.com/fonttools/ufoLib2/main/LICENSE)
- **defcon:** MIT. UFO3 objects with change notifications, aimed at editors. The optional `defcon[pens]` adds fontPens. — [defcon README](https://raw.githubusercontent.com/robotools/defcon/master/README.rst)
- **booleanOperations:** MIT (© 2013 Frederik Berlaen). Union, difference, intersection and xor via pyclipper; `manager.union(contours, pointPen)` is what "remove overlaps" does. — [README](https://raw.githubusercontent.com/typemytype/booleanOperations/master/README.rst); [LICENSE](https://raw.githubusercontent.com/typemytype/booleanOperations/master/LICENSE)
- **skia-pathops:** BSD-style (© 2011 Google). Python bindings for Skia PathOps (intersection, union, difference, xor). Used as fontmake's `--overlaps-backend pathops` in Reem Kufi's build. — [skia-pathops README](https://raw.githubusercontent.com/fonttools/skia-pathops/main/README.md); [LICENSE](https://raw.githubusercontent.com/fonttools/skia-pathops/main/LICENSE); [reem-kufi Makefile](https://raw.githubusercontent.com/aliftype/reem-kufi/main/Makefile)
- **fontmake:** Apache-2.0. Compiles `.glyphs`, UFO or `.designspace` to TTF/OTF and variable fonts (`fontmake -i -- MyFont.designspace`). — [fontmake README](https://raw.githubusercontent.com/googlefonts/fontmake/main/README.md); [LICENSE](https://raw.githubusercontent.com/googlefonts/fontmake/main/LICENSE)
- **ufo2ft:** MIT. Its feature writers generate `curs` from `entry`/`exit` anchors and `mark`/`mkmk` from `top`/`_top`-style anchors. — [cursFeatureWriter.py](https://raw.githubusercontent.com/googlefonts/ufo2ft/main/Lib/ufo2ft/featureWriters/cursFeatureWriter.py); [ufo2ft LICENSE](https://raw.githubusercontent.com/googlefonts/ufo2ft/main/LICENSE)
- **glyphsLib:** Apache-2.0. Converts `.glyphs`/`.glyphspackage` ↔ UFO (`glyphs2ufo`), so Logo Studio can read Glyphs-format reference sources. — [glyphsLib LICENSE](https://raw.githubusercontent.com/googlefonts/glyphsLib/main/LICENSE); usage in [amiri Makefile](https://raw.githubusercontent.com/aliftype/amiri/main/Makefile)
- **glyphConstruction:** MIT. Recipe parser and glyph builder (see Q2). — [LICENSE](https://raw.githubusercontent.com/typemytype/GlyphConstruction/master/LICENSE)
- **GlyphsInfo GlyphData.xml:** MIT. Canonical Arabic glyph names and positional-form Unicode/production names (see Q2). — [LICENSE](https://raw.githubusercontent.com/schriftgestalt/GlyphsInfo/master/LICENSE)
- **mekkablue scripts:** Apache-2.0, but they run inside Glyphs.app (GlyphsApp API), so they are ideas to port rather than libraries to import. — [mekkablue README](https://raw.githubusercontent.com/mekkablue/Glyphs-Scripts/master/README.md)

### Inferences
Concrete uses for Logo Studio:
1. **"Export the logo as a font"**: build a `ufoLib2.Font` with glyphs named per GlyphData (`beh-ar.init`, `behDotless-ar.medi`…), anchors `entry`/`exit`/`top`/`bottom` and mark glyphs with `_top`/`_bottom`. Add a minimal FEA with init/medi/fina (or let the glyph names drive it) plus a Qahiri-style ccmp decomposition, then compile with ufo2ft `compileTTF` (or fontmake with the pathops overlaps backend).
2. **Shaping as an oracle**: use `uharfbuzz` to shape each target word with the exported font, or with a reference font, to get the correct positional form sequence (the joining state machine handles alef/dal/reh/waw breaks, lam-alef and ZWJ/ZWNJ) and the expected positions. Compare these with Logo Studio's own assembly.
3. **Reading reference structure**: use fontTools to list composites/components, mark anchors (GPOS type 4/6 records) and curs anchors per glyph in Kufam, Marhey, Qahiri, Reem Kufi, Rakkas and Amiri. Use glyphsLib/openstep-plist to read `.glyphspackage` sources, including ccmp recipes, directly.
4. **Geometry**: use skia-pathops (faster) or booleanOperations to union the touching letter outlines and the kashida joins into clean logo outlines, and fontTools pens (RecordingPen, TransformPen, BoundsPen, SVGPathPen) to move outlines between SVG, glyph and anchor coordinates.

### Gaps
- Exact current versions on PyPI beyond those pinned (fonttools 4.68–4.69.1, uharfbuzz 0.57.0, fontmake 3.12.2, ufo2ft 3.11.0, ufoLib2 0.19.1) were not re-checked against PyPI pages.
- skia-pathops' licence file is a BSD-style Google notice. Its exact SPDX identifier was not confirmed.
