#!/usr/bin/env node
/* Unified-curriculum integrity tests (docs/11-unified-curriculum.md).
 * Proves the app dataset is exactly the bot's book: 6 books x 30 units x
 * 20 words = 3600 slots / 3590 unique lemmas, lesson ids b<book>u<unit>,
 * word order pinned by sha256, and — when the bot checkout is present
 * (KIARA_BOT_DIR or ../kiara-vocab-bot) — byte-for-byte the same word
 * order and Persian meanings as book_words.py / book_fa.py.
 * Also checks the Compose pack v2 and the WebView dataset agree.
 * Run: node scripts/web/test_curriculum.mjs */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
let failures = 0;
const eq = (a, b, label) => {
  const ok = a === b;
  console.log((ok ? "ok   " : "FAIL ") + label + (ok ? "" : ` — got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`));
  if (!ok) failures++;
};
const readJson = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));

const cur = readJson("content/curriculum.json");
eq(cur.v, 1, "curriculum version 1");
eq(cur.datasetSchema, 2, "shared dataset schema 2 (book + CEFR enrichment)");
eq(cur.levels.join(","), "A1,A2,B1,B2,C1,C2", "CEFR levels in shared dataset");
eq(cur.categories.length, 101, "101 CEFR categories in shared dataset");
eq(cur.books.length, 6, "6 books");
let slots = 0, lessons = 0;
const order = [], lessonIds = new Set();
for (const book of cur.books) {
  if (book.units.length !== 30) eq(book.units.length, 30, `book ${book.book} has 30 units`);
  for (const unit of book.units) {
    lessons++;
    if (unit.words.length !== 20) eq(unit.words.length, 20, `${unit.lesson} has 20 words`);
    if (unit.lesson !== `b${unit.book}u${String(unit.unit).padStart(2, "0")}`)
      eq(unit.lesson, "b<book>u<unit>", `lesson id shape ${unit.lesson}`);
    lessonIds.add(unit.lesson);
    for (const w of unit.words) {
      slots++;
      order.push(w.lemma);
      if (!w.fa) { eq(w.fa, "non-empty", `${w.lemma} has a Persian meaning`); }
      if (w.id !== w.lemma) eq(w.id, w.lemma, "word id is the lemma");
    }
  }
}
eq(lessons, 180, "180 lessons");
eq(slots, 3600, "3600 word slots (6x30x20)");
eq(new Set(order).size, 3590, "3590 unique lemmas");
eq(lessonIds.size, 180, "180 unique lesson ids");
eq(order[0], "afraid", "first word is book1 unit1 word1 (afraid)");
eq(cur.books[5].units[28].words[18].lemma, "vice versa", "vice versa is one entry");
const sha = crypto.createHash("sha256").update(order.join("\n")).digest("hex");
eq(sha, cur.source.wordOrderSha256, "word-order sha256 matches dataset");
eq(sha, "ff30e96c7df1c1d8b89969a93a62fd36fb93fbec8d02f3cea40702917bc9b805",
  "word-order sha256 is the pinned bot order");
eq(Object.keys(cur.words).length, 3590, "word records for every lemma");
eq(cur.selected.length, 240, "240 selected words");
eq(cur.stats.overlapLemmas, 962, "962 lemmas overlap the CEFR bank");
eq(cur.stats.bookOnlyLemmas, 2628, "2628 book lemmas were missing from the app");
for (const extra of cur.supplementary) {
  if (cur.words[extra.lemma]) {
    eq(extra.lemma, "not-in-book", "supplementary word must not be a book word");
    break;
  }
}
console.log(`ok   ${cur.supplementary.length} supplementary CEFR entries, none in the book`);
/* merged-data principle: book words enriched, extras tagged */
const enriched = Object.values(cur.words).filter(w => w.cefr);
eq(enriched.length, 962, "962 book words enriched with CEFR level/category");
eq(enriched.every(w => w.cefr.level && w.cefr.cat && w.cefr.catTitle), true,
  "every enriched word has level + category + title");
eq(cur.books.flatMap(b => b.units).flatMap(u => u.words).filter(w => w.cefr).length >= 962,
  true, "lesson word entries carry CEFR enrichment too");
eq(cur.supplementary.every(e => e.level && e.cat && e.catTitle), true,
  "every supplementary extra tagged with level + category");
eq(cur.stats.enrichedWithCefr, 962, "stats enrichedWithCefr = 962");

