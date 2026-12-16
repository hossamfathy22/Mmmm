# فرشاة الشعار الخطية — Calligraphic brush from a logo

Browser tool with no build: `engine.js` (the engine) and `index.html` (the page). A second, separate engine, `piece-engine.js` with
its page `pieces.html` («محرك القطع»), writes a new word from the logo's own pieces (see *The piece engine* below). Upload a logo written with a calligraphy pen. The tool finds the
brushes (the three fields of Illustrator's *Calligraphic Brush Options*: Angle, Roundness, Size), the strokes and the order they are
written in, and redraws the logo stroke by stroke, as the designer in the videos does in Illustrator and FontLab. It then lists the
designer's steps for that logo: the brush dialogs to create, the strokes to draw, the edits, Expand and the export.

The criterion is the match with the uploaded logo: a change goes in only if it does not lower the match on the test logos.

## Accuracy on the test logos

Match of the drawing with the logo (IoU at full resolution, %), by engine:

| Logo | 10c6713 | Engine 16 (fixed nib by default) | Engine 17 (Auto) | Auto chose | Illustrator, fixed nib (E17) | After final correction (E16 → E17) |
|---|---|---|---|---|---|---|
| demo «أوسان» | 95.4 | 90.3 | **95.4** | flat pen with pressure | 87.0 | 98.8 → 98.8 |
| bakeel | 94.9 | 76.0 | **94.9** | flat pen with pressure | 64.4 | 99.2 → 99.2 |
| calla | 95.3 | 77.8 | **95.3** | rounder brush with pressure | 70.3 | 98.6 → 99.6 |
| calla_ai | 94.5 | 76.5 | **94.5** | rounder brush with pressure | 57.7 | 98.4 → 99.3 |
| khubza | 88.3 | 81.4 | **88.3** | flat pen with pressure | 75.7 | 98.0 → 98.3 |
| maghzal | 96.7 | 86.4 | **96.7** | rounder brush with pressure | 79.0 | 99.3 → 99.3 |
| makkah | 96.2 | 97.1 | **97.1** | fixed flat pen | 97.1 | 99.5 → 99.5 |
| owsan | 92.8 | 85.6 | **92.8** | flat pen with pressure | 75.1 | 99.4 → 99.4 |
| thamania | 90.4 | 87.3 | **90.4** | flat pen with pressure | 74.8 | 99.2 → 99.2 |
| turkiana | 93.0 | 85.7 | **93.0** | flat pen with pressure | 77.3 | 98.9 → 98.9 |
| two | 95.7 | 96.3 | **96.6** | fixed flat pen | 96.6 | 98.7 → 98.7 |

Engine 16 made the fixed nib of the videos the default. Measured afterwards on every logo, that lowered the match almost everywhere
(«بكيل» 94.9 → 76.0, «كالا» 95.3 → 77.8). Engine 17 makes the drawing method a choice, and «تلقائي» (Auto) keeps the method
that draws each logo best. «Illustrator» is the match of the same paths drawn with a fixed nib, which is what pasting the spines and
applying the brush in Illustrator gives without a tablet; the final correction is the outline fit described below (these figures
are on the older black-and-white measure; see «Tracing finer than a pixel» for the current one).

## Drawing methods (from the videos)

Default: «تلقائي» (Auto), the closest drawing. With the fixed flat pen as the default (engine 18) the strokes were first fitted with
pressure, tapering like the logo, and then redrawn with one even width: on a phone the drawing was seen getting worse at the end
(bakeel with its English lines: 87% with pressure, 82% at the end). Auto keeps the better drawing; the Illustrator figure is still shown
beside it, and «نسخ SVG المُعبّأ» carries the drawing into Illustrator exactly. The fixed flat pen is still in the menu. With Auto, drawing
/ Illustrator: demo 95.3 / 87.1, bakeel 95.0 / 64.4, calla 95.3 / 70.3, calla_ai 95.4 / 57.2, khubza 91.5 / 79.2, maghzal 96.8 / 78.8,
makkah 97.1 / 97.1, owsan 92.8 / 75.1, thamania 91.4 / 76.3, turkiana 93.7 / 76.2, two 96.6 / 96.6.

**Printed Latin lines are not drawn with the brush.** A line of separate letters of about the same height under the calligraphy
(KHUBZA, TURKIANA, SALON, a web address) is left out of the brush drawing and its match, shown as the faint original, and taken from the
original as it is in the final correction. The logo's main line always stays with the brush (separate Arabic letters such as أوسان or
كالا can look like a Latin line). Fixed pen: khubza 53 → 12 strokes and 15 → 7 s, corrected 98.0 → 98.2%; turkiana 52 → 18 strokes,
corrected 98.3%; calla_ai 23 → 15 strokes; the others unchanged. `window.__knobs={latin:0}` draws them with the brush again.

**Two dots that touch are two touches of the pen.** Two dots of a letter that touch at a corner are one piece of ink, read as one
stroke. A piece with a waist was already cut in two, but only when the whole piece was at most 3.5 nibs long and the waist showed in the
pressure reading, which stops at 1.6 nibs. On the bakeel logo with its English lines the two diamond dots measured 3.5 nibs and a
hundredth, wider than 1.6 nibs, and were drawn as one wavy stroke. The waist is now also read from the ink's own width (narrower than
45% of the blobs on both sides, each blob at least 0.6 nib wide and no longer than 2.5 nibs): the two dots are two strokes again, the
match unchanged (92.2%), and the 11 test logos are unchanged to the decimal.

| Option | Where it is in the videos | What the tool does |
|---|---|---|
| تلقائي (Auto) | — | tries the methods below on the logo and keeps the most accurate on screen (may use pressure) |
| قلم خطّي بالضغط (flat pen with pressure) | Paintbrush with a tablet in Illustrator | the flatter of the two pen readings, a pressure profile per stroke |
| فرشاة أكثر استدارة بالضغط (rounder brush with pressure) | «مغزل» (pointed crescents, round dot), «كالا», the iPad (Apple Pencil) in «عزنا بطعنا», the Art brush of «حبشتكلات» | the rounder of the two pen readings, pressure does the rest |
| قلم خطّي ثابت (fixed flat pen, **default**: what Illustrator draws) | «صنعاء/عدن», «عزنا بطعنا», «شاي/شات», «هلا/بِشت/على», «مكة»: Variation 0 in every brush dialog | the reading of the videos (Auto tries both), refined with pressure first; each stroke's median pressure then becomes its brush size and the paths are refitted for the fixed nib |
| قلم دائري أحادي السمك (monoline round pen) | «جلمود» (loops), then Expand | roundness 100%, size = median stroke width |

