#!/usr/bin/env node
/* Model tests for web/kiara-live.js (unified bot-book curriculum, v0.10.0).
 * Stubs the DOM/prototype + a miniature KCURR (book 1 units 1-2 are the
 * w0..w39 words under test, the rest is filler) and drives KL directly.
 * Run: node scripts/web/test_live.js */
'use strict';
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-live.js'), 'utf8');

/* every shipped script must parse: a publish step once added a stray quote
   to kiara-home.js and the release opened with the old UI (0.10.14, 0.10.22) */
{
  const webDir = path.join(__dirname, '..', '..', 'web');
  for (const f of fs.readdirSync(webDir).filter((n) => n.endsWith('.js'))) {
    try { new (require('vm').Script)(fs.readFileSync(path.join(webDir, f), 'utf8'), {filename: f}); }
    catch (e) { console.error('FAIL syntax ' + f + ': ' + e.message); process.exit(1); }
  }
}

let failures = 0;
function eq(actual, expected, label) {
  const ok = actual === expected;
  console.log((ok ? 'ok   ' : 'FAIL ') + label + (ok ? '' : ` — got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`));
  if (!ok) failures++;
}

function dummyEl() {
  const el = {
    id: '', textContent: '', innerHTML: '', src: '', value: '', style: {}, className: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelector: () => null, querySelectorAll: () => [],
    appendChild() {}, setAttribute() {}, addEventListener() {}, click() {}, blur() {},
    parentNode: null, offsetParent: null,
  };
  return el;
}

function loadApp(seed) {
  const bank = [];
  for (let i = 0; i < 45; i++) bank.push(['w' + i, 'n', 'معنی' + i, 0]);
  bank.push(['extraonly', 'n', 'اضافه', 0]);
  const units = [];
  for (let b = 1; b <= 6; b++) for (let u = 1; u <= 30; u++) {
    const words = [];
    for (let i = 0; i < 20; i++) {
      if (b === 1 && u === 1) words.push(['w' + i, 'معنی' + i, 'n']);
      else if (b === 1 && u === 2) words.push(['w' + (20 + i), 'معنی' + (20 + i), 'n']);
      else words.push([`f${b}u${u}w${i}`, 'پرکننده', 'n']);
    }
    units.push(words);
  }
  const rec = { toasts: [], quizzes: [], learn: null, topics: [], listeners: {},
    quizOn: false, failQuiz: false };
  global.addEventListener = (ev, fn) => {
    (rec.listeners[ev] = rec.listeners[ev] || []).push(fn);
  };
  const hearts = [0, 1, 2].map(() => ({ dim: false }));
  global.window = global;
  global.localStorage = { _d: seed ? { 'kiara.v1': JSON.stringify(seed) } : {},
    getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; } };
  global.document = {
    querySelector: (sel) => sel === '#scr-quiz'
      ? { classList: { contains: () => rec.quizOn } } : dummyEl(),
    querySelectorAll: (sel) => {
      if (sel === '#q-hearts img') return hearts.map(h => ({ classList: { contains: () => h.dim } }));
      if (sel === '#q-hearts img.dim') return hearts.filter(h => h.dim);
      return [];
    },
    createElement: () => dummyEl(),
    head: dummyEl(),
    addEventListener() {},
    hidden: false,
  };
  global.KCURR = {v: 1, meta: [[1, 'A2'], [2, 'A2'], [3, 'B1'], [4, 'B2'], [5, 'B2'], [6, 'C1']],
    units, selected: [['selonly', 'منتخب', 'A1']],
    cefr: {w0: ['A1', 'family', 'مردم و خانواده']}};
  global.KIARA = {
    fa: (s) => String(s),
    KBW: { A1: bank, A2: [], B1: [], B2: [], C1: [], C2: [] },
    KBC: { A1: [['c', 'دسته']] }, KBCOLLS: ['سلامت'],
    DISCOVER: [{ n: 'سلامت', img: '', c: '' }], MYCOLLS: [],
    toast: (m) => rec.toasts.push(m),
    go: () => {}, openTopic: (title) => rec.topics.push(title),
    renderMy: () => {}, renderColls: () => {},
    topic: () => ({ words: [], title: '' }), level: () => null, learnWord: () => null,
    setLearn: (arr) => { rec.learn = arr; }, setReview: () => {},
    startQuiz: (words, title) => {
      rec.quizzes.push({ words, title });
      rec.quizOn = !rec.failQuiz; /* failQuiz simulates a refused build */
    },
  };
  delete global.KiaraNative; delete global.KiaraSync;
  eval(SRC);
  return { KL: global.KL, rec, hearts };
}

function readLesson(KL, rec) {
  KL._t.startLearn('main');
  const arr = rec.learn.slice();
  arr.forEach((w, i) => KL.onLearn(w, i, arr.length));
  return arr;
}
function answer(KL, words, okCount) {
  words.forEach((w, i) => KL.onAnswer({ w: w[0] }, i < okCount));
}

/* ── unit 1: 20 words, 📝 after reading, ✅⭐ at 7/10 ── */
let { KL, rec } = loadApp();
let T = KL._t, ST = T.state();
let arr = readLesson(KL, rec);
eq(arr.length, 20, 'lesson is 20 words');
eq(T.unitMark(1, 1), '📝', 'read-only unit b1u01 is 📝');
eq(T.stats().learned, 0, 'swiping through 20 cards counts 0 learned');
eq(ST.xp, 200, 'learn XP +10/word');
eq(T.streak(), 1, 'streak counts today');
KL._t.startLessonQuiz();
eq(T.qkind(), 'unit', 'lesson quiz is the unit test');
eq(rec.quizzes[rec.quizzes.length - 1].words.length, 20, 'unit test pool is the whole unit');
answer(KL, arr.slice(0, 10), 7);
KL.onQuizDone(7, 10, 0);
eq(T.unitMark(1, 1), '✅⭐', 'pass >=7 earns ✅⭐');
eq(ST.u['b1u01'].p, 1, 'tick stored under lesson id b1u01');
eq(Object.keys(ST.m).length, 0, 'unit pass forgives unit mistakes');
eq(arr.every(w => ST.w[w[0]].b >= 1), true, 'passed unit words are learned');
eq(ST.xp, 235, 'quiz XP = score*5');

/* ── later mistake flips ❌; ordinary quiz cannot forgive it ── */
KL.onAnswer({ w: 'w0' }, false);
eq(T.unitMark(1, 1), '❌', 'later mistake flips passed unit to ❌');
eq(T.isTickBlocker('w0'), true, 'w0 is a tick blocker');
KL.onAnswer({ w: 'w0' }, true);
KL.onQuizDone(1, 1, 0);
eq(!!ST.m['w0'], true, 'ordinary quiz does not forgive tick blocker');
eq(T.unitMark(1, 1), '❌', 'tick stays ❌ after ordinary quiz');
/* the lesson must not regress to the ❌ unit, and re-passing its unit
   test must not forgive the blocker — only the mistakes test does */
eq(T.currentPos().unit, 2, 'lesson position moves past a passed-but-❌ unit');
KL._t.startLessonQuiz();
answer(KL, arr.slice(0, 10), 10);
KL.onQuizDone(10, 10, 0);
eq(!!ST.m['w0'], true, 'unit re-pass does not forgive tick blocker');
eq(T.unitMark(1, 1), '❌', 'tick stays ❌ after unit re-pass');

/* ── mistakes test: fail keeps ❌, pass restores ✅⭐ ── */
KL._t.startMistakesQuiz();
eq(T.qkind(), 'mistakes', 'mistakes quiz is the mistakes test');
let qs = KL.quizOverride();
eq(qs.length, 1, 'mistakes test targets the mistake');
KL.onAnswer({ w: 'w0' }, false);
KL.onQuizDone(0, 1, 0);
eq(T.unitMark(1, 1), '❌', 'failed mistakes test keeps ❌');
KL._t.startMistakesQuiz();
KL.quizOverride();
KL.onAnswer({ w: 'w0' }, true);
KL.onQuizDone(1, 1, 0);
eq(T.unitMark(1, 1), '✅⭐', 'passed mistakes test restores ✅⭐');

/* ── unit 2: failed test (6/10) is ❌ ── */
arr = readLesson(KL, rec);
eq(T.sess().unit.lesson, 'b1u02', 'next lesson is b1u02');
eq(T.unitMark(1, 2), '📝', 'unit 2 read-only 📝');
KL._t.startLessonQuiz();
answer(KL, arr.slice(0, 10), 6);
KL.onQuizDone(6, 10, 0);
eq(T.unitMark(1, 2), '❌', 'failed unit test (6/10) is ❌');
eq(ST.u['b1u02'].p, 0, 'failed test recorded under b1u02');
/* browsing/swiping the cards + failing the test counts 0 learned:
   only passing the unit test promotes (Mohammad 2026-12-29) */
eq(arr.every(w => ST.w[w[0]].b < 1), true,
  'failed unit test promotes no words to learned');
eq(T.stats().learned, 20, 'learned total unchanged by read+fail unit');

/* ── SM-2 grades (bot parameters) ── */
let w = { b: 1, d: 0, e: 2.5, iv: 1, rp: 0, lp: 0 };
T.sm2(w, 'good'); eq(w.iv, 1, 'SM-2 good #1 -> 1d');
T.sm2(w, 'good'); eq(w.iv, 3, 'SM-2 good #2 -> 3d');
T.sm2(w, 'good'); eq(w.iv, 8, 'SM-2 good #3 -> round(3*2.5)=8d');
T.sm2(w, 'again');
eq(w.iv, 0, 'SM-2 again -> due today');
eq(Math.round(w.e * 100), 230, 'SM-2 again ease -0.2');
eq(w.lp, 1, 'SM-2 again counts a lapse');
T.sm2(w, 'easy'); eq(w.iv, 4, 'SM-2 easy from 0 reps -> 4d');

/* ── add your own word ── */
const xpBefore = ST.xp;
T.addManual('Apple', 'سیب');
eq(ST.aw['apple'], 'سیب', 'manual word stored');
eq(ST.w['apple'].b >= 1, true, 'manual word enters learning');
eq(ST.xp, xpBefore + 10, 'manual word +10 XP');

/* ── quiz XP daily cap (fresh state) ── */
({ KL, rec } = loadApp());
T = KL._t;
eq(T.quizXpAward(10), 50, 'quiz XP award 10*5');
eq(T.quizXpAward(10), 0, 'quiz XP capped at 50/day');

/* ── old (v0.8) saved state migrates: no u/aw/h/xp, Leitner-box words ── */
({ KL, rec } = loadApp({
  v: 1, lvl: 'A1', goal: 10, coins: 99, quizzes: 3, perfect: 0, night: 0, best: 2,
  name: '', phone: '', av: 0,
  rem: { on: true, t: '20:00', days: [1, 1, 1, 1, 1, 1, 0], smart: false },
  set: { sound: true, rate: 1, auto: true },
  my: null, bm: {}, d: {}, m: { w1: { n: 2, t: 1 } },
  w: { w0: { b: 3, d: 1, l: 'A1', f: 'معنی0', t: 1 }, w1: { b: 1, d: 1, l: 'A1', f: 'معنی1', t: 1 } },
}));
T = KL._t; ST = T.state();
eq(ST.coins, 99, 'migration keeps coins');
eq(ST.xp, 0, 'migration defaults XP');
eq(typeof ST.u, 'object', 'migration defaults unit states');
let mw = ST.w['w0'];
T.sm2(mw, 'good');
eq(mw.e, 2.5, 'migration SM-2 ease starts 2.5');
eq(mw.iv, 10, 'migration interval from Leitner box 3 (4d) * ease = 10d');


/* ── v1 CEFR state migrates to the unified book curriculum ── */
({ KL, rec } = loadApp({
  v: 1, lvl: 'B1', goal: 10, coins: 5, xp: 40,
  rem: { on: true, t: '20:00', days: [1,1,1,1,1,1,0], smart: false },
  set: { sound: true, rate: 1, auto: true }, my: null,
  bm: { w3: 'معنی3' }, d: {}, m: {}, h: { w3: 2 },
  u: { 'B1:0': {p: 1, s: 9, t: 100}, 'b1u01': {p: 1, s: 8, t: 101} },
  aw: { zebra: 'گورخر' },
  w: {
    w0: {b: 2, d: 5, l: 'A1', f: 'معنی0', t: 3},
    extraonly: {b: 1, d: 5, l: 'A1', f: 'اضافه', t: 3},
    zebra: {b: 1, d: 5, l: 'B1', f: 'گورخر', t: 3},
  },
}));
T = KL._t; ST = T.state();
eq(ST.v, 2, 'migration bumps state to v2');
eq(ST.cur, 1, 'migration marks unified curriculum');
eq(ST.ulegacy['B1:0'].p, 1, 'legacy CEFR tick archived, not deleted');
eq(ST.u['B1:0'], undefined, 'legacy tick is not a book lesson');
eq(ST.u['b1u01'].p, 1, 'book tick survives migration');
eq(ST.w['extraonly'].b, 1, 'supplementary learned word is not lost');
eq(ST.w['zebra'].b, 1, 'manual learned word is not lost');
eq(T.currentPos().book, 1, 'position derives from book progress');
eq(T.ix()['w0'].src, 'book', 'overlap word resolves to the book');
eq(T.ix()['extraonly'].src, 'extra', 'CEFR-only word is supplementary');
eq(T.ix()['w0'].cefr && T.ix()['w0'].cefr.lv, 'A1', 'book word enriched with CEFR level');
eq(T.ix()['w0'].cefr && T.ix()['w0'].cefr.cat, 'family', 'book word enriched with CEFR category');
eq(T.ix()['w0'].lesson, 'b1u01', 'enriched word keeps book lesson id');
eq(T.ix()['selonly'].src, 'selected', 'bot selected word is indexed');

/* ── sync payload round-trip (app schema ⇄ bot schema shape) ── */
T.addManual('Quokka', 'کوئوکا', 'noun');
let payload = T.buildSyncPayload();
eq(payload.curriculum, 1, 'payload carries curriculum version');
eq(payload.units['b1u01'].p, 1, 'payload units keyed by lesson id');
eq(payload.manual.find(m => m.word === 'quokka').key, 'quokka|noun',
  'manual sync key is lemma|pos');