/* WebView dataset agrees with the canonical dataset */
const js = fs.readFileSync(path.join(ROOT, "web/kiara-curriculum.js"), "utf8");
const sandbox = {window: {}};
new Function("window", js)(sandbox.window);
const KCURR = sandbox.window.KCURR;
eq(KCURR.units.length, 180, "KCURR has 180 units");
eq(KCURR.units.flat().length, 3600, "KCURR has 3600 slots");
eq(KCURR.units.flat().map(w => w[0]).join("\n"), order.join("\n"),
  "KCURR word order == canonical order");
eq(KCURR.meta.map(m => m[1]).join(","), "A2,A2,B1,B2,B2,C1", "book CEFR tags match bot BOOK_META");
eq(Object.keys(KCURR.cefr || {}).length, 962, "KCURR carries CEFR enrichment for 962 book words");
eq((KCURR.cefr.afraid || []).join("|"), "A1|adj|صفت‌های پایه", "KCURR afraid = A1 adj category");

/* Compose pack v2: books are levels, units are categories, extras apart */
const pack = readJson("content-pack.json");
const bundled = readJson("app/src/main/assets/content/bootstrap-pack-v1.json");
eq(JSON.stringify(pack), JSON.stringify(bundled), "bundled pack == content-pack.json");
eq(pack.v, 2, "pack version 2");
eq(pack.lvls.map(l => l.id).join(","), "book1,book2,book3,book4,book5,book6,extra",
  "pack levels are the 6 books + supplementary");
eq(pack.cats.filter(c => c.lv !== "extra").length, 180, "180 unit categories");
eq(pack.cats[0].k, "b1u01", "first category is lesson b1u01");
eq(pack.cats[179].k, "b6u30", "last unit category is b6u30");
const firstOccurrence = [...new Set(order)];
eq(pack.words.slice(0, 3590).map(w => w[0]).join("\n"), firstOccurrence.join("\n"),
  "pack book words in first-occurrence order");
eq(pack.words.length, 3590 + cur.supplementary.length,
  "pack words = book lemmas + supplementary entries");
const bookWord = pack.words.find(w => w[0] === "afraid");
eq(pack.cats[bookWord[3]].k, "b1u01", "afraid sits in category b1u01");

/* Exact bot comparison when the bot checkout is available */
const botDir = process.env.KIARA_BOT_DIR || path.join(ROOT, "..", "kiara-vocab-bot");
if (fs.existsSync(path.join(botDir, "book_words.py"))) {
  const dump = execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, sys.argv[1])
import book_words, book_fa
print(json.dumps({
  "units": [[[w, book_fa.BOOK_FA[w]] for w in book_words.BOOK_UNITS[b][u]]
             for b in range(1, 7) for u in range(30)],
  "meta": [book_words.BOOK_META[b] for b in range(1, 7)],
}))`, botDir], {encoding: "utf8"});
  const bot = JSON.parse(dump);
  const appUnits = cur.books.flatMap(b => b.units.map(u => u.words.map(w => [w.lemma, w.fa])));
  eq(JSON.stringify(appUnits), JSON.stringify(bot.units),
    "app lessons == bot book_words/book_fa exactly (words, order, meanings)");
  eq(cur.books.map(b => b.cefr).join(","), bot.meta.join(","), "book CEFR == bot BOOK_META");
  /* bot Worker copy of the same shared dataset */
  const sharedPath = path.join(botDir, "cloudflare", "src", "curriculum-shared.js");
  if (fs.existsSync(sharedPath)) {
    const shared = (await import(sharedPath)).default;
    eq(shared.sha, sha, "bot shared dataset sha == app dataset sha");
    eq(Object.keys(shared.lessons).length, 180, "bot shared dataset has 180 lessons");
    eq(Object.values(shared.lessons).flat().join("\n"), order.join("\n"),
      "bot shared lesson order == app order");
    eq(Object.keys(shared.words).length, 3590, "bot shared dataset has 3590 words");
    eq(shared.words.afraid[0], "b1u01", "bot shared afraid home lesson b1u01");
    eq(shared.words.afraid[3], "A1", "bot shared afraid CEFR level A1");
    eq(shared.extras.length, cur.supplementary.length,
      "bot shared extras == app supplementary");
    eq(shared.extras.every(e => e[3] && e[4]), true, "bot extras tagged level+category");
  } else {
    console.log("skip bot shared dataset (not generated yet)");
  }
} else {
  console.log("skip bot comparison (no bot checkout; sha256 pin still enforced)");
}

console.log(failures ? `\n${failures} FAILURE(S)` : "\nall ok");
process.exit(failures ? 1 : 0);