Two methods of the videos are not brushes: the FontLab skeleton with a flat or parallelogram nib, then Expand and node editing
(«أوسان», the second workshop video), and geometric construction with the Pen tool and rectangles («برادا», the angular «جلمود»,
«فيلاريه», the Kufic «عزنا», «درب الحياة»). Both end in an outline; the final correction gives that outline directly.

Auto: the pen is read two ways: the reading of the videos (one median width per direction, every direction weighted equally) and
the first engine's reading (every sample weighted, better for designed lettering with cut ends). Either can come out the flatter. The
reading that draws the logo better before refining is kept, with one exception: when the two find clearly different nibs (roundness
more than 1.5× apart), the reading of the videos is kept unless the other draws better by more than 1.5 points, because with pressure
a rounder nib can mimic a flatter one and the match alone cannot tell them apart. The strokes are then refined with pressure. When
pressure gains less than 6 points over the same paths drawn with a fixed nib, the strokes are also refitted for a fixed nib from both
readings, and the candidate with the best full-resolution match is kept; a fixed nib within 0.1 point of the best wins, since that is
what Illustrator draws. The line under the method says what was tried and what won, and the diagnostics card how far the two readings
agree.

How far refining may move the brush from the reading: with pressure ×1.2 in roundness and 4° in angle (pressure takes up the rest);
for a fixed nib ×1.05 and 1.5°, which draws the logo best there.

How many brushes: a designer draws a logo with one to three brushes per line, not one per stroke. After the first refining, the strokes
of each line are grouped by brush (long strokes weigh more); a second or third brush stays only if the strokes it changes get clearly
better. The grouping is kept only if the drawing loses at most 0.1 point; otherwise the earlier grouping (one brush per distinct
reading, near-identical brushes merged) stays.

## The logo's text (field «نص الشعار»)

Typing the logo's text tells the tool its letters. Arabic letters join the next one except ا د ذ ر ز و (and ة ى ء, which end a
word), so the text says how many word parts (pieces of ink) to expect, how many letters each holds, and which letters carry dots
above or below. The tool then:

1. takes the line of writing with the most ink (a line of separate Arabic letters such as «أوسان» can pass for Latin; the typed text
   decides);
2. matches the pieces of ink to the word parts from the right (one to one, a part drawn in two or three pieces such as the bar of ك,
   or parts that touch in one piece), by order and width;
3. cuts each piece into its letters where only the thin join runs on the baseline, near where each letter's usual width for its form
   puts the border (a medial ن or ي is a short tooth, a final one a full bowl);
4. gives each dot, hamza and haraka to the nearest letter that still waits for one on that side of the baseline (a dash counts as
   two dots by its area).

Each stroke is named by the letter where the pen starts it; the steps card shows the letter, and the first time a letter comes, how
the designer draws it in the videos. The writing order follows the text: letter by letter, a letter's strokes from the top, dots and
marks after their word. Only names and order change, read once the analysis is over, so every number stays the same. The text is
saved with the project; the demo opens with «أوسان».

Read on the test logos:

| Logo | Text | Letters and dots |
|---|---|---|
| ثمانية | ثمانية | all 6 letters, 8 dots |
| تركيانا | تُركيانا | all 7 letters, dots and damma |
| خبزة | خُبزة | all 4 letters, dots and damma |
| مكة | مكة | all 3 letters (the bar of ك joined to its letter) |
| أوسان (two versions) | أوسان | all 5 letters, hamza and dot |
| مغزل | مغزل | ل and ز right; م and غ share their border badly |
| كالا | كالا | the two pieces right; inside them the letters overlap too much for straight borders |

Borders are vertical lines, so letters that lie over each other (the very stylised «كالا», «مغزل») are split only roughly.

## Letter by letter (option «ارسم حرفًا حرفًا كما في الفيديو»)

In the videos a letter is its own stroke, and the next letter starts over the end of the last one: ل is an upright whose foot runs
over the joint, final ي starts at its head, each diagonal of ك and its bar are strokes of their own. The skeleton does not know this:
its strokes run on from one letter into the next along the baseline. With the text typed and this option on, a stroke that crosses
the border between two letters near the baseline is cut there, and each piece runs 0.8 of the nib over the joint (0.25 and 0.5 drew
worse, 1.2 no better). The cut is made after the brush is read, each piece keeping its stroke's brush, so the brush stays the one the
logo shows. Strokes are named by the letter that holds most of their length.

«مكة» comes out as in the video: م one loop, the bar of ك, its two diagonals, ة one stroke; 5 strokes, 20 points.

Illustrator match (fixed nib) without and with the option:

| Logo | Without | Letter by letter | Cuts |
|---|---|---|---|
| مكة | 97.1 | **97.4** | 2 |
| أوسان | 85.6 | **86.0** | 1 |
| أوسان (second) | 96.3 | **96.7** | 1 |
| ثمانية | 88.5 | **88.8** | 4 |
| demo | 90.1 | **90.2** | 1 |
| خبزة | 83.0 | 83.0 | 1 |
| كالا, calla_ai, bakeel | same | same | 0 |
| تركيانا | **87.5** | 87.3 | 2 |
| مغزل | **86.4** | 86.3 | 2 |

Higher on five logos, lower by 0.1–0.2 on two (in «مغزل» the letters themselves are read only roughly), so it stays an option, off
by default. Letters that the videos draw in one stroke across a skeleton junction (ه as a figure 8, و head and tail) are not yet
joined into one.

## A new word in the logo's hand (field «كلمة جديدة»)

Once the logo is read and its text typed, a new word typed under «خطوات المصمم» is written at the logo's measures. Each letter is
taken in this order:

1. **The same letter in the same form from the logo** (white): its strokes and its dots are copied as the logo has them.
2. **The same letter in another form, or a letter with the same body** (white): this is used only where the two forms share their
   shape. The shape changes for every form of ع and ه, and for joined against unjoined forms, except ط and the letters that never
   join on. A borrowed body gets its own dots, placed at the logo's dot height, from the logo's own dot strokes.
3. **Otherwise a guess** (orange): the centre lines of the letter in Aref Ruqaa, scaled to the logo's letter height and drawn with
   the logo's nib. Guesses are marked so they can be fixed by hand.

Letters are joined along the baseline by straight strokes (blue). The gaps between word parts and between words come from the
logo, measured between the letters' borders, so a word part that tucks under the one before it keeps that overlap. A stroke that
runs on through several letters is cut at the letter borders, and each letter keeps its piece plus half a nib past its edges.
Without the cut, the letter the stroke was not voted to would have no body.

How a letter is cut out of the logo:

