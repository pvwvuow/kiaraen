#!/usr/bin/env python3
"""
build_curriculum.py — ONE canonical curriculum for the kiara app AND
@kiaraENbot (docs/11-unified-curriculum.md).

Source of truth is the bot's book («4000 Essential English Words» target
lists as the bot teaches them): 6 books x 30 units x 20 words = 3600 word
slots, 3590 unique lemmas (10 lemmas repeat in a later unit, «vice versa»
is one phrase entry). The bot's own identifiers are kept verbatim so sync
maps 1:1 with zero translation table:

  * word id    = the normalized lemma itself (bot `progress.word`,
                 app state key `ST.w[lemma]`)
  * lesson id  = "b<book>u<unit:02d>"  (bot `unit_tests(book, unit)`)
  * manual id  = "<lemma>|<pos>" when a part of speech is known,
                 else "<lemma>" (bot stores the lemma in `progress`
                 and the POS in `word_info`)

Merged-data principle (Mohammad, 2026-12-26): use whichever side is more
complete. The bot book is the lesson structure; the app CEFR bank adds
level / category / POS enrichment to the 962 book words it also knows,
and its remaining entries stay as a clearly separated supplementary bank
(collections / topics / search / level browsing), each tagged with its
CEFR level + category. Learning a supplementary word still syncs by
lemma, but it never creates or blocks a lesson tick. ONE shared dataset
(content/curriculum.json, schema 2) feeds the app (KCURR + Compose pack)
and the bot Worker (cloudflare/src/curriculum-shared.js, emitted next to
the bot checkout) so both sides sync against identical ids.

Inputs (bot checkout is a sibling workspace, not part of this repo):
  --bot-dir  dir with book_words.py / book_fa.py / words.py
             (default: $KIARA_BOT_DIR or ../kiara-vocab-bot next to repo)
  content-pack.json (v1 CEFR pack, for POS/collection enrichment + extras)
             — read BEFORE it is overwritten; pass --cefr-pack to point at
             a saved v1 copy when regenerating after v2 exists. The v1
             pack is recoverable from git history (see docs/11).

Outputs (all committed, deterministic — no timestamps):
  content/curriculum.json                  canonical dataset + mapping
  web/kiara-curriculum.js                  window.KCURR for the WebView UI
  content-pack.json                        Compose pack v2 (books = levels,
                                           units = categories, extras under
                                           a separate "extra" level)
  app/src/main/assets/content/bootstrap-pack-v1.json   same pack, bundled
             (filename kept: ContentRepository.BUNDLED_ASSET; the pack's
             own "v" field is what versions it)
  <bot>/cloudflare/src/curriculum-shared.js   same dataset for the bot
             Worker (lessons/words/extras, identical ids + word-order sha);
             skipped with a note when the bot checkout has no cloudflare/
"""
import argparse
import hashlib
import importlib.util
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

POS_ABBR = {
    "noun": "n", "verb": "v", "adjective": "adj", "adverb": "adv",
    "expression": "expr", "number": "num", "pronoun": "pron",
    "interjection": "int", "preposition": "prep", "determiner": "det",
    "conjunction": "conj", "phrase": "expr",
}
FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹"


def fa_num(n: int) -> str:
    return "".join(FA_DIGITS[int(d)] for d in str(n))


def norm(word: str) -> str:
    return " ".join(str(word).strip().lower().split())


