# خطّاط — محرك رسم الشعارات العربية بالقلم

محرك وأداة لرسم أي شعار عربي على طريقة المصمم في الفيديوهات: نفس حركة القلم وزاويته ودورانه، ونفس إعدادات الفرش، ونفس طرق الرسم وخطوات العمل. الناتج منحنيات نظيفة ودقيقة جاهزة لـIllustrator.

**ابدأ برفع صورة الشعار:** يحلل المحرك الصورة، ويستخرج منها القلم والقانون والجرّات والقطع المكررة. ثم يعيد رسم الشعار مسارات قابلة للتعديل: جرّات بالقلم مطابَقة بالصورة، أو محيطاً دقيقاً.

## التشغيل

لا يحتاج المحرك إلى تثبيت أو بناء (JavaScript خالص بوحدات ES):

```bash
cd khatt-engine
python3 -m http.server 8000
# ثم افتح http://localhost:8000
```

الاختبارات:

```bash
node --test tests/engine.test.mjs
node tests/videolearn.node.mjs VIDEO.mp4 t0 t1 "x,y,w,h" "r,g,b" tol   # تعلّم من فيديو عبر ffmpeg
python3 tools/extract_strokes.py VIDEO.mp4 --t0 2.5 --t1 4.6 --ink 180,10,10 --tol 90   # النسخة الأولى (Python)
```

## ماذا يفعل

| | |
|---|---|
| **من صورة الشعار** | ١) فصل الحبر عن الخلفية: أي لون، أو شفافية. ٢) خريطة المسافة لقياس السُّمك في كل نقطة. ٣) استخراج الهيكل، ثم تقليم الزوائد بالمحور الوسيط، ثم وصل الجرّات عبر التقاطعات. ٤) استنتاج قانون السن (الزاوية والاستدارة والعرض)، أو التعرّف على السُّمك الواحد أو الضغط. ٥) قياس السطر وارتفاع الألف والميل. ٦) تحويل النقاط والأجزاء المكررة إلى نسخ مرتبطة. ٧) مطابقة الرسم بالصورة بكسلاً ببكسل: ضبط القلم ثم تحريك كل نقطة. ٨) أو محيط دقيق بدقة أقل من البكسل (Marching squares + بيزييه). ٩) اكتب نص الشعار فيتعلّم المحرك شكل كل حرف منه، ويكتب بها أي نص جديد. |
| **القانون** | كل المقاييس بالنقطة (عرض السن). الحرف الأول يحدد ارتفاع الألف والميل، وبقية الحروف تتبعه: الأسنان والأحواض والنزول والرؤوس. أداة «↧ الحرف الأول» تستنتج القانون من أول جرّة ترسمها. |
| **الحروف** | كل العائلات في أشكالها الأربعة، بترتيب الجرّات واتجاهها كما في الفيديوهات، مع لام ألف والهمزات والتشكيل. الجزء المتصل من الكلمة يُرسم جرّة واحدة. |
| **السن** | محاكاة دقيقة لسن بيضاوي، أو مسطح، أو مستطيل، أو دائري، أو معين: زاوية واستدارة وحجم بأوضاع Fixed / Random / Pressure، ومعها «تتبع الاتجاه» وزاوية خاصة لكل نقطة (Power nib). |
| **الطرق** | قلم الخط، فرشاة الضغط، الماركر، أحادي السمك (قصّات + سيريف)، كوفي هندسي، مضلّع بأوجه، محيط بنهايات كروية، مطابقة اللاتيني. |
| **فرش الفيديوهات** | شاي 74°/10%/10pt، هلا 68°/12%/15pt، مكة 40°/15%، صنعاء 0°/18%، عزنا 85°/8%، أوسان، سباح، مغزل، حبشتكلات، فيلارية، جلمود، Calla، تعريب لاتيني. |
| **التحرير** | تحديد، تحريك، نسخ بـAlt، نسخ مرتبطة (Components)، تكرار بإزاحة، عكس، نقاط ومقابض، زاوية السن لكل نقطة، رسم حر بالضغط، أداة القلم، ختم النقطة، تراجع وإعادة. |
| **الأدلة** | السطر، السن، الألف، الحوض، النزول، سلّم النقاط، أدلة الميل المتوازية، أدلة عند كل قائم، شبكة، والتقاط بالأدلة. |
| **التركيب** | كشيدة، ضبط السطور بالكشيدة، سطور متراكبة، تقويس، عمودي، مرآة، ميل. |
| **التعلّم** | من الحرف الأول (القانون)، ومن يدك (مكتبة اليد لكل شكل حرف)، ومن فيديو الرسم (مسار القلم واتجاهه وترتيبه، وزاوية السن واستدارته). |
| **التصدير** | SVG موحّد ومنعّم بالـpt (Expand + Unite + Simplify)، وهياكل الجرّات كخطوط، وPNG، وملف مشروع JSON، ونسخ SVG للصق المباشر في Illustrator. |