- **Borders where the letters really meet.** Once the strokes are drawn, the borders inside each piece of ink are found again.
  A border should be crossed by the pen once, on the baseline (the join). No stroke should cross it above or below the line,
  because that would cut a head, a loop or a tail in two. The reading's own border only pulls weakly.
- **Each word part keeps its own ink.** A stroke point counts for a letter only on that letter's ink, so word parts that overlap
  in x do not take each other's strokes (ر no longer carries the tall stroke of the س that tucks under it).
- **The baseline is where the letters end.** It is the row with the most ink, unless a lower row holds about as much (0.9 of it)
  and at least three letters end on it. In a logo with a hairline along its x-height as heavy as its bar, the most ink is the
  letters' tops.
- **A stroke end that only touches a border does not cross it** (within 0.6 nib): the slash of a ك that touches the alef after it
  stays with the ك.
- **An alef joined to the letter before it is its upright.** The border runs half a nib right of the upright, not where the
  columns hold the fewest strokes (where the top bar of a ك reaches over to the alef, the slash of the ك fell to the alef).
- **Two or three dots drawn as one dash are dots.** A flat piece about a nib thick, wholly under the baseline (or above the
  letters) and a few nibs long, where the text has two or three dots, is read as those dots, not as a body.
- **لا is parted by its arms, not by an upright border.** Its two arms cross. The left top is the alef's, the right top the lam's.
  A stroke holding both tops is cut at its lowest point between them, and the foot stays with the lam. Copied together into
  a new لا, the two keep the logo's own crossing.

Measured on four «نيوبرسيلا» sketches. The logo's own word is written again from the letters cut out of it, then matched against
the logo (ink overlap, best shift). Before: 32.4 / 36.1 / 41.5 / 42.8, mean 38.2. After: 64.6 / 54.9 / 50.7 / 46.2, mean 54.1.
Known flaw: in one of the four, لا was not parted. The lam's stem went to the ي before it, so that logo has no alef to lend. «رجوع إلى الشعار» brings the logo back
untouched. The word exports like the logo. The fonts are bundled in `fonts/` and `fonts/ref/` (SIL OFL 1.1, `fonts/OFL.txt`,
`fonts/ref/OFL.txt`). The last three rules above leave this round trip as it was (54.1, each sketch the same) and raise «عدن»
below from 18.2 to 20.7 (the other three words unchanged), measured against the previous version; the brush scores of the test
logos are unchanged too.

Measured on two two-line logos: write one line from the letters of the other line, and match it against the real line. The score
is ink overlap of the whole word, at the logo's scale, best shift. Because a word is laid out differently from the real one, the
numbers are low for every method; what matters is the difference.

| Word (letters from) | Logo's letters | Font only | Taken from the logo |
|---|---|---|---|
| على (هلا) | **19.7** | 15.1 | ل |
| هلا (على) | **16.8** | 13.9 | ل |
| عدن (صنعاء) | 18.1 | 18.1 | none: ع ن in other shapes |
| صنعاء (عدن) | 13.5 | 13.5 | none |

Where the logo holds the letter, its own letter beats the font. A logo has few letters, though, so most letters of a new word are
still guessed. Before the shape rule, ن and ع were borrowed in the wrong shape (a medial tooth for a final ن): this scored
18.9 / 13.4 but did not read as the word, so it was dropped. Known flaw: where the letter reader draws a cell too wide (ل in «على»
takes the tail of ع), the borrowed letter carries that piece with it. In a third logo (شاي / شات) the second line was not read
at all, so it could not be tested.

## The piece engine (page «محرك القطع», `pieces.html` + `piece-engine.js`)

A separate engine for logos built from geometric pieces (Kufic logos drawn in Illustrator with the Pen tool and rectangles). It
writes a new word the way the designer does in two screen recordings of such logos: it cuts, flips and lowers the logo's own
pieces and never scales them. It shares nothing with the pen engine but the reading of the logo: `engine.js` says which ink
belongs to which letter of the typed text (its first stroke extraction is enough: on both recorded logos the reading is the same
as after the full refinement, in under a second instead of minutes). The pen engine's page and results are unchanged.

The designer's steps, each done without a hand:

