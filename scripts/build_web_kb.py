#!/usr/bin/env python3
"""
build_web_kb.py — regenerate the supplementary CEFR bank embedded in
web/kiara-app.html (window.KB) from the same TSV source as the content
pack, so web collections/topics/search can never drift from
content/curriculum.json extras again (audit 2026-12-26: KB was a stale
5000-word copy with fabricated disambiguator lemmas like "fly insect").

Also refreshes the DISCOVER/MYCOLLS placeholder word counts to the real
collection sizes (kiara-live/the design script recompute them at runtime
too, but the placeholders should not lie before that runs).

Run: python3 scripts/build_web_kb.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from build_content_pack import BANK, COLL_NAMES, LVLS, parse_level  # noqa: E402

FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹"


def fa_num(n: int) -> str:
    return "".join(FA_DIGITS[int(d)] for d in str(n))


def main() -> int:
    extra_tags = {}
    extras_file = BANK / "colls-extras.tsv"
    if extras_file.is_file():
        for raw in extras_file.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            idx, _, lemmas = line.partition("|")
            for lemma in lemmas.split(","):
                extra_tags.setdefault(lemma.strip().lower(), set()).add(int(idx))

    kb = {"v": 1, "colls": COLL_NAMES, "lvls": LVLS, "cats": {}, "words": {}}
    coll_counts = [0] * 16
    total = 0
    for lv in LVLS:
        cats, words = parse_level(lv)
        kb["cats"][lv] = [[key, title, icon, colstr] for key, title, icon, colstr in cats]
        rows = []
        for w, pos, fa, cat_idx, mask in words:
            for ci in extra_tags.get(w.lower(), ()):
                mask |= 1 << (ci - 1)
            for ci in range(16):
                if mask & (1 << ci):
                    coll_counts[ci] += 1
            rows.append([w, pos, fa, cat_idx, mask])
        kb["words"][lv] = rows
        total += len(rows)

    html_path = ROOT / "web" / "kiara-app.html"
    html = html_path.read_text(encoding="utf-8")
    start = html.index("window.KB=") + len("window.KB=")
    _, end = json.JSONDecoder().raw_decode(html[start:])
    kb_js = json.dumps(kb, ensure_ascii=False, separators=(",", ":"))
    html = html[:start] + kb_js + html[start + end:]

    # DISCOVER placeholders: {n:'<title>', p:'<n> واژه …', c:'<n> واژه', img:…}
    def fix_discover(m: re.Match) -> str:
        title, purpose = m.group(1), m.group(2)
        n = coll_counts[COLL_NAMES.index(title)]
        purpose = re.sub(r"^[۰-۹0-9]+", fa_num(n), purpose)
        return "{n:'%s', p:'%s', c:'%s واژه', img:'" % (title, purpose, fa_num(n))

    html, n_disc = re.subn(
        r"\{n:'([^']+)', p:'([^']+)', c:'[^']+', img:'", fix_discover, html)
    if n_disc != 16:
        sys.exit(f"!! expected 16 DISCOVER entries, patched {n_disc}")

    def fix_mycoll(m: re.Match) -> str:
        title = m.group(1)
        n = coll_counts[COLL_NAMES.index(title)]
        return "{n:'%s', c:'%s واژه', img:'" % (title, fa_num(n))

    html, n_my = re.subn(r"\{n:'([^']+)', c:'[^']+', img:'", fix_mycoll, html)
    html_path.write_text(html, encoding="utf-8")
    print(f"KB regenerated: {total} words, "
          f"per level {[len(kb['words'][lv]) for lv in LVLS]}, "
          f"collection counts {coll_counts}, DISCOVER {n_disc}, MYCOLLS {n_my}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
