#!/usr/bin/env node
/* Model tests for web/kiara-live.js (unified bot-book curriculum, v0.10.0).
 * Stubs the DOM/prototype + a miniature KCURR (book 1 units 1-2 are the
 * w0..w39 words under test, the rest is filler) and drives KL directly.
 * Run: node scripts/web/test_live.js */
'use strict';
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'kiara-live.js'), 'utf8');

let failures = 0;
function eq(actual, expected, label) {
  const ok = actual === expected;
  console.log((ok ? 'ok   ' : 'FAIL ') + label + (ok ? '' : ` — got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`));
  if (!ok) failures++;
}

function dummyEl() {
  const el = {
    textContent: '', innerHTML: '', src: '', value: '', style: {}, className: '',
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
  const rec = { toasts: [], quizzes: [], learn: null };
  const hearts = [0, 1, 2].map(() => ({ dim: false }));
  global.window = global;
  global.localStorage = { _d: seed ? { 'kiara.v1': JSON.stringify(seed) } : {},
    getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; } };
  global.document = {
    querySelector: () => dummyEl(),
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
    units, selected: [['selonly', 'منتخب', 'A1']]};
  global.KIARA = {
    fa: (s) => String(s),
    KBW: { A1: bank, A2: [], B1: [], B2: [], C1: [], C2: [] },
    KBC: { A1: [['c', 'دسته']] }, KBCOLLS: [], DISCOVER: [], MYCOLLS: [],
    toast: (m) => rec.toasts.push(m),
    go: () => {}, openTopic: () => {}, renderMy: () => {}, renderColls: () => {},
    topic: () => ({ words: [], title: '' }), level: () => null, learnWord: () => null,
    setLearn: (arr) => { rec.learn = arr; }, setReview: () => {},
    startQuiz: (words, title) => rec.quizzes.push({ words, title }),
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

console.log(failures ? `\n${failures} FAILURE(S)` : '\nall ok');
process.exit(failures ? 1 : 0);