1. **The logo's pieces**, found from its letters: the alef (its stub from a touching neighbour cut away; a foot that goes one way
   is a join, a serif both ways stays), a stem with a foot to one side, the tooth (that stem cut down to the ك's top, or the
   alef's foot turned up as its head), the loop (the ring round the largest counter) and the whole loop letter, the ك's frame
   without its flag, the ر, a dot (a round mark of the logo, else a circle) and the Latin letters (a «C» open on the right is
   the ع's head).
2. **Guide lines from the logo**: the alef's top, the short letters' top, the ك frame's top, the bar (its top and bottom) and the
   tail line (as far below the bar as the alef rises over the short letters). Where the ك's frame stands higher than the short
   letters, full-height pieces are lowered by the difference, so their feet become tails below the line.
3. **The reference font at the logo's own size**, for what the logo lacks: of 18 fonts (`fonts/ref/`, SIL OFL 1.1), the one
   whose letters, written at the logo's size and redrawn with the logo's pen, lie nearest the logo's own. The pen is a
   rectangular nib (width × height) fitted on the logo's loop: thick where the logo is thick, a hairline where it is a hairline.
4. **Each letter from the right by a recipe**: ا ل from the alef (flipped so its foot meets the join); ر ز from the lowered stem
   or the logo's ر; ع غ from the Latin «C» or the loop opened on the right; ح ج خ from the ك's frame; و from the whole loop
   letter lowered, or loop + tooth + the ر's tail; س ش from three teeth and a bowl (two lowered stems whose feet meet, or the
   reference's bowl in the logo's rhythm with the logo's pen); final ى ي as the bowl hanging from the line; ب ت ث ن ي as a tooth,
   a final one flipped; the logo's own letter where it has it; otherwise the reference font's letter with the logo's pen and
   the logo's dots.
5. **One bar at the logo's thickness**, and the designer's spacing: parts of a word close (0.6 of a stem at most), words two
   stems apart.
6. **Copies that change one letter**: every other way of making a letter, the rest kept, to choose by eye.

The word is shown under the logo at the same scale on the logo's guide lines, coloured by where each part came from (the logo's
pieces, borrowed with the logo's pen, the bar, the dots), with each letter's recipe, the copies, the pieces found and the measures.
«نزّل الكلمة PNG» saves the word at the image's scale. The page opens on a sample drawn by itself in Reem Kufi («الكرم»).

Measured against the designer's own new word on the two recorded logos (baselines aligned, best shift, ink overlap of the word
and mean of the letters slid over the designer's), with no hand help:

| Logo | Piece engine: word | letters | Pen engine's new word: word | letters |
|---|---|---|---|---|
| lowered style (frame above the short letters) | **57.4** | **75.4** | 24.2 | 49.2 |
| level style (frame with the short letters) | **59.1** | **82.4** | 32.8 | 51.5 |

These are the numbers of the Python prototype the rules were found with (57.4 / 75.4 and 59.4 / 82.0); the page gives the same
word through its own upload (pixel overlap with the prototype's 1.000 and 0.98). Weak letters: ع (a «C» where the designer drew an
«a» and an arm), ب and ر in the lowered style; و and س in the level style.

On logos written with a pen (the test logos of this README) the pieces do not exist as such: the guide lines run together or most
letters are borrowed, and the page says the pen engine suits the logo better.

## The line engine (page «محرك الخطوط», `lines.html` + `line-engine.js`)

A third engine, for logos whose letters are built from lines: uprights, thin flat strokes, a run of teeth, a letter going down
under the line. It follows the designer's line method: a letter is read as lines, not as a picture. ع is an upright on the left
with a flat stroke leaving its top to the right («[»); ح is an upright on the right with a flat stroke leaving its top to the
left («]»); ل is a tall tooth; س is three teeth and a bowl. The logo is searched for the upright and the flat stroke that meet
the same way, they are cut out where the white separates them, made longer only along their own slant (a stem) or their own
flat stroke (its cross-section repeated), never scaled, bent or turned, and put together on the logo's own guide lines with the
logo's own letter spacing. It shares no code with the other two engines.

Every step is recorded with its numbers and shown on the page with a picture and an Arabic explanation:

1. **The ink**: the logo in black and white, worked at a scale where its stem is about 72 px across (so cuts stay smooth). The
   Arabic line is the one whose widest joined piece is widest for its height (Latin letters stand apart).
2. **The slant**: the shear that makes the column profile sharpest, made exact from what the found stems still lean.
3. **Stem and hairline**: rows of the same width standing on each other in the upright picture (a chain is followed only while
   its middle stays on the line fitted on its upper part, so a foot does not bend it); the hairline is the most common height
   of short vertical runs.
4. **The guide lines**: the stems' tops (T) and the short teeth's (T2) from the most common tops, the line (B) where most
   columns end, the lowest tail (D), the highest ink that is not a dot (A).
5. **The parts by lines**: for each upright, the kind of top (cut flat, or a flat stroke leaving it to the right Γ or to the
   left ㄱ) and of foot (followed down its own ink: going left, going right, going down); the thin flat strokes and whether their
   ends are free; the run of teeth (flat tops, feet going left, joined); the bowl (a foot running right as a long flat base);
   the tail; the dot; and from a Latin line a straight stem and a letter with a loop and a descender, moved onto the Arabic line.
6. **The cuts**: each part is cut where the white separates it: between two teeth in the middle of the notch's white (row by
   row), between the two uprights under a shared flat stroke in the middle of the white between them, a bowl's base where it is
   still flat, a free foot where the white above it is deepest; ink that comes in with a region but is not joined is dropped.
7. **The reference font**: the logo's own word (Persian letters read as their Arabic twins) is written in each of 22 fonts
   (`fonts/ref/`, SIL OFL 1.1; four at weight 700 added: El Messiri, Changa, Cairo, Beiruti) on the logo's line and slant, at the
   size that fits best, and ranked by how far its outline lies from the logo's (chamfer distance in the logo's pixels). The new
   word is written in the nearest font (or one the user picks among the top five) and split into its letters (each prefix drawn
   with a zero-width joiner keeps the joining form). The reference is read, not drawn with: it gives ع's arm and ح's head beyond
   their upright (the upright taken as the straight line on the logo's slant that best follows the font's curved side), the
   final س's bowl length, the dots' places and the gap between words. The lengths of a letter's parts are taken in proportion,
   as the designer takes them: by the spacing between one letter and the next. The logo's own word is written with the reference
   at the same size, the white between its letters that do not join is measured, and the logo's own letter gap divided by it is
   the proportion (on the test logo 20 / 28.7 = 0.70 with Cairo 700); ع's arm, ح's head and the bowl's length are the reference's
   times that proportion. The gap between words stays the reference's (taking it in proportion too made the word worse: 55%).
8. **The spacing**: between letters the logo's own gap (the white between neighbouring uprights that do not touch); between
   words the reference's at the same size.
9. **Each letter by lines**, from the right: a joined run of tooth letters takes the logo's run of teeth unit by unit (each tooth
   with its own foot between two notch cuts; longer runs repeat the middle unit), ل lengthened up to the highest line, ح raised to
   the stems' line with the ㄱ head stretched to the reference's length and given the logo's own free end of a flat stroke; ع is
   the Γ top with the round foot under it, both arms to the reference's length with the logo's free ends; ر ز the logo's
   descending letter; و a box (the whole arch, the round foot and base closing it, the descent and tail under its right leg) or
   the Latin loop letter, whichever is closer to the reference's و (set on the line with their right ends together); ا the Latin straight stem (or a tooth's straight part) lengthened up; a final س its teeth, the last
   with the free tooth's foot lengthened down to the lowest line, and the logo's bowl lowered as much, kept whole (never pushed
   closer to the foot than 0.6 of a stem), and joined by the base stroke. A letter the logo has no parts for is shown in red from the reference font, not hidden.
10. **The word**: letters placed at the logo's spacing, joined letters joined on the line by the logo's thin base stroke, a tail
    cut short (with a round end of its own width) where the next letter comes down, then the dots. It is shown under the logo at
    the same scale on its guide lines, coloured by where each part came from, over the reference if asked, with the و copies.

Checked against a word built by hand, step by step, with this method on a test logo (the logo stays local, as all test logos
do): the reading is within a pixel of the hand measurements for every guide line, and within a pixel for stem, hairline,
spacing and slant (0.005); all 14 parts cut by hand are found and cut by the engine, overlapping the hand cuts at
96–99.6% (the two small flat-stroke ends 87 and 94%); the whole word, built with the hand-built word's lengths, overlaps it
at 88.9% at three times the logo's pixels, every letter within 1.6 px of its place. The engine on its own (its own font choice,
its own lengths, its own choice of و) overlaps the hand-built word at 86% (it was 61% before the lengths were taken in proportion
to the spacing, the bowl kept whole and و chosen by closeness to the reference): ع's arm comes out 26.6 px where it had been judged
by eye at 27, ح's head 32 where it had been 37.

