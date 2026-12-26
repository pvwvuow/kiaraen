#!/usr/bin/env python3
"""
audit_extras.py — quality guard for the supplementary CEFR bank
(docs/11-unified-curriculum.md, cleanup 2026-12-26).

Fails on: empty lemma/pos/fa/level/category, duplicate id or lemma+pos,
fabricated disambiguator lemmas ("camera tech", "framework acad",
"teach verb", …), known gibberish meanings, extras that are book words,
collection tags out of range, web KB extras drifting from
content/curriculum.json, and missing collection/topic covers
(16 native ki_topic_*.png + 16 web DISCOVER images).

Run: python3 scripts/audit_extras.py
"""
import base64
import collections
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# last-token tags the quota generator used to invent lemmas; a real
# compound never ends in one of these as a bare disambiguator.
TAG_SUFFIXES = {
    "verb", "noun", "tech", "abstract", "acad", "phil", "biz", "pol",
    "intl", "media", "color", "animal", "traffic", "clothes", "insect",
    "plane", "rare", "complex", "job", "cook", "work", "law", "mind",
    "health", "society", "culture", "press", "sworn",
    "testimony", "risk", "performance", "person", "item", "trip",
    "weather", "illness", "shopping", "bank", "meter", "online",
    "file", "place", "car", "time", "device", "sport", "travel",
    "airport", "button", "grant", "point", "someone", "guest",
    "hobby", "sweet", "bird", "food", "restaurant", "doctor",
}
# exact lemmas that legitimately end in a tag word
ALLOWED = {
    "social media", "office work", "remote work", "hybrid work",
    "change clothes", "iron clothes", "take off clothes",
    "road trip", "camping trip", "city break", "free time",
    "screen time", "peak time", "street food", "junk food",
    "regional food", "local cuisine", "constitutional law",
    "criminal law", "civil law", "commercial law", "international law",
    "case law", "statutory law", "administrative law",
    "intellectual property law", "labor market", "stock market",
    "bull market", "bear market", "commodity market", "local market",
    "online shopping", "grocery shopping", "window seat",
    "exchange money", "borrow money", "spend money", "save money",
    "visit someone", "host a guest", "welcome a guest",
    "season food", "mental health", "holistic health",
    "on time", "overseas trip", "search online", "exchange an item",
    "taste the food", "apply for a job", "lookout point", "cable car",
    "round trip", "smart device", "under the weather", "make up your mind",
    "take place", "terminal illness", "break the law", "insolvency risk",
    "smart meter", "food bank", "tipping point", "central bank",
    "cut to the point", "civil society", "salient point", "spin doctor",
}
GIBBERISH_FA = ["شرینک", "نفرس", "دست‌به‌درگاه", "مشت‌خار", "دردهسر",
                "شدن و شدن", "همه سبد در یک سبد", "پایکوبیدن به دنیا",
                "دستپرخوردنی", "خورده وارد شدن", "سر سگ خواب"]

failures = []


def check(cond, label):
    print(("ok   " if cond else "FAIL ") + label)
    if not cond:
        failures.append(label)


curr = json.loads((ROOT / "content/curriculum.json").read_text(encoding="utf-8"))
pack = json.loads((ROOT / "content-pack.json").read_text(encoding="utf-8"))
ex = curr["supplementary"]
book = set(curr["words"])

check(all(e["lemma"].strip() and e["pos"].strip() and e["fa"].strip()
          and e["level"].strip() and e["cat"].strip() and e["catTitle"].strip()
          for e in ex), f"{len(ex)} extras, none empty")
ids = [e["id"] for e in ex]
check(len(ids) == len(set(ids)), "extra ids unique")
lp = [(e["lemma"], e["pos"]) for e in ex]
check(len(lp) == len(set(lp)), "extra lemma+pos unique")
check(not any(e["lemma"] in book for e in ex), "no extra is a book word")
bad_tag = [e["lemma"] for e in ex
           if " " in e["lemma"] and e["lemma"] not in ALLOWED
           and e["lemma"].split()[-1] in TAG_SUFFIXES]
check(not bad_tag, f"no fabricated tag-suffix lemmas {bad_tag}")
bad_fa = [(e["lemma"], e["fa"]) for e in ex
          if any(g in e["fa"] for g in GIBBERISH_FA)]
check(not bad_fa, f"no known gibberish meanings {bad_fa[:8]}")
check(all(re.search(r"[\u0600-\u06FF]", e["fa"]) for e in ex),
      "every meaning has Persian text")
check(all(1 <= ci <= 16 for e in ex for ci in e["colls"]),
      "collection tags in range")
cats = {(c["level"], c["key"]) for c in curr["categories"]}
check(all((e["level"], e["cat"]) in cats for e in ex),
      "every extra category exists")
print("     by level", dict(collections.Counter(e["level"] for e in ex)))
print("     multiword", sum(" " in e["lemma"] for e in ex),
      "| no collection", sum(not e["colls"] for e in ex),
      "| unique lemmas", len({e["lemma"] for e in ex}))

# web KB must carry exactly the same extras (scripts/build_web_kb.py)
html = (ROOT / "web/kiara-app.html").read_text(encoding="utf-8")
i = html.index("window.KB=") + len("window.KB=")
kb, _ = json.JSONDecoder().raw_decode(html[i:])
kb_ex = {(w[0].lower(), w[1]): (lv, w[2])
         for lv in kb["lvls"] for w in kb["words"][lv]
         if w[0].lower() not in book}
cur_ex = {(e["lemma"], e["pos"]): (e["level"], e["fa"]) for e in ex}
check(kb_ex == cur_ex,
      f"web KB extras == curriculum extras ({len(kb_ex)} vs {len(cur_ex)})")

# collection/topic covers: 16 native + 16 web, all present and distinct
native = sorted((ROOT / "app/src/main/res/drawable-nodpi").glob("ki_topic_*.png"))
check(len(native) == 16, f"16 native topic covers ({len(native)})")
check(len({hashlib.sha256(p.read_bytes()).hexdigest() for p in native}) == 16,
      "native covers distinct")
disc = re.findall(r"\{n:'([^']+)', p:'[^']+', c:'[^']+', "
                  r"img:'data:image/png;base64,([^']+)'\}", html)
check(len(disc) == 16, f"16 web DISCOVER covers ({len(disc)})")
check([d[0] for d in disc] == [c["t"] for c in pack["colls"]],
      "web covers in collection order")
check(len({hashlib.sha256(base64.b64decode(d[1])).hexdigest()
           for d in disc}) == 16, "web covers distinct")

print(f"\n{len(failures)} FAILURE(S)" if failures else "\nall ok")
sys.exit(1 if failures else 0)