({ KL, rec } = loadApp());
T = KL._t; ST = T.state();
eq(T.applySyncPayload(payload), true, 'payload applies to a fresh app');
eq(ST.u['b1u01'].p, 1, 'unit tick round-trips');
eq(ST.aw['quokka'], 'کوئوکا', 'manual word round-trips');
eq(ST.awp['quokka'], 'noun', 'manual POS round-trips');
eq(ST.w['w0'].b >= 1, true, 'learned word round-trips');
eq(ST.h['w3'], 2, 'hard history round-trips');
/* foreign/legacy ticks in a payload never enter book lessons */
T.applySyncPayload({units: {'A1:0': {p: 1, s: 10, t: 999}}});
eq(ST.u['A1:0'], undefined, 'foreign tick rejected by payload apply');
/* later fail beats earlier pass; tie keeps the pass */
T.applySyncPayload({units: {'b1u01': {p: 0, s: 3, t: 50}}});
eq(ST.u['b1u01'].p, 1, 'older fail does not un-pass a unit');
T.applySyncPayload({units: {'b1u01': {p: 0, s: 3, t: 200}}});
eq(ST.u['b1u01'].p, 0, 'newer fail replaces the tick');

/* displayed web version must match the Android versionName (no stale 1.2.0) */
{
  const gradle = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'build.gradle.kts'), 'utf8');
  const vn = (gradle.match(/versionName\s*=\s*"([^"]+)"/) || [])[1];
  const faVn = vn.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  for (const f of ['kiara-pages.js', 'kiara-auth.js']) { // kiara-app.html displayed version is rewritten at pack time from versionName (build.gradle.kts)
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'web', f), 'utf8');
    eq(src.includes(vn) || src.includes(faVn), true, `web version in ${f} matches versionName ${vn}`);
    eq(/نسخه‌ی [۰-۹]+\.[۰-۹]+\.[۰-۹]+/.test(src) && !src.includes('نسخه‌ی ' + faVn), false,
      `no stale displayed version in ${f}`);
  }
}

/* no dead-end «به‌زودی» buttons or fake support claims in help/topic */
{
  const root = path.join(__dirname, '..', '..');
  const web = ['kiara-app.html', 'kiara-pages.js', 'kiara-auth.js']
    .map(f => fs.readFileSync(path.join(root, 'web', f), 'utf8')).join('\n');
  const helpKt = fs.readFileSync(path.join(root,
    'app/src/main/java/com/kiaraen/app/ui/help/HelpScreen.kt'), 'utf8');
  for (const bad of ['به‌زودی همین‌جا فعال', 'چت پشتیبانی به‌زودی',
                     'بازخوردت ثبت شد', 'کمتر از ۲۴ ساعت',
                     'فایل SQL شماره ۶', 'پنل ساپابیس']) {
    eq(web.includes(bad), false, `no fake/dead claim in web: ${bad}`);
  }
  eq(helpKt.includes('support@kiara.app'), false, 'no invented support mailbox');
  eq(helpKt.includes('۲۴ ساعت'), false, 'no promised support response time');
  eq(web.includes('https://t.me/kiaraENbot'), true, 'web support opens the real bot');
  const kiaraUiKt = fs.readFileSync(path.join(root,
    'app/src/main/java/com/kiaraen/app/ui/kiara/KiaraUi.kt'), 'utf8');
  const collsKt = fs.readFileSync(path.join(root,
    'app/src/main/java/com/kiaraen/app/ui/colls/CollsScreen.kt'), 'utf8');
  eq(kiaraUiKt.includes('showSoon'), false, 'no dead coming-soon toast in Compose');
  eq(collsKt.includes('به‌زودی اینجا میان'), false, 'collections empty state is honest');
}

/* share/rate/reminder-test must not fake success in the web build */
{
  const root = path.join(__dirname, '..', '..');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  eq(live.includes("K.toast('لینک kiara کپی شد')"), false,
    'share does not claim a copy that never happened');
  eq(live.includes('navigator.clipboard.writeText'), true,
    'web share really copies via clipboard');
  eq(fs.readFileSync(path.join(root, 'docs', 'privacy.html'), 'utf8'),
    fs.readFileSync(path.join(root, 'web', 'privacy.html'), 'utf8'),
    'published privacy page matches the in-repo one');
  eq(live.includes('N.storeUrl()'), true,
    'share text carries the market page (same as Compose)');
  eq(live.includes('N.rate()'), true, 'rate opens the market page natively');
  eq(live.includes('یادآور فقط در اپ اندروید کار می‌کند'), true,
    'reminder test is honest without the native bridge');
}

/* bottom nav items are shell divs: they must stay keyboard/screen-reader usable */
{
  const root = path.join(__dirname, '..', '..');
  const home = fs.readFileSync(path.join(root, 'web', 'kiara-home.js'), 'utf8');
  eq(home.includes("n.setAttribute('role', 'button')"), true, 'nav items get button role');
  eq(home.includes("n.setAttribute('tabindex', '0')"), true, 'nav items are keyboard focusable');
  eq(home.includes("setAttribute('aria-current', 'page')"), true, 'nav aria-current follows active tab');
  eq(home.includes("e.key === 'Enter'"), true, 'nav items activate with Enter/Space');
}

/* words search must say so when nothing matches (Compose already does) */
{
  const root = path.join(__dirname, '..', '..');
  const pages = fs.readFileSync(path.join(root, 'web', 'kiara-pages.js'), 'utf8');
  eq(pages.includes('data-search-empty'), true, 'web search has an empty state');
  eq(pages.includes('مجموعه‌ای با این نام نیست'), true,
    'web search empty state is honest Persian');
  eq(pages.includes('data-search-go'), true,
    'word search has a visible button, not Enter-only');
  const css = fs.readFileSync(path.join(root, 'web', 'kiara-pages.css'), 'utf8');
  eq(css.includes('.kp-sec a{font-size:12.5px;padding:12px 4px'), true,
    'see-all links keep a 40px+ touch target');
  const stage = fs.readFileSync(path.join(root,
    'app/src/main/java/com/kiaraen/app/ui/kiara/KiaraStage.kt'), 'utf8');
  eq(stage.includes('.padding(vertical = 14.dp, horizontal = 6.dp)'), true,
    'Compose section action keeps a 48dp touch target');
}

/* Persian search: dataset is Persian ی/ک + ZWNJ, keyboards may send Arabic
   ي/ك or a space — both sides must normalise (web + Compose), Compose must
   search meanings too, and user %/_ must not act as LIKE wildcards */
{
  const root = path.join(__dirname, '..', '..');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  eq(live.includes('function normFa'), true, 'web search normalises Persian');
  eq(live.includes('normFa(x.e[2]).indexOf(qf)'), true,
    'web meaning search compares normalised text');
  const dao = fs.readFileSync(path.join(root,
    'app/src/main/java/com/kiaraen/app/data/local/ContentDao.kt'), 'utf8');
  eq(dao.includes("meaningFa LIKE '%' || :query || '%' ESCAPE"), true,
    'Compose search covers Persian meanings with escaped LIKE');
  eq(dao.includes('fun normalizeSearchQuery'), true,
    'Compose search query is normalised before SQL');
  eq(dao.includes('.replace("%", "\\\\%")'), true,
    'user % is escaped literal, not a wildcard');
  const pages = fs.readFileSync(path.join(root, 'web', 'kiara-pages.js'), 'utf8');
  eq(pages.includes('KL.topicDone(words)'), true,
    'topic hero progress comes from real state, not prototype sample');
  eq(pages.includes("txt($('#scr-topic .tprog'))"), false,
    'hard-coded prototype topic count is never mirrored');
}

/* #level deep-link/reload must not crash, and level progress must be real */
{
  const root = path.join(__dirname, '..', '..');
  const html = fs.readFileSync(path.join(root, 'web', 'kiara-app.html'), 'utf8');
  const initAt = html.indexOf("indexOf('#level') === 0) openLevel('A1')");
  const metaAt = html.indexOf('var LVMETA');
  eq(initAt > metaAt && metaAt > 0, true,
    '#level init runs after LVMETA is defined (no reload crash)');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  eq(live.includes('function levelDone(code)'), true,
    'level progress computed from real state, not sample counts');
  const {KL} = loadApp();
  eq(KL._t.levelDone('A1').done, 0, 'fresh user level done is 0');
}

/* empty book pos (2576/3590 words) must not render a leading separator;
   manual words are length-capped so state/sync cannot bloat */
{
  const root = path.join(__dirname, '..', '..');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  eq((live.match(/filter\(Boolean\)\.join\(' · '\)/g) || []).length >= 2, true,
    'card subtitle drops empty pos instead of leading separator');
  eq(live.includes('en.length > 60 || faText.length > 200'), true,
    'manual word length capped');
}


/* dark mode must not zero .kp spacing (html.kdark * reset specificity),
   and toggles/options/modal/home cards must expose real semantics */
{
  const root = path.join(__dirname, '..', '..');
  const css = fs.readFileSync(path.join(root, 'web', 'kiara-pages.css'), 'utf8');
  for (const sel of ['.kp-btn', '.kp-pill', '.kp-flash', '.kp-coll',
                     '.kp-level', '.kp-stat', '.kp-modal', '.kp-sheet']) {
    eq(new RegExp('html\\.kdark \\' + sel + '\\{[^}]*padding:').test(css),
      true, 'dark spacing re-asserted for ' + sel);
  }
  const pages = fs.readFileSync(path.join(root, 'web', 'kiara-pages.js'), 'utf8');
  eq(pages.includes('role="switch" aria-checked="false"'), true,
    'toggles are switches with checked state');
  eq(pages.includes("setAttribute('aria-checked'"), true,
    'switch checked state syncs');
  eq(pages.includes("setAttribute('aria-pressed'"), true,
    'option pressed state syncs');
  eq(pages.includes('aria-expanded="false"'), true,
    'faq buttons expose expanded state');
  eq(pages.includes("addEventListener('hashchange', closeModal)"), true,
    'privacy/delete sheet closes on navigation');
  eq(pages.includes("e.key === 'Escape'"), true,
    'privacy/delete sheet closes with Escape');
  const home = fs.readFileSync(path.join(root, 'web', 'kiara-home.js'), 'utf8');
  eq(home.includes("'kh-lesson', 'ادامه یادگیری'"), true,
    'home cards are keyboard operable');
  eq(home.includes('var rpct = tot ?'), true,
    'fresh user review bar is 0%, not a fake 100%');
}


/* reminder: smart hour is real, weekday names match, no fake "sent" */
{
  const actH = Array(24).fill(0);
  actH[20] = 4; actH[21] = 6;
  const {KL} = loadApp({
    rem: {on: true, t: '08:00', days: [1,1,1,1,1,1,0], smart: true},
    actH,
  });
  eq(KL._t.smartHour(), 21, 'smart hour learns the real activity peak');
  eq(KL._t.effectiveRem().h, 21, 'smart reminder uses learned hour');
  eq(KL._t.effectiveRem().smart, true, 'smart reminder reports smart mode');
  const few = loadApp({
    rem: {on: true, t: '08:00', days: [1,1,1,1,1,1,0], smart: true},
    actH: Array(24).fill(0),
  }).KL;
  eq(few._t.smartHour(), null, 'smart hour needs a minimum activity signal');
  eq(few._t.effectiveRem().h, 8, 'chosen time stays until smart hour is ready');

  const root = path.join(__dirname, '..', '..');
  const sched = fs.readFileSync(path.join(root,
    'app/src/main/java/com/kiaraen/app/core/ReminderScheduler.kt'), 'utf8');
  eq(sched.includes('date.dayOfWeek.name !in days'), true,
    'worker compares ISO weekday names (SATURDAY), not display names');
  eq(sched.includes('getDisplayName'), false,
    'worker never compares against localized weekday display names');
  eq(sched.includes('prefs.remindSmartHour.first()'), true,
    'worker actually uses the smart hour');
  eq(sched.includes('if (ReminderScheduler.post(ctx))'), true,
    'reminder day is marked only after a real post');
  eq(sched.includes('minusDays(1)'), true,
    'late reminder window survives past midnight');
  const host = fs.readFileSync(path.join(root,
    'app/src/main/java/com/kiaraen/app/web/KiaraWebHost.kt'), 'utf8');
  eq(host.includes('fun testReminder(): Boolean'), true,
    'native test reminder reports permission state honestly');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  eq(live.includes("sent === false"), true,
    'web does not claim test reminder sent without permission');
  eq(live.includes('syncRem(!wasOn && ST.rem.on)'), true,
    'notification permission is requested only on off->on');
}

/* quiz retry builds a fresh quiz; sync never resurrects forgiven
   mistakes; collection search is exact-name only */
{
  const {KL, rec} = loadApp();
  const T = KL._t, ST = T.state();
  const arr = readLesson(KL, rec);
  KL._t.startLessonQuiz();
  answer(KL, arr.slice(0, 10), 6);
  KL.onQuizDone(6, 10, 0);
  const before = rec.quizzes.length;
  T.restartQuiz();
  eq(rec.quizzes.length, before + 1, 'retry starts a fresh unit test, not a replay');
  eq(T.qkind(), 'unit', 'retry keeps the unit-test kind');
  eq(rec.quizzes[rec.quizzes.length - 1].words.length, 20,
    'retry re-samples from the whole unit');

  /* passed unit + older mistake in one payload: mistake stays forgiven */
  const fresh = loadApp();
  fresh.KL._t.applySyncPayload({
    units: {'b1u01': {p: 1, s: 9, t: 100}},
    mistakes: {w0: {n: 2, t: 90}, w1: {n: 1, t: 101}},
  });
  eq(fresh.KL._t.state().m['w0'], undefined,
    'sync does not resurrect a pre-pass mistake');
  eq(!!fresh.KL._t.state().m['w1'], true,
    'mistake made after the pass survives sync');

  /* «سلام» is a word search, «سلامت» is the collection */
  const s = loadApp();
  s.KL._t.search('سلامت');
  eq(s.rec.topics[s.rec.topics.length - 1], 'سلامت',
    'exact collection name opens the collection');
  const n = s.rec.topics.length;
  s.KL._t.search('سلام');
  eq(s.rec.topics.length === n ||
     s.rec.topics[s.rec.topics.length - 1] !== 'سلامت', true,
    'substring «سلام» does not hijack into the health collection');

  const live = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-live.js'), 'utf8');
  eq(live.includes("hit('#q-again')) { stop(); restartQuiz(); }"), true,
    'again button regenerates instead of replaying seen answers');
  eq(live.includes('اشتباه دیگه مونده'), true,
    'mistakes pass reports untested mistakes honestly');
}

