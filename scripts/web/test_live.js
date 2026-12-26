#!/usr/bin/env node
/* Model tests for web/kiara-live.js (bot-aligned learning model, v0.9.0).
 * Stubs the DOM/prototype just enough to drive KL callbacks directly.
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
eq(T.unitMark('A1', 0), '📝', 'read-only unit is 📝');
eq(ST.xp, 200, 'learn XP +10/word');
eq(T.streak(), 1, 'streak counts today');
KL._t.startLessonQuiz();
eq(T.qkind(), 'unit', 'lesson quiz is the unit test');
eq(rec.quizzes[rec.quizzes.length - 1].words.length, 20, 'unit test pool is the whole unit');
answer(KL, arr.slice(0, 10), 7);
KL.onQuizDone(7, 10, 0);
eq(T.unitMark('A1', 0), '✅⭐', 'pass >=7 earns ✅⭐');
eq(Object.keys(ST.m).length, 0, 'unit pass forgives unit mistakes');
eq(arr.every(w => ST.w[w[0]].b >= 1), true, 'passed unit words are learned');
eq(ST.xp, 235, 'quiz XP = score*5');

/* ── later mistake flips ❌; ordinary quiz cannot forgive it ── */
KL.onAnswer({ w: 'w0' }, false);
eq(T.unitMark('A1', 0), '❌', 'later mistake flips passed unit to ❌');
eq(T.isTickBlocker('w0'), true, 'w0 is a tick blocker');
KL.onAnswer({ w: 'w0' }, true);
KL.onQuizDone(1, 1, 0);
eq(!!ST.m['w0'], true, 'ordinary quiz does not forgive tick blocker');
eq(T.unitMark('A1', 0), '❌', 'tick stays ❌ after ordinary quiz');

/* ── mistakes test: fail keeps ❌, pass restores ✅⭐ ── */
KL._t.startMistakesQuiz();
eq(T.qkind(), 'mistakes', 'mistakes quiz is the mistakes test');
let qs = KL.quizOverride();
eq(qs.length, 1, 'mistakes test targets the mistake');
KL.onAnswer({ w: 'w0' }, false);
KL.onQuizDone(0, 1, 0);
eq(T.unitMark('A1', 0), '❌', 'failed mistakes test keeps ❌');
KL._t.startMistakesQuiz();
KL.quizOverride();
KL.onAnswer({ w: 'w0' }, true);
KL.onQuizDone(1, 1, 0);
eq(T.unitMark('A1', 0), '✅⭐', 'passed mistakes test restores ✅⭐');

/* ── unit 2: failed test (6/10) is ❌ ── */
arr = readLesson(KL, rec);
eq(T.sess().unit.ui, 1, 'next lesson is unit 2');
eq(T.unitMark('A1', 1), '📝', 'unit 2 read-only 📝');
KL._t.startLessonQuiz();
answer(KL, arr.slice(0, 10), 6);
KL.onQuizDone(6, 10, 0);
eq(T.unitMark('A1', 1), '❌', 'failed unit test (6/10) is ❌');
eq(ST.u['A1:1'].p, 0, 'failed test recorded');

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

console.log(failures ? `\n${failures} FAILURE(S)` : '\nall ok');
process.exit(failures ? 1 : 0);
