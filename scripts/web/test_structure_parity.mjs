#!/usr/bin/env node
/* Structure parity (Mohammad 2026-12-27 «جفتشون یه شکل باشه»):
 * app lesson structure == bot: درس‌به‌درس → جلد ۱..۶ → یونیت ۱..۳۰,
 * same order/labels/marks; هفت روز اخیر = bot weekChart (rolling 7d,
 * learned-that-day counts). Run: node scripts/web/test_structure_parity.mjs */
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
let fail = 0;
const eq = (a, b, label) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log((ok ? "ok   " : "FAIL ") + label + (ok ? "" : ` — got ${JSON.stringify(a)}`));
  if (!ok) fail++;
};
const cur = JSON.parse(fs.readFileSync(path.join(ROOT, "content/curriculum.json"), "utf8"));
const appUnits = cur.books.flatMap(b => b.units.map(u =>
  [`جلد ${b.book}`, `یونیت ${u.unit}`, u.lesson, u.words.map(w => w.lemma)]));
eq(appUnits.length, 180, "app has 180 units (6×30)");
eq(appUnits[0].slice(0, 3), ["جلد 1", "یونیت 1", "b1u01"], "first unit جلد 1 · یونیت 1");
eq(appUnits[179].slice(0, 3), ["جلد 6", "یونیت 30", "b6u30"], "last unit جلد 6 · یونیت 30");
const botDir = process.env.KIARA_BOT_DIR || path.join(ROOT, "..", "kiara-vocab-bot");
const sharedPath = path.join(botDir, "cloudflare", "src", "curriculum-shared.js");
if (fs.existsSync(sharedPath)) {
  const shared = (await import(sharedPath)).default;
  const botUnits = Object.keys(shared.lessons).sort().map(k => [k, shared.lessons[k]]);
  eq(appUnits.map(u => [u[2], u[3]]), botUnits,
    "app unit list == bot unit list (ids, order, words)");
} else console.log("skip bot unit list (no bot checkout)");
const pages = fs.readFileSync(path.join(ROOT, "web/kiara-pages.js"), "utf8");
const live = fs.readFileSync(path.join(ROOT, "web/kiara-live.js"), "utf8");
for (const needle of ["🪜 درس‌به‌درس", "data-lessons", "bookList", "unitList",
                      "هفت روز اخیر", "week7", "🎯 آزمون یونیت", "data-lessons-back"])
  eq(pages.includes(needle) || live.includes(needle), true, `app shows «${needle}»`);
eq(pages.includes("واژه‌ها برای سطح تو"), false,
  "no CEFR level tiles in app lesson path (bot has none)");
eq(live.includes("function volumeMark") && live.includes("function week7"), true,
  "volumeMark + week7 mirror bot rules");
const wordsKt = fs.readFileSync(path.join(ROOT,
  "app/src/main/java/com/kiaraen/app/ui/words/WordsScreen.kt"), "utf8");
const levelsKt = fs.readFileSync(path.join(ROOT,
  "app/src/main/java/com/kiaraen/app/ui/levels/LevelsScreen.kt"), "utf8");
eq(wordsKt.includes("🪜 درس‌به‌درس"), true, "Compose words: درس‌به‌درس");
eq(levelsKt.includes('"یونیت‌ها"'), true, "Compose book page: یونیت‌ها not دسته‌بندی");
console.log(fail ? `\n${fail} FAILURE(S)` : "\nall ok");
process.exit(fail ? 1 : 0);
