"""Switches for behaviour that is new and not yet approved by the designer. Each new way of working is added here
switched off; it is switched on per project (settings) to compare it with the old way on the same logo, and its
default becomes True only once the designer has approved it on every logo. Nothing new replaces the old silently."""

DEFAULTS = {
    # one complete measure-and-apply for the curved reference route (levels, lean held, dots, thickness), as the
    # pieces route has: the reference's centre-lines drawn with the logo's pen as whole strokes
    'unified_recheck': False,
    # where strokes meet: a stroke drawn with the logo's pen keeps its full thickness where it meets another (the
    # swelling only at its free ends), and the join between two letters is a curve continuing both strokes' directions
    # (else the join closures bulge, the bridges leave a waist, and a straight bridge kinks)
    'joint_ends': False,
    # a new word's letters from the logo's own letters where it has them (whole letter), or from a kin letter's pieces
    # (ف's head from و's), by the designer's confirmed letter map; the rest from the reference with the logo's pen
    'own_letters': False,
    # a geometric logo's new word: what the logo did to each role of the reference's strokes, learnt from the logo's
    # own word (the tops of uprights, the slant of a rising stroke, the width of letters with a box), and tested letter
    # by letter, each letter predicted from the rules of the others (core/learn.py)
    'learned_roles': False,
}

NAMES = {
    'unified_recheck': 'القياس والتطبيق الكامل لطريق المرجع في الشعار المنحني (المستويات، الميل، النقاط، السُّمك)',
    'own_letters': 'حروف الكلمة من حروف الشعار نفسها: الحرف الموجود في الشعار يُؤخذ منه، والحرف الذي له قريب يأخذ الجزء المشترك من قريبه (بخريطة حروف معتمدة)',
    'learned_roles': 'تعلّم أدوار الضربات من كلمة الشعار نفسها (الشعار الهندسي): قمم القوائم والأسنان، وميل الضربة الصاعدة، وعرض الحروف ذات الصندوق؛ مع اختبار كل حرف بقواعد الحروف الأخرى',
    'joint_ends': 'التقاء الضربات: الانتفاخ عند الأطراف الحرة فقط (الضربة بسُمكها حيث تلتقي بأخرى)، والوصلة بين حرفين منحنى يكمل اتجاه الضربتين (بلا نتوء ولا خصر ولا انكسار)',
}

def get(state, key):
    return (state.get('options') or {}).get(key, DEFAULTS[key])
