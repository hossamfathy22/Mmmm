# فرشاة الشعار الخطية — Calligraphic brush from a logo

Browser tool with no build: `engine.js` (the engine) and `index.html` (the page). Upload a logo written with a calligraphy pen. The tool finds the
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
- **Two or three dots drawn as one dash are dots.** A flat piece about a nib thick, wholly under the baseline (or above the
  letters) and a few nibs long, where the text has two or three dots, is read as those dots, not as a body.
- **لا is parted by its arms, not by an upright border.** Its two arms cross. The left top is the alef's, the right top the lam's.
  A stroke holding both tops is cut at its lowest point between them, and the foot stays with the lam. Copied together into
  a new لا, the two keep the logo's own crossing.

Measured on four «نيوبرسيلا» sketches. The logo's own word is written again from the letters cut out of it, then matched against
the logo (ink overlap, best shift). Before: 32.4 / 36.1 / 41.5 / 42.8, mean 38.2. After: 64.6 / 54.9 / 50.7 / 46.2, mean 54.1.
Known flaw: in one of the four, لا was not parted. The lam's stem went to the ي before it, so that logo has no alef to lend. «رجوع إلى الشعار» brings the logo back
untouched. The word exports like the logo. The font is bundled in `fonts/` (SIL OFL 1.1, `fonts/OFL.txt`).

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

`node tests/engine.js [images-dir]` runs the engine alone (`tests/engine.html` loads only `engine.js`, with no page around it)
on the same logos and fails if its numbers differ from `tests/baseline.json`: the engine must give what the page gives.