**Every letter read by its lines.** Before building, each letter of the reference is read the way the designer reads it
(`readLetter`): the ink's middle line (thinned) is cut into straight strokes where it turns, and from those the letter's uprights,
what each has at its top (a flat stroke going right «Γ», going left «ㄱ», both «T», or nothing), what it has at its foot (the line
going right, left, both ways, a tail going down, or nothing), a bowl under the line, closed counters and dots; the page says it in
words for every letter (step «قراءة كل حرف بخطوطه»). Read this way on all 100 letter forms of a reference font, ح is «an upright on
the right with a flat stroke going left from its top» and ع «an upright with a flat stroke going right from its top», as the
designer taught. Letters with no rule of their own are then built from that reading (`buildByLines`): each upright from the logo's
upright with the same head (Γ from the logo's Γ corner, ㄱ from its ㄱ head, a free top from a tooth, raised to the logo's line the
reference's top is nearest) and the same foot (a tooth's feet, the foot going right, a straight cut, the tail), a closed counter
from the logo's arch made as wide as the counter and closed by the thin stroke, a bowl from the logo's bowl, the line from the
logo's thin stroke. The rules for ع ر و س ا ل ب ح are kept as they were (with the hand-built word's lengths it is unchanged, 88.9%); the general rule
builds the others, which before fell back to the reference letter in red.

The reference fonts' ranking puts the four 700-weight fonts within 3% of each other on that logo; the page uses the nearest
and offers the others.

**The logo's own letters** (step «حروف الشعار نفسه مقروءة بخطوطها», when the logo's text is given). The logo's word is written
with the reference and laid along the logo's ink, the reference's width stretched to the logo's. Each piece of the logo's ink goes
to the group of joined letters it lies over; inside a group two letters are parted where the ink between them is thinnest along
the logo's slant, near where the reference parts them, and only through a single stroke lying on the line (the join), never
through a column that crosses a closed counter or a tail. Dots and hamzas go to the letter under or over them. Each letter is then
read by its lines. A letter of the new word that the logo has, in the same form, is taken whole, its old join cut off on the right
so the new word's join takes its place (where the method's own cut part is that same ink, as the logo's ر in a logo with a tail,
the part is used, so a word built before is unchanged: 86.0%, and 87.2% at the best shift). The logo's letters also give what the
parts step finds only in pairs of stems: a head bending left «ㄱ» from a letter of one upright that has one (as د), used for ح,
and turned over as «Γ» for ع (ع and ح are the same two lines, the flat one leaving from the left in ع and from the right in ح);
and a closed counter alone (as ـمـ) for و.

**A logo with nothing under the line.** Where no part of the logo goes down, ر and و still need their tail: the logo's straight
upright comes down from the letter's head on its right (a tooth's straight part for ر, the right side of the closed counter for و)
and goes on under the line slanting left, as deep as the reference's tail goes and at its slope (how far left its lowest rows
reach for how deep it goes), both by the logo's proportion; under the line the stroke is made wider by as much as it leans, so it
keeps the upright's thickness across it. On a logo of that kind (heavy, flat, no tail, no Γ/ㄱ corner) «عروس البحر» comes out with
all 9 letters from the logo: س ا ل whole, ب from its teeth, ع and ح from its د, و from its م with the tail, ر with the tail; a
bowl is only taken from a stem that does not reach the top line (a tall stem with a base running right is a ك, not a bowl).

**Measured against true answers** (`tests/bench.js`). A logo made by hand has no right answer to compare with, so the bench makes
logos whose answer is known: each of the reference fonts in turn plays the logo (the logo's word is written in it), the engine is
given every other family as its references (never the logo's own), and what it writes is set against the new word written in the
logo's own font, at the same size and on the same baseline (overlap of the two shapes, IoU, at the best small shift). The same
overlap is taken for the chosen reference font alone, the new word typed in it with nothing from the logo: the logo's parts are
worth something only where the engine comes closer to the true answer than that. On a two-word logo phrase → «عروس البحر» over 22 fonts
the first run gave 33.6% against 41.0% for the reference alone: the parts made it worse. The pictures (each letter in its own
colour over the true answer in grey, `NOTES=1 OUT=dir`) showed why, and each cause was fixed in general:

- the letter gap was read between uprights, and an upright's neighbour can be in the same letter or cross it (a lam-alef), so a
  logo could come out with a gap below nothing and its letters on top of each other; a gap is never below nothing, and where the
  logo's own letters are found the gap is read again between them (the uprights' reading is kept where both agree);
- the two halves of a lam-alef are one crossed shape, and are not taken as the ordinary ل or ا;
- a logo's part under the line can be a bowl (it comes back up on the left, as a س's), which as it is reads ن, not ر: ر takes its
  right half, cut where the reference's ر ends, never before the bowl's lowest point; where no upright of the logo goes down into a
  hanging bowl, the logo's upright is lengthened down to the line over the bowl's right arm, then halved the same way; و is the
  logo's closed counter with that tail on its right;
- a middle letter is taken from the logo's initial one (and the other way round), as a final from an isolated one;
- in a logo of one thickness (no thin stroke) the join on the line is as thick as a stem's width, so no join was found, none was
  laid, and a join was not told from the letter's body; the join's thickness is now read where two uprights of one piece meet on
  the line, and a join is what is no taller than that;
- one upright found twice on the same column (a tooth whose foot goes both right and down) was taken for a neighbour, and the
  descending part was cut through its middle;
- two letters that join are put apart by the white the reference leaves between them, in the logo's proportion for joined letters
  (read the same way on the logo's own word); letters that do not join keep the logo's one letter gap, as the designer set it;
- the space between words, where the logo has two, is the reference's space in the new word times the logo's space against the
  reference's between the same two letters of the logo's word (the letters on either side of a space are not the same ones): on
  the bench it comes within a few pixels of the true answer's (320 for 322, 301 for 293);
- a short letter built from the logo (a ر) is put side by side with its neighbour wherever the reference has them side by side:
  their bands, read along the slant, must not overlap where the reference's do not (a short ر slid under ح's head);
- a bowl's left arm going down is not a ر's tail;
- the head «ㄱ» for ح (and, turned, «Γ» for ع) is taken first from a letter built that way (د), else from a short letter whose
  head is at least a stem long, never from a tall letter; and it is made as long beyond its upright as the reference's head (ع's
  arm), in the logo's proportion, carried on along its own direction;
- a logo with no run of teeth still gives an upright to lengthen: its straightest short upright;
- a ر cut from a bowl's right half that ends before the reference's reach is carried on flat along the bowl's bottom (the part's
  own direction) to the reach, rather than stopping at the lowest point;