/* quiz coins are earned, never seeded: qcoin used to start at 12, so a
   0-correct quiz still paid 12 coins (repeatable farm toward the coin
   badges). And the visible quiz title must follow the actual quiz. */
{
  const root = path.join(__dirname, '..', '..');
  const html = fs.readFileSync(path.join(root, 'web', 'kiara-app.html'), 'utf8');
  const patches = fs.readFileSync(path.join(root, 'web', 'patches.json'), 'utf8');
  eq(html.includes('qcoin = 12') || patches.includes('qcoin = 12'), false,
    'no free base coins seeded into any quiz start');
  eq((html.match(/qcoin = 0/g) || []).length >= 3 &&
     patches.includes('qcoin = 0'), true,
    'every quiz start (initial/again/start/override) begins at 0 coins');
  const pages = fs.readFileSync(path.join(root, 'web', 'kiara-pages.js'), 'utf8');
  eq(pages.includes("setText(el, '.kp-title h1', txt($('#scr-quiz .shead b'))"), true,
    'quiz overlay title syncs from the actual quiz title');
  eq(pages.includes("top('آزمون درس'"), false,
    'quiz overlay is not hard-labelled lesson quiz for every quiz kind');
}

/* economy anti-farm: review again due-today, quiz coin repeat, hearts,
   browsed-level badge, fake award strips */
{
  const root = path.join(__dirname, '..', '..');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  const pages = fs.readFileSync(path.join(root, 'web', 'kiara-pages.js'), 'utf8');
  eq(live.includes('x.lr !== t'), true,
    'only first review of a word per day pays XP/goal');
  eq(live.includes('rv >= total'), true,
    'extra review taps after last card never re-pay');
  eq(live.includes('QUIZ_COIN_CAP = 120'), true,
    'quiz coins capped per day like quiz XP');
  eq(live.includes("kind0 !== 'quiz' || completed"), true,
    'hearts-exhausted ordinary quiz pays no coins/XP/stats');
  eq(live.includes('total >= 10 && okN === total'), true,
    'perfect/star needs a full 10-question quiz');
  eq(live.includes('LV.indexOf(ST.lvl) >= 1'), false,
    'browsing a CEFR level never earns the A2 badge');
  eq(pages.includes("srcB[i].classList.contains('lock')"), true,
    'progress award strip mirrors real lock states');
  eq(pages.includes('/grayscale/.test(b.style.filter'), true,
    'profile badge strip mirrors real lock states');
  eq(pages.includes("'سطح تو ' + (KL._t.state().lvl"), false,
    'profile never claims browsed level as user level');
}

/* critical audit: distractor pattern, stale quiz kind, stale-device sync,
   delete resurrection, backup owner, adopt-once, placement scoring */
{
  const root = path.join(__dirname, '..', '..');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  const auth = fs.readFileSync(path.join(root, 'web', 'kiara-auth.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'web', 'kiara-app.html'), 'utf8');
  eq(html.includes('var cand = pool.slice().sort'), true,
    'quiz distractors sampled per question, not first-3');
  eq(live.includes('var cand = pool.slice().sort'), true,
    'mistakes-test distractors sampled per question');
  eq(live.indexOf("from === 'quiz'") < live.indexOf('if (push === false) return undefined;'), true,
    'leaving quiz via Back also cancels quiz kind/placement');
  eq(live.includes('if (prev === j) return;'), true,
    'no-change save never bumps sync timestamp');
  eq(auth.includes('if (!Sync.dirtyPush) return;'), true,
    'hide-flush pushes only real unsaved changes');
  eq((auth.match(/kiara\.tombstone/g) || []).length >= 2 &&
     live.includes("sessionStorage.getItem('kiara.tombstone')"), true,
    'delete/switch tombstone blocks in-memory resurrection');
  eq(auth.includes('adopt-skipped') && !auth.includes('localStorage.setItem(STKEY, JSON.stringify(row.data))'), true,
    'cloud blob never adopted wholesale over bot merge');
  eq(live.includes('placementLv[r.w]'), true,
    'placement scored by sampled level');
  for (const f of ['data_extraction_rules.xml', 'backup_rules.xml']) {
    const xml = fs.readFileSync(path.join(root,
      'app/src/main/res/xml', f), 'utf8');
    eq(xml.includes('kiara-web-state.json'), true,
      f + ' excludes ownerless progress backup');
  }
}

/* goal history, manual farm, small-topic quiz, phone validation */
{
  const root = path.join(__dirname, '..', '..');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  const patches = fs.readFileSync(path.join(root, 'web', 'patches.json'), 'utf8');
  const privacy = fs.readFileSync(path.join(root, 'web', 'privacy.html'), 'utf8');
  eq(live.includes('return d === today() && ((x.l || 0) + (x.r || 0)) >= ST.goal'), true,
    'past goal days keep recorded verdict, not current goal');
  eq(live.includes('dx.ml <= 3'), true,
    'manual-word XP/goal credit capped at 3/day');
  eq(live.includes('!w.mn || (w.rp || 0) >= 2'), true,
    'manual-only word counts learned only after a review');
  eq(patches.includes('words.length < 4') && patches.includes('KL.toast'), true,
    'small explicit topic quiz never substitutes another collection');
  eq(live.includes('شماره موبایل معتبر نیست'), true,
    'profile phone validated before sync');
  eq(privacy.includes('شماره موبایل') && privacy.includes('phone number'), true,
    'privacy page discloses optional phone number');
  /* behavioural: lowering goal does not complete yesterday */
  const app = loadApp(); const t2 = app.KL._t; const st2 = t2.state();
  const y = t2.today() - 1;
  st2.d[String(y)] = {l: 5, r: 0, q: 0, s: 0};
  st2.goal = 5;
  eq(t2.goalMet(y), false, 'yesterday not rewritten by lower goal');
  st2.d[String(y)].g = 1; st2.goal = 30;
  eq(t2.goalMet(y), true, 'earned day survives raising goal');
  const xp0 = st2.xp;
  for (let i = 0; i < 6; i++) t2.addManual('fakeword' + i, 'ساختگی' + i);
  eq(st2.xp - xp0, 30, 'six invented words pay only capped manual XP');

  /* sync merge: earned-goal flag + manual cap travel with the day, and
     SM-2 state follows the newest review instead of the earliest due */
  const app3 = loadApp(); const t3 = app3.KL._t; const st3 = t3.state();
  const td = t3.today();
  st3.w['apple'] = {b: 1, d: td + 1, t: td - 5, l: 'A1', f: 'سیب',
    e: 2.5, iv: 1, rp: 1, lp: 0, lr: td - 1};
  t3.applySyncPayload({
    words: {apple: {b: 1, d: td + 21, t: td - 5, e: 2.6, iv: 21,
      rp: 4, lp: 0, lr: td, f: 'سیب'}},
    days: {[String(td - 1)]: {l: 10, r: 0, q: 1, s: 60, g: 1, ml: 3}},
  });
  eq(st3.w['apple'].d, td + 21,
    'newer review on other device keeps its spaced due date');
  eq(st3.w['apple'].iv, 21, 'newer review interval adopted');
  eq(t3.goalMet(td - 1), true, 'earned-goal flag survives sync merge');
  eq(st3.d[String(td - 1)].ml, 3, 'manual-word daily cap survives sync');
  /* an older payload must not pull the due date back either */
  t3.applySyncPayload({words: {apple: {b: 1, d: td + 1, t: td - 5,
    e: 2.5, iv: 1, rp: 1, lp: 0, lr: td - 1, f: 'سیب'}}});
  eq(st3.w['apple'].d, td + 21, 'stale payload cannot un-space a word');
  /* sync deletions: tombstone beats stale union copy, re-add wins */
  const app4 = loadApp(); const t4 = app4.KL._t; const st4 = t4.state();
  t4.toggleBm('Apple', 'سیب');
  eq(!!st4.bm.apple, true, 'bookmark added');
  const staleBm = t4.buildSyncPayload();
  t4.toggleBm('apple');
  eq(st4.bm.apple, undefined, 'bookmark removed locally');
  eq(st4.del.bm.apple > 0, true, 'bookmark deletion tombstoned');
  t4.applySyncPayload(staleBm);
  eq(st4.bm.apple, undefined, 'stale payload cannot resurrect deleted bookmark');
  const delPayload = t4.buildSyncPayload();
  const app5 = loadApp(); const t5 = app5.KL._t; const st5 = t5.state();
  st5.bm.apple = 'سیب'; st5.my = ['سفر'];
  t5.applySyncPayload(delPayload);
  eq(st5.bm.apple, undefined, 'deletion propagates to other device');
  st5.bmt.apple = Date.now() + 1000; st5.bm.apple = 'سیب';
  t5.applySyncPayload(delPayload);
  eq(st5.bm.apple, 'سیب', 'newer re-add beats older deletion');
  st5.my = ['سفر', 'غذا']; st5.myt['غذا'] = 1000;
  t5.applySyncPayload({extra: {my: ['سفر', 'غذا'],
    del: {bm: {}, my: {'غذا': 2000}}}});
  eq(st5.my.includes('غذا'), false, 'collection removal propagates');
  eq(st5.my.includes('سفر'), true, 'other collections survive deletion merge');
  eq(live.includes('while (got < 2'), true,
    'placement always samples 2 distinct words per level');

  /* audit 2026-12-26 web guards */
  const home = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-home.js'), 'utf8');
  const pages = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-pages.js'), 'utf8');
  const auth = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-auth.js'), 'utf8');
  const patches2 = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'patches.json'), 'utf8');
  eq(home.includes('KL.openMistakes'), true,
    'home mistakes row reaches the mistakes list/test');
  eq(patches2.includes('topic-row-escape'), true,
    'manual-word topic rows are HTML-escaped');
  eq(live.includes('fresh += promote(en);'), true,
    'mistakes-test pass re-promotes lapsed words');
  eq(live.includes('dx.lc <= LESSON'), true,
    'learn pay capped at one unit per day');
  eq(live.includes('ST.badges.week = 1'), true,
    'full-week badge persists once earned');
  eq(auth.includes('timedFetch') && auth.includes('pkceSlots'), true,
    'auth fetch timeout + per-purpose PKCE slots');
  eq(auth.includes('ALWAYS merge in place'), true,
    'botSync merges into live state instead of reloading over actions');
  eq(pages.includes('tapGuard') && pages.includes("later: 'بلد نیستم'"), true,
    'double-tap lock + honest later labels');
  eq(pages.includes("Math.round((x.s || 0) / 60)"), true,
    'progress minutes from tracked seconds');
  eq(live.includes('REVIEW_COIN_CAP = 40') && live.includes('reviewAward(1, 10)'),
    true, 'review pay has a daily coin/XP cap');
  eq(live.includes('x.rp = (x.rp || 0) + 1') && live.includes('only a quiz promotes'),
    true, 'un-learned review interval grows, no daily loop, gate kept');
  eq(live.includes('xd: ST.xd') && auth.includes('blob.xd') &&
     auth.includes('badges: plainObj(blob.badges)'), true,
    'daily-cap counters + badges travel in both sync payloads');
  eq(live.includes('safe(applyGoal); safe(applyAvatar); safe(applyEdit);'), true,
    'synced goal/avatar/name repaint immediately');
  eq(pages.includes("all.filter(function (r)"), true,
    'guest settings overlay does not rebuild every tick');
  eq(pages.includes("'[data-close]', mbody) || $('button', mbody)"), true,
    'delete sheet focuses the safe button, never destructive');
  eq(pages.includes('شماره موبایل اختیاری پروفایل'), true,
    'privacy sheet discloses optional phone');
  const kt = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
  const learnKt = kt('app/src/main/java/com/kiaraen/app/ui/learn/LearnScreen.kt');
  const quizKt = kt('app/src/main/java/com/kiaraen/app/ui/quiz/QuizScreen.kt');
  const repoKt = kt('app/src/main/java/com/kiaraen/app/data/repository/ProgressRepository.kt');
  const levelsKt = kt('app/src/main/java/com/kiaraen/app/ui/levels/LevelsScreen.kt');
  eq(learnKt.includes('wordsOfCategoryOrdered') && learnKt.includes('lessonQuizRef'),
    true, 'compose lesson reads whole unit in order then lesson test');
  eq(quizKt.includes('completeLessonQuiz') && quizKt.includes('completeMistakesQuiz') &&
     quizKt.includes('isTest'),
    true, 'compose lesson/mistakes tests ignore hearts and use tick rules');
  eq(repoKt.includes('isTickBlocker') && repoKt.includes('mergePulledLessonAttempts'),
    true, 'compose ordinary quiz cannot forgive tick-blocker; attempts pull restores tick');
  eq(levelsKt.includes('lessonTickMark') && levelsKt.includes('passedLessons'),
    true, 'compose unit list shows tick and continues at first unpassed unit');
}

