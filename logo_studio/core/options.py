"""Switches for behaviour that is new and not yet approved by the designer. Each new way of working is added here
switched off; it is switched on per project (settings) to compare it with the old way on the same logo, and its
default becomes True only once the designer has approved it on every logo. Nothing new replaces the old silently."""

DEFAULTS = {
    # one complete measure-and-apply for the curved reference route (levels, lean held, dots, thickness), as the
    # pieces route has: the reference's centre-lines drawn with the logo's pen as whole strokes
    'unified_recheck': False,
}

NAMES = {
    'unified_recheck': 'القياس والتطبيق الكامل لطريق المرجع في الشعار المنحني (المستويات، الميل، النقاط، السُّمك)',
}

def get(state, key):
    return (state.get('options') or {}).get(key, DEFAULTS[key])