- a و's tail with no ink on the row where it is set against the head (it starts lower) is set by its top under the head's right
  edge (it had stayed where it was in the logo, the word's width away);
- a reference letter is cut as "this prefix minus the one before", which leaves specks along the word where two drawings differ
  by a pixel; they stretched the letter's box and pushed the next letters away, and are dropped;
- a closed counter with uprights only at its sides (a م's) is still the counter for و.

After these the same bench gives 51.3% against 41.0% for the reference alone, and 20 of the 22 fonts come closer to the true
answer than their reference does (letters made from the logo: 173 of 198).

A hamza is no longer taken for the logo's dot (a dot is solid: one run on every row and column), and the join laid across is one
stroke of the logo's join thickness (it was the two edges of the line with white between them). The logo worked by hand stays at 86.0% of the hand result (87.2% at
the best shift), and «عروس البحر» on a second logo of two words stays 9 of 9.

**The reading check.** A letter made from the logo's parts is set against the reference's letters in the same form (each one's
body without its dots, so letters that differ only by dots are one shape): the mean distance between the outlines (chamfer), the
reference letter put on the built one's middle and line, a little wider or narrower and to either side, in stems. Where another
letter is clearly nearer (by a fifth; for the logo's own letter taken as it is, by two fifths), or the letter is nearly a stem
away from its own everywhere, it reads as another letter and the reference's letter is used, with the reason in its note. On the
logos with their words given it set aside a ر that read ه and a ب cut with a ك's stroke that read س; the nine letters on each
of those two logos all pass. On the bench the mean is unchanged (51.4%): wrong letters it removes are as many as right ones it
doubts, in the naskh fonts.

**The word as SVG** (button «نزّل الكلمة SVG»). The new word's outline is traced from its pixels, smoothed, broken at its corners
(a turn of more than 50°) and fitted with cubic Bézier curves (each stretch to within a quarter of a working pixel of the traced
edge), then written in the logo's own pixels as one even-odd path, ready for Illustrator. On the two logos above the SVG covers the
engine's picture to 99% with about 300 points for the word.

## Copying repeats (option «انسخ الأجزاء المتكررة», on)

The designer does not draw a repeated part again: «شاي» → «شات», the teeth of «مكة», a word's dots are drawn once and copied
with Alt-drag. After the analysis the tool looks for strokes whose ink repeats elsewhere in the logo under a shift (at least 97% of
the pixels the same, both ways round, and the strokes running the same direction). Each group becomes one stroke drawn once and copies
of it moved into place:

1. each stroke of the group is tried as the one drawn, copied to the others' places, each copy nudged by up to a pixel;
2. the drawn stroke is then fitted to all its places at once: every trial is copied to each place and scored there, so the stroke is
   read from all the ink it repeats;
3. the group is kept only if neither the match nor the Illustrator figure drops; otherwise the strokes stay as they were.

In the steps card a copy reads «نسخة من الضربة N: حدّد تلك الضربة واسحبها مع Alt إلى هنا», and in the playback it slides from the
stroke it copies to its place. Match of the drawing (fixed nib, Illustrator as is):

| Logo | Groups kept | Copies | Before | After |
|---|---|---|---|---|
| khubza | 3 of 4 | 6 | 82.97% | **83.91%** |
| thamania | 2 of 2 | 7 | 88.48% | **88.58%** |
| turkiana | 10 of 10 | 16 | 87.45% | **87.53%** |
| maghzal | 1 of 1 | 1 | 86.36% | 86.36% |
| the other 7 | no repeats | – | unchanged | unchanged |

Fitting one stroke to several places reads it from more ink, so the copies fit better than strokes fitted one by one (khubza +0.9).
With «ارسم حرفًا حرفًا» on: khubza 83.0 → 83.5, turkiana 87.3 → 87.4, thamania 88.8 → 88.8. It adds about a second to the
analysis. A looser match (94%) found more groups but none that kept the match. `window.__knobs={copy:0}` turns it off.

**Tried and rejected: cutting a stroke where its width changes.** Each piece drawn with a brush of its own width raised the
fixed-nib match a lot (bakeel 77 → 89%), but only by giving the drawing more freedom: bakeel became 25 strokes and 7 brushes. That is
not how the logos are drawn. In every video the designer makes one brush with fixed values, and the thick and thin come from the
nib's angle against the direction of the stroke, not from more brushes. Removed.

## Speed

Dots are scored by counting the pixels within one nib of the push (in the nib's own frame) instead of drawing every trial on a
canvas, a fixed nib skips the pressure trials, and a stroke trial reads back only its own box: the analysis takes about half the
time, the whole run about 20% less, with the same results. Shorter refining (one pass, or the fixed fit without the pressure stage)
was tried and rejected: up to 4.7 points lower on some logos.

Each stroke is drawn once, on a canvas the size of the logo, and kept until it changes; the whole logo is then put together from these
pieces (strokes overlaid as the canvas overlays them) instead of being drawn again and read back for every trial. A candidate tried
twice is scored once, and path numbers are written without `toFixed`. The pixels are the same as before (checked on every call over
whole runs), so every result is unchanged to the decimal, in all methods. Times on a simulated phone (CPU 4× slower):

| Logo | Before | Now |
|---|---|---|
| Turkiana (52 strokes) | 86 s | 53 s |
| bakeel | 38 s | 30 s |
| Makkah | 28 s | 24 s |

What is left is mostly drawing each trial stroke and reading its box back. A fixed nib can be computed without a canvas (the exact
sweep of the nib along the path, `window.__knobs={exact:true}`): 30× faster per stroke and within 0.5% of the canvas, but the search
then settles slightly differently (up to 0.4 points lower on 3 of 11 logos), so it stays off.

## Tracing finer than a pixel

The logo is first made into a working copy whose long side is 900 px, then into black and white, and the final correction traces the
edge of that copy. A small logo is enlarged to reach 900 px, and its black-and-white copy cuts the soft edges into steps a pixel high.

**More pixels** was measured first: a logo drawn at 2000 px with a known brush, shrunk to a given width, given to the tool, and the
tool's drawing compared with the 2000 px original. A bigger working copy (1400 px) or smoother enlarging changed nothing and took twice
as long. Below about 250 px the logo itself has lost the detail (125 px: 76% for the brush drawing, though the tool's own measure
said 87%); from 250 px up the brush drawing is at 89% at every size, so the size of the picture is not what limits it.

**Finer tracing** does help. The correction now keeps the picture's grey levels (how much of each pixel the ink covers) and follows
the edge where it crosses the half-way grey, between pixels, instead of along pixel edges. It does so where the logo was enlarged
×1.8 or more, and only when that outline is closer to the picture; otherwise the pixel tracing is kept. Corrected drawing against the
2000 px truth:

| Logo width | Pixel tracing | Finer tracing |
|---|---|---|
| 125 px | 83.9% (276 nodes) | 84.7% (210 nodes) |
| 250 px | 96.2% (346 nodes) | 97.2% (299 nodes) |
| 500 px | 97.2% (226 nodes) | 97.5% (154 nodes) |
| 1000 px | 97.9% (230 nodes) | 97.9% (230 nodes, kept) |

**A fairer measure.** The black-and-white copy counts an outline that runs between two pixels as wrong, so it scored the pixel
tracing above the finer one, against the truth. The corrected drawing is now measured at twice the size, against the picture's grey
levels read between its pixels; this measure ranks the two tracings as the truth does. It is stricter, so the «After final correction»
figures read lower than before for the same outline (owsan 99.4 → 98.2, `tests/baseline.json` updated). The brush drawing and
Illustrator figures are measured as before and did not change. On the test logos, same measure, pixel → finer tracing:

| Logo | Enlarged | Pixel tracing | Now |
|---|---|---|---|
| bakeel | ×4.2 | 97.4% (315 nodes) | **98.6%** (258 nodes) |
| khubza | ×3.4 | 97.3% (687) | **98.0%** (624) |
| thamania | ×4.8 | 98.5% (428) | **98.9%** (368) |
| turkiana | ×1.8 | 97.9% (600) | **98.3%** (480) |
| calla_ai | ×2.6 | 98.0% (551) | 98.0% (551, pixel tracing kept: finer gave 97.8%) |
| the other 5 | under ×1.8 | unchanged | unchanged |

`window.__knobs={sub:0}` turns the finer tracing off, `{sub:1}` uses it on every logo.

## The designer's steps (card «خطوات المصمم لهذا الشعار»)

1. Create the brushes: one *Calligraphic Brush Options* dialog per brush, as Illustrator shows it (Name, Angle, Roundness, Size; Fixed,
   or Pressure with its Variation), and which strokes use it. Sizes are in pt for a logo of the chosen width.
2. Draw the strokes in order with the Paintbrush (B): for each, what it is (dot, dash, bowl, loop, upright, slant, curve), which way the
   pen moves, and the letters it usually belongs to. Clicking one selects it on the canvas.
3. Edit as the designer does: move points and handles with Direct Selection (A), copy repeated parts with Alt-drag («شاي» → «شات»,
   the diagonals of «مكة»).
4. Object → Expand Appearance, then correct the edges to the original (the final correction's number).
5. Export: the spine paths to apply the brushes to in Illustrator, or the filled SVG as it is.

## What the videos show

Brush settings in each video (every dialog has Variation 0, a fixed nib):

| Logo | Angle | Roundness | Size |
|---|---|---|---|
| صنعاء، عدن | 67° | 18% | 15 pt |
| عزنا بطعنا | 85° | 7% | 15 pt |
| شاي شات | 0° → 68° → 61° → ? (the video cuts while the angle is being typed again) | 10% | 10 pt |
| هلا، بِشت، على | 68° | 12% | 15 pt |
| مكة | 40° | 15% | 15 pt |
| مغزل | 70° | 13% | 15 pt |

**Checked against the ink.** A dialog seen in a video is a moment, not always the brush that drew: in «شاي» the angle goes
0° → 68° → 61° and is being typed again when the video cuts. So each brush was read by the engine from a frame where the strokes
are drawn and nothing is edited yet (before Expand), alone and with the dialog's values locked:

| Frame | Dialog | Engine, free | Match free / dialog locked (fixed nib) |
|---|---|---|---|
| «صعاء» 4.5 s | 67° · 18% | 67.6° · 21% | 93.9 / 93.2 |
| «هلا» 5 s | 68° · 12% | 66.5° · 14% | 95.7 / 96.1 |
| «على» 18.5 s | 68° · 12% | 66.2° · 17% | 93.0 / 92.6 |
| «شاي» 5.5 s | last value shown 61° · 10% | 60.2° · 18% | 95.9 / 92.6 (68° locked) |
| «مكة» 15.5 s | 40° · 15% (shown for half a second) | 58.2° · 6.5% | 96.1 / 91.4 |

The angle is read within 2° wherever the dialog stays put. In «مكة» the ink itself says about 59°: the end of a diagonal is the
nib's own edge, and its edge angle (55.2°) matches a synthetic 15% nib at 59–60°, not at 40° (41.4°). The dialog shown is not the
nib the strokes carry. Roundness is the weak reading (21/14/17/18/6.5% against 18/12/12/10/15%): in 360-pixel videos the thin side
of the nib is one or two pixels. «مغزل»: its short video shows no dialog, and its round dot and crescents pointed at both ends are
not what a fixed 13% nib draws.

The hand, letter by letter (Paintbrush, right to left, word by word, uprights from the top; a letter is often its own stroke that
overlaps the joint):

- ا: one stroke from the top down; after س in «شاي» the pen comes along the line and goes up into it in the same stroke.
- ل: an upright from the top whose foot turns right into the previous letter, a stroke of its own over the joint («هلا», «على»).
- لا: lam down, then alif as a slant from the top left to the meeting point, then a short base («هلا»).
- س ش: from the right, the first tooth down, the next two up and down, then the long kashida, one stroke («شاي»); the dots of ش come
  after the word: a dash for two dots and a rhombus above.
- final ي ى: a stroke of its own from the head: a small hook, down to the left, then a tail back to the right under the line.
- initial هـ: one figure-8 stroke («هلا»).
- ع: the head hook first, then the body («على»); in «عدن» the tail is a stroke the designer moves, scales, deletes and redraws longer.
- ص: one loop, starting low left with a hairline going up along the nib («صنعاء»).
- initial بـ: a short tooth down, then along the line («بِشت»); final ـت: a short upturn, its dots one dash («شات»).
- و: head, then tail in the same stroke; ن: the bowl, then its dot («أوسان»).
- «مكة»: م a small loop; each diagonal of ك a stroke on a slanted guide; the bar of ك a stroke of its own; ة one stroke.
- Dots and harakat: after the letter or the whole word; a dot is one short push (a rhombus with the flat pen, a disc with the round
  brush of «مغزل»).
- Repeats are copied, not redrawn: «شاي» → «شات», the diagonals of «مكة».

## How it works

1. The logo is skeletonised and the stroke width is measured along the normal at every point (dark on light, light on dark, or a
   transparent PNG). Screenshots: app bars, frame and ruler lines are dropped and only the main shape and the shapes near it are kept.
2. The nib model `w(θ) = 2·√(a²·sin²(θ−φ) + b²·cos²(θ−φ))` gives Angle φ, Roundness b/a, Size 2a.
3. Pen lifts and order: a line is cut where it turns sharply (over 75° between nearly straight arms, read just outside the bend), and
   in Arabic lines where a run along the line turns into a tall upright; uprights are written from the top. Lines are taken from the
   top; Arabic right to left with the pieces of one line kept together along the pen's path, then detached marks (dots, damma,
   hamza); Latin lines left to right. Letters: inside each word part, a column holding only the thin joining stroke on the baseline is
   a border between two letters; each stroke belongs to the letter where the pen starts it.
4. Each stroke becomes one spine with few Bézier nodes plus a pressure profile, and is refined against the original:
   - nodes only at stroke ends and at horizontal/vertical extremes, handles level/plumb there; neighbouring segments merged while the
     stroke's ink changes by less than 2% (usually 3–5 anchors per stroke, as in the designer's paths);
   - per-stroke coordinate descent on node positions, handles and the pressure profile, with a smoothness penalty;
   - steady hand: near-straight segments become straight, handles collinear, straight runs snap to level/plumb or a shared slant;
   - per-band brushes (a word and a tagline), dots as one short push each (diamond dots may take their own angle, touching dots are
     cut at the waist), strokes that add almost nothing are removed.
5. Final correction (as the designer does in FontLab after Expand Appearance): within a chosen reach of the drawing's edge the
   original edge decides, further away the brush drawing stays. Traced into closed outlines with sharp corners at the pen's cut ends,
   nodes at extremes with level/plumb handles. Typical match 98–99.5%.
6. Export: filled SVG outline (one even-odd path), spine paths grouped per brush (paste into Illustrator and apply each brush; with
   pressure a faint outline guide comes along for the Width tool), or the JSON project. Saved projects from an older engine are
   re-analysed on open.

Diagnostics card: the three numbers (with pressure, fixed nib, after correction) and what the gap between them means, how close the
two pen readings came, and the three weakest regions numbered on the canvas.

Rendering: each stroke is drawn as outline polygons between nib ellipses, split where the inner edge would fold on a tight curve.

## Engine and page

The engine and the page are two files:

- `engine.js` holds everything that reads the logo and draws it: preparing the image, skeleton, nib reading, strokes and their
  order, refinement, copying repeats, the final correction, the scores and the designer's steps. It touches no page element, so it
  can run in a page of its own or in a worker (it falls back to `OffscreenCanvas` when there is no `document`). It exposes one
  object, `FSH`: its state `st`, its functions (`prep`, `runAnalysis`, `refine`, `measure`, `fixShape`, the exports, ...) and
  `FSH.hooks`.
- `index.html` is the page: upload, canvas, playback, stroke editing, undo, the cards and the export buttons. It reads the
  engine's results from `FSH.st` and fills in `FSH.hooks`.

The hooks are how the engine talks to whoever runs it: `status(text)`, `opt(name)` for the options (drawing method, a brush
per angle, copying repeats, reach of the final correction), and notices: analysis started, busy, a stroke changed,
`measured`, `fixed`, `redraw`, `save` and `done`. Each hook has a default that does nothing, so the engine runs without a page.

The split changed no result: on the 11 test logos and the user's logo, in Auto and with the fixed nib, the strokes, the
correction path, the steps text and every number are the same as before (compared exactly, not within a tolerance). The page's
controls were run one by one on the old and new page with the same results and no errors. `tests/truth.js` gives the same
summary.

This is the base for what comes next: an Illustrator script that receives the engine's strokes and brushes, and running the
engine where the page cannot (a worker, a test, a batch of logos).

## Truth benchmark: does the tool find the brush?

`node tests/truth.js [images-dir] [--n=4] [--update]` redraws real writing movements (the demo's strokes and the spines read from
each local logo) with a random brush of known angle, roundness and size, with and without pressure, sometimes with a second smaller
brush for the shortest third of the strokes, and compares the brushes the tool reads with the true ones (44 runs).

| | Engine 16 (fixed nib by default) | Engine 17 (Auto) |
|---|---|---|
| match of the drawing (median) | 89.4% | 95.2% |
| roundness error, median (fixed / pressure runs) | 12.4% (9.0 / 25.3) | 18.2% (8.7 / 24.1) |
| roundness error over 50% | 6 runs | 9 runs |
| angle error, median | 1.1° | 1.7° |
| size error, median | 4.0% | 8.7% |
| right number of brushes | 25 of 44 | 22 of 44 |
| brushes found, mean (true 1.5) | 2.1 | 1.5 |

Auto draws these drawings far better, and without pressure it reads the brush as well as before. With pressure the brush is read less
exactly than when the fixed nib was forced: a rounder nib with other pressure draws nearly the same shape, and size and pressure trade
against each other. The largest errors are very thin nibs (hairlines of 3–5 px), at the limit of the picture's resolution. The
preference for the reading of the videos when the two readings disagree (above) brought the mean roundness error from 32% to 30% and
changed nothing on the test logos.

## Tests

`node tests/run.js [images-dir]` draws the demo and each logo listed in `tests/baseline.json` that is found in the folder (default
`tests/images`, not committed: the logos belong to their owners) and fails if a number drops more than 0.1 points; `--update` rewrites
the baseline.

`node tests/pieces.js [logo=text ...]` opens the piece engine's page on its own sample and fails on a page error, a word not
written, a letter of the sample's word not made from its pieces, no copies, or a page wider than a 400 px phone; logos given
(looked up in `tests/images`) must be written without an error.

`node tests/lines.js [logo[=logo word][@font] ...]` opens the line engine's page empty and on each logo given (from
`tests/images`) and fails on a page error, a page wider than a 400 px phone, a run that neither writes the word nor says why, or a
word whose SVG (filled at the working scale) covers the engine's picture less than 95%;
a `<logo>.check.json` beside a logo (also kept out of git) holds hand measurements of it, which the reading must match
within their tolerances, and how many letters must all come from the logo's parts.

`node tests/bench.js "logo word" ["new word" [font-id ...]]` runs the line engine's bench with true answers on the reference fonts
in `fonts/ref` (each plays the logo in turn) and prints, per font, the letters made from the logo, the overlap with the true
answer and with the reference font alone, and the means; `PX` sets the logo's size (default 150), `OUT=dir` saves the pictures and
`NOTES=1` prints the measures (with the true answer's own space between words beside the engine's), what each letter was made
from, and where a letter's ink is narrower than its box. It makes and keeps no image of anyone's logo.

`node tests/engine.js [images-dir]` runs the engine alone (`tests/engine.html` loads only `engine.js`, with no page around it)
on the same logos and fails if its numbers differ from `tests/baseline.json`: the engine must give what the page gives.