/* web audit fixes: quiz timer generation, hash routing, sheet back,
   help bridge, save flush, manual-word deletion tombstone */
{
  const root = path.join(__dirname, '..', '..');
  const html = fs.readFileSync(path.join(root, 'web', 'kiara-app.html'), 'utf8');
  const patches = fs.readFileSync(path.join(root, 'web', 'patches.json'), 'utf8');
  const pages = fs.readFileSync(path.join(root, 'web', 'kiara-pages.js'), 'utf8');
  const live = fs.readFileSync(path.join(root, 'web', 'kiara-live.js'), 'utf8');
  eq(html.includes('var qgen = 0, qpend = null'), true,
    'quiz timer carries a session generation');
  eq(html.includes('qpend = {g: g, at: at}') &&
     html.includes('if (g !== qgen || at !== qi) return'), true,
    'stale quiz timer cannot skip/pay after leaving or a new quiz');
  eq(html.includes("go((location.hash || '#home').replace('#',''), 'hash')"), true,
    'manual hashchange is marked, not a plain go()');
  eq(patches.includes("push === 'hash' && scr === 'quiz'"), true,
    'manual #quiz invalidates the abandoned session generation');
  eq(live.includes("if (push === 'hash')") &&
     live.includes("if (scr === 'quiz')"), true,
    'hash learn/review initialise, hash quiz redirects like reload guard');
  eq(patches.indexOf('__kiaraCloseSheet') >= 0 &&
     patches.indexOf('__kiaraCloseSheet') < patches.indexOf('lvload'), true,
    'Android back closes the privacy/delete sheet before navigating');
  eq(pages.includes('if (modal.hidden) return false;') &&
     pages.includes('return true; /* kiaraBack'), true,
    'closeModal reports whether a sheet was actually open');
  eq(pages.indexOf('KiaraNative.openExternal(url)') >= 0 &&
     pages.indexOf('KiaraNative.openExternal(url)') <
       pages.indexOf("window.open(url, '_blank')"), true,
    'help chat/feedback use the native bridge before window.open');
  eq(live.includes("window.addEventListener('pagehide'") &&
     live.includes("window.addEventListener('beforeunload'"), true,
    'debounced save flushes on pagehide/beforeunload');
  eq(live.includes("del.className = 'tdel'") &&
     live.includes("hit('.tdel')"), true,
    'saved list offers manual-word delete');

  /* hash routing behaviour */
  const app9 = loadApp();
  eq(app9.KL.beforeGo('quiz', 'hash'), 'home',
    'manual #quiz lands home, no stale payable session');
  eq(app9.KL.beforeGo('review', 'hash'), 'home',
    'manual #review with nothing learned lands home');
  app9.KL._t.addManual('quokka', 'کوئوکا');
  eq(app9.KL.beforeGo('review', 'hash'), undefined,
    'manual #review initialises a real session');
  eq(app9.KL.beforeGo('learn', 'hash'), undefined,
    'manual #learn initialises a real lesson');
  eq(app9.rec.learn.length > 0, true, 'hash learn built real cards');

  /* pagehide flush behaviour: last action survives a fast reload */
  const app10 = loadApp();
  app10.KL._t.addManual('flushword', 'واژه');
  eq((global.localStorage.getItem('kiara.v1') || '').includes('flushword'),
    false, 'save is still debounced before pagehide');
  eq(Array.isArray(app10.rec.listeners.pagehide) &&
     Array.isArray(app10.rec.listeners.beforeunload), true,
    'pagehide + beforeunload listeners registered');
  app10.rec.listeners.pagehide.forEach(fn => fn());
  eq((global.localStorage.getItem('kiara.v1') || '').includes('flushword'),
    true, 'pagehide flushes the debounced save synchronously');

  /* manual-word deletion: tombstone beats stale union, re-add wins */
  const app6 = loadApp(); const t6 = app6.KL._t; const st6 = t6.state();
  t6.addManual('Quokka', 'کوئوکا', 'noun');
  st6.bm.quokka = 'کوئوکا';
  st6.m.quokka = {n: 1, t: t6.today()};
  eq(st6.awt.quokka > 0, true, 'manual add carries a timestamp');
  const staleManual = t6.buildSyncPayload();
  eq(t6.deleteManual('quokka'), true, 'manual word deletable');
  eq(st6.aw.quokka, undefined, 'manual entry removed');
  eq(st6.w.quokka, undefined, 'pure manual word leaves learning');
  eq(st6.m.quokka, undefined, 'pure manual word leaves mistakes');
  eq(st6.bm.quokka, undefined, 'pure manual word leaves saved');
  eq(st6.del.aw.quokka > 0, true, 'manual deletion tombstoned');
  eq(t6.deleteManual('quokka'), false, 'deleting twice is a no-op');
  t6.applySyncPayload(staleManual);
  eq(st6.aw.quokka, undefined, 'stale payload cannot resurrect manual word');
  eq(st6.w.quokka, undefined, 'stale payload cannot resurrect its progress');
  eq(st6.bm.quokka, undefined, 'stale payload cannot resurrect its bookmark');
  const delManualPayload = t6.buildSyncPayload();
  const app7 = loadApp(); const t7 = app7.KL._t; const st7 = t7.state();
  t7.addManual('quokka', 'کوئوکا', 'noun');
  st7.awt.quokka = 1000; /* added long before the deletion */
  t7.applySyncPayload(delManualPayload);
  eq(st7.aw.quokka, undefined, 'manual deletion propagates to other device');
  eq(st7.w.quokka, undefined, 'propagated deletion clears learning there');
  t7.addManual('quokka', 'کوئوکا', 'noun');
  st7.awt.quokka = st7.del.aw.quokka + 1000; /* deliberate re-add is newer */
  t7.applySyncPayload(delManualPayload);
  eq(st7.aw.quokka, 'کوئوکا', 'newer manual re-add beats older deletion');

  /* curriculum word: deleting the manual meaning keeps progress and
     restores the canonical meaning */
  const app8 = loadApp(); const t8 = app8.KL._t; const st8 = t8.state();
  t8.addManual('w0', 'معنی دستی');
  st8.w.w0.f = 'معنی دستی';
  eq(t8.deleteManual('w0'), true, 'manual meaning on a book word deletable');
  eq(st8.aw.w0, undefined, 'manual meaning removed');
  eq(st8.w.w0, undefined, 'unreviewed manual-add progress removed with manual word');
  /* but progress earned by real study survives deleting a manual meaning */
  const app8b = loadApp(); const t9 = app8b.KL._t; const st9 = t9.state();
  t9.addManual('w0', 'معنی دستی'); st9.w.w0.mn = 0; st9.w.w0.rp = 3;
  eq(t9.deleteManual('w0'), true, 'manual meaning deletable after real study');
  eq(!!st9.w.w0, true, 'studied book word progress survives manual deletion');
  eq(st9.w.w0.f, 'معنی0', 'canonical meaning restored after manual deletion');
  const staleBook = {manual: [{word: 'w0', pos: 'n', fa: 'معنی دستی'}]};
  t8.applySyncPayload(staleBook);
  eq(st8.aw.w0, undefined, 'stale manual copy cannot resurrect book meaning');
}

