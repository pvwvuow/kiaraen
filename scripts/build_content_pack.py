#!/usr/bin/env python3
"""
build_content_pack.py — single source of truth pipeline.

Reads the Kiara word bank (content/wordbank/*.tsv, 6 levels,
101 categories, 16 collections; extra per-word collection tags in
colls-extras.tsv) and emits a compact, versioned content pack:

    content-pack.json   →  committed to git, bundled in the APK (assets),
                           and uploaded to Supabase Storage by load_content_supabase.py

Pack format (compact arrays keep the APK asset small):
{
  "v": 1,
  "generated_at": "...",
  "lvls":  [{"id":"A1","t":"مبتدی","s":1}, ...],
  "cats":  [{"lv":"A1","k":"conv","t":"مکالمه روزمره","i":"chat","s":5}, ...],
  "colls": [{"s":"daily","t":"مکالمه روزمره","d":"..."}, ...],
  "words": [["hello","int","سلام",<catIndex>,[<collIdx>,...]], ...]
}

Run:  python3 scripts/build_content_pack.py [--out PATH]

WARNING: the default output overwrites content-pack.json with the v1
CEFR pack. Since the unified curriculum landed, content-pack.json in
the repo is the v2 book pack — regenerate the v1 pack to a scratch
path and feed it to build_curriculum.py instead:
    python3 scripts/build_content_pack.py --out build/cefr-v1.json
    python3 scripts/build_curriculum.py --cefr-pack build/cefr-v1.json
"""
import argparse
import json
import re
import sys
import glob
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK = ROOT / "content" / "wordbank"
OUT = ROOT / "content-pack.json"

LVLS = ["A1", "A2", "B1", "B2", "C1", "C2"]
LEVEL_TITLES = {
    "A1": "مبتدی (A1)", "A2": "پایه (A2)", "B1": "متوسط (B1)",
    "B2": "متوسط رو به بالا (B2)", "C1": "پیشرفته (C1)", "C2": "تسلط (C2)",
}
COLL_NAMES = [
    "فیلم و موسیقی", "کار و کسب‌وکار", "غذا و نوشیدنی", "سفر",
    "مکالمه روزمره", "خانه و خانواده", "خرید", "سلامت", "آموزش",
    "تکنولوژی", "طبیعت و محیط‌زیست", "ورزش", "آب‌وهوا", "احساسات و روابط",
    "علم", "پول و اقتصاد",
]
COLL_SLUGS = [
    "movies-music", "business", "food-drink", "travel", "daily-talk",
    "home-family", "shopping", "health", "education", "technology",
    "nature-env", "sports", "weather", "feelings-relations", "science",
    "money-economy",
]


def parse_level(lv: str):
    files = sorted(glob.glob(str(BANK / f"{lv.lower()}-part*.tsv")))
    if not files:
        sys.exit(f"!! no tsv files for level {lv}")

    cats, words = [], []      # cats: [key,title,icon,colstr]; words: [w,pos,fa,catIdx,mask]
    seen = {}
    cur = None
    for f in files:
        for lineno, raw in enumerate(open(f, encoding="utf-8"), 1):
            line = raw.strip()
            if not line or line.startswith("//"):
                continue
            if line.startswith("#"):
                parts = line[1:].split("|")
                key = parts[0].strip()
                title = parts[1].strip() if len(parts) > 1 else key
                icon = parts[2].strip() if len(parts) > 2 else "chat"
                colstr = parts[3].strip() if len(parts) > 3 else ""
                cur = next((i for i, c in enumerate(cats) if c[0] == key), None)
                if cur is None:
                    cats.append([key, title, icon, colstr])
                    cur = len(cats) - 1
                continue

            bits = line.split("|")
            if len(bits) < 3:
                sys.exit(f"!! {lv} {f}:{lineno} bad line: {line}")
            w, pos, fa = bits[0].strip(), bits[1].strip(), bits[2].strip()
            key = (w.lower(), pos)
            if key in seen:
                sys.exit(f"!! dup in {lv}: {w}|{pos}")
            seen[key] = True

            mask = 0
            if cats[cur][3]:
                for c in cats[cur][3].split(","):
                    c = c.strip()
                    if c.isdigit():
                        ci = int(c)
                        if not (1 <= ci <= 16):
                            sys.exit(f"!! bad collection index {ci}")
                        mask |= 1 << (ci - 1)
            words.append([w, pos, fa, cur, mask])
    return cats, words


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(OUT),
                    help="output path (default: content-pack.json; use a "
                         "scratch path such as build/cefr-v1.json when "
                         "regenerating the unified curriculum)")
    out = Path(ap.parse_args().out)
    pack = {
        "v": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "lvls": [{"id": lv, "t": LEVEL_TITLES[lv], "s": i + 1} for i, lv in enumerate(LVLS)],
        "cats": [],
        "colls": [
            {"s": COLL_SLUGS[i], "t": COLL_NAMES[i]} for i in range(len(COLL_NAMES))
        ],
        "words": [],
    }

    # extra per-word collection tags (colls-extras.tsv):
    # "<1-based collection index>|<comma-separated bank lemmas>" per line.
    extra_tags = {}
    extras_file = BANK / "colls-extras.tsv"
    if extras_file.is_file():
        for raw in extras_file.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            idx, _, lemmas = line.partition("|")
            ci = int(idx.strip())
            if not (1 <= ci <= 16):
                sys.exit(f"!! bad collection index {ci} in colls-extras.tsv")
            for lemma in lemmas.split(","):
                extra_tags.setdefault(lemma.strip().lower(), set()).add(ci)

    total = 0
    per_level = {}
    seen_global = {}          # (word,pos) → level; a word lives in ONE level
    for lv in LVLS:
        cats, words = parse_level(lv)
        base = len(pack["cats"])
        for key, title, icon, _colstr in cats:
            pack["cats"].append({"lv": lv, "k": key, "t": title, "i": icon})
        lvl_words = 0
        for w, pos, fa, cat_idx, mask in words:
            k = (w.lower(), pos)
            if k in seen_global:
                # No silent drops: merge the second sense into the kept
                # row's fa (or delete the row) in the TSVs instead.
                sys.exit(f"!! cross-level dup {w}|{pos} ({seen_global[k]} and {lv})")
            seen_global[k] = lv
            for ci in extra_tags.get(w.lower(), ()):
                mask |= 1 << (ci - 1)
            cols = [b + 1 for b in range(16) if mask & (1 << b)]
            pack["words"].append([w, pos, fa, base + cat_idx, cols])
            lvl_words += 1
        per_level[lv] = lvl_words
        total += lvl_words
        print(f"{lv}: {lvl_words:5d} words, {len(cats):3d} categories")

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(pack, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    kb = out.stat().st_size / 1024
    print(f"\nTOTAL: {total} words, {len(pack['cats'])} categories, {len(pack['colls'])} collections")
    print(f"written: {out} ({kb:.0f} KB)")


if __name__ == "__main__":
    main()
