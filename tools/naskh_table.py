"""Build the engine's Naskh letter table (logo_studio/core/table_build.py) from the written description and the
chart's letters (Dr. Mamoun Sakkal's Arabic Alphabet Chart, a vector PDF on your machine; not kept in the repository).

    pip install pymupdf
    python tools/naskh_table.py CHART.pdf [--sheet review.png]

Writes logo_studio/data/naskh_table.json (centre-lines, anchors, roles, entry, exit, dots; no outlines). The same can
be done, letter by letter, in the studio's table editor (/table.html)."""
import os, sys, argparse
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from logo_studio.core import table_build as TB                                    # noqa: E402


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('pdf'); ap.add_argument('--sheet')
    a = ap.parse_args()
    spec = TB.load_spec(); chart = TB.read_chart(a.pdf)
    table, report = TB.build(spec, chart)
    TB.save(spec, table, report)
    bad = {k: v for k, v in report.items() if 'error' in v or not TB.passes(k, v, dict(glyphs=table))}
    print('%d letters and forms; %d to look at' % (len(table), len(bad)))
    for k, v in bad.items():
        print('  ', k, v)
    if a.sheet:
        import cv2
        cv2.imwrite(a.sheet, TB.sheet(table, chart, report))


if __name__ == '__main__':
    main()