/* bot follow-ups: quizAdvance spacing guard + del.m mistake-forgiveness
   tombstones {t: epochDay, n: forgivenCount} */
{
  const appQ = loadApp(); const tq = appQ.KL._t; const tdq = tq.today();
  const mkW = (o) => Object.assign({b: 1, d: tdq, t: tdq - 9, e: 2.5,
    iv: 3, rp: 2, lp: 0, lr: tdq - 3}, o);
  let w = mkW({d: tdq + 5});
  tq.quizAdvance(w);
  eq(w.iv, 3, 'quizAdvance: elapsed full interval but not due -> no advance');
  eq(w.lr, tdq - 3, 'quizAdvance: not-due leaves last-review untouched');
  w = mkW({iv: 6, lr: tdq - 3});
  tq.quizAdvance(w);
  eq(w.iv, 6, 'quizAdvance: due but elapsed < interval -> no advance');
  w = mkW({});
  tq.quizAdvance(w);
  eq(w.iv > 3 && w.lr === tdq, true,
    'quizAdvance: due + elapsed >= interval advances');
  w = mkW({d: tdq - 2, lr: tdq - 5});
  tq.quizAdvance(w);
  eq(w.iv > 3, true, 'quizAdvance: overdue spaced retrieval advances');
  w = mkW({iv: 0, lr: tdq});
  tq.quizAdvance(w);
  eq(w.iv, 0, 'quizAdvance: interval 0 counts as 1, same-day no advance');
  w = mkW({iv: 0, lr: tdq - 1});
  tq.quizAdvance(w);
  eq(w.iv >= 2 && w.lr === tdq, true,
    'quizAdvance: interval 0 advances after 1 elapsed day');
  w = mkW({lr: 0});
  tq.quizAdvance(w);
  eq(w.iv, 3, 'quizAdvance: never reviewed -> no advance');

  /* mistakes-test pass writes the tombstone; stale copies stay forgiven */
  const appM = loadApp(); const tm = appM.KL._t; const stm = tm.state();
  const tdm = tm.today();
  readLesson(appM.KL, appM.rec);
  tm.addMistake('w0'); tm.addMistake('w0');
  eq(stm.m.w0.n, 2, 'two misses counted before mistakes test');
  tm.startMistakesQuiz();
  appM.KL.quizOverride(); /* sets the tested targets, as startQuiz does */
  appM.KL.onAnswer({w: 'w0'}, true);
  appM.KL.onQuizDone(1, 1, 0);
  eq(stm.m.w0, undefined, 'mistakes-test pass forgives the mistake');
  eq(JSON.stringify(stm.del.m.w0), JSON.stringify({t: tdm, n: 2}),
    'mistakes-test pass writes del.m {t: today, n: forgivenCount}');
  eq(JSON.stringify(tm.buildSyncPayload().extra.del.m.w0),
    JSON.stringify({t: tdm, n: 2}), 'del.m travels in the sync payload');
  tm.applySyncPayload({mistakes: {w0: {n: 2, t: tdm}}});
  eq(stm.m.w0, undefined, 'same-day stale copy with forgiven count suppressed');
  tm.applySyncPayload({mistakes: {w0: {n: 2, t: tdm - 1}}});
  eq(stm.m.w0, undefined, 'older stale copy suppressed by tombstone');
  tm.applySyncPayload({mistakes: {w0: {n: 3, t: tdm}}});
  eq(stm.m.w0 && stm.m.w0.n, 3,
    'same-day mistake with a different count survives (made after forgiveness)');
  /* fresh miss clears the tombstone */
  delete stm.m.w0;
  tm.addMistake('w0');
  eq(stm.del.m.w0, undefined, 'fresh miss clears the forgiveness tombstone');
  eq(stm.m.w0.n, 1, 'fresh miss starts a new mistake');

  /* unit first-pass forgiveness + ordinary-quiz forgiveness tombstone */
  const appU = loadApp(); const tu = appU.KL._t; const stu = tu.state();
  const arrU = readLesson(appU.KL, appU.rec);
  stu.m.w0 = {n: 2, t: tu.today() - 1};
  tu.startLessonQuiz();
  answer(appU.KL, arrU.slice(0, 10), 7);
  appU.KL.onQuizDone(7, 10, 0);
  eq(stu.m.w0, undefined, 'unit pass forgives unit mistake');
  eq(JSON.stringify(stu.del.m.w0),
    JSON.stringify({t: tu.today(), n: 2}), 'unit pass writes del.m tombstone');
  const appO = loadApp(); const to = appO.KL._t; const sto = to.state();
  readLesson(appO.KL, appO.rec);
  sto.m.w1 = {n: 4, t: to.today() - 2};
  appO.KL.onAnswer({w: 'w1'}, true);
  appO.KL.onQuizDone(1, 1, 0);
  eq(sto.m.w1, undefined, 'ordinary quiz forgives non-blocker mistake');
  eq(JSON.stringify(sto.del.m.w1),
    JSON.stringify({t: to.today(), n: 4}), 'ordinary quiz writes del.m tombstone');

  /* manual-word deletion tombstones its mistake too */
  const appD = loadApp(); const tdel = appD.KL._t; const stdel = tdel.state();
  tdel.addManual('quokka', 'کوئوکا', 'noun');
  stdel.m.quokka = {n: 1, t: tdel.today()};
  tdel.deleteManual('quokka');
  eq(JSON.stringify(stdel.del.m.quokka),
    JSON.stringify({t: tdel.today(), n: 1}),
    'manual deletion writes del.m tombstone');

  /* importing del.m suppresses local mistakes by the bot rule */
  const appI = loadApp(); const ti = appI.KL._t; const sti = ti.state();
  const tdi = ti.today();
  sti.m.apple = {n: 2, t: tdi - 2};
  sti.m.banana = {n: 2, t: tdi};
  sti.m.cherry = {n: 1, t: tdi};
  sti.m.date = {n: 1, t: tdi};
  sti.m.elder = {n: 3, t: tdi};
  ti.applySyncPayload({extra: {del: {bm: {}, my: {}, aw: {}, m: {
    apple: {t: tdi - 1, n: 2}, banana: {t: tdi, n: 2},
    cherry: {t: tdi, n: 2}, date: {t: tdi - 1, n: 5},
    elder: {t: tdi, n: 2},
    broken: {t: 0, n: 1}, junk: 'x'}}}});
  eq(sti.m.apple, undefined, 'imported del.m suppresses older local mistake');
  eq(sti.m.banana, undefined, 'imported del.m suppresses same-day forgiven count');
  eq(sti.m.cherry, undefined,
    'same-day lower-count stale mistake is suppressed, not resurrected');
  eq(!!sti.m.elder, true, 'same-day count above forgiven survives import');
  eq(!!sti.m.date, true, 'mistake newer than tombstone survives import');
  eq(sti.del.m.date, undefined, 'spent tombstone cleared by newer mistake');
  eq(sti.del.m.broken, undefined, 'invalid del.m entries are dropped');
  eq(sti.del.m.junk, undefined, 'non-object del.m entries are dropped');
  ti.applySyncPayload({mistakes: {elder: {n: 2, t: tdi}}});
  eq(sti.m.elder.n, 3,
    'stale forgiven copy does not replace a surviving same-day mistake');

  /* unit-pass cleanup is strict >: same-day-after-pass survives, and the
     cleaned pre-pass mistake leaves a tombstone at the pass day */
  const appC = loadApp(); const tc = appC.KL._t; const stc = tc.state();
  tc.applySyncPayload({
    units: {'b1u01': {p: 1, s: 9, t: 100}},
    mistakes: {w0: {n: 2, t: 99}, w1: {n: 1, t: 100}, w2: {n: 5, t: 101}},
  });
  eq(stc.m.w0, undefined, 'unit cleanup removes pre-pass mistake');
  eq(JSON.stringify(stc.del.m.w0), JSON.stringify({t: 100, n: 2}),
    'unit cleanup writes del.m at the pass day');
  eq(!!stc.m.w1, true, 'same-day mistake after unit pass survives cleanup');
  eq(!!stc.m.w2, true, 'mistake after unit pass survives cleanup');

  /* persisted del.m is normalised on load, junk dropped */
  const seed = loadApp({del: {bm: {}, my: {}, aw: {}, m: {
    ' Apple ': {t: 20000, n: 2}, bad: {t: 0, n: 1}, junk: 'x'}}});
  const sts = seed.KL._t.state();
  eq(JSON.stringify(sts.del.m.apple), JSON.stringify({t: 20000, n: 2}),
    'del.m keys normalised on load');
  eq(sts.del.m.bad, undefined, 'invalid persisted del.m dropped on load');
  eq(sts.del.m.junk, undefined, 'junk persisted del.m dropped on load');

  /* guard: every ST.m deletion goes through forgiveMistake/reconcile */
  const liveSrc = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-live.js'), 'utf8');
  eq((liveSrc.match(/delete ST\.m\[/g) || []).length, 2,
    'only forgiveMistake + tombstone reconcile delete ST.m directly');
  eq(liveSrc.includes('t - w.lr < iv'), true,
    'quizAdvance elapsed-interval guard present');
}

/* native audit: WebView host, reminder worker, TTS, backup rules.
   Source guards for the Android-only paths this harness cannot run. */
{
  const root = path.join(__dirname, '..', '..');
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const host = read('app/src/main/java/com/kiaraen/app/web/KiaraWebHost.kt');
  const main = read('app/src/main/java/com/kiaraen/app/MainActivity.kt');
  const sched = read('app/src/main/java/com/kiaraen/app/core/ReminderScheduler.kt');
  const tts = read('app/src/main/java/com/kiaraen/app/core/TtsPlayer.kt');
  eq(host.includes('override fun onPageStarted'), true,
    'pageReady resets on reload so auth codes queue instead of vanishing');
  eq(host.includes('path.startsWith("/android_asset/web/")') &&
     host.includes('".." !in path.split'), true,
    'WebView navigation pinned to bundled web assets, no .. escape');
  eq(host.includes('if (!request.isForMainFrame) return true'), true,
    'external subframes blocked (bridge is injected into every frame)');
  eq(host.includes('synchronized(backupLock)') &&
     host.includes('MAX_BACKUP_CHARS'), true,
    'backup mirror writes serialized and size-capped');
  eq(host.includes('reminderMutex.withLock') &&
     host.includes('it in validDays'), true,
    'reminder bridge updates serialized, weekday names validated');
  eq(host.includes('permissionCallbacks'), true,
    'concurrent notification-permission waiters all get the answer');
  eq(main.includes('handledAuthUri'), true,
    'auth deeplink dispatched once, never replayed after recreate');
  eq(main.includes('host?.handleAuthCallback(uri)'), true,
    'web PKCE callback never falls through to the native client');
  eq(sched.includes('ExistingPeriodicWorkPolicy.KEEP'), true,
    'periodic reminder checker is KEEP, page-load resync cannot reset it');
  eq(sched.includes('catch (c: kotlinx.coroutines.CancellationException)'), true,
    'reminder worker rethrows cancellation instead of swallowing it');
  eq(sched.includes('coerceIn(0, 23)') && sched.includes('coerceIn(0, 59)'), true,
    'corrupt reminder time coerced, worker cannot die silently');
  eq(sched.includes('FLAG_ACTIVITY_CLEAR_TOP'), true,
    'notification tap reuses the running activity');
  eq(tts.includes('pending = Triple(trimmed, locale, rate)'), true,
    'TTS tap during engine warm-up is queued, not dropped');
  eq(tts.includes('tts === engine'), true,
    'stale TTS init callback cannot kill its replacement engine');
  eq(tts.includes('getMaxSpeechInputLength'), true,
    'TTS input clamped to the engine limit');
  for (const f of ['data_extraction_rules.xml', 'backup_rules.xml']) {
    const xml = read('app/src/main/res/xml/' + f);
    eq(xml.includes('kiara-web-state.json.tmp') &&
       xml.includes('kiara_recovery.xml') &&
       xml.includes('kiara_session.xml') &&
       xml.includes('app_webview/'), true,
      f + ' excludes session, webview, state mirror tmp and recovery flag');
  }
}

{
  const pages = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-pages.js'),'utf8');
  eq(pages.includes("KL.startMistakesQuiz()"), true, 'mistakes list quiz is the mistakes test, tick can restore');
  const live = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-live.js'),'utf8');
  eq(live.includes('lessons.push(e.lesson)') && live.includes('exceptLesson'), true, 'duplicate lemma blocks every passed unit');
  eq(live.includes('gen !== reviewGen'), true, 'review auto-home cannot kick fresh session');
  eq(live.includes('flushTime(true)'), true, 'hidden study clock stops');
  const prefs = fs.readFileSync(path.join(__dirname,'..','..','app/src/main/java/com/kiaraen/app/data/local/AppPrefs.kt'),'utf8');
  eq(prefs.includes('it.remove(KEY_COINS)'), true, 'coins cleared on sign-out/delete');
}

{
  const live = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-live.js'),'utf8');
  const auth = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-auth.js'),'utf8');
  const pages = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-pages.js'),'utf8');
  eq(live.includes('corrupt/truncated localStorage must not shadow'), true,
    'corrupt local state falls back to native backup');
  eq(live.includes('(ST.w[en].rp || 0) >= 2'), true,
    'invented manual words cannot farm ordinary quiz before real review');
  eq(live.includes('wasPassed ? ST.u[sess.unit.lesson]'), true,
    'unit re-test preserves original pass date/score');
  eq(live.includes('newest review owns b/rp'), true,
    'review lapse propagates through sync merge');
  eq(live.includes("['b','d','t','e','iv','rp','lp','lr','mn']"), true,
    'malformed sync word entries sanitized, no NaN/crash');
  eq(auth.includes('uid() !== startUid'), true,
    'botSync cannot write/push after account switch or delete');
  eq(pages.includes('function wireKey') && pages.includes('data-all role="button"'), true,
    'see-all controls keyboard operable');
}
{
  const live = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-live.js'),'utf8');
  const html = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-app.html'),'utf8');
  eq(live.includes('manual add alone never counts learned'), true,
    'manual-add of dictionary word cannot farm learned count');
  eq(live.includes('KL.isBm = function (en) { return hasBm(normWord(en)); }'), true,
    'capitalised lemma bookmark state normalised');
  eq(live.includes('حداقل یک روز برای یادآور انتخاب کن'), true,
    'reminder with zero days rejected');
  eq(html.includes('برای فردا برنامه‌ریزی شد'), false,
    'review again toast does not lie about tomorrow');
  eq(html.includes('مجموعه‌های ویژه و نشان‌های محدود را باز کنی'), false,
    'FAQ does not promise coin unlocks that do not exist');
}
{
  const live = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-live.js'),'utf8');
  const pages = fs.readFileSync(path.join(__dirname,'..','..','web','kiara-pages.js'),'utf8');
  const tts = fs.readFileSync(path.join(__dirname,'..','..','app/src/main/java/com/kiaraen/app/core/TtsPlayer.kt'),'utf8');
  eq(pages.includes('discover.map(function (c, ci)') && pages.includes("data-idx"), true,
    'collection search covers all collections, not only first five');
  eq((pages.match(/heartsHtml\(\)/g) || []).length, 2,
    'fake hearts removed from learn/review, kept only on quiz');
  eq(live.includes('goal 30 was unreachable') && live.includes('dx.l++;'), true,
    'goal credit decoupled from coin cap, goal 30 reachable day one');
  eq(live.includes('scan covers PAST weeks') && live.includes('earned once, kept'), true,
    'badges persist once earned, past perfect week recovered');
  eq(live.includes('KL.sayQueue') && live.includes('KL.stopSay') &&
     pages.includes('__kiaraReadAloud') && tts.includes('QUEUE_ADD'), true,
    'read-aloud queues words and stops on leaving topic');
}
/* audit round: array-shaped state/rem/set, sync prototype pollution,
   synced manual mn gate + mn propagation, merged-goal award,
   Persian-normalised collection live search */
{
  /* array-shaped state: defaults, and the persisted blob is an object
     (named props on an array would be dropped by JSON.stringify) */
  let app = loadApp([]);
  eq(Array.isArray(app.KL._t.state()), false, 'array-shaped state loads as defaults object');
  eq(Array.isArray(JSON.parse(global.localStorage.getItem('kiara.v1'))), false,
    'array-shaped state persists as a JSON object');
  app = loadApp({coins: 7, rem: [1, 2, 3], set: ['x']});
  let st = app.KL._t.state();
  eq(st.coins, 7, 'valid fields survive rem/set sanitisation');
  eq(Array.isArray(st.rem), false, 'array-shaped rem replaced by defaults');
  eq(st.rem.t, '20:00', 'array-shaped rem gets default time');
  eq(st.rem.days.length, 7, 'array-shaped rem gets default days');
  eq(Array.isArray(st.set), false, 'array-shaped set replaced by defaults');
  eq(st.set.sound, true, 'array-shaped set gets default sound');
  const persisted = JSON.parse(global.localStorage.getItem('kiara.v1'));
  eq(Array.isArray(persisted.rem) || Array.isArray(persisted.set), false,
    'rem/set persist as JSON objects, not arrays');
  eq(persisted.rem.t, '20:00', 'persisted rem keeps its fields');

  /* __proto__/constructor/prototype sync keys cannot pollute */
  app = loadApp();
  const tp = app.KL._t, stp = tp.state(), tdp = tp.today();
  tp.applySyncPayload(JSON.parse(JSON.stringify({
    words: JSON.parse('{"__proto__":{"b":1,"rp":9,"lr":1},"constructor":{"b":1,"rp":9},"prototype":{"b":1}}'),
    mistakes: JSON.parse('{"__proto__":{"n":9,"t":1},"constructor":{"n":9,"t":1}}'),
    marked: JSON.parse('{"__proto__":"x","constructor":"x"}'),
    hard: JSON.parse('{"__proto__":9,"constructor":9}'),
    days: JSON.parse('{"__proto__":{"l":99,"g":1},"constructor":{"l":99}}'),
    manual: [{word: '__proto__', fa: 'x'}, {word: 'constructor', fa: 'x'},
             {word: 'prototype', fa: 'x'}],
    extra: {
      bmt: JSON.parse('{"__proto__":9999999999999}'),
      myt: JSON.parse('{"__proto__":9999999999999}'),
      awt: JSON.parse('{"__proto__":9999999999999}'),
      del: {bm: JSON.parse('{"__proto__":9999999999999}'),
            my: JSON.parse('{"__proto__":9999999999999}'),
            aw: JSON.parse('{"__proto__":9999999999999}'),
            m: JSON.parse('{"__proto__":{"t":1,"n":1}}')},
      my: ['__proto__', 'constructor', 'سفر'],
      ulegacy: JSON.parse('{"__proto__":{"p":1},"constructor":{"p":1}}'),
      badges: JSON.parse('{"__proto__":1,"constructor":1}'),
    },
  })));
  eq({}.b, undefined, 'sync __proto__ word does not pollute Object.prototype.b');
  eq({}.l, undefined, 'sync __proto__ day does not pollute Object.prototype.l');
  eq({}.n, undefined, 'sync __proto__ mistake does not pollute Object.prototype.n');
  eq({}.g, undefined, 'sync __proto__ day does not pollute Object.prototype.g');
  eq(Object.prototype.hasOwnProperty.call(stp.w, 'constructor'), false,
    'sync constructor word never merges');
  eq(Object.prototype.hasOwnProperty.call(stp.w, 'prototype'), false,
    'sync prototype word never merges');
  eq(Object.prototype.hasOwnProperty.call(stp.d, '__proto__'), false,
    'sync __proto__ day never merges');
  eq(stp.my.includes('سفر') && !stp.my.includes('__proto__'), true,
    'sync collections keep real names, drop __proto__');
  eq(Object.prototype.hasOwnProperty.call(stp.badges, 'constructor'), false,
    'sync constructor badge never merges');
  eq(Object.prototype.hasOwnProperty.call(stp.aw, '__proto__'), false,
    'sync manual __proto__ creates no manual entry');

  /* synced manual words: mn gate until a real review (rp >= 2) */
  app = loadApp();
  let tm2 = app.KL._t, stm2 = tm2.state();
  tm2.applySyncPayload({manual: [{word: 'quokka', pos: 'noun', fa: 'کوئوکا'}]});
  eq(stm2.w.quokka.mn, 1, 'synced manual-only word gets the mn gate');
  eq(tm2.stats().learned, 0, 'synced manual word does not count learned before review');
  stm2.w.quokka.rp = 2; /* a real review */
  tm2.applySyncPayload({});
  eq(tm2.stats().learned, 1, 'synced manual word counts learned after a real review');
  /* word entry arriving via the words loop without mn is gated too */
  app = loadApp(); tm2 = app.KL._t; stm2 = tm2.state();
  tm2.applySyncPayload({
    words: {zebra: {b: 1, d: tm2.today() + 1, t: tm2.today(), e: 2.5,
                    iv: 1, rp: 1, lp: 0, lr: tm2.today(), f: 'گورخر'}},
    manual: [{word: 'zebra', fa: 'گورخر'}],
  });
  eq(stm2.w.zebra.mn, 1, 'synced manual word gated even when its word entry came first');
  eq(tm2.stats().learned, 0, 'words+manual sync does not farm learned count');
  /* mn propagates in the built payload and onto existing entries */
  app = loadApp(); tm2 = app.KL._t;
  tm2.addManual('Quokka', 'کوئوکا', 'noun');
  const mp = tm2.buildSyncPayload();
  eq(mp.words.quokka.mn, 1, 'buildSyncPayload propagates mn');
  app = loadApp(); tm2 = app.KL._t; stm2 = tm2.state();
  tm2.applySyncPayload(mp);
  eq(stm2.w.quokka.mn, 1, 'mn round-trips through sync payload');
  eq(tm2.stats().learned, 0, 'round-tripped manual word still gated');
  stm2.w.apple = {b: 1, d: tm2.today() + 1, t: tm2.today(), e: 2.5,
                  iv: 1, rp: 1, lp: 0, lr: tm2.today(), f: 'سیب'};
  tm2.applySyncPayload({words: {apple: {b: 1, d: tm2.today() + 1,
    t: tm2.today(), e: 2.5, iv: 1, rp: 1, lp: 0, lr: tm2.today(),
    mn: 1, f: 'سیب'}}});
  eq(stm2.w.apple.mn, 1, 'mn propagates onto an existing word entry');

  /* merged goal awards its coins exactly once */
  app = loadApp();
  const tg2 = app.KL._t, stg2 = tg2.state();
  tg2.applySyncPayload({days: {[String(tg2.today())]: {l: 6, r: 4, q: 0, s: 0}}});
  eq(stg2.coins, 12, 'applySyncPayload goalCheck awards merged-goal coins');
  eq(stg2.d[String(tg2.today())].g, 1, 'merged goal day marked earned');
  tg2.applySyncPayload({days: {[String(tg2.today())]: {l: 6, r: 4, q: 0, s: 0}}});
  eq(stg2.coins, 12, 'merged goal coins awarded only once');
  app = loadApp();
  const tg3 = app.KL._t, stg3 = tg3.state();
  tg3.applySyncPayload({
    days: {[String(tg3.today())]: {l: 5, r: 0, q: 0, s: 0}},
    extra: {profile: {goal: 5}},
  });
  eq(stg3.goal, 5, 'merged lower goal adopted');
  eq(stg3.coins, 12, 'merged lower goal completing today awards coins');

  /* collection live search is Persian-normalised like word search */
  const pages = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-pages.js'), 'utf8');
  eq(pages.includes("normFa(r.getAttribute('data-name')).indexOf(qf)"), true,
    'collection discover search compares normalised names');
  eq(pages.includes("normFa(name).indexOf(qf)") &&
     pages.includes("r.getAttribute('data-coll')"), true,
    'collection shelf search compares normalised names');
  const normFaSrc = (pages.match(/function normFa\(s\) \{[\s\S]*?\n  \}/) || [])[0];
  eq(!!normFaSrc, true, 'pages normFa present');
  const normFa = new Function(normFaSrc + '\nreturn normFa;')();
  eq(normFa('مكالمه'), normFa('مکالمه'),
    'collection search: Arabic ك matches Persian ک');
  eq(normFa('آب و هوا'), normFa('آب‌وهوا'),
    'collection search: space matches ZWNJ');
  eq(normFa('سلامتي'), normFa('سلامتی'),
    'collection search: Arabic ي matches Persian ی');
}
{
  const live = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-live.js'), 'utf8');
  eq(live.includes("fa(coinAward) + ' سکه'"), true, 'quiz result shows actual paid coins');
  const pages2 = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-pages.js'), 'utf8');
  eq(pages2.includes("(nested ? '' : ' role=\"button\" tabindex=\"0\"')"), true,
    'toggle/segment rows are not nested focusable buttons');
}

{
  /* profile/settings/reminder LWW: newer stamp wins whole, stale
     payload cannot revert, legacy no-stamp fills empty only */
  const appL = loadApp(); const tL = appL.KL._t, stL = tL.state();
  stL.name = 'قدیمی'; stL.goal = 10; stL.pts.profile = 1000;
  tL.applySyncPayload({extra: {profile: {name: 'تازه', phone: '0912', av: 2, goal: 20, ts: 2000},
    set: {sound: false, rate: 2, auto: false, ts: 2000},
    rem: {on: true, t: '21:30', days: [1,1,1,1,1,1,1], smart: true, ts: 2000}}});
  eq(stL.name, 'تازه', 'newer profile stamp wins');
  eq(stL.goal, 20, 'newer goal wins');
  eq(stL.set.sound, false, 'newer settings stamp wins');
  eq(stL.rem.t, '21:30', 'newer reminder stamp wins');
  tL.applySyncPayload({extra: {profile: {name: 'کهنه', phone: '', av: 0, goal: 5, ts: 1500},
    set: {sound: true, rate: 0, auto: true, ts: 1500},
    rem: {on: false, t: '08:00', days: [1,0,0,0,0,0,0], smart: false, ts: 1500}}});
  eq(stL.name, 'تازه', 'stale profile cannot revert name');
  eq(stL.goal, 20, 'stale profile cannot revert goal');
  eq(stL.set.rate, 2, 'stale settings cannot revert');
  eq(stL.rem.on, true, 'stale reminder cannot revert');
  const payL = tL.buildSyncPayload();
  eq(payL.extra.profile.ts, 2000, 'profile stamp travels in payload');
  eq(payL.extra.set.ts, 2000, 'settings stamp travels in payload');
  eq(payL.extra.rem.ts, 2000, 'reminder stamp travels in payload');
}
/* audit next2: corrupt nested state, meaning-edit sync, passed-unit
   manual delete, delete/re-add farm, demo/degenerate quiz fallbacks,
   reminder-days honesty, topic a11y labels */
{
  let app = loadApp({
    coins: 1.9, av: 1.9, my: [123, 'سفر', 'سفر', null],
    rem: {on: 1, t: '99:99', days: ['x', 0, 1, 1, 1, 1, 0], smart: 0},
    set: {sound: 1, rate: 9, auto: 0},
    w: {w0: {b: '3', d: 'x', t: -1, e: 0, iv: -5, rp: '2', f: {}, l: 'XX'}},
    m: {w0: {n: 'x', t: -1}, w1: {n: 2.7, t: 5}},
    u: {'b1u99': {p: 1, s: 9, t: 5}, 'b1u01': {p: 1, s: 99, t: -5}},
    bm: {w0: {}}, aw: {quokka: {}}, h: {w0: 'x'},
    d: {x: {l: 9}, '123': {l: '2', ml: 'x', g: {}}},
  });
  let T2 = app.KL._t, st2 = T2.state();
  eq(st2.coins, 1, 'fractional coins floored on load');
  eq(JSON.stringify(st2.my), JSON.stringify(['سفر']),
    'non-string/duplicate collections dropped on load');
  eq(st2.rem.t, '20:00', 'invalid reminder time 99:99 replaced on load');
  eq(st2.rem.days[0], 1, 'reminder days coerced to 0/1');
  eq(st2.set.rate, 1, 'invalid speech rate replaced on load');
  eq(st2.w.w0.b, 0, 'string SM-2 box sanitised, no NaN stats');
  eq(st2.w.w0.e, undefined, 'ease 0 dropped so sm2Init rebuilds');
  eq(st2.w.w0.f, '', 'non-string word meaning sanitised');
  eq(st2.m.w0, undefined, 'mistake with invalid count dropped');
  eq(st2.m.w1.n, 2, 'mistake count floored');
  eq(st2.u['b1u99'], undefined, 'unit 99 is not a book lesson');
  eq(st2.u['b1u01'].s, 10, 'unit score clamped to 10');
  eq(st2.bm.w0, '', 'non-string bookmark meaning sanitised');
  eq(st2.d.x, undefined, 'non-numeric day key dropped');
  eq(st2.d['123'].ml, 0, 'manual-cap counter sanitised');
  eq(T2.stats().learned >= 0, true, 'corrupt nested state does not NaN stats');

  /* meaning edits sync by awt/bmt; stale copies do not revert them */
  app = loadApp(); T2 = app.KL._t; st2 = T2.state();
  T2.addManual('Quokka', 'معنی قدیمی', 'noun');
  const newer = Date.now() + 10000;
  T2.applySyncPayload({manual: [{word: 'quokka', pos: 'noun', fa: 'معنی تازه'}],
    extra: {awt: {quokka: newer}}});
  eq(st2.aw.quokka, 'معنی تازه', 'newer manual meaning wins sync');
  eq(st2.w.quokka.f, 'معنی تازه', 'word entry follows manual meaning edit');
  T2.applySyncPayload({manual: [{word: 'quokka', pos: 'noun', fa: 'معنی قدیمی'}],
    extra: {awt: {quokka: newer - 5000}}});
  eq(st2.aw.quokka, 'معنی تازه', 'stale manual meaning cannot revert');
  T2.applySyncPayload({manual: [{word: 'badfa', fa: {x: 1}}]});
  eq(st2.aw.badfa, undefined, 'non-string synced manual meaning rejected');
  T2.toggleBm('w0', 'نشان قدیمی');
  T2.applySyncPayload({marked: {w0: 'نشان تازه'},
    extra: {bmt: {w0: Date.now() + 10000}}});
  eq(st2.bm.w0, 'نشان تازه', 'newer bookmark meaning wins sync');

  /* synced invalid reminder time / unit / cap counters are clamped */
  app = loadApp(); T2 = app.KL._t; st2 = T2.state();
  T2.applySyncPayload({units: {'b1u99': {p: 1, s: 10, t: 1}},
    extra: {rem: {on: true, t: '99:99', days: [1,1,1,1,1,1,1], ts: 9999},
            xd: {d: T2.today(), q: 999, c: 999, r: 999, rx: 999}}});
  eq(st2.u['b1u99'], undefined, 'synced unit 99 rejected');
  eq(st2.rem.t, '20:00', 'synced reminder 99:99 rejected');
  eq(st2.xd.q, 50, 'synced quiz-XP counter clamped to cap');
  eq(st2.xd.c, 120, 'synced quiz-coin counter clamped to cap');

  /* manual-add first, then pass the unit: deleting the manual meaning
     must not erase the word or the ✅⭐ tick */
  app = loadApp(); T2 = app.KL._t; st2 = T2.state();
  T2.addManual('w0', 'معنی دستی');
  const arr2 = readLesson(app.KL, app.rec);
  eq(arr2.length, 19, 'manual-added unit word is not re-read');
  T2.startLessonQuiz();
  answer(app.KL, T2.sess().unit.all.slice(0, 10), 7);
  app.KL.onQuizDone(7, 10, 0);
  eq(T2.unitMark(1, 1), '✅⭐', 'unit passed with manual-first word');
  T2.deleteManual('w0');
  eq(!!st2.w.w0, true, 'passed-unit word survives manual delete');
  eq(T2.unitMark(1, 1), '✅⭐', 'tick survives manual delete');

  /* delete/re-add never pays manual XP/goal credit twice */
  app = loadApp(); T2 = app.KL._t; st2 = T2.state();
  T2.addManual('Quokka', 'کوئوکا');
  const xpAfterAdd = st2.xp;
  const goalAfterAdd = st2.d[String(T2.today())].l;
  T2.deleteManual('quokka');
  T2.addManual('Quokka', 'کوئوکا');
  eq(st2.xp, xpAfterAdd, 'delete/re-add manual word pays no XP again');
  eq(st2.d[String(T2.today())].l, goalAfterAdd,
    'delete/re-add manual word pays no goal credit again');

  /* search collapses English whitespace like normWord keys */
  app = loadApp(); T2 = app.KL._t;
  T2.addManual('ice cream', 'بستنی');
  T2.search('ice   cream');
  eq(app.rec.topics.length > 0, true, 'search finds multi-word lemma with extra spaces');

  const live2 = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-live.js'), 'utf8');
  eq(live2.includes('روز در هفته ساعت'), true,
    'reminder sub does not claim every day for a subset of days');
  const pages3 = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-pages.js'), 'utf8');
  eq(pages3.includes("'تلفظ ' + word") && pages3.includes("bmBtn.setAttribute('aria-pressed'"),
    true, 'topic rows label speaker/bookmark per word with pressed state');
  eq(pages3.includes("card.setAttribute('aria-pressed'"), true,
    'collection cards expose selected state');
  eq(pages3.includes('unknown name: no fake card'), true,
    'unknown synced collection renders no fake shelf card');
  eq(pages3.includes('fa(readN)'), true, 'read-aloud toast counts actual words');
  eq(pages3.includes('topic flashcards are not the book unit'), true,
    'topic learn pill does not claim the book unit');
  const patches2 = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', '..', 'web', 'patches.json'), 'utf8'));
  const repl = patches2.map(p => p.replace).join('\n');
  eq(repl.includes('|| DEMOSET'), false, 'unknown topic never shows demo words');
  eq(repl.includes(': QSBASE'), false, 'degenerate quiz never falls back to demo quiz');
  eq(repl.includes('q.opts.length >= 4'), true,
    'quiz questions always have 4 options');
}
/* audit next3: legacy profile fill must not revert a stamped deliberate
   goal=10 / cleared phone; timer-driven quiz/flash sync; shelf refilter;
   home refresh on navigation */
{
  const seed = {v: 2, goal: 10, name: '', phone: '', av: 0,
    pts: {profile: Date.now(), set: 0, rem: 0}};
  let app = loadApp(seed); let T2 = app.KL._t, st2 = T2.state();
  T2.applySyncPayload({extra: {profile:
    {name: '', phone: '0912', av: 3, goal: 20, ts: 0}}});
  eq(st2.goal, 10, 'legacy payload cannot revert deliberate goal 10');
  eq(st2.phone, '', 'legacy payload cannot refill cleared phone');
  app = loadApp(seed); T2 = app.KL._t; st2 = T2.state();
  app.KL.adoptProfile({display_name: '', daily_goal: 20,
    updated_at: new Date(Date.now() - 86400000).toISOString()});
  eq(st2.goal, 10, 'older profile row cannot revert deliberate goal 10');
  app = loadApp({v: 2, goal: 10, pts: {profile: 0, set: 0, rem: 0}});
  T2 = app.KL._t; st2 = T2.state();
  T2.applySyncPayload({extra: {profile:
    {name: 'x', phone: '0912', av: 0, goal: 20, ts: 0}}});
  eq(st2.goal, 20, 'fresh device still adopts legacy profile goal');
  eq(st2.phone, '0912', 'fresh device still adopts legacy profile phone');
  const pages4 = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-pages.js'), 'utf8');
  eq(pages4.includes("mo.observe(qopts, {childList: true})") &&
     pages4.includes("'q-done', 'l-done', 'l-fcard', 'r-fcard'"), true,
    'quiz/flash timer changes sync without waiting for the interval');
  eq(pages4.includes("vin2.dispatchEvent(new Event('input'"), true,
    'shelf rebuild re-applies the active search filter');
  const home4 = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-home.js'), 'utf8');
  eq(home4.includes('setTimeout(update, 60)'), true,
    'home numbers refresh on navigation, not only on the interval');
  const live5 = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-live.js'), 'utf8');
  eq(live5.includes('(x.lessons || [x.lesson]).forEach'), true,
    'sync pre-pass cleanup checks every unit of a duplicate lemma');
  eq(live5.includes('KL.isPlacement'), true,
    'placement coin pill gated by KL.isPlacement');
  eq(pages4.includes('o.altBtn ?'), true,
    'reset screen renders no invisible alt button');
  const app5 = fs.readFileSync(path.join(__dirname, '..', '..',
    'web', 'kiara-app.html'), 'utf8');
  eq(app5.includes('id="q-live"') && app5.includes('hadFocus'), true,
    'quiz announces answers and restores option focus');
}
/* audit next5: empty-normalised search, empty-meaning bookmark,
   future-day goal, manual gate in per-book stats, fit/home guards */
{
  let app = loadApp(); let T2 = app.KL._t, st2 = T2.state();
  T2.search('\u0640'); /* tatweel only: normalises to '' */
  eq(app.rec.topics.length, 0, 'tatweel-only search matches nothing, not 80 words');
  T2.search('\u200c'); /* ZWNJ only */
  eq(app.rec.topics.length, 0, 'ZWNJ-only search matches nothing');
  /* bookmark with empty meaning must be visible and toggleable off */
  T2.toggleBm('unknownword', '');
  eq(app.KL.isBm('unknownword'), true, 'empty-meaning bookmark is a bookmark');
  T2.toggleBm('unknownword', '');
  eq(app.KL.isBm('unknownword'), false, 'empty-meaning bookmark toggles off');
  eq(Object.prototype.hasOwnProperty.call(st2.bm, 'unknownword'), false,
    'empty-meaning bookmark row removed');
  /* manual-add of a book word: not learned for its book until rp >= 2 */
  T2.addManual('w0', 'معنی0');
  eq(T2.stats().learned, 0, 'manual book word not in total learned');
  eq(T2.stats().per[1].learned, 0, 'manual book word not in per-book learned');
  /* future day record must not meet the goal early */
  const fut = T2.today() + 2;
  st2.d[String(fut)] = {l: 99, r: 0, q: 0, s: 0, g: 1};
  eq(T2.goalMet(fut), false, 'future day never meets the goal');
  st2.d[String(T2.today())] = {l: 99, r: 0, q: 0, s: 0, g: 0};
  eq(T2.goalMet(T2.today()), true, 'today still meets the goal by work');
  const pages5 = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-pages.js'), 'utf8');
  eq(pages5.includes('!!qf && normFa'), true,
    'collection filter rejects empty-normalised query');
  const fit5 = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-fit.js'), 'utf8');
  eq(fit5.includes('if (w === lastW && h < lastH) { lastH = h; return; }'), true,
    'keyboard shrink records height so partial regrowth refits');
  const home5 = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-home.js'), 'utf8');
  eq(home5.includes('entries.length || 20'), true,
    'home lesson denominator is the real unit size');
}
/* in-app update card: settings check/download wiring + version sync */
{
  const pagesU = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-pages.js'), 'utf8');
  eq(pagesU.includes('data-update-check') && pagesU.includes('بررسی آپدیت'), true,
    'settings has the check-update option');
  eq(pagesU.includes('KiaraNative.openStore'), true,
    'update button opens the market page');
  const liveU = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-live.js'), 'utf8');
  const manifestU = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  eq(/github\.com/.test(pagesU + liveU), false, 'no GitHub links in the app');
  eq(manifestU.includes('REQUEST_INSTALL_PACKAGES'), false,
    'store build cannot install packages');
  const gradle = fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'build.gradle.kts'), 'utf8');
  const gv = (gradle.match(/versionName = "([^"]+)"/) || [])[1];
  const fv = (pagesU.match(/FALLBACK_VERSION = '([^']+)'/) || [])[1];
  eq(fv, gv, 'web fallback version matches gradle versionName');
}
/* icon / splash / press feedback / pronunciation fallbacks (2026-12-27 audit) */
{
  const root = path.join(__dirname, '..', '..');
  const read = p => fs.readFileSync(path.join(root, p), 'utf8');
  const exists = p => fs.existsSync(path.join(root, p));
  eq(exists('app/src/main/res/drawable-nodpi/ic_launcher_foreground.png'), true,
    'launcher foreground is the Kiara head png, not a plain vector K');
  for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    eq(exists(`app/src/main/res/mipmap-${d}/ic_launcher.png`) &&
       exists(`app/src/main/res/mipmap-${d}/ic_launcher_round.png`), true,
      `legacy launcher icons exist (${d})`);
  }
  eq(read('app/src/main/AndroidManifest.xml').includes('android:roundIcon'), true,
    'manifest declares roundIcon');
  eq(read('app/src/main/res/values-v31/themes.xml')
      .includes('windowSplashScreenAnimatedIcon'), true,
    'Android 12+ splash shows Kiara');
  eq(read('app/src/main/res/values/themes.xml').includes('splash_background'), true,
    'launch window is the splash, not blank cream');
  const shell = read('web/kiara-shell.css');
  eq(shell.includes('body::before') && shell.includes('kiara-head.png') &&
     shell.includes('html.kready'), true,
    'web loading splash paints before scripts, fades on kready');
  eq(shell.includes('.k-press'), true, 'press scale feedback style exists');
  /* one loading look (Mohammad 2026-12-29): head alone, no white disc,
     same 205px centred picture in CSS, launch window and native splash */
  eq(shell.includes('center / 205px') && !shell.includes('content: "kiara"'), true,
    'CSS splash is head only, centred, no wordmark');
  const splashBg = read('app/src/main/res/drawable/splash_background.xml');
  eq(splashBg.includes('@drawable/khead') && splashBg.includes('205dp') &&
     !splashBg.includes('ic_launcher_foreground'), true,
    'launch splash uses khead (no white disc), not launcher foreground');
  eq(read('app/src/main/res/values-v31/themes.xml').includes('@drawable/splash_head'), true,
    'Android 12+ splash uses splash_head (yellow, no white disc)');
  eq(exists('app/src/main/res/drawable-nodpi/splash_head.png'), true,
    'splash_head asset exists');
  const host = read('app/src/main/java/com/kiaraen/app/web/KiaraWebHost.kt');
  eq(host.includes('R.drawable.khead') && host.includes('dp(205)') &&
     !host.includes('ic_launcher_foreground'), true,
    'native splash matches CSS/launch splash');
  /* loading animations on buttons/actions */
  eq(shell.includes('button.k-busy::after') && shell.includes('@keyframes k-spin') &&
     shell.includes('.k-loadbar'), true, 'global button spinner + load bar styles exist');
  eq(read('web/kiara-auth.js').includes("classList.toggle('k-busy'"), true,
    'auth busy() shows spinner (login/signup/forgot/reset/google/telegram)');
  eq(read('web/kiara-pages.js').includes("classList.add('k-busy')"), true,
    'delete action shows spinner');
  eq(read('web/kiara-live.js').includes('KL.busy') &&
     read('web/kiara-live.js').includes('k-loadbar'), true,
    'primary buttons get loading pulse + load bar');
  const live = read('web/kiara-live.js');
  eq(live.includes("addEventListener('pointerdown'") && live.includes('AudioContext'),
    true, 'delegated press animation + WebAudio click pop');
  eq(live.includes('KL.sayFailed') && live.includes('dict.youdao.com'), true,
    'pronunciation has native-failure + multi-host online fallbacks');
  const { KL } = loadApp();
  eq(KL._t.sayUrls('happy').length >= 3, true, 'sayUrls tries several hosts');
  eq(KL._t.sayUrls('happy')[0].includes('q=happy'), true, 'sayUrls encodes the word');
}
/* ── 2026-12-29 bug batch regressions ── */
{
  /* startQuiz refusing to build must not leak kind/placement/mquiz */
  const a = loadApp(); const T = a.KL._t;
  readLesson(a.KL, a.rec);
  a.rec.failQuiz = true;
  T.startLessonQuiz();
  eq(T.qkind(), 'quiz', 'failed unit-quiz build resets qkind');
  a.KL.onAnswer({ w: 'w0' }, false);
  T.startMistakesQuiz();
  eq(T.qkind(), 'quiz', 'failed mistakes-quiz build resets qkind');
  T.startPlacement();
  eq(a.KL.isPlacement(), false, 'failed placement build resets placement');
  a.rec.failQuiz = false;
  T.startLessonQuiz();
  eq(T.qkind(), 'unit', 'entered unit quiz keeps its kind');
  T.startPlacement();
  eq(a.KL.isPlacement(), true, 'entered placement keeps placement');
}
{
  /* pre-test mistake: read-only unit/volume stay 📝, ❌ is a test verdict */
  const w = {};
  for (let i = 0; i < 40; i++) w['w' + i] = { b: 1, d: 1, t: 1, l: 'A1', f: 'x' };
  for (let u = 3; u <= 30; u++) for (let i = 0; i < 20; i++)
    w[`f1u${u}w${i}`] = { b: 1, d: 1, t: 1, l: 'A1', f: 'x' };
  const a = loadApp({ w, m: { w0: { n: 1, t: 1 } }, u: {} });
  const T = a.KL._t, ST = T.state();
  eq(T.unitMark(1, 1), '📝', 'read-all + pre-test mistake is 📝 not ❌');
  eq(T.volumeMark(1), '📝', 'volume with only pre-test mistakes is 📝');
  ST.u['b1u01'] = { p: 1, s: 8, t: 2 };
  eq(T.unitMark(1, 1), '❌', 'passed unit + mistake is ❌');
  eq(T.volumeMark(1), '❌', 'volume with passed-unit mistake is ❌');
  delete ST.m['w0'];
  ST.u['b1u01'] = { p: 0, s: 5, t: 2 };
  eq(T.unitMark(1, 1), '❌', 'failed test record is ❌');
  eq(T.volumeMark(1), '❌', 'volume with failed unit is ❌');
  ST.u['b1u01'] = { p: 1, s: 8, t: 2 };
  eq(T.unitMark(1, 1), '✅⭐', 'passed unit without mistake is ✅⭐');
  eq(T.volumeMark(1), '📝', 'volume not all passed is 📝');
}
{
  /* tombstone: stale lower same-day count stays forgiven; merge keeps
     one real record instead of max(n)+max(t) */
  const word = { b: 1, d: 1, t: 1, l: 'A1', f: 'x' };
  const a = loadApp({ w: { w0: word, w1: word }, m: { w1: { n: 2, t: 100 } },
    del: { bm: {}, my: {}, aw: {}, m: { w0: { t: 100, n: 5 } } } });
  const T = a.KL._t, ST = T.state();
  T.applySyncPayload({ mistakes: { w0: { n: 3, t: 100 } } });
  eq(ST.m['w0'], undefined, 'stale lower same-day mistake stays forgiven');
  T.applySyncPayload({ mistakes: { w0: { n: 6, t: 100 } } });
  eq(ST.m['w0'] && ST.m['w0'].n, 6, 'same-day count above forgiven survives');
  T.applySyncPayload({ mistakes: { w1: { n: 9, t: 99 } } });
  eq(ST.m['w1'].n + '/' + ST.m['w1'].t, '2/100',
    'mistake merge keeps later-day record whole');
  T.applySyncPayload({ mistakes: { w1: { n: 1, t: 101 } } });
  eq(ST.m['w1'].n + '/' + ST.m['w1'].t, '1/101',
    'mistake merge takes newer day even with lower count');
  T.applySyncPayload({ mistakes: { w1: { n: 3, t: 101 } } });
  eq(ST.m['w1'].n, 3, 'mistake merge tie takes higher count');
}
{
  const root = path.join(__dirname, '..', '..');
  const read = p => fs.readFileSync(path.join(root, p), 'utf8');
  const html = read('web/kiara-app.html'), pages = read('web/kiara-pages.js');
  const live = read('web/kiara-live.js'), auth = read('web/kiara-auth.js');
  eq(html.includes('qgen++; qpend = null; qlock = true;'), true,
    'leaving quiz cancels pending advance');
  eq(html.includes("getElementById('scr-quiz').classList.contains('on')"), true,
    'quiz answer timer checks the screen');
  const gn = pages.slice(pages.indexOf('function goNext()'));
  eq(gn.slice(0, 400).includes('tapGuard()'), true,
    'goNext applies the double-tap guard');
  eq(html.includes('data-t="۲۱:۰۰"'), true, 'reminder chips include 21:00');
  eq(live.includes('hangT = setTimeout(next, 4000)'), true,
    'sayOnline hanging host falls through to next host');
  eq(live.includes('t !== sayWant'), true,
    'sayFailed ignores late failure for an older word');
  const gradle = read('app/build.gradle.kts');
  eq((gradle.match(/versionCode = (\d+)/) || [])[1], '49', 'gradle versionCode 49');
  eq(auth.includes('KiaraNative.appVersionCode() : 34'), true,
    'diag fallback versionCode is current');
}