## البنية

```
index.html, css/app.css     واجهة عربية (RTL)
js/geom.js                  المتجهات، بيزييه، Catmull-Rom، أخذ العينات، التحويلات
js/nib.js                   مسح السن: اتحاد الأغلفة المحدبة + منحنيات العرض + قانون السن
js/boolean.js               Clipper: توحيد، إزاحة، قص
js/fit.js                   ملاءمة منحنيات Schneider (تنظيف النقاط)
js/dna.js                   القانون (DNA) والقوالب + الاستنتاج من الحرف الأول
js/shaping.js               تحليل الاتصال (منفرد/أول/وسط/آخر) ولام ألف والتشكيل
js/letters.js               هياكل الحروف وترتيب الجرّات + مكتبة اليد
js/composer.js              التركيب: الجرّة الواحدة، الكشيدة، النقاط، السطور، التحويلات
js/methods.js               طرق الرسم الثمانية
js/presets.js               فرش الفيديوهات بإعداداتها الحرفية
js/guides.js, analyzer.js   الأدلة ومحلل الانسجام
js/imagelearn.js            من صورة الشعار: الحبر، السُّمك، الهيكل، الجرّات، قانون السن، السطر، النسخ، المحيط
js/imagefit.js              مطابقة الجرّات بالصورة بكسلاً ببكسل (ضبط القلم + تحريك النقاط)
js/glyphlearn.js            تعلّم أشكال حروف الشعار من نصه، للكتابة بها نصاً جديداً
js/videolearn.js            التعلّم من الفيديو داخل المتصفح
js/exporter.js              SVG / PNG / الهياكل
js/doc.js, view.js, editor.js, app.js   المستند واللوحة والأدوات والواجهة
docs/KNOWLEDGE.md           تحليل الفيديوهات الأربعة عشر كاملاً
data/learned/               نتائج التعلّم من الفيديوهات مقارنة بالإعدادات الحقيقية
tools/                      أدوات سطر الأوامر (استخراج المسارات، ورقات الحروف والطرق)
tests/                      اختبارات المحرك
```

## English summary

A dependency-free JavaScript engine and editor for Arabic logo lettering, built from frame-by-frame study of 14 design videos. Its parts:

- Parametric letter skeletons for every family in all four joining forms. Each skeleton follows the observed stroke order and pen direction.
- An exact broad-nib sweep (union of convex hulls) that supports the Illustrator Calligraphic Brush options and FontLab-style per-node nib angles.
- Eight rendering methods: calligraphic, pressure, marker, monoline, Kufi, faceted, outline and Latin-matching.
- A style DNA in which the first letter sets every proportion (the harmony law).
- Linked components, guides and a harmony analyser.
- Pen-trajectory and nib learning from screen recordings.
- Start from a logo image. The engine separates the ink and builds a distance map. It extracts the skeleton graph, prunes spurs, and chains strokes through junctions. It then fits the broad-nib law (or detects monoline or pressure strokes) and measures the baseline and alef height. Repeated dots and parts become linked copies. Finally it redraws the logo either as pen strokes refined against the image pixel by pixel, or as an exact sub-pixel outline. On frames from the videos, the refined strokes overlap the source ink by 95–97% (IoU), and the outline by about 98%.
- Write with the logo's own letters. Type the logo's text and the engine learns each letterform from the image. It matches image parts to word parts, cuts letters only at baseline joins, and stores each form in the hand library. Any new text is then written with those shapes, and letters missing from the logo fall back to the engine's forms drawn with the logo's pen and law.
- Clean SVG export (union plus Schneider fitting).

Third-party code: `js/vendor/clipper.js`, Clipper by Angus Johnson (Boost Software License).