def load_bot(bot_dir: Path):
    mods = {}
    for name in ("book_words", "book_fa", "words"):
        path = bot_dir / f"{name}.py"
        if not path.is_file():
            sys.exit(f"!! bot source not found: {path} (pass --bot-dir)")
        spec = importlib.util.spec_from_file_location(name, path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mods[name] = mod
    return mods["book_words"], mods["book_fa"].BOOK_FA, mods["words"].WORDS


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--bot-dir", default=os.environ.get("KIARA_BOT_DIR", ""))
    ap.add_argument("--cefr-pack", default=str(ROOT / "content-pack.json"))
    args = ap.parse_args()
    bot_dir = Path(args.bot_dir) if args.bot_dir else ROOT.parent / "kiara-vocab-bot"
    book_words, book_fa, selected = load_bot(bot_dir)

    cefr = json.loads(Path(args.cefr_pack).read_text(encoding="utf-8"))
    if cefr.get("v") != 1:
        sys.exit("!! --cefr-pack must be the v1 CEFR pack (recover from git history, docs/11)")
    cefr_cats, cefr_colls = cefr["cats"], cefr["colls"]
    # first CEFR entry per lemma (the WebView bank index does the same)
    cefr_by_lemma = {}
    for w, pos, fa, cat_idx, colls in cefr["words"]:
        cefr_by_lemma.setdefault(norm(w), {
            "pos": pos, "fa": fa, "level": cefr_cats[cat_idx]["lv"],
            "cat": cefr_cats[cat_idx]["k"], "catTitle": cefr_cats[cat_idx]["t"],
            "colls": colls,
        })
    selected_by_lemma = {norm(w[0]): w for w in selected}

    def pos_of(lemma: str) -> str:
        if lemma in selected_by_lemma:
            return POS_ABBR.get(selected_by_lemma[lemma][2], selected_by_lemma[lemma][2])
        if lemma in cefr_by_lemma:
            return cefr_by_lemma[lemma]["pos"]
        return ""

    # ── canonical lessons ────────────────────────────────────────────────
    books, flat_units, occurrences = [], [], {}
    for b in range(1, 7):
        units = []
        for u in range(1, 31):
            lesson = f"b{b}u{u:02d}"
            words = []
            for slot, raw in enumerate(book_words.BOOK_UNITS[b][u - 1], 1):
                lemma = norm(raw)
                occurrences.setdefault(lemma, []).append(lesson)
                entry = {
                    "id": lemma, "lemma": lemma, "fa": book_fa[lemma],
                    "pos": pos_of(lemma), "slot": slot,
                }
                if lemma in cefr_by_lemma:
                    c = cefr_by_lemma[lemma]
                    entry["cefr"] = {"level": c["level"], "cat": c["cat"],
                                     "catTitle": c["catTitle"]}
                words.append(entry)
            assert len(words) == 20, f"{lesson} has {len(words)} words"
            units.append({"lesson": lesson, "book": b, "unit": u, "words": words})
            flat_units.append(words)
        books.append({"book": b, "cefr": book_words.BOOK_META[b], "units": units})

    book_lemmas = set(occurrences)
    assert len(flat_units) == 180
    slots = sum(len(u) for u in flat_units)
    assert slots == 3600, slots

    # per-word mapping record (first occurrence = home lesson, bot BOOK_INDEX)
    word_records = {}
    for lemma, lessons in occurrences.items():
        home = lessons[0]
        rec = {
            "id": lemma, "lemma": lemma, "fa": book_fa[lemma],
            "pos": pos_of(lemma), "lesson": home,
            "book": int(home[1]), "unit": int(home[3:]),
        }
        if len(lessons) > 1:
            rec["alsoIn"] = lessons[1:]
        if lemma in cefr_by_lemma:
            rec["cefr"] = cefr_by_lemma[lemma]
        if lemma in selected_by_lemma:
            rec["selected"] = True
        word_records[lemma] = rec

    # ── supplementary CEFR extras (never lessons) ────────────────────────
    extras = []
    for w, pos, fa, cat_idx, colls in cefr["words"]:
        lemma = norm(w)
        if lemma in book_lemmas:
            continue
        extras.append({
            "id": f"x:{lemma}|{pos}", "lemma": lemma, "pos": pos, "fa": fa,
            "level": cefr_cats[cat_idx]["lv"], "cat": cefr_cats[cat_idx]["k"],
            "catTitle": cefr_cats[cat_idx]["t"], "colls": colls,
        })

    selected_records = [{
        "id": norm(w[0]), "lemma": norm(w[0]), "level": w[1],
        "pos": POS_ABBR.get(w[2], w[2]), "ipa": w[3], "fa": w[4],
        "ex": w[5], "exfa": w[6],
        "lesson": occurrences[norm(w[0])][0] if norm(w[0]) in occurrences else None,
    } for w in selected]

    # fingerprint of the exact bot word order — tests pin this so app and
    # bot can never silently drift apart.
    order = [w["lemma"] for unit in flat_units for w in unit]
    fingerprint = hashlib.sha256("\n".join(order).encode("utf-8")).hexdigest()

    curriculum = {
        "v": 1,
        "datasetSchema": 2,
        "levels": ["A1", "A2", "B1", "B2", "C1", "C2"],
        "categories": [{"level": c["lv"], "key": c["k"], "title": c["t"]}
                       for c in cefr_cats],
        "kind": "kiara-unified-curriculum",
        "source": {
            "book": "4000 Essential English Words target lists, as taught by @kiaraENbot",
            "books": 6, "unitsPerBook": 30, "wordsPerUnit": 20,
            "slots": slots, "uniqueLemmas": len(book_lemmas),
            "wordOrderSha256": fingerprint,
            "ids": {
                "word": "normalized lemma (bot progress.word)",
                "lesson": "b<book>u<unit:02d> (bot unit_tests book/unit)",
                "manual": "<lemma>|<pos> or <lemma>",
                "extra": "x:<lemma>|<pos> (supplementary CEFR bank, never a lesson)",
            },
        },
        "books": books,
        "words": word_records,
        "selected": selected_records,
        "supplementary": extras,
        "stats": {
            "bookUnique": len(book_lemmas),
            "cefrEntries": len(cefr["words"]),
            "overlapLemmas": len(book_lemmas & set(cefr_by_lemma)),
            "bookOnlyLemmas": len(book_lemmas - set(cefr_by_lemma)),
            "extraEntries": len(extras),
            "selected": len(selected_records),
            "selectedInBook": sum(1 for s in selected_records if s["lesson"]),
            "enrichedWithCefr": sum(1 for r in word_records.values() if "cefr" in r),
            "posKnown": sum(1 for r in word_records.values() if r["pos"]),
        },
    }
    out = ROOT / "content" / "curriculum.json"
    out.write_text(json.dumps(curriculum, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")

    # ── WebView dataset ──────────────────────────────────────────────────
    kcurr = {
        "v": 1,
        "sha": fingerprint[:16],
        "meta": [[b["book"], b["cefr"]] for b in books],
        # flat, in lesson order: index = (book-1)*30 + (unit-1)
        "units": [[[w["lemma"], w["fa"], w["pos"]] for w in unit] for unit in flat_units],
        "selected": [[s["lemma"], s["fa"], s["level"], s["ex"], s["exfa"]] for s in selected_records],
        # app CEFR enrichment for book words the CEFR bank also knows:
        # lemma -> [level, category key, category title]
        "cefr": {lemma: [c["level"], c["cat"], c["catTitle"]]
                 for lemma, c in cefr_by_lemma.items() if lemma in book_lemmas},
    }
    js = ("/* GENERATED by scripts/build_curriculum.py — do not edit by hand.\n"
          " * Canonical @kiaraENbot book curriculum for the app: 6 books x 30 units\n"
          " * x 20 words, same order/ids as the bot (docs/11-unified-curriculum.md). */\n"
          "window.KCURR=" + json.dumps(kcurr, ensure_ascii=False, separators=(",", ":")) + ";\n")
    (ROOT / "web" / "kiara-curriculum.js").write_text(js, encoding="utf-8")

    # ── Compose content pack v2 ──────────────────────────────────────────
    # Same compact format the Kotlin parser already reads. Levels = the 6
    # books + one clearly separated supplementary level; categories = the
    # 180 units (+ the old CEFR categories under "extra"); words = book
    # lemmas in first-occurrence order, then extras. Collection links are
    # preserved from the CEFR bank so collections keep working.
    lvls = [{"id": f"book{b['book']}", "t": f"جلد {fa_num(b['book'])} · {b['cefr']}",
             "s": b["book"]} for b in books]
    lvls.append({"id": "extra", "t": "واژه‌های اضافه (CEFR)", "s": 7})
    cats, cat_index = [], {}
    for b in books:
        for unit in b["units"]:
            cat_index[unit["lesson"]] = len(cats)
            cats.append({"lv": f"book{b['book']}", "k": unit["lesson"],
                         "t": f"یونیت {fa_num(unit['unit'])}", "i": "book"})
    extra_cat_base = len(cats)
    for c in cefr_cats:
        cats.append({"lv": "extra", "k": f"{c['lv']}:{c['k']}",
                     "t": f"{c['t']} ({c['lv']})", "i": c["i"]})
    cefr_cat_pos = {id(c): i for i, c in enumerate(cefr_cats)}

    pack_words, seen = [], set()
    for unit in flat_units:
        for w in unit:
            if w["lemma"] in seen:
                continue
            seen.add(w["lemma"])
            home = occurrences[w["lemma"]][0]
            colls = cefr_by_lemma.get(w["lemma"], {}).get("colls", [])
            pack_words.append([w["lemma"], w["pos"], w["fa"], cat_index[home], colls])
    for w, pos, fa, cat_idx, colls in cefr["words"]:
        if norm(w) in book_lemmas:
            continue
        pack_words.append([w, pos, fa, extra_cat_base + cat_idx, colls])

    pack = {"v": 2, "curriculum": 1, "lvls": lvls, "cats": cats,
            "colls": cefr_colls, "words": pack_words}
    pack_text = json.dumps(pack, ensure_ascii=False, separators=(",", ":"))
    (ROOT / "content-pack.json").write_text(pack_text, encoding="utf-8")
    (ROOT / "app/src/main/assets/content/bootstrap-pack-v1.json").write_text(
        pack_text, encoding="utf-8")

    # ── bot Worker copy of the SAME shared dataset ─────────────────────
    # Identical ids/order/sha; the Worker derives BOOK_INDEX/BOOK_FA from
    # this instead of a second hand-kept copy, so app and bot can never
    # disagree about which lesson a word belongs to.
    bot_out = bot_dir / "cloudflare" / "src" / "curriculum-shared.js"
    if bot_out.parent.is_dir():
        shared = {
            "v": 1, "datasetSchema": 2, "sha": fingerprint,
            "meta": {str(b["book"]): b["cefr"] for b in books},
            "lessons": {unit["lesson"]: [w["lemma"] for w in unit["words"]]
                        for b in books for unit in b["units"]},
            # the app's 16 collections, same ids/order as the CEFR pack:
            # id is the 1-based index the per-word colls arrays carry,
            # t is the title the app state blob stores in st.my.
            "collections": [{"id": i + 1, "s": c["s"], "t": c["t"]}
                            for i, c in enumerate(cefr_colls)],
            # lemma -> [home lesson, fa, pos, cefr level, cat key, cat title,
            #           collection ids]
            "words": {lemma: [r["lesson"], r["fa"], r["pos"],
                              r.get("cefr", {}).get("level", ""),
                              r.get("cefr", {}).get("cat", ""),
                              r.get("cefr", {}).get("catTitle", ""),
                              r.get("cefr", {}).get("colls", [])]
                      for lemma, r in word_records.items()},
            # supplementary CEFR extras, tagged, never lessons:
            # [id, lemma, pos, level, cat key, cat title, fa, collection ids]
            "extras": [[e["id"], e["lemma"], e["pos"], e["level"],
                        e["cat"], e["catTitle"], e["fa"], e["colls"]]
                       for e in extras],
        }
        bot_js = ("/* GENERATED by kiaraen scripts/build_curriculum.py — do not edit.\n"
                  " * Shared app+bot dataset (docs/11-unified-curriculum.md): bot-book\n"
                  " * lessons enriched with app CEFR level/category; ids are the sync\n"
                  " * contract (word = lemma, lesson = b<book>u<unit>). */\n"
                  "export default " + json.dumps(shared, ensure_ascii=False,
                                                  separators=(",", ":")) + ";\n")
        bot_out.write_text(bot_js, encoding="utf-8")
        print(f"wrote bot shared dataset {bot_out} ({len(bot_js.encode()) // 1024} KB)")
    else:
        print(f"note: {bot_out.parent} not found — bot shared dataset skipped")

    s = curriculum["stats"]
    print(f"book: {slots} slots, {s['bookUnique']} unique lemmas, 180 lessons")
    print(f"overlap with CEFR bank: {s['overlapLemmas']} lemmas; "
          f"book-only {s['bookOnlyLemmas']}; supplementary extras {s['extraEntries']} entries")
    print(f"selected: {s['selected']} ({s['selectedInBook']} in book)")
    print(f"word-order sha256: {fingerprint}")
    print(f"wrote content/curriculum.json ({out.stat().st_size // 1024} KB), "
          f"web/kiara-curriculum.js ({len(js.encode()) // 1024} KB), "
          f"content-pack.json v2 ({len(pack_text.encode()) // 1024} KB, "
          f"{len(pack_words)} words, {len(cats)} categories)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