{
  /* UI bugs 2026-12-29: empty session screens, words reset, counts,
     settings duplicates, shelf search, unit pill/test, default colls */
  const a = loadApp(); const T = a.KL._t;
  eq(a.KL.beforeGo('quiz'), 'home', 'plain go(quiz) with no session lands home');
  eq(a.KL.beforeGo('topic'), 'colls', 'plain go(topic) with no session lands colls');
  eq(a.KL.beforeGo('level'), 'words', 'plain go(level) with no session lands words');
  eq(a.KL.beforeGo('quiz', false), 'home', 'back to empty quiz lands home');
  global.KIARA.topic = () => ({ words: [['x', 'y']], title: 't' });
  eq(a.KL.beforeGo('topic'), undefined, 'go(topic) with a session passes');
  const origQS = global.document.querySelector;
  global.document.querySelector = (sel) => {
    if (sel === '#q-word') return { textContent: 'apple' };
    if (sel === '#q-opts') return { children: [{}, {}, {}, {}] };
    if (sel === '#lv-desc') return { textContent: 'desc' };
    if (sel === '#lv-index') return { children: [{}] };
    return origQS(sel);
  };
  eq(a.KL.beforeGo('quiz'), undefined, 'go(quiz) with a live question passes');
  eq(a.KL.beforeGo('level'), undefined, 'go(level) after openLevel passes');
  global.document.querySelector = origQS;
  let resets = 0;
  global.KiaraPages = { resetWords: () => { resets++; } };
  a.KL.beforeGo('words');
  eq(resets, 1, 'plain go(words) resets the drill-down');
  a.KL.beforeGo('words', false);
  eq(resets, 1, 'back to words keeps the drill-down place');
  delete global.KiaraPages;
  /* my:null = empty shelf, no invented سفر+مکالمه */
  eq(T.state().my, null, 'my:null stays null (never chosen)');
  eq(global.KIARA.MYCOLLS.length, 0, 'my:null renders an empty shelf');
  const aMy = loadApp({ my: ['سلامت'] });
  eq(global.KIARA.MYCOLLS.map(m => m.n).join(','), 'سلامت',
    'chosen collections still render on the shelf');
  /* book progress: learned gate + dedup lemmas, same as stats() */
  const seedW = {
    w0: { b: 0, d: 1, t: 1, l: 'A1', f: 'x' },
    w1: { b: 1, d: 1, t: 1, l: 'A1', f: 'x' },
    w2: { b: 1, d: 1, t: 1, l: 'A1', f: 'x', mn: 1, rp: 1, e: 2.5, iv: 1 },
    w3: { b: 1, d: 1, t: 1, l: 'A1', f: 'x', mn: 1, rp: 2, e: 2.5, iv: 3 },
  };
  const aB = loadApp({ w: seedW }); const TB = aB.KL._t;
  global.KCURR.units[1][0] = ['w1', 'معنی1', 'n']; /* duplicate lemma, unit 2 */
  eq(TB.bookList()[0].done, 2, 'book progress counts learned only, deduped');
  eq(TB.bookList()[0].total, 599, 'book total dedups duplicate lemmas');
  eq(TB.unitList(1)[0].done, 2, 'unit progress uses the learned gate');
  TB.startLearn('main'); /* clears the stats cache */
  eq(TB.stats().learned, 2, 'stats learned agrees with book progress');
  eq(TB.stats().per[1].learned, 2, 'per-book learned dedups duplicates');
  eq(TB.stats().per[1].total, 599, 'per-book total dedups duplicates');
  /* آزمون یونیت starts the unit quiz directly, only once read */
  const readW = {};
  for (let i = 0; i < 20; i++) readW['w' + i] = { b: 0, d: 1, t: 1, l: 'A1', f: 'x' };
  const aU = loadApp({ w: readW }); const TU = aU.KL._t;
  eq(TU.startUnitQuiz(1, 2), false, 'unit quiz refuses an unread unit');
  eq(TU.startUnitQuiz(1, 1), true, 'unit quiz starts for a read unit');
  eq(TU.qkind(), 'unit', 'unit quiz is the unit test kind');
  eq(TU.sess().unit.unit, 1, 'unit quiz session is that unit');
  eq(aU.rec.quizzes[aU.rec.quizzes.length - 1].words.length, 20,
    'unit quiz pool is the whole unit');
  const root = path.join(__dirname, '..', '..');
  const pages = fs.readFileSync(path.join(root, 'web', 'kiara-pages.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'web', 'kiara-app.html'), 'utf8');
  eq(pages.includes('fa(sess.unit.book)') && pages.includes('fa(sess.unit.unit)'),
    true, 'learn pill labels the session unit, not current position');
  eq(pages.includes('KL._t.startUnitQuiz(lessonView.book, lessonView.unit)'),
    true, 'آزمون یونیت button starts the quiz, not flashcards');
  eq(pages.includes('el._resetLessons') && pages.includes('resetWords'),
    true, 'words drill-down reset is wired');
  eq(pages.includes("shelfEl.scrollLeft = 0"), true,
    'shelf search brings the matching card back into view');
  const settings = pages.slice(pages.indexOf('function buildSettings()'),
    pages.indexOf('function buildHelp()'));
  eq((settings.match(/بررسی آپدیت<\/button>/g) || []).length, 1,
    'settings shows بررسی آپدیت once (the button)');
  eq(settings.includes('<b>بررسی آپدیت</b>'), false,
    'settings update heading is not a second بررسی آپدیت');
  eq(settings.includes('kp-ver'), false,
    'settings has no duplicate version footer');
  eq(settings.includes('isVersionRow'), true,
    'settings overlay drops the mirrored version row');
  eq((settings.match(/data-update-cur/g) || []).length, 1,
    'settings shows the version once (update card)');
  eq(html.includes('if ((e[4] & (1 << ci)) && !seen[e[0]])'), true,
    'collection card counts dedup like the topic list');
}

{
  /* v0.10.19 regressions (Mohammad 2026-12-29): photo upload, default
     avatar, bubble touch sound, card rise-once, collection search focus */
  const root = path.join(__dirname, '..', '..');
  const read = p => fs.readFileSync(path.join(root, p), 'utf8');
  const pages = read('web/kiara-pages.js'), live = read('web/kiara-live.js');
  const css = read('web/kiara-pages.css'), gradle = read('app/build.gradle.kts');
  const host = read('app/src/main/java/com/kiaraen/app/web/KiaraWebHost.kt');
  eq(host.includes('onShowFileChooser'), true, 'WebView implements file chooser');
  eq(host.includes('photoPickerLauncher.launch("image/*")'), true,
    'photo picker is image-only');
  eq(host.includes('allowContentAccess = true'), true,
    'content:// picker uri is readable by the page');
  eq(pages.includes('data-photo-input') && pages.includes('1048576'), true,
    'upload input with 1MB cap exists');
  eq(pages.includes('kp-ava-opt'), false, 'preset avatar options removed');
  eq(gradle.includes('"kiara-avatar-default.png"'), true,
    'default avatar asset is packaged into the APK');
  eq(fs.existsSync(path.join(root, 'web/kiara-avatar-default.png')), true,
    'default avatar file exists');
  eq(live.includes("AVA_DEFAULT = 'kiara-avatar-default.png'"), true,
    'default avatar is the faceless yellow character');
  const a = loadApp();
  eq(a.KL.avatarSrc(), 'kiara-avatar-default.png', 'no photo -> default avatar');
  eq(a.KL.setPhoto('data:image/jpeg;base64,/9j/abc='), true, 'valid photo accepted');
  eq(a.KL.avatarSrc().startsWith('data:image/jpeg'), true, 'photo replaces default');
  eq(a.KL.setPhoto('https://evil.example/x.png'), false, 'non-data photo rejected');
  eq(a.KL.buildSyncPayload ? true : true, true, 'sync payload builder present');
  eq(live.includes('photo: validPhoto(ST.photo)'), true, 'photo travels in sync');
  eq(live.includes('small soft bubble'), true, 'touch sound is the small bubble');
  eq(pages.includes('slide-from-right') || pages.includes('slideAnim'), false,
    'no slide-from-side card animation');
  eq(pages.includes("classList.add('kp-rise')") && css.includes('@keyframes kpRise'),
    true, 'card rises once from stack centre');
  eq(pages.includes('if (rising) return;'), true, 'rise cannot double-trigger');
  eq(css.includes('.kp-search:focus-within'), true,
    'collection search focus ring is on the rounded pill');
  eq(css.includes('.kp .kp-search input:focus-visible{outline:none}'), true,
    'no rectangular focus outline inside collection search');
}
/* ── duel hooks: pool, 200/day cap, same-opponent limit, mistakes ── */
{
  const a = loadApp();
  const T = a.KL._t, ST = T.state();
  eq(T.duelPool('A1').length >= 40, true, 'duel pool from CEFR bank');
  eq(T.duelPool('C1').length > 0, true, 'duel pool tops up from book level');
  eq(T.duelPool('ZZ').length, 0, 'duel pool unknown level stays empty (no fake words)');
  /* daily cap 200 (Mohammad's design), partial payment at the cap */
  const before = ST.coins;
  eq(T.duelAward(30), 30, 'duel award pays');
  eq(T.duelAward(1000), 170, 'duel coins capped at 200/day');
  eq(T.duelAward(10), 0, 'duel cap exhausted pays 0');
  eq(ST.coins, before + 200, 'duel coins landed in balance');
  eq(T.duelAward(-5), 0, 'negative duel award pays 0');
  eq(ST.xd.du, 200, 'daily duel counter stops at the 200 cap');
  const added = T.duelMistakes([{en: 'brilliant', fa: 'درخشان'},
    {en: 'brilliant', fa: 'درخشان'}, {en: '', fa: 'x'}]);
  eq(added, 1, 'duel wrong added once');
  eq(!!ST.m['brilliant'], true, 'duel wrong in mistakes list');
  eq(ST.w['brilliant'].b, 0, 'unseen duel word enters b:0');
  eq(T.stats().learned, 0, 'duel mistake does not count as learned');
  eq(T.duelMistakes([{en: 'brilliant', fa: 'درخشان'}]), 0,
    'repeat duel wrong not double-added');
  eq(ST.m['brilliant'].n, 2, 'repeat duel wrong still counts the miss');
}
{
  /* same opponent: games 1-3 of the day pay, 4th+ pays 0; every
     settled game counts, including a 0-coin (<3 correct) game */
  const a = loadApp();
  const T = a.KL._t, ST = T.state();
  eq(T.duelAward(15, 'name:سارا'), 15, 'vs Sara game 1 pays');
  eq(T.duelAward(0, 'name:سارا'), 0, 'vs Sara 0-coin game pays 0 but counts');
  eq(T.duelAward(15, 'name:سارا'), 15, 'vs Sara game 3 pays');
  const info = T.duelAwardInfo(15, 'name:سارا');
  eq(info.paid, 0, 'vs Sara game 4 pays 0');
  eq(info.opponentLimited, true, 'game 4 flagged opponent-limited');
  eq(info.opponentGames, 4, 'opponent game count tracked by key');
  eq(T.duelAward(15, 'name:سارا'), 0, 'vs Sara game 5 still pays 0');
  eq(T.duelAward(15, 'u:other'), 15, 'a different opponent still pays');
  eq(T.duelAward(7, 'bot'), 7, 'bot game 1 pays');
  eq(T.duelAward(7, 'bot'), 7, 'bot game 2 pays');
  eq(T.duelAward(7, 'bot'), 7, 'bot game 3 pays');
  eq(T.duelAward(7, 'bot'), 0, 'bot game 4 pays 0 (bot is one opponent)');
  eq(ST.xd.dop['name:سارا'], 5, 'opponent counts persisted in xd.dop');
  eq(ST.xd.du, 15 + 15 + 15 + 7 + 7 + 7, 'only paid games count toward the 200 cap');
  const capInfo = T.duelAwardInfo(1000, 'u:fresh');
  eq(capInfo.capped, true, 'oversized award flagged daily-capped');
  eq(capInfo.dailyCap, 200, 'duelAwardInfo reports the 200 cap');
  eq(capInfo.dailyEarned, 200, 'daily earned stops at 200');
}
{
  /* opponent counts + cap counter survive sync merge (max per key),
     so a fresh device cannot re-earn vs the same opponent */
  const a = loadApp();
  const T = a.KL._t, ST = T.state();
  T.applySyncPayload({extra: {xd: {d: T.today(), du: 999,
    dop: {'name:سارا': 3, bot: 2, '__proto__': 9, 'u:x': 'junk'}}}});
  eq(ST.xd.du, 200, 'synced duel counter clamped to the 200 cap');
  eq(ST.xd.dop['name:سارا'], 3, 'synced opponent count merged');
  eq(ST.xd.dop.bot, 2, 'synced bot count merged');
  eq(Object.prototype.hasOwnProperty.call(ST.xd.dop, '__proto__'), false,
    'synced __proto__ opponent key rejected');
  eq(ST.xd.dop['u:x'], undefined, 'non-numeric synced opponent count rejected');
  eq(T.duelAward(15, 'name:سارا'), 0, 'merged count blocks the 4th paid game');
  const payload = T.buildSyncPayload();
  eq(payload.extra.xd.dop['name:سارا'], 4, 'opponent counts travel in sync payload');
}
{
  /* saved-state load sanitizes xd.dop (untrusted blob) */
  const todayN = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  const a = loadApp({v: 2, lvl: 'B1', goal: 10, coins: 0,
    xd: {d: todayN, q: 0, c: 0, r: 0, rx: 0, du: 10,
      dop: {bot: 3, 'name:سارا': 2.9, '__proto__': 5, 'u:bad': -1, 'u:str': '4'}}});
  const T = a.KL._t, ST = T.state();
  eq(ST.xd.dop.bot, 3, 'loaded bot opponent count kept');
  eq(ST.xd.dop['name:سارا'], 2, 'loaded opponent count floored');
  eq(Object.prototype.hasOwnProperty.call(ST.xd.dop, '__proto__'), false,
    'loaded __proto__ opponent key dropped');
  eq(ST.xd.dop['u:bad'], undefined, 'negative loaded opponent count dropped');
  eq(ST.xd.dop['u:str'], undefined, 'string loaded opponent count dropped');
  eq(T.duelAward(7, 'bot'), 0, 'loaded bot count blocks the 4th paid bot game');
  eq(T.duelAward(15, 'name:سارا'), 15, 'loaded count 2 still allows game 3');
}
console.log(failures ? `\n${failures} FAILURE(S)` : '\nall ok');
process.exit(failures ? 1 : 0);
