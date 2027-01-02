/*
 * kiara live layer
 * Turns the approved prototype (kiara-app.html) into the real app without
 * changing how it looks: real lessons from the bot book + CEFR bank, spaced review,
 * quiz results, streak, daily goal, coins, badges, bookmarks, search,
 * reminders, settings and profile, all saved on the phone.
 * Unified curriculum with @kiaraENbot (v0.10.0, docs/11): lessons ARE the
 * bot's book — 6 books x 30 units x 20 words from window.KCURR
 * (web/kiara-curriculum.js, generated from the bot source), same word ids
 * (the lemma) and lesson ids (b<book>u<unit>) as the bot, so progress sync
 * maps 1:1. The CEFR bank (K.KBW) is supplementary only: collections,
 * topics, search and level browsing — never lessons, never lesson ticks.
 * Rules (v0.9.0): reading a unit then an immediate 10-question test
 * (pass >= 7) earns ✅⭐, read-only is 📝, a failed test or a later mistake
 * on a passed unit is ❌ and the tick returns only by passing the mistakes
 * test; SM-2 scheduling (ease 2.5, again/hard/good/easy), XP (quiz XP
 * capped at 50/day), lookup + add-your-own-word, streak. The Android shell
 * (window.KiaraNative) adds speech, notifications, share, haptics and a backup
 * of the saved state. Hooks: window.KIARA (exported by the prototype) and the
 * KL.* callbacks the build patches into it (web/patches.json).
 */
(function () {
  'use strict';
  var K = window.KIARA;
  if (!K) return;
  var N = window.KiaraNative || null;
  var KL = window.KL = {};

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function txt(el, v) { if (el) el.textContent = v; }
  function safe(fn) { try { fn(); } catch (e) { if (window.console) console.warn('kiara-live', e); } }
  var fa = K.fa;
  function faN(n) { return fa(String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬')); }
  function lat(s) { return String(s || '').replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); }); }

  var LV = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  var IV = [1, 1, 2, 4, 7, 15, 30, 60];          // legacy Leitner boxes (migration only)
  var LESSON = 20;                                // words per lesson/unit (bot model)
  var TEST_Q = 10;                                // unit/mistakes test questions
  var QUIZ_XP_CAP = 50;                           // quiz XP per day (bot anti-farm cap)
  var KEY = 'kiara.v1';
  var DAYS_EN = ['SATURDAY', 'SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
  var WEEK_FA = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
  var RATES = [0.65, 0.95, 1.35];
  var POS = {n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', expr: 'expression', num: 'number',
    pron: 'pronoun', int: 'interjection', prep: 'preposition', det: 'determiner', conj: 'conjunction'};

  /* ── days (local calendar, Saturday-first week) ── */
  function today() { var n = new Date(); return Math.floor((n.getTime() - n.getTimezoneOffset() * 60000) / 86400000); }
  function pIdx(d) { return ((d + 4) % 7 + 1) % 7; }

  /* ── saved state ── */
  function defaults() {
    return {v: 2, cur: 1, lvl: 'A1', book: 1, goal: 10, coins: 0, xp: 0, xd: null, quizzes: 0, perfect: 0, night: 0, best: 0,
      name: '', phone: '', av: 0, photo: '',
      rem: {on: false, t: '20:00', days: [1, 1, 1, 1, 1, 1, 0], smart: false},
      set: {sound: true, rate: 1, auto: true},
      pts: {profile: 0, set: 0, rem: 0, photo: 0, phone: 0, lvl: 0},
      sv: 0, /* wall-clock stamp of the last content change (see load) */
      my: null, bm: {}, bmt: {}, myt: {}, awt: {}, del: {bm: {}, my: {}, aw: {}, m: {}}, w: {}, d: {}, m: {}, u: {}, ulegacy: {}, aw: {}, awp: {}, h: {}, badges: {},
      actH: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]};
  }
  function load() {
    var raw = null, s = null;
    function parse(r) {
      try {
        var o = r ? JSON.parse(r) : null;
        return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
      } catch (e) { return null; }
    }
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    s = parse(raw);
    /* the native mirror is written synchronously, while WebView commits
       localStorage lazily: after a process kill (or a full quota) the
       mirror can be newer. The newer stamp wins, and a missing or
       corrupt/truncated localStorage must not shadow a valid native
       backup. */
    if (N && N.loadBackup) {
      var b = null;
      try { b = parse(N.loadBackup()); } catch (e) {}
      if (b && (!s || (+b.sv || 0) > (+s.sv || 0))) s = b;
    }
    var d = defaults();
    /* an array-shaped blob is not state: named properties assigned onto
       an array are dropped by JSON.stringify, so every save would lose
       the whole progress (and rem/set below have the same trap) */
    if (!s || typeof s !== 'object' || Array.isArray(s)) return d;
    Object.keys(d).forEach(function (k) { if (!(k in s) || s[k] === undefined) s[k] = d[k]; });
    ['rem', 'set'].forEach(function (k) {
      if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = d[k];
      Object.keys(d[k]).forEach(function (j) { if (!(j in s[k])) s[k][j] = d[k][j]; });
    });
    if (LV.indexOf(s.lvl) < 0) s.lvl = 'A1';
    ['bm', 'bmt', 'myt', 'awt', 'w', 'd', 'm', 'u', 'ulegacy', 'aw', 'awp', 'h', 'badges'].forEach(function (k) {
      if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = {};
      /* persisted __proto__/constructor/prototype keys must never reach
         the merge/lookup code, where ST.w['__proto__'] is Object.prototype */
      ['__proto__', 'constructor', 'prototype'].forEach(function (bad) { delete s[k][bad]; });
    });
    if (!s.del || typeof s.del !== 'object' || Array.isArray(s.del)) s.del = {bm: {}, my: {}, aw: {}, m: {}};
    ['bm', 'my', 'aw', 'm'].forEach(function (k) {
      if (!s.del[k] || typeof s.del[k] !== 'object' || Array.isArray(s.del[k])) s.del[k] = {};
      ['__proto__', 'constructor', 'prototype'].forEach(function (bad) { delete s.del[k][bad]; });
    });
    if (!Array.isArray(s.my)) s.my = null;
    else { /* non-string/duplicate collection names rendered as fake cards */
      var seenMy = {};
      s.my = s.my.filter(function (n) {
        if (typeof n !== 'string' || !n || seenMy[n]) return false;
        seenMy[n] = 1; return true;
      });
    }
    ['coins', 'xp', 'quizzes', 'perfect', 'night', 'best', 'goal', 'av', 'sv'].forEach(function (k) {
      if (typeof s[k] !== 'number' || !isFinite(s[k]) || s[k] < 0) s[k] = d[k];
      else s[k] = Math.floor(s[k]);
    });
    if (!Array.isArray(s.rem.days) || s.rem.days.length !== 7) s.rem.days = d.rem.days;
    else s.rem.days = s.rem.days.map(function (x) { return x ? 1 : 0; });
    s.rem.on = !!s.rem.on; s.rem.smart = !!s.rem.smart;
    /* a synced/corrupt «99:99» reached the native reminder bridge */
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(s.rem.t))) s.rem.t = d.rem.t;
    s.set.sound = !!s.set.sound; s.set.auto = !!s.set.auto;
    if ([0, 1, 2].indexOf(s.set.rate) < 0) s.set.rate = 1;
    if (!s.pts || typeof s.pts !== 'object' || Array.isArray(s.pts)) s.pts = d.pts;
    ['profile', 'set', 'rem', 'photo', 'phone', 'lvl'].forEach(function (k) {
      if (typeof s.pts[k] !== 'number' || !isFinite(s.pts[k]) || s.pts[k] < 0) s.pts[k] = 0;
    });
    if (typeof s.name !== 'string') s.name = ''; else s.name = s.name.slice(0, 60);
    if (typeof s.phone !== 'string') s.phone = ''; else s.phone = s.phone.slice(0, 32);
    if (!Array.isArray(s.actH) || s.actH.length !== 24) s.actH = d.actH;
    s.actH = s.actH.map(function (n) {
      return (typeof n === 'number' && isFinite(n) && n > 0) ? Math.min(100000, Math.floor(n)) : 0;
    });
    /* nested entries from cloud/bot blobs are untrusted: a primitive word
       entry crashed onAnswer, a partial day NaN-poisoned streak/goal, and
       xd without q NaN-poisoned quiz XP for the whole session */
    ['w', 'm', 'u'].forEach(function (k) {
      Object.keys(s[k]).forEach(function (key) {
        if (!s[k][key] || typeof s[k][key] !== 'object' || Array.isArray(s[k][key])) delete s[k][key];
      });
    });
    /* field-level: a string/negative SM-2 field NaN-poisoned scheduling
       and stats for the whole session (bot blob replaces state wholesale) */
    function num0(v, max) {
      return (typeof v === 'number' && isFinite(v) && v > 0)
        ? Math.min(max, Math.floor(v)) : 0;
    }
    Object.keys(s.w).forEach(function (key) {
      var w = s.w[key];
      w.b = num0(w.b, 4); w.d = num0(w.d, 999999); w.t = num0(w.t, 999999);
      w.lr = num0(w.lr, 999999); w.lp = num0(w.lp, 100000);
      if (typeof w.e === 'number' && isFinite(w.e) && w.e >= 1.3 && w.e <= 2.8) {
        w.iv = num0(w.iv, 365); w.rp = num0(w.rp, 100000);
      } else { delete w.e; delete w.iv; delete w.rp; } /* sm2Init rebuilds */
      w.mn = w.mn ? 1 : 0;
      w.f = typeof w.f === 'string' ? w.f.slice(0, 200) : '';
      if (LV.indexOf(w.l) < 0) delete w.l;
    });
    Object.keys(s.m).forEach(function (key) {
      var m = s.m[key];
      m.n = num0(m.n, 100000); m.t = num0(m.t, 999999);
      if (!m.n) delete s.m[key];
    });
    Object.keys(s.u).forEach(function (key) {
      var u = s.u[key];
      u.p = u.p ? 1 : 0; u.s = num0(u.s, 10); u.t = num0(u.t, 999999);
    });
    Object.keys(s.h).forEach(function (key) {
      s.h[key] = num0(s.h[key], 100000);
      if (!s.h[key]) delete s.h[key];
    });
    ['bm', 'aw'].forEach(function (k) {
      Object.keys(s[k]).forEach(function (key) {
        s[k][key] = typeof s[k][key] === 'string' ? s[k][key].slice(0, 200) : '';
      });
    });
    if (!s.awp || typeof s.awp !== 'object' || Array.isArray(s.awp)) s.awp = {};
    Object.keys(s.awp).forEach(function (key) {
      if (typeof s.awp[key] !== 'string') delete s.awp[key];
      else s.awp[key] = s.awp[key].slice(0, 20);
    });
    Object.keys(s.d).forEach(function (key) {
      var x = s.d[key];
      if (!/^-?\d+$/.test(key) || !x || typeof x !== 'object' || Array.isArray(x)) {
        delete s.d[key]; return;
      }
      ['l', 'r', 'q', 's', 'ml', 'lc', 'a'].forEach(function (j) { x[j] = num0(x[j], 100000); });
      x.g = x.g ? 1 : 0;
    });
    if (!s.xd || typeof s.xd !== 'object' || Array.isArray(s.xd)) s.xd = null;
    else {
      s.xd.d = num0(s.xd.d, 999999);
      ['q', 'c', 'r', 'rx', 'aw', 'du'].forEach(function (j) { s.xd[j] = num0(s.xd[j], 100000); });
      /* duel same-opponent counts: untrusted keys/counts, bounded */
      var dopIn = (s.xd.dop && typeof s.xd.dop === 'object' && !Array.isArray(s.xd.dop))
        ? s.xd.dop : {};
      s.xd.dop = {};
      Object.keys(dopIn).slice(0, 200).forEach(function (k) {
        if (badKey(k) || k.length > 80) return;
        var n = num0(dopIn[k], 1000);
        if (n) s.xd.dop[k] = n;
      });
    }
    s.goal = Math.max(1, Math.min(200, Math.floor(s.goal) || 10));
    migrateState(s);
    return s;
  }
  /* ── unified-curriculum migration (v1 CEFR lessons -> v2 bot book) ──
     Word progress was already keyed by lemma on both sides, so learned
     words, mistakes, marks and manual words carry over untouched (a word
     learned from the CEFR bank that is also in the book now counts toward
     its book unit; one that is not stays learned as a supplementary word
     and still syncs by lemma). Only the old CEFR unit ticks cannot map —
     they were tests over different word sets — so they are archived in
     ulegacy, never deleted and never converted into book ticks (no ✅⭐ is
     fabricated: a fully-read book unit shows 📝 until its test is passed). */
  /* profile/settings/reminder LWW stamps: union merge has no notion of
     «newer» for scalar prefs, so a stale device reverted the other
     device's name/goal/toggles. Every local edit stamps its group. */
  function stampPts(k) { if (ST && ST.pts) ST.pts[k] = Date.now(); }
  function normWord(w) { return String(w || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  /* sync keys are untrusted (cloud/bot blob): assigning or mutating
     through __proto__/constructor/prototype would pollute
     Object.prototype for the whole page, so those keys never merge */
  function badKey(k) { return k === '__proto__' || k === 'constructor' || k === 'prototype'; }
  function plainObj(x) { return (x && typeof x === 'object' && !Array.isArray(x)) ? x : {}; }
  /* Persian search normalisation: the dataset is all Persian ی/ک with ZWNJ,
     but keyboards may send Arabic ي/ك, a plain space instead of ZWNJ (or
     no separator at all: «آب و هوا» / «آبوهوا» for «آب‌وهوا»), or
     diacritics/tatweel — all must match the same meaning, so separators
     are dropped entirely. Display text is never rewritten. */
  function normFa(s) {
    return String(s || '')
      .replace(/[\u064A\u0649]/g, '\u06CC').replace(/\u0643/g, '\u06A9').replace(/\u0629/g, '\u0647')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[\s\u200C]+/g, '');
  }
  function migrateState(s) {
    ['w', 'm', 'bm', 'aw', 'h'].forEach(function (k) {
      var out = {};
      Object.keys(s[k]).forEach(function (key) {
        var nk = normWord(key), cur = out[nk], val = s[k][key];
        if (!nk || badKey(nk) || val == null) return;
        if (!cur) { out[nk] = val; return; }
        if (k === 'w') {           // collision after normalising: keep the best
          cur.b = Math.max(cur.b || 0, val.b || 0);
          cur.d = Math.min(cur.d || 0, val.d || 0) || cur.d || val.d;
          cur.t = Math.min(cur.t || val.t || 0, val.t || cur.t || 0);
          if (!cur.f) cur.f = val.f;
        } else if (k === 'm') { cur.n = Math.max(cur.n || 0, val.n || 0); cur.t = Math.max(cur.t || 0, val.t || 0); }
        else if (k === 'h') { out[nk] = Math.max(cur || 0, val || 0); }
      });
      s[k] = out;
    });
    ['bmt', 'myt', 'awt'].forEach(function (k) {
      Object.keys(s[k]).forEach(function (key) {
        var nk = k === 'myt' ? key : normWord(key), v = +s[k][key];
        if (nk !== key) delete s[k][key];
        if (nk && isFinite(v) && v > 0) s[k][nk] = Math.max(s[k][nk] || 0, v);
        else if (nk) delete s[k][nk];
      });
    });
    ['bm', 'my', 'aw'].forEach(function (kind) {
      Object.keys(s.del[kind]).forEach(function (key) {
        var nk = kind === 'my' ? key : normWord(key), v = +s.del[kind][key];
        if (nk !== key) delete s.del[kind][key];
        if (nk && isFinite(v) && v > 0) s.del[kind][nk] = Math.max(s.del[kind][nk] || 0, v);
        else if (nk) delete s.del[kind][nk];
      });
    });
    Object.keys(s.del.m).forEach(function (key) {
      var nk = normWord(key), v = s.del.m[key];
      if (nk !== key) delete s.del.m[key];
      var t = v && typeof v === 'object' ? Math.floor(+v.t) : 0;
      var n = v && typeof v === 'object' ? Math.floor(+v.n) : -1;
      if (!nk || !isFinite(t) || t <= 0 || !isFinite(n) || n < 0) {
        if (nk) delete s.del.m[nk];
        return;
      }
      var cur = s.del.m[nk];
      if (!cur || t > cur.t || (t === cur.t && n > cur.n)) s.del.m[nk] = {t: t, n: n};
    });
    Object.keys(s.u).forEach(function (key) {
      if (!/^b[1-6]u(0[1-9]|[12]\d|30)$/.test(key)) {
        if (!badKey(key)) s.ulegacy[key] = s.u[key];
        delete s.u[key];
      }
    });
    s.v = 2; s.cur = 1;
    if (!(s.book >= 1 && s.book <= 6)) s.book = 1;
  }
  var ST = load();
  var saveT = 0;
  try { sessionStorage.removeItem('kiara.tombstone'); } catch (e) {}
  function flushSave() {
    clearTimeout(saveT);
    /* delete/account-switch tombstone: in-memory ST must never resurrect
       wiped progress before the reload (cleared above on fresh init) */
    try { if (sessionStorage.getItem('kiara.tombstone')) return; } catch (e) {}
    var j = JSON.stringify(ST);
    var prev = null;
    try { prev = localStorage.getItem(KEY); } catch (e) {}
    if (prev === j) return; /* no change: never bump sync ts / push stale */
    ST.sv = Math.max(Date.now(), (ST.sv || 0) + 1);
    j = JSON.stringify(ST);
    try { localStorage.setItem(KEY, j); } catch (e) {
      /* full quota: drop the old copy and retry, so a stale value is
         never left behind to be read back */
      try { localStorage.removeItem(KEY); localStorage.setItem(KEY, j); } catch (e2) {}
    }
    if (N && N.saveBackup) { try { N.saveBackup(j); } catch (e) {} }
    if (window.KiaraSync) { try { window.KiaraSync.onStateSaved(j); } catch (e) {} }
  }
  function save() { clearTimeout(saveT); saveT = setTimeout(flushSave, 250); }
  var cache = null;
  function dirty() { cache = null; save(); }
  /* Sync deletions: union merge alone resurrects anything the user
     removed (bookmark / my-collection) from the other device or bot.
     Add/remove both carry ms timestamps; the newer action wins, so a
     deliberate re-add after a deletion survives, a stale copy does not. */
  /* Mistake-forgiveness tombstones (bot st.del.m): forgiving a mistake
     records {t: epochDay, n: forgivenCount} so the union sync cannot
     resurrect the forgiven copy from the bot/other device. A mistake is
     suppressed when it is older than the forgiveness, or same-day with
     a count at or below the forgiven count (the forgiven copy itself, or
     a stale lower-count copy of it); only a same-day count ABOVE the
     forgiven count was made after the forgiveness and survives. A fresh
     miss clears the tombstone (addMistake). */
  function delM() {
    if (!ST.del || typeof ST.del !== 'object') ST.del = {bm: {}, my: {}, aw: {}, m: {}};
    if (!ST.del.m || typeof ST.del.m !== 'object' || Array.isArray(ST.del.m)) ST.del.m = {};
    return ST.del.m;
  }
  function mistakeSuppressed(en, m) {
    var d = delM()[en];
    if (!d || !d.t || !m) return false;
    var mt = m.t || 0;
    return mt < d.t || (mt === d.t && (m.n || 0) <= d.n);
  }
  function forgiveMistake(en, day) {
    var m = ST.m[en];
    if (!m) return false;
    var t = day || today(), cur = delM()[en];
    if (!cur || t >= cur.t) delM()[en] = {t: t, n: Math.max(0, Math.floor(+m.n || 0))};
    delete ST.m[en];
    return true;
  }
  function reconcileDeletions() {
    Object.keys(ST.bm).forEach(function (en) {
      if ((ST.del.bm[en] || 0) >= (ST.bmt[en] || 0) && ST.del.bm[en]) delete ST.bm[en];
    });
    Object.keys(ST.aw).forEach(function (en) {
      if (ST.del.aw[en] && ST.del.aw[en] >= (ST.awt[en] || 0)) purgeManual(en);
    });
    if (Array.isArray(ST.my))
      ST.my = ST.my.filter(function (n) {
        return !(ST.del.my[n] && ST.del.my[n] >= (ST.myt[n] || 0));
      });
    Object.keys(ST.m).forEach(function (en) {
      var d = delM()[en];
      if (!d) return;
      /* a mistake from a later day than the forgiveness is a fresh miss
         (it cleared the tombstone on its own device): tombstone is spent */
      if ((ST.m[en].t || 0) > d.t) { delete delM()[en]; return; }
      /* plain delete, not forgiveMistake: the tombstone that suppresses
         it already carries the original day/count and must keep them */
      if (mistakeSuppressed(en, ST.m[en])) delete ST.m[en];
    });
  }
  /* Remove a manual word's own footprint. A curriculum word keeps its
     progress/bookmark/mistakes and gets its canonical meaning back; a
     purely manual word leaves learning, mistakes and saved entirely,
     or the union sync / review queue would resurrect it. */
  function purgeManual(en) {
    delete ST.aw[en]; delete ST.awp[en];
    var x = (typeof IX !== 'undefined' && IX) ? IX[en] : null;
    if (x) {
      /* a word of an already-passed unit keeps its entry even when the
         manual add came first (rp still 1): deleting the manual meaning
         used to erase the word and the unit's ✅⭐ with it */
      var inPassed = (x.lessons || (x.lesson ? [x.lesson] : [])).some(function (lesson) {
        return !!(ST.u[lesson] && ST.u[lesson].p === 1);
      });
      if (ST.w[en] && ST.w[en].mn && (ST.w[en].rp || 0) < 2 && !inPassed) delete ST.w[en];
      else if (ST.w[en]) ST.w[en].f = x.e[2];
      if (Object.prototype.hasOwnProperty.call(ST.bm, en)) ST.bm[en] = x.e[2]; /* saved list back to canonical */
    } else {
      delete ST.w[en]; forgiveMistake(en);
      if (Object.prototype.hasOwnProperty.call(ST.bm, en)) { delete ST.bm[en]; ST.del.bm[en] = Math.max(ST.del.bm[en] || 0, ST.del.aw[en] || Date.now()); }
    }
  }
  function manualDeleted(en) {
    return !!(ST.del.aw[en] && ST.del.aw[en] >= (ST.awt[en] || 0));
  }

  /* ── mistakes — every wrong answer lands here, one list (v0.8.0) ── */
  function addMistake(en) {
    if (!en) return;
    ST.h[en] = (ST.h[en] || 0) + 1;               // hard-word history, never cleared
    if (!ST.w[en]) return;                        // active mistake only for studied words
    delete delM()[en];                            // fresh miss clears the forgiveness tombstone
    var m = ST.m[en] || (ST.m[en] = {n: 0, t: 0});
    m.n++; m.t = today();
  }
  /* ── XP (bot: learn +10, review grade 2/5/10/12, quiz score*5 capped) ── */
  function addXp(n) { if (n > 0) ST.xp = (ST.xp || 0) + n; }
  var QUIZ_COIN_CAP = 120; /* one perfect 10Q quiz/day; repeats still teach */
  function quizCoinAward(coins) {
    var t = today();
    if (!ST.xd || ST.xd.d !== t) ST.xd = {d: t, q: 0, c: 0};
    var award = Math.max(0, Math.min(coins || 0, QUIZ_COIN_CAP - (ST.xd.c || 0)));
    ST.xd.c = (ST.xd.c || 0) + award; ST.coins += award;
    return award;
  }
  var REVIEW_COIN_CAP = 40, REVIEW_XP_CAP = 400; /* backlog day pays, farm does not */
  function reviewAward(coins, xp) {
    var t = today();
    if (!ST.xd || ST.xd.d !== t) ST.xd = {d: t, q: 0, c: 0, r: 0, rx: 0};
    var c = Math.max(0, Math.min(coins || 0, REVIEW_COIN_CAP - (ST.xd.r || 0)));
    var x = Math.max(0, Math.min(xp || 0, REVIEW_XP_CAP - (ST.xd.rx || 0)));
    ST.xd.r = (ST.xd.r || 0) + c; ST.xd.rx = (ST.xd.rx || 0) + x;
    ST.coins += c; addXp(x);
  }
  function quizXpAward(score) {
    var t = today();
    if (!ST.xd || ST.xd.d !== t) ST.xd = {d: t, q: 0};
    var award = Math.max(0, Math.min((+score || 0) * 5, QUIZ_XP_CAP - (ST.xd.q || 0)));
    ST.xd.q = (ST.xd.q || 0) + award; addXp(award);
    return award;
  }
  function mistakeList() {
    return Object.keys(ST.m).sort(function (a, b) { return ST.m[b].t - ST.m[a].t || ST.m[b].n - ST.m[a].n; })
      .map(function (en) {
        var fa = (IX[en] && IX[en].e[2]) || (ST.w[en] && ST.w[en].f) || '';
        return [en, ST.m[en], fa];
      });
  }
  function mistakeCount() { return Object.keys(ST.m).length; }

  /* ── duel (web/kiara-duel.js) ──
     Coins: the duel layer decides the amount (per-level table, bot
     half, guest/<3-correct = 0, server value authoritative); this
     layer enforces Mohammad's daily rules and pays: at most 200 duel
     coins/day, and from the 4th settled game of the day against the
     same opponent (opponent key from KiaraDuelCore.opponentKey) no
     coins. Every settled game counts toward that limit, paid or not,
     so the duel layer calls this even for a 0-coin game. Counts live
     in ST.xd.dop beside the other daily counters and travel in sync. */
  var DUEL_COIN_CAP = 200;
  var DUEL_SAME_OPPONENT_LIMIT = 3;
  function duelAwardInfo(coins, opponentKey) {
    var t = today();
    if (!ST.xd || ST.xd.d !== t)
      ST.xd = {d: t, q: 0, c: 0, r: 0, rx: 0, du: 0, dop: {}};
    if (!ST.xd.dop || typeof ST.xd.dop !== 'object' || Array.isArray(ST.xd.dop))
      ST.xd.dop = {};
    var key = typeof opponentKey === 'string' ? opponentKey.trim().slice(0, 80) : '';
    if (key && badKey(key)) key = 'unknown';
    var rawPrior = key ? +ST.xd.dop[key] : 0;
    var prior = (isFinite(rawPrior) && rawPrior > 0)
      ? Math.min(1000, Math.floor(rawPrior)) : 0;
    var opponentLimited = !!key && prior >= DUEL_SAME_OPPONENT_LIMIT;
    var want = Math.max(0, Math.floor(+coins || 0));
    var rawEarned = +ST.xd.du;
    var earned = (isFinite(rawEarned) && rawEarned > 0) ? Math.floor(rawEarned) : 0;
    var award = opponentLimited ? 0
      : Math.max(0, Math.min(want, DUEL_COIN_CAP - earned));
    ST.xd.du = earned + award; ST.coins += award;
    if (key) ST.xd.dop[key] = Math.min(1000, prior + 1);
    if (award || key) { dirty(); refreshSoon(); }
    return {paid: award, want: want,
      capped: !opponentLimited && award < want,
      opponentLimited: opponentLimited,
      opponentGames: key ? prior + 1 : 0,
      dailyEarned: ST.xd.du, dailyCap: DUEL_COIN_CAP};
  }
  function duelAward(coins, opponentKey) {
    return duelAwardInfo(coins, opponentKey).paid;
  }
  /* Wrong duel answers join the one mistakes list («مرور اشتباهات»).
     An unseen word enters as b:0 due today — visible to review/mistakes
     but NOT «learned» (the b>=1 gate is untouched). A word of a passed
     unit flips that unit to ❌, same as any other later mistake. */
  function duelMistakes(list) {
    var t = today(), added = 0, seen = {};
    (list || []).forEach(function (w) {
      var en = normWord(w && w.en), faText = String((w && w.fa) || '').trim();
      if (!en || seen[en] || badKey(en)) return;
      seen[en] = 1;
      if (!ST.w[en]) {
        if (!faText && !(IX[en] && IX[en].e[2])) return;
        ST.w[en] = {b: 0, d: t, l: (IX[en] && (IX[en].cefr ? IX[en].cefr.lv : IX[en].lv)) || ST.lvl,
          f: faText || IX[en].e[2], t: t, e: 2.5, iv: 0, rp: 0, lp: 0, lr: 0};
      }
      var was = !!ST.m[en];
      ST.w[en].d = Math.min(ST.w[en].d || t, t);
      addMistake(en);
      if (!was && ST.m[en]) added++;
    });
    if (added || Object.keys(seen).length) { dirty(); refreshSoon(); }
    return added;
  }
  function duelName() { return (ST.name || '').trim() || 'تو'; }

  function day(d) { var k = String(d == null ? today() : d); return ST.d[k] || (ST.d[k] = {l: 0, r: 0, q: 0, s: 0}); }
  function dayGet(d) { return ST.d[String(d)] || null; }
  function active(d) { var x = dayGet(d); return !!x && ((x.l || 0) + (x.r || 0) + (x.q || 0) + (x.a || 0)) > 0; }
  function goalMet(d) { var x = dayGet(d); if (!x) return false;
    /* a future day record (clock skew / synced blob) has not happened:
       it must not complete this week's dots or earn «هفته کامل» early */
    if (d > today()) return false;
    if (x.g) return true;
    /* past days keep the verdict from when they happened: lowering today's
       goal must not rewrite last week into completed days (and raising it
       must not erase days already earned, which x.g preserves) */
    return d === today() && ((x.l || 0) + (x.r || 0)) >= ST.goal; }
  function streak() { var d = today(), n = 0; if (!active(d)) d--; while (active(d)) { n++; d--; } return n; }
  /* Smart reminder hour: real activity histogram (learn/review/quiz/manual),
     circularly smoothed so 20:50 + 21:10 activity reads as one evening habit.
     Needs a minimum signal; until then the chosen time stays in charge. */
  function recordActivity() {
    if (!Array.isArray(ST.actH) || ST.actH.length !== 24) return;
    ST.actH[new Date().getHours()]++;
  }
  function smartHour() {
    if (!Array.isArray(ST.actH) || ST.actH.length !== 24) return null;
    var total = 0, best = null, bestScore = -1;
    ST.actH.forEach(function (n) { total += n || 0; });
    if (total < 10) return null;
    for (var h = 0; h < 24; h++) {
      var score = (ST.actH[h] || 0) * 2 + (ST.actH[(h + 23) % 24] || 0) + (ST.actH[(h + 1) % 24] || 0);
      if (score > bestScore) { bestScore = score; best = h; }
    }
    return best;
  }
  function effectiveRem() {
    var hm = String(ST.rem.t).split(':'), h = parseInt(hm[0], 10), m = parseInt(hm[1], 10);
    if (isNaN(h)) h = 20;
    if (isNaN(m)) m = 0;
    var sh = ST.rem.smart ? smartHour() : null;
    return sh == null ? {h: h, m: m, smart: false, ready: !ST.rem.smart}
      : {h: sh, m: 0, smart: true, ready: true};
  }
  function remTimeText(e) {
    return fa((e.h < 10 ? '0' : '') + e.h + ':' + (e.m < 10 ? '0' : '') + e.m);
  }

  /* ── canonical curriculum (bot book) + supplementary CEFR bank ── */
  var CURR = window.KCURR || {meta: [], units: [], selected: []};
  var BOOKS = CURR.meta.map(function (m) { return m[0]; });       // [1..6]
  var BOOK_CEFR = {};
  CURR.meta.forEach(function (m) { BOOK_CEFR[m[0]] = m[1]; });
  function lessonId(book, unit) { return 'b' + book + 'u' + (unit < 10 ? '0' : '') + unit; }
  function unitEntries(book, unit) {
    var raw = CURR.units[(book - 1) * 30 + (unit - 1)] || [];
    return raw.map(function (e) {
      return {lemma: e[0], fa: e[1], pos: e[2] || '', book: book, unit: unit,
        lesson: lessonId(book, unit)};
    });
  }
  /* IX: lemma -> canonical entry. Book first (bot meaning wins), then the
     bot's 240 selected words, then CEFR extras. e keeps the old bank shape
     [lemma, pos, fa, catIdx] for the screens that read it. */
  var IX = {};
  BOOKS.forEach(function (book) {
    for (var unit = 1; unit <= 30; unit++) {
      unitEntries(book, unit).forEach(function (e) {
        if (!IX[e.lemma]) IX[e.lemma] = {e: [e.lemma, e.pos, e.fa, -1],
          lv: BOOK_CEFR[book], book: book, unit: unit, lesson: e.lesson, src: 'book', lessons: [e.lesson]};
        else if (IX[e.lemma].lessons && IX[e.lemma].lessons.indexOf(e.lesson) < 0)
          IX[e.lemma].lessons.push(e.lesson); /* duplicate lemma in a later unit */
      });
    }
  });
  /* app CEFR enrichment from the shared dataset (962 book words): the
     book keeps lesson/meaning, CEFR adds level + category on top. */
  Object.keys(CURR.cefr || {}).forEach(function (lemma) {
    var c = CURR.cefr[lemma];
    if (IX[lemma] && !IX[lemma].cefr)
      IX[lemma].cefr = {lv: c[0], cat: c[1], catTitle: c[2]};
  });
  (CURR.selected || []).forEach(function (e) {
    if (!IX[e[0]]) IX[e[0]] = {e: [e[0], '', e[1], -1], lv: e[2], src: 'selected'};
  });
  LV.forEach(function (lv) {
    (K.KBW[lv] || []).forEach(function (e, i) {
      var lemma = normWord(e[0]);
      if (!IX[lemma]) IX[lemma] = {e: e, lv: lv, i: i, src: 'extra'};
      else if (!IX[lemma].cefr) IX[lemma].cefr = {lv: lv, i: i};
    });
  });
  function catName(lv, ci) { var c = K.KBC[lv] && K.KBC[lv][ci]; return c ? c[1] : ''; }
  function bookLabel(book) { return 'جلد ' + fa(book); }
  function unitLabel(book, unit) { return bookLabel(book) + ' · یونیت ' + fa(unit); }
  // prototype card format: [word, meaning, phonetic slot, example slot, level]
  function card(e) {
    var x = IX[e.lemma], sub = unitLabel(e.book, e.unit); /* bot label only */
    return [e.lemma, e.fa, [POS[e.pos] || e.pos || '', BOOK_CEFR[e.book]].filter(Boolean).join(' · '),
      sub, BOOK_CEFR[e.book]];
  }
  function cardOf(en, fallbackFa) {
    var x = IX[en];
    if (x && x.src === 'book') return card({lemma: en, fa: x.e[2], pos: x.e[1], book: x.book, unit: x.unit});
    if (x) {
      var cn = x.src === 'extra' ? catName(x.lv, x.e[3]) : '';
      return [en, x.e[2], [POS[x.e[1]] || x.e[1] || '', x.lv].filter(Boolean).join(' · '),
        'سطح ' + x.lv + (cn ? ' · ' + cn : ''), x.lv];
    }
    var w = ST.w[en];
    return [en, fallbackFa || (w && w.f) || '', '', '', (w && w.l) || ST.lvl];
  }
  function nextLevel(lv) { var i = LV.indexOf(lv); return i >= 0 && i < LV.length - 1 ? LV[i + 1] : ''; }
  /* Duel question pool for a CEFR level: the supplementary CEFR bank
     first (that is what it is for — level browsing), topped up with the
     bot-book words of the books mapped to that level. Meanings are the
     canonical ones; the duel layer dedupes/shuffles. */
  function duelPool(level) {
    var out = [], seen = {};
    ((K.KBW && K.KBW[level]) || []).forEach(function (e) {
      var en = normWord(e[0]);
      if (en && e[2] && !seen[en]) { seen[en] = 1; out.push({en: en, fa: e[2]}); }
    });
    if (out.length < 60) {
      BOOKS.forEach(function (book) {
        if (BOOK_CEFR[book] !== level) return;
        for (var unit = 1; unit <= 30; unit++) {
          unitEntries(book, unit).forEach(function (e) {
            if (!seen[e.lemma] && e.fa) {
              seen[e.lemma] = 1; out.push({en: e.lemma, fa: e.fa});
            }
          });
        }
      });
    }
    return out;
  }

  /* ── units: the bot's book, in order. Position is derived from progress
     (first unit not fully read + passed), never stored as a separate
     truth — that is what makes app/bot sync coherent. ── */
  function unitMark(book, unit) {
    var ws = unitEntries(book, unit);
    if (!ws.length || !ws.every(function (e) { return !!ST.w[e.lemma]; })) return '';
    var u = ST.u[lessonId(book, unit)];
    /* ❌ is a test verdict: a failed test, or a passed unit with a later
       mistake. A mistake picked up before any test (review / ordinary
       quiz) does not turn a read-only 📝 unit into ❌. */
    if (u && u.p === 0) return '❌';
    if (u && u.p === 1)
      return ws.some(function (e) { return !!ST.m[e.lemma]; }) ? '❌' : '✅⭐';
    return '📝';
  }
  /* Bot-identical structure (Mohammad 2026-12-27: «جفتشون یه شکل باشه»):
     درس‌به‌درس → جلد ۱..۶ → یونیت ۱..۳۰, same labels, same marks
     (volumeMark/unitLabel mirror bot index.js), same order. */
  function volumeMark(book) {
    var words = [], seen = 0;
    for (var u = 1; u <= 30; u++) unitEntries(book, u).forEach(function (e) {
      words.push(e); if (ST.w[e.lemma]) seen++;
    });
    if (seen !== words.length) return '';
    /* same rule as unitMark, per unit: ❌ only for a failed test or a
       passed unit carrying a later mistake — a pre-test mistake in a
       read-only unit keeps the volume at 📝 */
    var allPassed = true;
    for (var n = 1; n <= 30; n++) {
      var r = ST.u[lessonId(book, n)];
      if (r && r.p === 0) return '❌';
      if (!r || r.p !== 1) { allPassed = false; continue; }
      if (unitEntries(book, n).some(function (e) { return !!ST.m[e.lemma]; }))
        return '❌';
    }
    return allPassed ? '✅⭐' : '📝';
  }
  /* one learned gate everywhere (stats total, per-book, words book
     progress): b>=1, manual adds need a real review (rp>=2). Counting
     merely-seen (b:0) words + duplicate lemmas across units made the
     words page disagree with stats (۱۰۲ vs ۱۰۱). */
  function isLearned(w) { return !!(w && w.b >= 1 && (!w.mn || (w.rp || 0) >= 2)); }
  function bookList() {
    return BOOKS.map(function (book) {
      var done = 0, total = 0, seenLemma = {};
      for (var u = 1; u <= 30; u++) unitEntries(book, u).forEach(function (e) {
        if (seenLemma[e.lemma]) return; /* duplicate lemma in a later unit */
        seenLemma[e.lemma] = 1; total++;
        if (isLearned(ST.w[e.lemma])) done++;
      });
      var mk = volumeMark(book);
      return {book: book, label: (mk ? mk + ' ' : '') + bookLabel(book),
        mark: mk, done: done, total: total};
    });
  }
  function unitList(book) {
    var out = [];
    for (var n = 1; n <= 30; n++) {
      var ws = unitEntries(book, n), seenLemma = {}, uniq = [];
      ws.forEach(function (e) {
        if (!seenLemma[e.lemma]) { seenLemma[e.lemma] = 1; uniq.push(e); }
      });
      var done = uniq.filter(function (e) { return isLearned(ST.w[e.lemma]); }).length;
      var mk = unitMark(book, n);
      var mist = uniq.filter(function (e) { return !!ST.m[e.lemma]; }).length;
      out.push({book: book, unit: n, lesson: lessonId(book, n), mark: mk, mistakes: mist,
        done: done, total: uniq.length,
        label: (mk ? mk + ' ' : (done ? '▶️ ' : '')) + 'یونیت ' + fa(n)});
    }
    return out;
  }
  /* هفت روز اخیر, bot weekChart parity: rolling last 7 days ending
     today, count = words first LEARNED that day, ✓ when only activity
     exists. Counted from the word records themselves (same learned
     gate as stats(), day = w.t, which is also the day sync writes to
     the bot learned_log), NOT from d.l: d.l increments on READ (b:0
     seen, goal credit), so the week pill showed 150 «لغت تازه» while
     the bot learned_log held 121 (Mohammad, 2026-12-28). Deriving it
     also self-heals already-inflated local d.l values. */
  function week7() {
    var t = today(), names = ['۱شنبه','۲شنبه','۳شنبه','۴شنبه','۵شنبه','جمعه','شنبه'];
    var per = {};
    Object.keys(ST.w).forEach(function (en) {
      var w = ST.w[en];
      if (w && w.b >= 1 && (!w.mn || (w.rp || 0) >= 2) && w.t)
        per[w.t] = (per[w.t] || 0) + 1;
    });
    var out = [];
    for (var i = 6; i >= 0; i--) {
      var d = t - i, x = dayGet(d) || {}, wd = new Date(d * 86400000).getUTCDay();
      out.push({day: d, n: per[d] || 0, active: (x.a || 0) > 0 || (x.r || 0) + (x.q || 0) > 0,
        today: i === 0, label: i === 0 ? 'امروز' : names[wd]});
    }
    return out;
  }
  function currentPos() {
    /* Position is the first unit not yet PASSED. A passed unit that later
       flips ❌ (mistake) must not pull the lesson back to it: re-reading +
       re-passing its unit test would forgive the tick-blocker, but the
       bot rule is that only the mistakes test restores that tick. The ❌
       stays visible in the unit lists until then. */
    for (var b = 1; b <= 6; b++) {
      for (var u = 1; u <= 30; u++) {
        var rec = ST.u[lessonId(b, u)];
        if (!rec || rec.p !== 1) return {book: b, unit: u};
      }
    }
    return {book: 6, unit: 30};
  }
  /* a mistake on a word of a passed unit blocks its tick: only the
     mistakes test forgives it, never an ordinary quiz/review (bot rule) */
  function isTickBlocker(en, exceptLesson) {
    var x = IX[en];
    if (!x || x.src !== 'book') return false;
    /* a lemma can sit in two units (e.g. scare b1u02 + b3u05): a mistake
       blocks EVERY passed unit containing it, not only the first */
    return (x.lessons || [x.lesson]).some(function (lesson) {
      if (lesson === exceptLesson) return false;
      var u = ST.u[lesson];
      return !!(u && u.p === 1);
    });
  }

  /* ── SM-2 (bot grade()): ease 2.5 start, floor 1.3, cap 2.8 ── */
  function sm2Init(w) {
    if (w.e == null) { w.e = 2.5; w.iv = IV[w.b || 0] || 1; w.rp = w.b || 0; w.lp = 0; }
    return w;
  }
  function sm2Sync(w) { w.b = w.iv >= 21 ? 4 : (w.rp > 0 ? 1 : 0); }
  function sm2(w, g) {
    sm2Init(w);
    var t = today();
    if (g === 'again') { w.iv = 0; w.e = Math.max(1.3, w.e - 0.2); w.lp++; w.rp = 0; }
    else if (g === 'hard') { w.iv = Math.max(1, w.iv * 1.2); w.e = Math.max(1.3, w.e - 0.15); w.rp++; }
    else if (g === 'good') { w.iv = w.rp === 0 ? 1 : (w.rp === 1 ? 3 : w.iv * w.e); w.rp++; }
    else { w.iv = w.rp === 0 ? 4 : w.iv * w.e * 1.3; w.e = Math.min(2.8, w.e + 0.15); w.rp++; }
    w.iv = g === 'again' ? 0 : Math.min(365, Math.max(1, Math.round(w.iv)));
    w.d = t + w.iv; w.lr = t;
    sm2Sync(w);
    return w;
  }
  /* correct quiz answer = retrieval: advance SM-2, but only when spaced
     (not same-day recall right after learning) — bot quizAdvance() */
  function quizAdvance(w) {
    sm2Init(w);
    var t = today();
    /* advance only on a spaced retrieval: the word must be due/overdue
       AND at least one full interval must have elapsed since the last
       review — otherwise repeated quizzes inflate the interval daily
       (bot quizAdvance). A lapsed interval of 0 counts as 1. */
    var iv = w.iv > 0 ? w.iv : 1;
    if (!w.lr || (w.d || 0) > t || t - w.lr < iv) return;
    w.e = Math.min(2.8, w.e + 0.05);
    w.iv = Math.min(365, Math.max(iv + 1, Math.round(iv * w.e)));
    w.rp++; w.d = Math.max(w.d || 0, t + w.iv); w.lr = t;
    sm2Sync(w);
  }
  function promote(en, faText) {
    var t = today(), w = ST.w[en];
    if (!w) w = ST.w[en] = {b: 0, d: t, l: (IX[en] && IX[en].lv) || ST.lvl,
      f: faText || (IX[en] && IX[en].e[2]) || '', t: t};
    sm2Init(w);
    if (w.b < 1) { w.rp = Math.max(w.rp, 1); w.iv = Math.max(w.iv || 0, 1); w.d = t + w.iv; w.lr = t; sm2Sync(w); return 1; }
    quizAdvance(w);
    return 0;
  }

  function stats() {
    if (cache) return cache;
    var t = today(), learned = 0, mastered = 0, due = 0, per = {};
    Object.keys(ST.w).forEach(function (en) {
      var w = ST.w[en];
      if (isLearned(w)) learned++; /* manual add alone never counts learned */
      if (w.b >= 4) mastered++;
      if (w.d <= t) due++;
    });
    BOOKS.forEach(function (book) {           // per book (the curriculum)
      var n = 0, seen = 0, total = 0, unitsDone = 0, seenLemma = {};
      for (var u = 1; u <= 30; u++) {
        if (unitMark(book, u) === '✅⭐') unitsDone++;
        unitEntries(book, u).forEach(function (e) {
          if (seenLemma[e.lemma]) return; /* duplicate lemma: count once */
          seenLemma[e.lemma] = 1; total++;
          var w = ST.w[e.lemma];
          if (w) { seen++; if (isLearned(w)) n++; }
        });
      }
      per[book] = {learned: n, seen: seen, total: total, unitsDone: unitsDone};
    });
    var perLv = {};                            // supplementary CEFR bank
    LV.forEach(function (lv) {
      var list = K.KBW[lv] || [], n = 0, seen = 0;
      var seenLemma = {};
      list.forEach(function (e) { var lemma = normWord(e[0]);
        if (seenLemma[lemma]) return; seenLemma[lemma] = 1;
        var w = ST.w[lemma];
        if (w) { seen++; if (isLearned(w)) n++; } });
      perLv[lv] = {learned: n, seen: seen, total: Object.keys(seenLemma).length};
    });
    var pos = currentPos();
    cache = {learned: learned, mastered: mastered, due: due, per: per, perLv: perLv,
      pos: pos, streak: streak()};
    return cache;
  }
  function weekInfo() {
    var t = today(), ws = t - pIdx(t), vals = [], goalDays = 0, learnedWeek = 0;
    for (var i = 0; i < 7; i++) {
      var d = ws + i, x = dayGet(d);
      vals.push(x ? x.l + x.r + x.q + (x.a || 0) : 0);
      if (x) learnedWeek += x.l;
      if (d <= t && goalMet(d)) goalDays++;
    }
    return {start: ws, ti: t - ws, vals: vals, goalDays: goalDays, learned: learnedWeek};
  }
  function badges() {
    var s = stats(), best = Math.max(ST.best || 0, s.streak);
    /* «هفته کامل» scan covers PAST weeks too: checking only the current
       week lost the badge forever if the app was not opened that week */
    if (!ST.badges.week) {
      var weeks = {};
      Object.keys(ST.d).forEach(function (k) {
        var d = +k; if (isFinite(d)) weeks[d - pIdx(d)] = 1;
      });
      Object.keys(weeks).some(function (wk) {
        var n = 0;
        for (var i = 0; i < 7; i++) if (goalMet(+wk + i)) n++;
        if (n >= 7) { ST.badges.week = 1; return true; }
        return false;
      });
    }
    var now = {
      firstColl: s.learned >= LESSON, w100: s.learned >= 100, d7: best >= 7,
      a2: s.pos.book >= 2, /* browsed CEFR level (ST.lvl) never earns it */
      c1000: ST.coins >= 1000, week: !!ST.badges.week,
      night: ST.night > 0, quiz1: ST.quizzes > 0, gift: best >= 30,
      star: ST.perfect > 0, chest: ST.coins >= 500
    };
    /* earned once, kept: a lapse dropping learned/coins below a threshold
       must not re-lock a badge already won (awards count dropped) */
    var changed = false;
    Object.keys(now).forEach(function (k) {
      if (now[k] && !ST.badges[k]) { ST.badges[k] = 1; changed = true; }
      if (ST.badges[k]) now[k] = true;
    });
    if (changed) save();
    return now;
  }

  /* ── feedback ── */
  KL.toast = function (t) { K.toast(t); };

  /* Click pop, synthesized with WebAudio: the old path relied on the
     Android system click (playSoundEffect), which is silent whenever the
     phone's touch-sounds setting is off — i.e. most phones, so buttons
     felt dead. A 70ms soft pop always plays (gesture-unlocked), gated by
     the «صداها» setting. kind: tap | ok | bad. */
  var audioCtx = null, pops = 0;
  function pop(kind) {
    if (!ST.set.sound) return false;
    try{if(N&&N.ringerMode&&N.ringerMode()!=='normal')return false;}catch(e){}
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var t0 = audioCtx.currentTime;
      var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      /* small soft bubble (Mohammad 2026-12-29): the standard phone
         touch blip — a tiny pitch RISE like a bubble surfacing, very
         short and quiet, low-passed so no harsh edge. Original synth,
         no copied asset. ok/bad keep the same bubble, just pitched. */
      var f = kind === 'ok' ? 720 : kind === 'bad' ? 340 : 560;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 1.5, t0 + 0.045);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.055, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.075);
      var lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 1600;
      osc.connect(lp); lp.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t0); osc.stop(t0 + 0.085);
      pops++;
      return true;
    } catch (e) { return false; }
  }
  KL.pop = pop; /* exposed for headless audio-graph test */
  function buzz(kind) { if (N && N.haptic) { try { N.haptic(kind); } catch (e) {} } }
  function fx(kind) { pop(kind); buzz(kind); }

  /* Press feedback for EVERY tappable thing: shrink (.k-press in
     kiara-shell.css, scale composes with design transforms) on
     pointerdown, click pop + light haptic on a clean pointerup.
     Delegated, so prototype div-buttons, kp overlays, bottom nav and
     auth screens all get it without per-button wiring. Scrolling away
     (move > 12px / pointercancel) cancels both. Quiz options and
     speaker buttons skip the pop: they already play fx / pronunciation
     and a pop on top would mask it. */
  var pressEl = null, pressX = 0, pressY = 0, pressMoved = false;
  function pressTarget(e) {
    var el = e.target;
    for (var i = 0; el && el !== document.body && i < 5; i++, el = el.parentElement) {
      if (el.disabled) return null;
      var tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return null;
      if (tag === 'BUTTON' || tag === 'A' ||
          (el.getAttribute && el.getAttribute('role') === 'button')) return el;
      try {
        if (window.getComputedStyle(el).cursor === 'pointer') return el;
      } catch (err) {}
    }
    return null;
  }
  function pressClear() {
    if (pressEl) {
      pressEl.classList.remove('k-press');
      pressEl.style.removeProperty('--k-press-scale');
      pressEl = null;
    }
  }
  if (document.addEventListener) {
    document.addEventListener('pointerdown', function (e) {
      pressClear();
      var el = pressTarget(e);
      if (!el) return;
      pressEl = el; pressX = e.clientX; pressY = e.clientY; pressMoved = false;
      var w = el.getBoundingClientRect ? el.getBoundingClientRect().width : 0;
      el.style.setProperty('--k-press-scale', w > 280 ? '.985' : w > 150 ? '.97' : '.94');
      el.classList.add('k-press');
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!pressEl || pressMoved) return;
      if (Math.abs(e.clientX - pressX) > 12 || Math.abs(e.clientY - pressY) > 12) {
        pressMoved = true; pressClear();
      }
    }, true);
    document.addEventListener('pointerup', function () {
      var el = pressEl, moved = pressMoved;
      pressClear();
      if (!el || moved) return;
      var quiet = el.closest && el.closest(
        '.opt,[data-say],.spk,.kh-say,.tsb,.kp-toggle,.mtoggle');
      if (!quiet) { pop('tap'); buzz('tap'); }
    }, true);
    document.addEventListener('pointercancel', pressClear, true);
  }

  /* Pronunciation. Order: native TTS bridge -> speechSynthesis (browser
     preview) -> streamed audio. The native side is fire-and-forget, so a
     phone with no English voice used to fail SILENTLY and the web layer
     never fell back (Mohammad: speaker tapped, nothing). Now the bridge
     returns false when it cannot even queue, and native calls
     KL.sayFailed(text) when TTS + its own online chain all fail, which
     retries here through the WebView audio stack, then toasts honestly.
     Streamed audio itself tries several hosts: translate.google.com is
     unreachable on some networks where the others work. */
  var sayAudio = null, saySeq = 0;
  /* text of the latest native-TTS request still awaiting its verdict:
     a late KL.sayFailed for an older word must not play over the word
     the user has since tapped (native reports only the text) */
  var sayWant = '';
  function sayUrls(t) {
    var q = encodeURIComponent(t);
    return [
      'https://kiara-vocab-bot.stagmusic4.workers.dev/tts?q=' + q,
      'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=' + q,
      'https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=' + q,
      'https://dict.youdao.com/dictvoice?audio=' + q + '&type=2'
    ];
  }
  function sayOnline(t, rate) {
    var urls = sayUrls(t), i = 0, seq = ++saySeq;
    function attempt() {
      if (seq !== saySeq) return; /* a newer tap / stopSay superseded us */
      if (i >= urls.length) {
        if (window.KDiag) KDiag('tts', false, 'all-hosts-failed', {count: t.length});
        K.toast('صدای تلفظ پخش نشد؛ اینترنت رو چک کن');
        return;
      }
      var failed = false, hangT = 0;
      var next = function () { if (!failed) { failed = true; clearTimeout(hangT); attempt(); } };
      try {
        if (sayAudio) { sayAudio.pause(); sayAudio = null; }
        var a = new Audio(urls[i++]);
        sayAudio = a;
        a.playbackRate = rate;
        a.onerror = next;
        /* a host that hangs (no error, no audio) must fall through to
           the next host instead of stalling pronunciation forever */
        hangT = setTimeout(next, 4000);
        a.onplaying = function () {
          if (failed) return;
          clearTimeout(hangT); KL.sayOk('online');
        };
        var p = a.play();
        if (p && p.catch) p.catch(next);
      } catch (e) { next(); }
    }
    attempt();
  }
  /* Pronunciation proof for diag (route only, never the word): native
     bridge reports KL.sayOk when speech actually started; streamed
     audio reports on playing. Deduped per route so a listening queue
     does not flood the diag queue. */
  var sayOkAt = {};
  KL.sayOk = function (route) {
    route = route === 'native' ? 'native' : 'online';
    var now = Date.now();
    if (sayOkAt[route] && now - sayOkAt[route] < 600000) return;
    sayOkAt[route] = now;
    if (window.KDiag) KDiag('tts', true, route + '-ok', {});
  };
  KL.sayFailed = function (t) {
    if (window.KDiag) KDiag('tts', false, 'native-failed', {count: String(t||'').length});
    t = String(t || '').trim();
    /* token check: only the latest native request may fall back online;
       a late failure for an older word (or after stopSay) stays silent */
    if (!t || t !== sayWant) return;
    sayWant = '';
    sayOnline(t, RATES[ST.set.rate] || 0.95);
  };
  KL.say = function (t) {
    t = String(t || '').trim();
    if (!t) return;
    var rate = RATES[ST.set.rate] || 0.95;
    sayWant = '';
    if (N && N.speak) {
      try { if (N.speak(t, rate) !== false) { sayWant = t; return; } } catch (e) {}
    }
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      try {
        var u = new SpeechSynthesisUtterance(t);
        u.lang = 'en-US'; u.rate = rate;
        speechSynthesis.cancel(); speechSynthesis.speak(u);
        return;
      } catch (e) {}
    }
    sayOnline(t, rate);
  };
  KL.sayQueue = function (words) {
    sayWant = ''; /* a queued read supersedes any pending single word */
    var rate = RATES[ST.set.rate] || 0.95;
    if (N && N.speakQueue) {
      try { if (N.speakQueue(JSON.stringify(words), rate) !== false) return; } catch (e) {}
    }
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      try {
        speechSynthesis.cancel();
        words.forEach(function (w) {
          var u = new SpeechSynthesisUtterance(w);
          u.lang = 'en-US'; u.rate = rate;
          speechSynthesis.speak(u); /* queued, never cancels the previous */
        });
        return;
      } catch (e) {}
    }
    sayOnline(words.join(', '), rate);
  };
  KL.stopSay = function () {
    saySeq++; sayWant = '';
    if (N && N.stopSpeak) { try { N.stopSpeak(); } catch (e) {} }
    try { speechSynthesis.cancel(); } catch (e) {}
    if (sayAudio) { try { sayAudio.pause(); } catch (e) {} sayAudio = null; }
  };
  function later(msg, ms) { setTimeout(function () { K.toast(msg); }, ms || 700); }

  function goalCheck() {
    var x = day();
    if (!x.g && (x.l + x.r) >= ST.goal) {
      x.g = 1; ST.coins += 12;
      later('هدف امروز کامل شد! ۱۲ سکه گرفتی', 900);
    }
  }
  function levelCheck() {
    cache = null;
    var pos = stats().pos;
    if (pos.book !== ST.book) {
      ST.book = pos.book;
      later('آفرین! رسیدی به ' + bookLabel(pos.book), 1600);
    }
  }

  /* ── learn (lessons = bot book units; topics = supplementary) ── */
  var lastAct = '';
  var sess = {known: 0, coins: 0, practice: false, words: null, unit: null};
  function lessonInfo() {
    var pos = currentPos();
    return {book: pos.book, unit: pos.unit, no: pos.unit, of: 30,
      lesson: lessonId(pos.book, pos.unit), mark: unitMark(pos.book, pos.unit),
      title: unitLabel(pos.book, pos.unit)};
  }
  function setDots(sel, n) {
    var box = $(sel);
    if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < n; i++) box.appendChild(document.createElement('i'));
  }
  var pendingUnit = null;
  function startLearn(src, posOverride) {
    var arr = [], title = '', unit = null;
    if (src === 'topic') {
      var tp = K.topic() || {}, fresh = [], seen = [];
      (tp.words || []).forEach(function (w) { (ST.w[w[0]] ? seen : fresh).push(cardOf(w[0], w[1])); });
      arr = fresh.concat(seen).slice(0, LESSON);
      title = tp.title || '';
    } else {
      /* the lesson is always the canonical next book unit — entering from
         a CEFR level screen only changes the supplementary browsing level,
         never the lesson sequence (that is the sync contract) */
      if (src === 'level') { var L = K.level(); if (L && LV.indexOf(L.code) >= 0) ST.lvl = L.code; }
      var pos = posOverride || currentPos(), ws = unitEntries(pos.book, pos.unit);
      var all = ws.map(card);
      var unread = all.filter(function (c) { return !ST.w[c[0]]; });
      /* resume at the unread words; a fully-read unit (📝/❌) re-reads whole,
         then the immediate test decides the tick (rereading alone never does) */
      arr = unread.length ? unread : all;
      unit = {book: pos.book, unit: pos.unit, lesson: lessonId(pos.book, pos.unit), all: all};
      ST.book = pos.book;
      cache = null;
      title = unitLabel(pos.book, pos.unit) +
        (unitMark(pos.book, pos.unit) ? ' ' + unitMark(pos.book, pos.unit) : '');
    }
    if (!arr.length) { K.toast('همه‌ی واژه‌ها رو دیدی! حالا وقت مروره'); return false; }
    sess = {known: 0, coins: 0, practice: false, words: arr, unit: unit, graded: {}};
    setDots('#l-dots', arr.length);
    txt($('#scr-learn .shead b'), title);
    K.setLearn(arr);
    dirty();
    return true;
  }
  /* v0.8.0: reading never grants «learned» — the card is only marked as seen
     (b:0). The word becomes «learned» when its quiz is completed (onQuizDone). */
  KL.onLearn = function (w, idx, total) {
    if (!w) return;
    /* slide mode: browsing back and re-tapping بلدم/بلد نیستم on an
       already-graded card must not pay or log a mistake twice */
    sess.graded = sess.graded || {};
    if (sess.graded[w[0]]) { lastAct = ''; return; }
    sess.graded[w[0]] = 1;
    recordActivity();
    var act = lastAct || 'know', t = today(), en = w[0], cur = ST.w[en];
    lastAct = '';
    if (act === 'know') {
      if (!cur) {
        ST.w[en] = {b: 0, d: t + 1, l: w[4] || ST.lvl, f: w[1], t: t, e: 2.5, iv: 1, rp: 0, lp: 0, lr: t};
        sess.known++;
        /* learn pay is capped at one unit/day: clicking through
           collections otherwise farmed coins/XP/goal with no test */
        var dx = day(); dx.lc = (dx.lc || 0) + 1;
        /* goal credit counts every new word read; only coins/XP cap at
           one unit/day — otherwise goal 30 was unreachable on day one
           (20 learn + 3 manual = 23 max) */
        dx.l++;
        if (dx.lc <= LESSON) { ST.coins += 3; addXp(10); sess.coins += 3; }
        goalCheck();
      } else if (cur.b < 1) {
        cur.d = t + 1;
      }
    } else {
      /* «بلد نیستم» — a wrong signal: the word lands in the mistakes list */
      if (!cur) ST.w[en] = {b: 0, d: t + 1, l: w[4] || ST.lvl, f: w[1], t: t, e: 2.5, iv: 1, rp: 0, lp: 0, lr: t};
      else cur.d = t + 1;
      addMistake(en);
    }
    if (idx + 1 >= total) {
      var mark = sess.unit ? unitMark(sess.unit.book, sess.unit.unit) : '';
      txt($('#l-done p'), fa(sess.known) + ' واژه خوندی و ' + fa(sess.coins) + ' سکه گرفتی' +
        (mark ? ' · وضعیت درس: ' + mark : '') +
        ' — حالا آزمون ' + fa(TEST_Q) + ' سؤالی‌شو بزن (قبولی از ' + fa(7) + ')');
      levelCheck();
    }
    dirty();
  };

  /* ── review (spaced repetition) ── */
  var reviewGen = 0, learnedNext = false, learnedSeen = {};
  function learnedWords() {
    return Object.keys(ST.w).filter(function (en) { return isLearned(ST.w[en]); });
  }
  /* «مرور آموخته‌ها»: everything learned so far, 20 at a time, not only what
     is due or wrong. Free practice: it never moves the schedule or pays. */
  function startLearnedReview() {
    var all = learnedWords();
    if (!all.length) { K.toast('هنوز واژه‌ای یاد نگرفتی؛ آزمون یک درس رو قبول شو تا اینجا بیاد'); return false; }
    var left = all.filter(function (en) { return !learnedSeen[en]; });
    if (!left.length) { learnedSeen = {}; left = all; }
    left.sort(function () { return Math.random() - 0.5; });
    var arr = left.slice(0, 20).map(function (en) { learnedSeen[en] = 1; return cardOf(en); });
    sess = {known: 0, coins: 0, practice: true, learned: true, words: null, unit: null};
    K.setReview(arr, arr.length);
    return true;
  }
  function startReview() {
    reviewGen++;
    KL.reviewLearned = learnedNext;
    if (learnedNext) { learnedNext = false; return startLearnedReview(); }
    var t = today();
    var list = Object.keys(ST.w).filter(function (en) { return ST.w[en].d <= t; })
      .sort(function (a, b) { return ST.w[a].d - ST.w[b].d; });
    var practice = false;
    if (!list.length) {
      list = Object.keys(ST.w).filter(function (en) { return ST.w[en].b >= 1; });
      list.sort(function () { return Math.random() - 0.5; });
      practice = true;
    }
    if (!list.length) { K.toast('اول چند واژه یاد بگیر، بعد مرورشون می‌کنیم'); return false; }
    var arr = list.slice(0, 20).map(function (en) { return cardOf(en); });
    sess = {known: 0, coins: 0, practice: practice, words: null, unit: null};
    K.setReview(arr, arr.length);
    if (practice) later('مرور امروز تمومه؛ این یه تمرین آزاده', 350);
    return true;
  }
  KL.onReview = function (w, rv, total) {
    if (!w || rv >= total) return; /* extra taps during auto-home never re-pay */
    recordActivity();
    var act = lastAct || 'ok', t = today(), x = ST.w[w[0]];
    lastAct = '';
    /* «again» is due today again (bot SM-2): only the first review of a
       word each day pays XP/goal, re-entry cannot farm it */
    var counted = !!(x && !sess.practice && x.lr !== t);
    if (x && !sess.practice) {
      if (act === 'ok') {
        /* SM-2 «good». Review keeps an un-learned word (b:0) at «learning»;
           only a completed quiz/test promotes it (v0.8.0 gate, kept) */
        if (x.b >= 1) sm2(x, 'good');
        else { /* un-learned: interval still grows (1/3/8…) so daily
                  «مرور شد» on never-quizzed words cannot loop forever,
                  but b stays 0 — only a quiz promotes (gate kept) */
          sm2Init(x); x.rp = (x.rp || 0) + 1;
          x.iv = x.rp === 1 ? 1 : (x.rp === 2 ? 3 :
            Math.min(365, Math.round(Math.max(1, x.iv || 1) * (x.e || 2.5))));
          x.d = t + x.iv; x.lr = t; }
        if (counted) reviewAward(1, 10);
      } else {
        /* SM-2 «again»: interval resets, ease drops, due today, mistake logged.
           A passed unit's tick flips to ❌ until the mistakes test (bot rule) */
        if (x.b >= 1) sm2(x, 'again'); else { sm2Init(x); x.rp = 0; x.iv = 0; x.d = t; x.lr = t; }
        if (counted) reviewAward(0, 2);
        addMistake(w[0]);
      }
    }
    /* in free practice a «بلد نیستم» still belongs in the mistakes list */
    if (x && sess.learned && act !== 'ok') addMistake(w[0]);
    if (counted) { day().r++; goalCheck(); }
    if (rv + 1 >= total) {
      var gen = reviewGen;
      setTimeout(function () {
        /* a fresh review started within 1.5s must not be kicked home */
        if (gen !== reviewGen) return;
        var r = document.getElementById('scr-review');
        if (r && r.classList.contains('on')) K.go('home');
      }, 1500);
    }
    dirty();
  };

  /* ── quiz ── */
  var placement = false, qlog = [], qkind = 'quiz', lastKind = 'quiz', mTargets = [];
  var lastPlacement = false, quizFromLesson = false, lastFromLesson = false;
  KL.quizPool = function () {
    var ws = Object.keys(ST.w).filter(function (en) {
        /* invented manual words enter at rp=1: until a real review
           (rp>=2, the stats learned gate) they must not form a
           degenerate perfect-quiz pool */
        return ST.w[en].b >= 1 && (IX[en] || (ST.w[en].rp || 0) >= 2);
      })
      .map(function (en) { return [en, ST.w[en].f || (IX[en] ? IX[en].e[2] : '')]; });
    if (ws.length >= 4) return ws;
    var pos = currentPos(), pool = [];
    for (var u = Math.max(1, pos.unit - 2); u <= pos.unit; u++) {
      unitEntries(pos.book, u).forEach(function (e) { pool.push([e.lemma, e.fa]); });
    }
    return pool;
  };
  /* ── hearts (Mohammad 2026-12-31): five shared by every quiz, a wrong
     answer costs one, one returns every three hours; a rewarded ad gives
     two, at most three ads a day. State is one number — the moment all
     five are full again — so devices and the bot merge it by newest
     change. Kept per device too: signing out never refills. */
  var HP_MAX = 5, HP_REGEN = 3 * 3600000, HP_AD = 2, HP_AD_DAY = 3;
  var HP_KEY = 'kiara.hearts.v1';
  function hpNum(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0; }
  function hpNorm(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    var ad = o.ad && typeof o.ad === 'object' ? o.ad : {};
    return {f: hpNum(o.f), ts: hpNum(o.ts),
      ad: {d: hpNum(ad.d), n: Math.min(HP_AD_DAY, hpNum(ad.n))}};
  }
  function hpMerge(a, b) {
    a = hpNorm(a); b = hpNorm(b);
    if (!a || !b) return a || b;
    var win = b.ts > a.ts ? b : a;
    var ad = a.ad.d === b.ad.d ? {d: a.ad.d, n: Math.max(a.ad.n, b.ad.n)}
      : (a.ad.d > b.ad.d ? a.ad : b.ad);
    return {f: win.f, ts: win.ts, ad: {d: ad.d, n: ad.n}};
  }
  function hpRead() {
    var dev = null;
    try { dev = JSON.parse(localStorage.getItem(HP_KEY) || 'null'); } catch (e) {}
    var r = hpMerge(dev, ST.hp) || {f: 0, ts: 0, ad: {d: 0, n: 0}};
    /* a clock that ran ahead must not lock the hearts for days */
    r.f = Math.min(r.f, Date.now() + HP_MAX * HP_REGEN);
    return r;
  }
  function hpStore(r) {
    ST.hp = r;
    try { localStorage.setItem(HP_KEY, JSON.stringify(r)); } catch (e) {}
  }
  function hpCount() {
    var left = hpRead().f - Date.now();
    return left <= 0 ? HP_MAX : Math.max(0, HP_MAX - Math.ceil(left / HP_REGEN));
  }
  function hpAdsLeft() {
    var ad = hpRead().ad;
    return HP_AD_DAY - (ad.d === today() ? ad.n : 0);
  }
  function hpChange(r) { r.ts = Date.now(); hpStore(r); dirty(); hpPaint(); }
  function hpLose() {
    if (hpCount() <= 0) return;
    var r = hpRead();
    r.f = Math.max(Date.now(), r.f) + HP_REGEN;
    hpChange(r);
  }
  function hpReward() {
    var r = hpRead(), t = today();
    r.f = Math.max(0, r.f - HP_AD * HP_REGEN);
    r.ad = {d: t, n: Math.min(HP_AD_DAY, (r.ad.d === t ? r.ad.n : 0) + 1)};
    hpChange(r);
  }
  function hpClock(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    function two(n) { return (n < 10 ? fa(0) : '') + fa(n); }
    return fa(Math.floor(s / 3600)) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
  }
  function hpPaint() {
    var n = fa(hpCount());
    $$('[data-hp-n]').forEach(function (el) { if (el.textContent !== n) el.textContent = n; });
  }

  var hpBox = null, hpAd = {pending: false, shown: false, t: 0, msg: ''};
  function hpQuizOn() {
    var q = $('#scr-quiz');
    return !!(q && q.classList && q.classList.contains('on'));
  }
  function hpClose() {
    if (!hpBox) return;
    var box = hpBox; hpBox = null;
    clearInterval(box._tick);
    if (box.parentNode) box.parentNode.removeChild(box);
    window.__kiaraCloseLeave = null;
  }
  function hpExitQuiz() {
    if (!hpQuizOn()) return;
    leaveOk = true;
    try { K.go('home'); } finally { leaveOk = false; }
  }
  /* opts.resume: a quiz is waiting behind the dialog */
  function hpOpen(opts) {
    opts = opts || {};
    if (hpBox || window.__kiaraCloseLeave || !document.body) return;
    var box = hpBox = document.createElement('div');
    box.className = 'kp-crop kp-hp';
    box.innerHTML = '<div class="kp-crop-in" role="alertdialog" aria-modal="true">' +
      '<h2></h2><div class="kp-hp-row" aria-hidden="true"></div><p></p>' +
      '<div class="kp-hp-msg" role="status"></div><div class="kp-crop-btns">' +
      '<button class="kp-btn" data-ad></button>' +
      '<button class="kp-btn alt" data-x></button></div></div>';
    document.body.appendChild(box);
    var adBtn = box.querySelector('[data-ad]'), xBtn = box.querySelector('[data-x]');
    box._paint = function () {
      var n = hpCount(), ads = hpAdsLeft();
      box.querySelector('h2').textContent = n ? 'قلب‌ها' : 'قلب‌هات تموم شد';
      box.querySelector('.kp-hp-row').textContent =
        new Array(n + 1).join('❤️') + new Array(HP_MAX - n + 1).join('🤍');
      box.querySelector('p').textContent = (n < HP_MAX
        ? 'قلب بعدی تا ' + hpClock((hpRead().f - Date.now()) % HP_REGEN || HP_REGEN) + ' دیگه. '
        : 'قلب‌هات کامله. ') + 'هر جواب اشتباه یک قلب کم می‌کنه و هر ۳ ساعت یکی برمی‌گرده.';
      box.querySelector('.kp-hp-msg').textContent = hpAd.msg;
      var can = n <= HP_MAX - HP_AD && ads > 0;
      adBtn.style.display = n >= HP_MAX ? 'none' : '';
      adBtn.disabled = hpAd.pending || !can;
      adBtn.classList.toggle('busy', hpAd.pending);
      adBtn.textContent = hpAd.pending ? 'در حال آماده‌کردن تبلیغ…'
        : !ads ? 'تبلیغ‌های امروزت تموم شد'
        : !can ? 'تبلیغ وقتی ' + fa(HP_MAX - HP_AD) + ' قلب یا کمتر داری'
        : 'دیدن تبلیغ: ' + fa(HP_AD) + ' قلب (امروز ' + fa(ads) + ' بار)';
      xBtn.textContent = !opts.resume ? 'بستن' : n ? 'ادامه‌ی آزمون' : 'خروج از آزمون';
    };
    adBtn.addEventListener('click', hpRequestAd);
    xBtn.addEventListener('click', function () {
      var go = hpCount() > 0;
      hpClose();
      if (!opts.resume) return;
      if (go) opts.resume(); else hpExitQuiz();
    });
    /* Android back (and a forced screen change) */
    window.__kiaraCloseLeave = function () {
      hpClose();
      if (opts.resume) setTimeout(hpExitQuiz, 0);
      return true;
    };
    if (!hpAd.pending) hpAd.msg = '';
    box._tick = setInterval(function () { box._paint(); hpPaint(); }, 1000);
    box._paint();
  }
  function hpAdEnd(msg) {
    hpAd.pending = false; hpAd.shown = false; hpAd.msg = msg;
    clearTimeout(hpAd.t);
    if (hpBox) hpBox._paint();
  }
  function hpRequestAd() {
    if (hpAd.pending || hpAdsLeft() <= 0 || hpCount() > HP_MAX - HP_AD) return;
    var nat = window.KiaraNative;
    if (!nat || !nat.showRewardedAd) return hpAdEnd('تبلیغ روی این نسخه در دسترس نیست.');
    if (window.navigator && navigator.onLine === false)
      return hpAdEnd('اینترنت وصل نیست؛ وصل شو و دوباره بزن.');
    hpAd.pending = true; hpAd.shown = false; hpAd.msg = '';
    hpAd.t = setTimeout(function () {
      if (!hpAd.shown) hpAdEnd('تبلیغ آماده نشد؛ کمی بعد دوباره امتحان کن.');
    }, 25000);
    if (hpBox) hpBox._paint();
    try { nat.showRewardedAd(); }
    catch (e) { hpAdEnd('تبلیغ باز نشد؛ دوباره امتحان کن.'); }
  }
  window.KiaraRewarded = function (ev) {
    if (!hpAd.pending) return;
    if (ev === 'shown') { hpAd.shown = true; clearTimeout(hpAd.t); return; }
    if (ev === 'rewarded') { hpReward(); hpAdEnd(fa(HP_AD) + ' قلب گرفتی!'); return; }
    hpAdEnd(ev === 'skipped' ? 'تبلیغ رو تا آخر ندیدی، برای همین قلبی اضافه نشد.'
      : 'الان تبلیغی موجود نیست؛ کمی بعد دوباره امتحان کن.');
  };

  /* startQuiz asks first (placement never costs or needs hearts) */
  KL.heartsGate = function () {
    if (placement || hpCount() > 0) return true;
    hpOpen();
    return false;
  };
  /* qAdvance asks before the next question; the last one just finishes */
  KL.heartsHold = function (last, resume) {
    if (placement || last || hpCount() > 0 || !document.body) return false;
    hpOpen({resume: resume});
    return true;
  };
  KL.hearts = {count: hpCount, adsLeft: hpAdsLeft, open: hpOpen, paint: hpPaint, merge: hpMerge};
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest && e.target.closest('[data-hp-open]');
    if (t) hpOpen();
  });
  if (document.body) { setTimeout(hpPaint, 0); setInterval(hpPaint, 15000); }

  KL.quizSize = function (words) { return Math.min(placement ? 12 : TEST_Q, words.length); };
  KL.isPlacement = function () { return placement; };
  KL.onAnswer = function (q, ok) {
    if (!q) return;
    if (!placement) recordActivity();
    qlog.push({w: q.w, ok: ok});
    var x = ST.w[q.w];
    /* bot recordMistake: due pulled to today, ease untouched. On a passed
       unit this flips its tick to ❌ until the mistakes test is passed */
    if (x && !ok && !placement) x.d = Math.min(x.d || today(), today());
    /* placement is a diagnostic — unseen bank words are not «mistakes» to review */
    if (!ok && !placement) { addMistake(q.w); hpLose(); }
    fx(ok ? 'ok' : 'bad');
    dirty();
  };
  /* v0.8.0 learning gate + v0.9.0 bot alignment:
     - unit test (immediate, 10Q, pass >= 7): pass earns ✅⭐ and forgives the
       unit's mistakes; fail leaves ❌. Hearts do not decide a test's result.
     - mistakes test (pass >= 70%): the ONLY way a ❌ tick returns; forgives
       the tested words. Fail forgives nothing.
     - ordinary quiz: completed pays «learned»/SM-2 advance for
       correct answers and forgives their mistakes — except tick-blockers
       (words of a passed unit), which only the mistakes test forgives. */
  KL.onQuizDone = function (okN, total, coins) {
    if (placement) {
      lastPlacement = true; lastKind = 'placement';
      /* placement is diagnostic and pays no coins: result screen must
         not promise the prototype's uncapped qcoin (was «۱۴۴ سکه») */
      setTimeout(function () {
        var qs = document.getElementById('q-score');
        if (qs) qs.textContent = fa(okN) + ' از ' + fa(total) + ' درست';
        var qc = document.getElementById('q-coin');
        if (qc) qc.textContent = '+' + fa(0);
      }, 60);
      finishPlacement(); refreshSoon(); qlog = []; dirty(); return;
    }
    lastPlacement = false;
    /* Adivery interstitial at the result break only; native side caps
       frequency (not first minute, max once per 3 minutes). */
    setTimeout(function () {
      try {
        if (window.KiaraNative && KiaraNative.maybeShowInterstitialAd)
          KiaraNative.maybeShowInterstitialAd();
      } catch (e) {}
    }, 1500);
    /* running out of hearts holds the quiz before its next question, so
       a quiz that reaches this point was finished */
    var completed = true;
    var kind0 = qkind;
    var pays = kind0 !== 'quiz' || completed;
    var coinAward = pays ? quizCoinAward(coins) : 0;
    /* result screen must promise only what was actually paid (daily cap
       / hearts rule can make it 0 while prototype shows uncapped coins) */
    setTimeout(function () {
      var qs = document.getElementById('q-score');
      if (qs) qs.textContent = fa(okN) + ' از ' + fa(total) + ' درست · ' + fa(coinAward) + ' سکه';
      var qc = document.getElementById('q-coin');
      if (qc) qc.textContent = '+' + fa(coinAward);
    }, 60);
    if (pays) {
      ST.quizzes++;
      if (window.KDiag) KDiag('quiz.finish', true, 'ok', {score: okN, total: total, passed: okN >= 7});
      if (total >= 10 && okN === total) ST.perfect++;
      var h = new Date().getHours();
      if (h >= 22 || h < 4) ST.night++;
      day().q++;
    }
    if (quizFromLesson) sess.tested = true;
    var fresh = 0, need = Math.ceil(7 * total / 10), kind = qkind;
    lastKind = kind; qkind = 'quiz';
    lastFromLesson = quizFromLesson; quizFromLesson = false;
    var award = pays ? quizXpAward(okN) : 0;
    if (kind === 'unit' && sess.unit) {
      var pass = total > 0 && okN >= need;
      var wasPassed = !!(ST.u[sess.unit.lesson] && ST.u[sess.unit.lesson].p === 1);
      /* a re-test of an already-passed unit never un-passes it */
      /* re-test keeps the ORIGINAL pass date/score: refreshing t
         would let sync cleanup forgive a later tick-blocker */
      ST.u[sess.unit.lesson] = wasPassed ? ST.u[sess.unit.lesson]
        : {p: pass ? 1 : 0, s: okN, t: today()};
      if (pass) {
        sess.unit.all.forEach(function (c) {
          fresh += promote(c[0], c[1]);
          /* first pass forgives the unit's mistakes; a re-pass must not
             forgive a later tick-blocker — only the mistakes test does */
          if (!wasPassed && !isTickBlocker(c[0], sess.unit.lesson)) forgiveMistake(c[0]);
        });
        var stillX = sess.unit.all.some(function (c) { return !!ST.m[c[0]]; });
        later((stillX ? '🎉 آزمون درس قبول شدی: ' : '🎉✅⭐ آزمون درس قبول شدی: ') +
          fa(okN) + ' از ' + fa(total) +
          (stillX ? '؛ تیک ❌ با آزمون اشتباهات برمی‌گرده' : '') +
          ' · +' + fa(award) + ' XP', 500);
      } else {
        /* failed unit test promotes nothing: browsing the cards and
           even answering some questions right is not «learned» —
           only passing the unit test is (Mohammad 2026-12-29) */
        later('❌ آزمون درس قبول نشدی: ' + fa(okN) + ' از ' + fa(total) +
          ' (قبولی از ' + fa(need) + ')؛ مرور کن و دوباره آزمون بده', 500);
      }
    } else if (kind === 'mistakes') {
      if (total > 0 && okN >= need) {
        mTargets.forEach(function (en) {
          forgiveMistake(en);
          /* a review lapse dropped the word to b:0; passing its mistakes
             test must restore «learned», not just the tick */
          fresh += promote(en);
        });
        /* only the tested words are forgiven: with >10 mistakes the rest
           (and a ❌ tick they block) remain — say so, never claim the
           ticks are back while a blocker is still standing */
        var left = mistakeCount();
        var stillBlocked = Object.keys(ST.m).some(isTickBlocker);
        later('🎉✅⭐ آزمون اشتباهات قبول شدی: ' + fa(okN) + ' از ' + fa(total) +
          (left ? ' · ' + fa(left) + ' اشتباه دیگه مونده' +
            (stillBlocked ? '؛ تیک ❌ هنوز سر جاشه' : '')
            : ' · تیک‌ها برگشتن') + ' · +' + fa(award) + ' XP', 500);
      } else {
        later('❌ آزمون اشتباهات قبول نشدی: ' + fa(okN) + ' از ' + fa(total) +
          ' (قبولی از ' + fa(need) + ')؛ تیک ❌ موند', 500);
      }
    } else {
      qlog.forEach(function (r) {
        if (!completed || !r || !r.w || !r.ok) return;
        fresh += promote(r.w);
        if (!isTickBlocker(r.w)) forgiveMistake(r.w);
      });
      if (completed) {
        if (fresh > 0) later(fa(fresh) + ' واژه به یادگرفته‌ها اضافه شد · +' + fa(award) + ' XP', 500);
        else if (award > 0) later('+' + fa(award) + ' XP', 500);
      } else {
        later('آزمون کامل نشد؛ واژه‌ای به یادگرفته‌ها اضافه نشد', 500);
      }
    }
    refreshSoon();
    qlog = [];
    dirty();
  };

  /* ── mistakes review (v0.8.0) + smart list (2026-12-30) ──
     Mohammad: a smart «اشتباهات من» section in «من» — words answered
     wrong in tests, and marking (نشانک) a word is enough to bring it
     here for review; no separate «بلد نبودم» button. One union list:
     active mistakes first (more misses + more recent = higher), then
     marked-only words (newest mark first). A word both missed and
     marked appears once. Only the ×N mistake chip is shown; marked
     state is already visible from the lit bookmark button. */
  var mquiz = false;
  function smartMistakeList() {
    var byEn = {};
    mistakeList().forEach(function (x) {
      byEn[x[0]] = {en: x[0], fa: x[2] || '', n: x[1].n || 0, t: x[1].t || 0,
        marked: Object.prototype.hasOwnProperty.call(ST.bm, x[0])};
    });
    Object.keys(ST.bm).forEach(function (en) {
      if (byEn[en]) return;
      byEn[en] = {en: en,
        fa: ST.bm[en] || (IX[en] && IX[en].e[2]) || (ST.w[en] && ST.w[en].f) || '',
        n: 0, t: 0, marked: true, mt: ST.bmt[en] || 0};
    });
    return Object.keys(byEn).map(function (en) { return byEn[en]; })
      .sort(function (a, b) {
        if (!!a.n !== !!b.n) return a.n ? -1 : 1;
        if (a.n) return (b.n - a.n) || (b.t - a.t);
        return (b.mt || 0) - (a.mt || 0);
      });
  }
  function mistakeSummary() {
    var list = smartMistakeList();
    var wrong = list.filter(function (x) { return x.n > 0; }).length;
    return {total: list.length, wrong: wrong, marked: list.length - wrong};
  }
  function openMistakes() {
    var list = smartMistakeList();
    if (!list.length) {
      K.toast('هنوز اشتباهی ثبت نشده؛ هر واژه‌ای رو نشانک بزنی میاد اینجا');
      return;
    }
    var sum = mistakeSummary();
    var ws = list.map(function (x) {
      return [x.en, x.fa || '', (IX[x.en] && IX[x.en].lv) || 'A1'];
    });
    K.openTopic('اشتباه‌های من', IMG.xmark,
      fa(sum.wrong) + ' اشتباه در آزمون‌ها · ' + fa(sum.marked) +
      ' واژه‌ی نشان‌شده؛ مرور کن و با آزمون ازشون بگذر', ws);
    setTimeout(function () {
      var byEn = {};
      list.forEach(function (x) { byEn[x.en] = x; });
      $$('#t-list .trowi').forEach(function (row) {
        var b = row.querySelector('.tw b');
        if (!b) return;
        var x = byEn[b.textContent.trim()];
        if (!x) return;
        var sb = row.querySelector('.tsb');
        function chip(text) {
          var c = document.createElement('i');
          c.className = 'mchip'; c.textContent = text;
          if (sb) row.insertBefore(c, sb); else row.appendChild(c);
        }
        if (x.n) chip('×' + fa(x.n));
      });
    }, 0);
  }
  /* startQuiz can refuse to build (pool too small / duplicate meanings)
     and stay on the current screen: the kind/placement flags set before
     the call must not leak into the next unrelated quiz */
  function quizEntered() {
    var q = $('#scr-quiz'), d = $('#q-done');
    /* q-done still showing = a restart from the result screen whose
       build failed; the quiz screen alone would read as entered */
    return !!(q && q.classList && q.classList.contains('on') &&
      !(d && d.classList && d.classList.contains('on')));
  }
  function startMistakesQuiz() {
    if (mistakeCount()) {
      /* the mistakes test is the only way a ❌ tick is forgiven */
      mquiz = true; qkind = 'mistakes'; qlog = [];
      K.startQuiz(null, 'آزمون اشتباهات');
      if (!quizEntered()) { mquiz = false; qkind = 'quiz'; qlog = []; }
      return;
    }
    /* no active mistakes: review the marked words with an ordinary
       quiz over exactly those words (marking was enough to queue them) */
    var marked = smartMistakeList().filter(function (x) { return x.fa; })
      .slice(0, TEST_Q).map(function (x) { return [x.en, x.fa]; });
    if (marked.length < 4) {
      K.toast(marked.length
        ? 'برای آزمون مرور دست‌کم ۴ واژه‌ی نشان‌شده لازم است'
        : 'هنوز اشتباهی ثبت نشده؛ هر واژه‌ای رو نشانک بزنی میاد اینجا');
      return;
    }
    qkind = 'quiz'; qlog = []; quizFromLesson = false;
    K.startQuiz(marked, 'آزمون مرور نشان‌ها');
  }
  function startLessonQuiz() {
    /* immediate unit test: 10 questions sampled from the whole 20-word unit */
    var src = sess.unit ? sess.unit.all : (sess.words || []);
    var ws = src.map(function (w) { return [w[0], w[1]]; });
    if (ws.length < 4) { K.toast('اول درس رو کامل ببین، بعد آزمونش'); return; }
    qkind = sess.unit ? 'unit' : 'quiz'; qlog = []; quizFromLesson = true;
    K.startQuiz(ws, 'آزمون درس');
    if (!quizEntered()) { qkind = 'quiz'; quizFromLesson = false; qlog = []; }
  }
  /* called by the quiz-override patch inside startQuiz: builds the whole
     mistakes-only quiz (targets = mistakes, distractors = level bank) */
  /* smart quick test (Mohammad 2026-12-30): prioritise hard words —
     previously wrong (history + active mistakes), marked, low ease/box,
     and due/upcoming review — with a little jitter so repeats vary.
     The question card already notes «این لغت رو قبلاً N بار اشتباه
     کرده بودی» from the same history. */
  function smartQuickTargets() {
    var t = today();
    return Object.keys(ST.w).map(function (en) {
      var w = ST.w[en];
      var faText = (IX[en] && IX[en].e[2]) || w.f || '';
      if (!faText) return null;
      var score = Math.random() * 2;
      score += ((ST.h && ST.h[en]) || 0) * 3;
      if (ST.m[en]) score += 5 + ST.m[en].n * 2;
      if (Object.prototype.hasOwnProperty.call(ST.bm, en)) score += 4;
      if (w.d <= t) score += 5; else if (w.d === t + 1) score += 3;
      else if (w.d === t + 2) score += 1;
      score += Math.max(0, 2.5 - (w.e || 2.5)) * 4;
      score += Math.max(0, 3 - (w.b || 0));
      score += (w.lp || 0) * 2;
      return {en: en, fa: faText, score: score};
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score; });
  }
  function buildQuestions(targets) {
    var seenM = {};
    targets.forEach(function (t2) { seenM[t2[1]] = 1; });
    var extra = [], pos = currentPos();
    for (var u = 1; u <= 30 && extra.length < 24; u++) {
      unitEntries(pos.book, u).forEach(function (e) {
        if (extra.length < 24 && !seenM[e.fa]) {
          seenM[e.fa] = 1; extra.push([e.lemma, e.fa]);
        }
      });
    }
    var pool = targets.concat(extra);
    return targets.map(function (t2) {
      var wrong = [];
      var cand = pool.slice().sort(function () { return Math.random() - 0.5; });
      cand.forEach(function (o) {
        if (o[0] !== t2[0] && o[1] !== t2[1] && wrong.length < 3 && wrong.indexOf(o[1]) < 0) wrong.push(o[1]);
      });
      var opts = [[t2[1], 1]];
      wrong.forEach(function (x) { opts.push([x, 0]); });
      return {w: t2[0], opts: opts};
    }).filter(function (q) { return q.opts.length >= 4; });
  }
  KL.quizOverride = function (words, title) {
    if (!mquiz) {
      if (words || placement || qkind !== 'quiz' ||
          (title && title !== 'آزمون سریع')) return null;
      var seenFa = {}, smart = [];
      smartQuickTargets().forEach(function (x) {
        if (smart.length < TEST_Q && !seenFa[x.fa]) {
          seenFa[x.fa] = 1; smart.push([x.en, x.fa]);
        }
      });
      if (smart.length < 4) return null;
      var qs = buildQuestions(smart);
      return qs.length >= 4 ? qs : null;
    }
    mquiz = false;
    var targets = mistakeList().slice(0, TEST_Q).map(function (x) { return [x[0], x[2]]; })
      .filter(function (t2) { return t2[1]; });
    if (!targets.length) { qkind = 'quiz'; return null; }
    mTargets = targets.map(function (t2) { return t2[0]; });
    return buildQuestions(targets);
  };
  var placementLv = {};
  function startPlacement() {
    var pool = []; placementLv = {};
    LV.forEach(function (lv) {
      var list = (K.KBW[lv] || []).slice(0, 400), got = 0, tries = 0;
      /* exactly 2 distinct words (and meanings) per level: a duplicate
         draw used to leave the level with 1 question, and finishPlacement
         then read it as «<2 correct» and placed the user a level low */
      while (got < 2 && list.length && tries++ < 200) {
        var e = list[Math.floor(Math.random() * list.length)];
        if (e && !pool.some(function (p) { return p[0] === e[0] || p[1] === e[2]; })) {
          pool.push([e[0], e[2]]); placementLv[e[0]] = lv; got++;
        }
      }
    });
    placement = true; qlog = [];
    K.startQuiz(pool, 'تعیین سطح');
    if (!quizEntered()) { placement = false; qlog = []; }
  }
  function finishPlacement() {
    placement = false;
    var ok = {};
    /* score by the level each question was sampled from, not IX band
       (book words carry book CEFR, which misattributed most answers) */
    qlog.forEach(function (r) {
      var lv = placementLv[r.w] || (IX[r.w] && IX[r.w].lv);
      if (lv && r.ok) ok[lv] = (ok[lv] || 0) + 1;
    });
    var start = 'C2';
    for (var i = 0; i < LV.length; i++) if ((ok[LV[i]] || 0) < 2) { start = LV[i]; break; }
    if (ST.lvl !== start) { ST.lvl = start; stampPts('lvl'); }
    /* placement only suggests; it never skips book units or fabricates
       progress — the lesson sequence is the bot's, from جلد ۱ یونیت ۱ */
    var suggestBook = {A1: 1, A2: 1, B1: 3, B2: 4, C1: 6, C2: 6}[start];
    later('سطح پیشنهادی تو: ' + start + ' (حدود ' + bookLabel(suggestBook) +
      ' کتاب) — درس‌ها به ترتیب کتاب پیش می‌رن', 900);
  }

  /* «دوباره» must build a FRESH quiz. The prototype replayed the exact
     same questions (answers just seen), so a failed unit/mistakes test
     could be passed from memory and earn ✅⭐/forgiveness unearned. */
  function restartQuiz() {
    qlog = [];
    if (lastPlacement) { startPlacement(); return; }
    if (lastKind === 'unit' && sess.unit) { startLessonQuiz(); return; }
    if (lastKind === 'mistakes') {
      if (mistakeCount()) startMistakesQuiz();
      else { K.toast('اشتباهی نمونده؛ آفرین!'); K.go('home'); }
      return;
    }
    if (lastFromLesson && sess.words && sess.words.length >= 4) { startLessonQuiz(); return; }
    qkind = 'quiz';
    K.startQuiz(null, 'آزمون سریع');
  }

  function savedCount() {
    var seen = {};
    Object.keys(ST.bm).forEach(function (en) { seen[en] = 1; });
    Object.keys(ST.aw).forEach(function (en) { seen[en] = 1; });
    return Object.keys(seen).length;
  }
  /* ── bookmarks + saved words ── */
  /* a bookmark whose meaning is '' (unknown/synced word) is still a
     bookmark: truthiness made it invisible in isBm and impossible to
     toggle off (every tap re-added it) */
  function hasBm(en) { return Object.prototype.hasOwnProperty.call(ST.bm, en); }
  KL.isBm = function (en) { return hasBm(normWord(en)); };
  function toggleBm(en, f) {
    en = normWord(en);
    if (!en) return;
    if (hasBm(en)) { delete ST.bm[en]; ST.del.bm[en] = Date.now(); }
    else {
      ST.bm[en] = f || (IX[en] ? IX[en].e[2] : '');
      ST.bmt[en] = Date.now();
    }
    dirty(); refreshSoon();
  }
  function openSaved() {
    var ws = Object.keys(ST.bm).map(function (en) { return [en, ST.bm[en], IX[en] ? IX[en].lv : 'A1']; });
    Object.keys(ST.aw).forEach(function (en) {
      if (!hasBm(en)) ws.push([en, ST.aw[en], (ST.w[en] && ST.w[en].l) || 'A1']);
    });
    if (!ws.length) { K.toast('هنوز واژه‌ای ذخیره نکردی؛ روی نشانک کارت بزن'); return; }
    var ic = $('#w-saved .vic');
    K.openTopic('واژه‌های ذخیره‌شده', ic ? ic.src : null, 'واژه‌هایی که نشان کردی و خودت اضافه کردی', ws);
    /* manual words get a delete button in the saved list (same round
       soft-button language as speaker/bookmark); bookmarks alone are
       removed with the bookmark button, as before */
    setTimeout(function () {
      $$('#t-list .trowi').forEach(function (row) {
        var b = row.querySelector('.tw b');
        if (!b || row.querySelector('.tdel')) return;
        var en = normWord(b.textContent);
        if (!ST.aw[en]) return;
        var del = document.createElement('button');
        del.className = 'tdel'; del.type = 'button';
        del.setAttribute('aria-label', 'حذف واژه‌ی دستی ' + en);
        del.textContent = '×';
        row.appendChild(del);
      });
    }, 0);
  }
  function deleteManual(en) {
    en = normWord(en);
    if (!en || !Object.prototype.hasOwnProperty.call(ST.aw, en)) return false;
    ST.del.aw[en] = Date.now();   /* tombstone: sync must not resurrect it */
    purgeManual(en);
    dirty(); refreshSoon();
    K.toast('«' + en + '» حذف شد');
    return true;
  }
  /* add your own word (bot lookup/add): type «apple = سیب» in search.
     It enters learning at once (SM-2 interval 1, due tomorrow, +10 XP). */
  function addManual(en, faText, pos) {
    en = normWord(en); faText = String(faText || '').trim();
    if (!en || badKey(en) || !faText) return false;
    if (en.length > 60 || faText.length > 200) {
      K.toast('واژه یا معنی‌اش خیلی طولانیه'); return false;
    }
    var isNew = !ST.w[en], t = today(), x = IX[en];
    var wasDeleted = !!ST.del.aw[en];
    ST.aw[en] = faText;
    if (hasBm(en)) ST.bm[en] = (x && x.src === 'book') ? x.e[2] : faText;
    ST.awt[en] = Date.now();   /* re-adding after a deletion beats its tombstone */
    if (pos) ST.awp[en] = pos;
    else if (x && x.e[1]) ST.awp[en] = x.e[1];
    if (isNew) {
      ST.w[en] = {b: 1, d: t + 1, l: (x && x.lv) || ST.lvl,
        f: (x && x.src === 'book') ? x.e[2] : faText, t: t, e: 2.5, iv: 1, rp: 1, lp: 0, lr: t, mn: 1};
      /* invented words must not farm the economy: manual XP and daily-goal
         credit are capped at 3 words/day (adding itself stays unlimited),
         and a delete/re-add cycle never pays again on a later day */
      if (!wasDeleted) {
        var dx = day(); dx.ml = (dx.ml || 0) + 1;
        if (dx.ml <= 3) { dx.l++; addXp(10); }
      }
      recordActivity(); goalCheck();
    } else if (!(x && x.src === 'book')) {
      ST.w[en].f = faText;   // canonical book meaning is never overwritten
    }
    dirty(); refreshSoon();
    K.toast(isNew ? '«' + en + '» به لغت‌هات اضافه شد'
      : '«' + en + '» از قبل بود؛ معنی‌اش به‌روز شد');
    return true;
  }

  /* ── search (words tab) ── */
  function search(q) {
    q = (q || '').trim();
    if (!q) return;
    var add = q.match(/^([A-Za-z][A-Za-z' -]*)\s*[=:]\s*(.+)$/);
    if (add && /[\u0600-\u06FF]/.test(add[2])) { addManual(add[1], add[2]); return; }
    var qf = normFa(q), ci = -1;
    /* a query of only tatweel/diacritics/ZWNJ normalises to '': every
       meaning «contains» it, so search returned the first 80 words as
       if they matched */
    if (!qf) { K.toast('چیزی پیدا نشد؛ برای افزودن بنویس: word = معنی'); return; }
    /* exact collection name only: a substring match hijacked word search
       («سلام» opened the «سلامت» collection, «غذا»/«کار»/«خانه» likewise) */
    K.KBCOLLS.forEach(function (n, i) { if (ci < 0 && normFa(n) === qf) ci = i; });
    if (ci >= 0 && K.DISCOVER[ci]) { K.openTopic(K.DISCOVER[ci].n, K.DISCOVER[ci].img, ''); return; }
    var ql = normWord(q), out = [], seen = {};
    /* exact matches first, BEFORE the 80 cap: insertion-order capping
       dropped the exact pronoun «i» from its own search */
    Object.keys(ST.aw).forEach(function (en) {
      if (en === ql || normFa(ST.aw[en]) === qf) { seen[en] = 1; out.push([en, ST.aw[en], ST.lvl]); }
    });
    Object.keys(IX).forEach(function (en) {
      if (seen[en]) return;
      var x = IX[en];
      if (en === ql || normFa(x.e[2]) === qf) {
        seen[en] = 1; out.push([en, x.e[2], x.lv]);
      }
    });
    Object.keys(ST.aw).forEach(function (en) {
      if (seen[en]) return;
      if (en.indexOf(ql) === 0 || normFa(ST.aw[en]).indexOf(qf) >= 0) { seen[en] = 1; out.push([en, ST.aw[en], ST.lvl]); }
    });
    /* canonical book + selected first, then supplementary CEFR extras */
    Object.keys(IX).forEach(function (en) {
      if (out.length >= 80 || seen[en]) return;
      var x = IX[en];
      if (en.indexOf(ql) === 0 || normFa(x.e[2]).indexOf(qf) >= 0) {
        seen[en] = 1; out.push([en, x.e[2], x.lv]);
      }
    });
    /* exact lookup first (English or Persian), then the rest */
    out.sort(function (a, b) {
      var ea = (a[0].toLowerCase() === ql || normFa(a[1]) === qf) ? 0 : 1;
      var eb = (b[0].toLowerCase() === ql || normFa(b[1]) === qf) ? 0 : 1;
      return ea - eb;
    });
    if (!out.length) { K.toast('چیزی پیدا نشد؛ برای افزودن بنویس: word = معنی'); return; }
    K.openTopic('«' + q + '»', null, fa(out.length) + ' نتیجه برای جست‌وجوی تو', out);
  }
  var vin = $('#scr-words .vinput'), lastQ = '', lastQt = 0;
  if (vin) {
    vin.setAttribute('enterkeyhint', 'search');
    vin.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.keyCode !== 13) return;
      e.preventDefault();
      var q = vin.value.trim();
      if (!q || (q === lastQ && Date.now() - lastQt < 800)) return;
      lastQ = q; lastQt = Date.now();
      vin.blur();
      search(q);
    });
  }

  /* ── cards: bookmark state + automatic meaning ── */
  var flipT = 0;
  KL.afterCard = function (kind, w, el) {
    clearTimeout(flipT);
    if (!w) return;
    var ex = $(kind === 'l' ? '#l-ex' : '#r-ex');
    if (ex) ex.dir = /[\u0600-\u06FF]/.test(ex.textContent) ? 'rtl' : 'ltr';
    if (kind === 'l') { var bm = $('#l-bm'); if (bm) bm.classList.toggle('on', !!ST.bm[w[0]]); }
    if (ST.set.auto) {
      flipT = setTimeout(function () { if (el && el.offsetParent !== null) el.classList.add('flip'); }, 2600);
    }
  };

  /* ── reminder / settings / profile screens ── */
  function remDays() { return $$('#scr-remind .mdays button'); }
  function applyRem() {
    var tg = $$('#scr-remind .mtoggle');
    if (tg[0]) tg[0].classList.toggle('on', !!ST.rem.on);
    if (tg[1]) tg[1].classList.toggle('on', !!ST.rem.smart);
    var eff = effectiveRem(), tFa = remTimeText(eff);
    $$('#scr-remind .mtime').forEach(function (c) { c.classList.toggle('on', lat(c.getAttribute('data-t')) === ST.rem.t); });
    txt($('#m-rem-time'), tFa);
    var remDayN = ST.rem.days.filter(Boolean).length;
    txt($('#m-rem-sub'), !ST.rem.on ? 'یادآور خاموش است'
      : eff.smart ? 'زمان هوشمند · حدود ساعت ' + tFa
      : ST.rem.smart ? 'زمان هوشمند بعد از چند فعالیت فعال می‌شود؛ فعلاً ساعت ' + tFa
      /* «هر روز» only when all 7 days are actually selected */
      : remDayN >= 7 ? 'هر روز ساعت ' + tFa
      : fa(remDayN) + ' روز در هفته ساعت ' + tFa);
    remDays().forEach(function (b, i) { b.classList.toggle('on', !!ST.rem.days[i]); });
    txt($('#m-rem-days'), fa(ST.rem.days.filter(Boolean).length) + ' روز فعال است');
  }
  var remDiagDone = false;
  function syncRem(fromUser) {
    if (!N || !N.setReminder) return;
    /* Reminder deliverability proof for diag, once per load: an "on"
       reminder Android cannot show (permission/channel/app toggle)
       must be visible to Kiara without the user testing anything. */
    if (ST.rem.on && !remDiagDone && N.reminderStatus) {
      remDiagDone = true;
      try {
        var rs = String(N.reminderStatus() || 'unknown');
        if (window.KDiag) KDiag('reminder.state', rs === 'ok', rs, {});
      } catch (e) {}
    }
    var hm = String(ST.rem.t).split(':'), h = parseInt(hm[0], 10), m = parseInt(hm[1], 10);
    var days = DAYS_EN.filter(function (_, i) { return !!ST.rem.days[i]; }).join(',');
    var sh = ST.rem.smart ? smartHour() : null;
    try { N.setReminder(!!ST.rem.on, isNaN(h) ? 20 : h, isNaN(m) ? 0 : m, days,
      !!ST.rem.smart, !!fromUser, sh == null ? -1 : sh); } catch (e) {}
  }
  function readRem() {
    var wasOn = !!ST.rem.on, beforeRem = JSON.stringify(ST.rem);
    var tg = $$('#scr-remind .mtoggle'), c = $('#scr-remind .mtime.on');
    ST.rem = {
      on: !!(tg[0] && tg[0].classList.contains('on')),
      smart: !!(tg[1] && tg[1].classList.contains('on')),
      t: c ? lat(c.getAttribute('data-t')) : ST.rem.t,
      days: remDays().map(function (b) { return b.classList.contains('on') ? 1 : 0; })
    };
    if (ST.rem.on && !ST.rem.days.some(Boolean)) {
      ST.rem.days = [1,1,1,1,1,1,0];
      K.toast('حداقل یک روز برای یادآور انتخاب کن');
    }
    if (JSON.stringify(ST.rem) !== beforeRem) stampPts('rem');
    dirty(); syncRem(!wasOn && ST.rem.on); applyRem(); refreshSoon();
  }
  function applySet() {
    var tg = $$('#scr-settings .mtoggle');
    if (tg[0]) tg[0].classList.toggle('on', !!ST.set.sound);
    if (tg[1]) tg[1].classList.toggle('on', !!ST.set.auto);
    $$('#scr-settings .mseg button').forEach(function (b, i) { b.classList.toggle('on', i === ST.set.rate); });
    txt($('#s-edit .val'), ST.name || 'زبان‌آموز');
    txt($('#s-bmk .val'), fa(savedCount()) + ' واژه');
    if (N && N.appVersion) { try { txt($('#scr-settings .val[dir="ltr"]'), N.appVersion()); } catch (e) {} }
  }
  function readSet() {
    var beforeSet = JSON.stringify(ST.set);
    var tg = $$('#scr-settings .mtoggle');
    ST.set.sound = !!(tg[0] && tg[0].classList.contains('on'));
    ST.set.auto = !!(tg[1] && tg[1].classList.contains('on'));
    $$('#scr-settings .mseg button').forEach(function (b, i) { if (b.classList.contains('on')) ST.set.rate = i; });
    if (JSON.stringify(ST.set) !== beforeSet) stampPts('set');
    dirty();
  }
  /* Default avatar: faceless character, black hair, yellow clothes
     (Mohammad 2026-12-29). Uploaded photo replaces it everywhere. */
  var AVA_DEFAULT = 'kiara-avatar-default.png';
  function validPhoto(s) {
    return typeof s === 'string' && s.length <= 900000 &&
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
  }
  function avatarSrc() { return validPhoto(ST.photo) ? ST.photo : AVA_DEFAULT; }
  KL.avatarSrc = avatarSrc;
  KL.hasPhoto = function () { return validPhoto(ST.photo); };
  KL.setPhoto = function (dataUrl) {
    if (dataUrl && !validPhoto(dataUrl)) return false;
    ST.photo = dataUrl || '';
    ST.av = 0;
    stampPts('profile'); stampPts('photo'); dirty(); applyAvatar(); refreshSoon();
    return true;
  };
  function applyAvatar() {
    var src = avatarSrc();
    ['#scr-profile .pava', '#scr-edit .eava2'].forEach(function (sel) {
      var el = $(sel); if (el && el.getAttribute && el.getAttribute('src') !== src) el.src = src;
    });
    var nav = document.querySelector('.nitem[data-scr="profile"]');
    if (nav) {
      nav.classList.toggle('has-photo', validPhoto(ST.photo));
      var im = nav.querySelector('.kclay img');
      if (im && im.getAttribute && im.getAttribute('src') !== src) im.src = src;
    }
  }
  function applyEdit() {
    var n = $('#e-name');
    /* never leave the prototype's demo name/phone in a real profile */
    if (n) { n.value = ST.name || ''; n.placeholder = 'نام نمایشی'; }
    var p = $('#e-phone');
    if (p) { p.value = ST.phone || ''; p.placeholder = '۰۹۱۲ ۰۰۰ ۰۰۰۰'; }
  }
  function applyMy() {
    /* my:null = never chosen: empty shelf. The prototype's invented
       سفر+مکالمه defaults must not become the user's collections
       (keep ST.my null so sync does not treat it as a deliberate []). */
    var my = Array.isArray(ST.my) ? ST.my : [];
    K.MYCOLLS.length = 0;
    my.forEach(function (n) {
      var d = K.DISCOVER.filter(function (x) { return x.n === n; })[0];
      if (d) K.MYCOLLS.push({n: d.n, c: d.c, img: d.img});
    });
    K.renderMy(); K.renderColls();
  }
  function applyGoal() {
    var p = $('#scr-goal .gpick[data-n="' + ST.goal + '"]');
    if (p) { p.click(); return; } // prototype handler updates estimate + subtitle
    /* synced goal outside the picker (e.g. 12): show it honestly and
       deselect the prototype default, or save silently overwrites it */
    $$('#scr-goal .gpick').forEach(function (b) { b.classList.remove('on'); });
    txt($('#g-sub'), 'هدف فعلی تو: ' + fa(ST.goal) + ' واژه در روز');
  }
  function share() {
    /* same text+link as the Compose settings share; in the web build
       actually share/copy it — never claim a copy that did not happen */
    var url = 'https://myket.ir/app/com.kiaraen.app';
    try { if (N && N.storeUrl) url = N.storeUrl(); } catch (e) {}
    var msg = 'کیارا — یادگیری انگلیسی با روش تکرار فاصله‌دار:\n' + url;
    if (N && N.share) { try { N.share(msg); return; } catch (e) {} }
    if (navigator.share) {
      navigator.share({text: msg}).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(msg).then(function () {
        K.toast('متن معرفی kiara کپی شد');
      }, function () { K.toast('کپی نشد؛ لینک: ' + url); });
      return;
    }
    K.toast('لینک kiara: ' + url);
  }
  function rate() {
    if (N && N.rate) { try { N.rate(); return; } catch (e) {} }
    K.toast('ممنون از حمایتت!');
  }

  /* ── taps: actions the prototype only faked ── */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    function hit(s) { return t.closest(s); }
    function stop() { e.stopPropagation(); e.preventDefault(); }
    if (hit('#l-know')) lastAct = 'know';
    else if (hit('#l-later')) lastAct = 'later';
    else if (hit('#r-ok')) lastAct = 'ok';
    else if (hit('#r-tom')) lastAct = 'tom';
    else if (hit('#l-bm')) { var lw = K.learnWord(); if (lw) toggleBm(lw[0], lw[1]); }
    else if (hit('.tdel')) {
      stop();
      var drow = hit('.trowi'), db = drow && drow.querySelector('.tw b');
      var den = db ? normWord(db.textContent) : '';
      if (den && deleteManual(den)) {
        /* drop the row, its band header if orphaned, and the word from
           the topic pool so learn/quiz cannot re-promote a deleted word */
        var prev = drow.previousElementSibling, next = drow.nextElementSibling;
        drow.remove();
        if (prev && prev.classList.contains('tband') &&
            (!next || next.classList.contains('tband'))) prev.remove();
        var tp = K.topic && K.topic();
        if (tp && Array.isArray(tp.words))
          for (var di = tp.words.length - 1; di >= 0; di--)
            if (normWord(tp.words[di][0]) === den) tp.words.splice(di, 1);
        var left = $$('#t-list .trowi').length;
        txt($('#t-count'), fa(left) + ' واژه');
        if (!left) K.go('words');
      }
    }
    else if (hit('.tbm')) {
      var row = hit('.trowi');
      if (row) {
        var b = row.querySelector('.tw b'), s = row.querySelector('.tw span');
        toggleBm(b && b.textContent.trim(), s && s.textContent.trim());
      }
    }
    else if (hit('#w-saved') || hit('#s-bmk')) { stop(); openSaved(); }
    else if (hit('#s-share')) { stop(); share(); }
    else if (hit('#s-rate')) { stop(); rate(); }
    else if (hit('#s-logout')) { stop(); K.toast('فعلاً بدون حساب کار می‌کنی؛ پیشرفتت روی همین گوشی ذخیره می‌شه'); }
    else if (hit('#r-test')) {
      stop();
      if (N && N.testReminder) {
        try {
          var sent = N.testReminder();
          K.toast(sent === false
            ? 'اجازهٔ اعلان رو بده تا یادآور آزمایشی بیاد'
            : 'یادآور آزمایشی فرستاده شد');
        } catch (x) { K.toast('یادآور آزمایشی فرستاده نشد'); }
      } else {
        /* web build has no notification bridge — say so, do not fake it */
        K.toast('یادآور فقط در اپ اندروید کار می‌کند');
      }
    }
    else if (hit('#h-learned')) { stop(); K.go('progress'); }
    else if (hit('#h-mistakes-pill')) { stop(); startMistakesQuiz(); }
    else if (hit('#h-mistakes')) { stop(); openMistakes(); }
    else if (hit('#l-toquiz')) { stop(); startLessonQuiz(); }
    else if (hit('#q-again')) { stop(); restartQuiz(); }
    else if (hit('#h-streak')) { stop(); K.go('goal'); }
    else if (hit('#scr-words .vguide')) { stop(); startPlacement(); }
    else if (hit('#scr-words .vadd')) { stop(); K.go('colls'); }
    else if (hit('#g-save')) {
      var gp = $('#scr-goal .gpick.on');
      if (!gp) { stop(); K.toast('هدفت همون ' + fa(ST.goal) + ' واژه در روز موند'); }
      else {
        ST.goal = parseInt(gp.getAttribute('data-n'), 10) || 10; stampPts('profile');
        goalCheck(); dirty(); refreshSoon();
        if (window.KiaraAuth && KiaraAuth.setDailyGoal) KiaraAuth.setDailyGoal(ST.goal);
      }
    }
    else if (hit('#e-save')) {
      var en = $('#e-name'), ph = $('#e-phone');
      var nm = en ? en.value.trim().slice(0, 60) : ST.name;
      if (nm.length < 2) { stop(); K.toast('نام نمایشی حداقل ۲ حرف باشد'); return; }
      var phone = ph ? ph.value.replace(/[\s\-()]/g, '')
        .replace(/[۰-۹]/g, function (c) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(c); })
        .replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }) : ST.phone;
      if (phone && !/^\+?\d{7,15}$/.test(phone)) {
        stop(); K.toast('شماره موبایل معتبر نیست'); return;
      }
      ST.name = nm;
      if (ph && ST.phone !== phone) { ST.phone = phone; stampPts('phone'); }
      stampPts('profile');
      dirty(); refreshSoon();
      if (window.KiaraAuth && KiaraAuth.setDisplayName) KiaraAuth.setDisplayName(ST.name);
    }
    else if (hit('#scr-edit .eopt')) {
      setTimeout(function () {
        $$('#scr-edit .eopt').forEach(function (o, i) { if (o.classList.contains('on') && ST.av !== i) { ST.av = i; stampPts('profile'); } });
        dirty(); applyAvatar();
      }, 0);
    }
    else if (hit('.clcard')) {
      /* toggling a collection rebuilds the whole grid (renderColls):
         images reload and the page jumped/reloaded under the finger.
         Remember the scroll position and put it back after the rebuild. */
      var collScr = document.querySelector('.kp[data-kp="colls"]') ||
        document.getElementById('scr-colls');
      var collTop = collScr ? collScr.scrollTop : 0;
      var restoreColl = function () {
        if (collScr && Math.abs(collScr.scrollTop - collTop) > 2)
          collScr.scrollTop = collTop;
      };
      requestAnimationFrame(restoreColl);
      setTimeout(restoreColl, 60); setTimeout(restoreColl, 180);
      var beforeMy = Array.isArray(ST.my) ? ST.my.slice() : [];
      setTimeout(function () {
        var nowMy = K.MYCOLLS.map(function (m) { return m.n; }), ts = Date.now();
        beforeMy.forEach(function (n) { if (nowMy.indexOf(n) < 0) ST.del.my[n] = ts; });
        nowMy.forEach(function (n) { if (beforeMy.indexOf(n) < 0) ST.myt[n] = ts; });
        ST.my = nowMy; dirty();
        if (window.KDiag) KDiag('collections.change', true, 'ok', {collections: nowMy.length});
      }, 0);
    }
    else if (hit('#scr-remind')) { setTimeout(readRem, 0); }
    else if (hit('#scr-settings .mtoggle') || hit('#scr-settings .mseg button')) { setTimeout(readSet, 0); }
  }, true);

  /* ── navigation hooks ── */
  var ACTIVE = {learn: 1, review: 1, quiz: 1}, tScr = 'home', t0 = 0;
  function flushTime(hidden) {
    if (tScr && t0) {
      var dt = Math.min(Date.now() - t0, 10 * 60000);
      if (dt > 0) { day().s = (day().s || 0) + Math.round(dt / 1000); dirty(); }
    }
    /* hidden: stop the clock, or a later pagehide credits hidden minutes */
    t0 = hidden ? 0 : (ACTIVE[tScr] ? Date.now() : 0);
  }
  /* plain go() to a session screen with no session behind it showed
     the empty prototype (سوال ۱ از ۵ with no word, ۰ از ۰ topic, empty
     level). Proper entries populate first (startQuiz/openTopic/
     openLevel), so an unpopulated screen means no session: redirect
     to its parent entry instead. */
  function quizHasSession() {
    var done = $('#q-done');
    if (done && done.classList && done.classList.contains('on')) return true;
    var w = $('#q-word'), opts = $('#q-opts');
    return !!(w && (w.textContent || '').trim() &&
      opts && opts.children && opts.children.length >= 2);
  }
  function topicHasSession() {
    var tp = K.topic ? K.topic() : null;
    return !!(tp && tp.words && tp.words.length);
  }
  function levelHasSession() {
    var idx = $('#lv-index'), desc = $('#lv-desc');
    return !!((idx && idx.children && idx.children.length) ||
      (desc && (desc.textContent || '').trim()));
  }
  /* ── «are you sure?» before abandoning a lesson or a test ── */
  var leaveOk = false;
  var LEAVE_FREE = ['quiz', 'login', 'signup', 'forgot', 'reset'];
  function leaveRisk(from, to) {
    if (from === 'learn') {
      if (LEAVE_FREE.indexOf(to) >= 0 || sess.tested) return '';
      if (!Object.keys(sess.graded || {}).length) return '';
      var u = sess.unit && ST.u[sess.unit.lesson];
      if (u && u.p === 1) return '';
      return 'اگه الان خارج بشی، لغت‌هایی که تمرین کردی به «یادگرفته‌ها» اضافه نمی‌شن. ' +
        'باید درس رو تموم کنی و آزمونش رو بدی.';
    }
    if (from === 'quiz' && to !== 'quiz' && LEAVE_FREE.indexOf(to) < 0) {
      var done = $('#q-done');
      if (done && done.classList.contains('on')) return '';
      if (!qlog.length && !quizFromLesson) return '';
      return 'اگه الان خارج بشی، نتیجه این آزمون ثبت نمی‌شه و باید دوباره آزمون بدی.';
    }
    return '';
  }
  function askLeave(msg, onLeave, onStay) {
    if (window.__kiaraCloseLeave) return; /* already asking */
    var box = document.createElement('div');
    box.className = 'kp-crop kp-leave';
    box.innerHTML = '<div class="kp-crop-in" role="alertdialog" aria-modal="true">' +
      '<h2>مطمئنی می‌خوای خارج بشی؟</h2><p></p><div class="kp-crop-btns">' +
      '<button class="kp-btn" data-stay>ادامه می‌دم</button>' +
      '<button class="kp-btn alt" data-leave>بله، خارج می‌شم</button></div></div>';
    box.querySelector('p').textContent = msg;
    document.body.appendChild(box);
    function close(leave) {
      if (!box.parentNode) return false;
      box.parentNode.removeChild(box);
      window.__kiaraCloseLeave = null;
      if (leave) onLeave(); else if (onStay) onStay();
      return true;
    }
    window.__kiaraCloseLeave = function () { return close(false); }; /* Android back = stay */
    box.querySelector('[data-stay]').addEventListener('click', function () { close(false); });
    box.querySelector('[data-leave]').addEventListener('click', function () { close(true); });
  }
  KL.beforeGo = function (scr, push) {
    var cur = $('.scr.on'), from = cur ? cur.id.replace('scr-', '') : '';
    var risk = !leaveOk && from !== scr ? leaveRisk(from, scr) : '';
    if (risk) {
      /* a hash edit already moved the URL off this screen */
      if (push === 'hash') try { history.replaceState(null, '', '#' + from); } catch (e) {}
      askLeave(risk, function () {
        leaveOk = true;
        try { K.go(scr, push === 'hash' ? true : push); } finally { leaveOk = false; }
      }, function () {
        /* back() already popped its target */
        if (push === false && K.stack) K.stack.push(scr);
      });
      return false;
    }
    /* a screen forced on us (signed out) must not leave the question up */
    if (from !== scr && window.__kiaraCloseLeave && !leaveOk) window.__kiaraCloseLeave();
    /* bottom-nav / plain go('words') always lands on the book list,
       never back inside a stale جلد/یونیت drill-down (back, push===false,
       keeps the drill-down place) */
    if (scr === 'words' && push !== false &&
        window.KiaraPages && KiaraPages.resetWords) {
      try { KiaraPages.resetWords(); } catch (e) {}
    }
    if (scr === 'quiz' && push !== 'hash' && !quizHasSession()) return 'home';
    if (scr === 'topic' && !topicHasSession()) return 'colls';
    if (scr === 'level' && !levelHasSession()) return 'words';
    /* leaving the quiz mid-way cancels its kind/placement/qlog — also via
       Back (push===false), or the next unrelated quiz earns the unit tick */
    if (from === 'quiz' && scr !== 'quiz') { placement = false; qkind = 'quiz'; mquiz = false; qlog = []; }
    if (push === 'hash') {
      /* manual hash edit: a plain go() would show the prototype demo /
         a stale payable session. Initialise learn/review like a normal
         entry; #quiz has no session to initialise, so it lands home
         exactly like the reload guard at start-up. */
      if (scr === 'learn')
        return startLearn(from === 'topic' ? 'topic' : from === 'level' ? 'level' : 'main') ? undefined : 'home';
      if (scr === 'review') return startReview() ? undefined : 'home';
      if (scr === 'quiz') {
        placement = false; qkind = 'quiz'; mquiz = false; qlog = [];
        return 'home';
      }
      return undefined;
    }
    if (push === false) return undefined;
    if (scr === 'learn') {
      var pu = pendingUnit; pendingUnit = null;
      return startLearn(pu ? 'unit' : from === 'topic' ? 'topic' : from === 'level' ? 'level' : 'main', pu) ? undefined : false;
    }
    if (scr === 'review') return startReview() ? undefined : false;
    return undefined;
  };
  KL.afterGo = function (scr) {
    flushTime();
    tScr = scr;
    t0 = ACTIVE[scr] ? Date.now() : 0;
    refresh();
  };
  KL.levelDone = function (code) { return (stats().perLv[code] || {}).learned || 0; };
  /* real topic progress: learned (b>=1) among the words on screen — the
     prototype hero shipped a hard-coded «۲۴ واژه مرور شده» for everyone */
  KL.topicDone = function (words) {
    return (words || []).filter(function (en) {
      var x = ST.w[normWord(en)]; return x && x.b >= 1;
    }).length;
  };
  KL.onResume = function () { refresh(); };
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { flushTime(true); flushSave(); }
    else { t0 = ACTIVE[tScr] ? Date.now() : 0; refresh(); }
  });
  /* the 250ms save debounce must not lose the last action on a fast
     reload / tab kill: flush synchronously on the way out */
  if (window.addEventListener) {
    window.addEventListener('pagehide', function () { flushTime(true); flushSave(); });
    window.addEventListener('beforeunload', function () { flushTime(true); flushSave(); });
  }

  /* ── paint real numbers into the approved screens ── */
  var IMG = {};
  function setFill(el, pct) { if (el) el.style.width = Math.max(0, Math.min(100, pct)) + '%'; }
  function lock(el, unlocked, inline) {
    if (!el) return;
    if (inline) { el.style.filter = unlocked ? '' : 'grayscale(1)'; el.style.opacity = unlocked ? '' : '0.45'; }
    else el.classList.toggle('lock', !unlocked);
  }
  var refT = 0;
  function refreshSoon() { clearTimeout(refT); refT = setTimeout(refresh, 0); }
  /* style for the ×N counter chip shown on the mistakes topic list */
  safe(function () {
    var st = document.createElement('style');
    st.textContent =
      '#scr-topic .trowi .mchip{flex:none;align-self:center;min-width:64px;height:52px;padding:0 16px;' +
      'border-radius:999px;background:rgba(226,74,54,.12);color:#C4402C;font-size:26px;font-weight:800;' +
      'display:flex;align-items:center;justify-content:center}' +
      'html.kdark #scr-topic .trowi .mchip{background:rgba(255,120,100,.14);color:#FF9A87}';
    document.head.appendChild(st);
  });
  function refresh() {
    cache = null;
    var s = stats(), t = today(), wk = weekInfo(), x = dayGet(t) || {l: 0, r: 0, q: 0, s: 0};
    if (s.streak > (ST.best || 0)) { ST.best = s.streak; save(); }
    var lv = ST.lvl, pos = s.pos, pl = s.per[pos.book] || {learned: 0, total: 600, unitsDone: 0},
      remain = Math.max(0, pl.total - pl.learned);
    var todayOn = active(t), work = x.l + x.r, B = badges();

    safe(function () { /* home */
      txt($('#h-streak b'), fa(s.streak));
      var pill = $('#h-streak'), hot = $('#h-daytoday'), days = $$('#scr-home .week .day');
      if (pill) pill.classList.toggle('off', !todayOn);
      if (hot && days.length === 7) {
        var tgt = days[wk.ti];
        if (hot.parentNode !== tgt) {
          var fresh = document.createElement('img');
          fresh.className = 'chip'; fresh.alt = ''; fresh.setAttribute('draggable', 'false');
          var old = tgt.querySelector('img.chip');
          hot.parentNode.replaceChild(fresh, hot);
          if (old) tgt.replaceChild(hot, old); else tgt.appendChild(hot);
        }
        hot.classList.toggle('off', !todayOn);
        days.forEach(function (dv, i) {
          if (i === wk.ti) return;
          var im = dv.querySelector('img.chip'), d = wk.start + i;
          if (im) im.src = d > t ? IMG.future : (active(d) ? IMG.done : IMG.missed);
        });
      }
      var li = lessonInfo();
      txt($('#h-folder .fmeta h2'), bookLabel(li.book) + ' کتاب لغت');
      txt($('#h-folder .lesson'), 'یونیت ' + fa(li.unit) + ' از ' + fa(li.of) + (li.mark ? ' ' + li.mark : ''));
      setFill($('#h-folder [data-fill]'), work / ST.goal * 100);
      txt($('#scr-home .review .rmeta b'), s.due ? 'وقت مرور رسیده' : 'مرورت به‌روزه');
      txt($('#scr-home .review .rmeta span'), s.due ? fa(s.due) + ' واژه منتظره' : 'فعلاً واژه‌ای منتظر نیست');
      /* learned total + mistakes rows (v0.8.0) */
      txt($('#h-learned-sub'), 'تا حالا ' + faN(s.learned) + ' واژه یاد گرفتی · ⭐ ' + faN(ST.xp || 0) + ' XP');
      txt($('#h-learned-pill'), faN(s.learned) + ' واژه');
      var mc = mistakeCount();
      var blocked = Object.keys(ST.m).some(isTickBlocker);
      txt($('#h-mistakes-sub'), mc
        ? fa(mc) + ' واژه اشتباه داشتی' + (blocked ? ' · تیک ❌ فقط با آزمون اشتباهات برمی‌گرده' : '')
        : 'هنوز اشتباهی ثبت نشده');
      var mp = $('#h-mistakes-pill');
      if (mp) mp.style.display = mc ? '' : 'none';
    });
    safe(function () { /* words */
      txt($('#w-saved div span'), fa(savedCount()) + ' واژه');
      txt($('#scr-words .vpill b'), lv);
    });
    safe(function () { /* progress */
      txt($('#scr-progress .mlvl b'), bookLabel(pos.book));
      txt($('#scr-progress .phero h3 small'), BOOK_CEFR[pos.book] || '');
      setFill($('#scr-progress .phero .fl'), pl.total ? pl.learned / pl.total * 100 : 0);
      var sp = $('#scr-progress .phero .t > span');
      if (sp) sp.innerHTML = fa(remain) + ' واژه تا پایان ' + bookLabel(pos.book) +
        ' · ' + fa(pl.unitsDone) + ' از ' + fa(30) + ' یونیت ✅⭐';
      var vals = [faN(ST.coins), faN(s.learned), fa(s.streak), fa(Math.round(x.s / 60))];
      $$('#scr-progress .tiles .tile b').forEach(function (b, i) { if (vals[i] != null) b.textContent = vals[i]; });
      var mx = Math.max.apply(null, wk.vals.concat([1]));
      $$('#scr-progress .bars .bcol').forEach(function (c, i) {
        var h = wk.vals[i] ? Math.round(52 + wk.vals[i] / mx * 133) : 30, isT = i === wk.ti;
        var bar = '<i class="bimg" style="height:' + h + 'px"></i>';
        c.classList.toggle('today', isT);
        c.innerHTML = (isT ? '<span class="bring">' + bar + '</span>' : bar) + '<span>' + WEEK_FA[i] + '</span>';
      });
      var pct = s.learned ? Math.round(s.mastered / s.learned * 100) : 0;
      txt($('#scr-progress .mcard .ring b'), fa(pct) + '٪');
      var left = Math.max(0, ST.goal * 7 - wk.learned);
      txt($('#scr-progress .mcard .mtxt p'), s.learned
        ? fa(s.mastered) + ' واژه از ' + fa(s.learned) + ' واژه کامل در ذهنت نشسته؛ ' +
          (left ? 'فقط ' + fa(left) + ' واژه تا هدف هفته مونده.' : 'هدف این هفته رو زدی!')
        : 'هنوز واژه‌ای یاد نگرفتی؛ از خانه اولین درس رو شروع کن.');
      var sh = $$('#scr-progress .ashelf .bdg');
      [B.week, B.star, B.chest].forEach(function (u, i) { lock(sh[i], u); });
    });
    safe(function () { /* profile + awards */
      txt($('#scr-profile .pname'), ST.name || 'زبان‌آموز');
      txt($('#scr-profile .plevel b'), bookLabel(pos.book) + ' · یونیت ' + fa(pos.unit));
      txt($('#scr-profile .stat-r b'), faN(s.learned));
      txt($('#scr-profile .stat-l b'), fa(s.streak));
      txt($('#scr-profile .row.h1 .val'), fa(ST.goal) + ' واژه');
      txt($('#scr-profile .row.h2 .val'), ST.rem.on ? remTimeText(effectiveRem()) : 'خاموش');
      lock($('#scr-profile .trophy-b'), B.firstColl, true);
      lock($('#scr-profile .books-b'), B.w100, true);
      lock($('#scr-profile .flame-b'), B.d7, true);
      var aw = $$('#scr-awards .bdg');
      var awState = [B.firstColl, B.w100, B.d7, B.a2, B.c1000, B.week, B.night, B.quiz1, B.gift];
      awState.forEach(function (u, i) { lock(aw[i], u); });
      /* count line must be the real unlocked/total, never the demo text */
      var awOn = awState.filter(Boolean).length;
      txt($('#scr-awards .vtop .vsub'), fa(awOn) + ' از ' + fa(awState.length) + ' نشان');
    });
    safe(function () { /* daily goal */
      txt($('#scr-goal .ghero .st'), fa(s.streak));
      setFill($('#scr-goal .ghero .pbar i'), work / ST.goal * 100);
      txt($('#scr-goal .ghero .t > span'), 'امروز ' + fa(Math.min(work, ST.goal)) + ' از ' + fa(ST.goal) + ' واژه‌ات کامل شده');
      $$('#scr-goal .gday img').forEach(function (im, i) {
        var d = wk.start + i;
        im.src = d > t ? IMG.future : goalMet(d) ? IMG.done : d === t ? IMG.today : IMG.missed;
        im.classList.toggle('ktoday', d === t); // dark theme keeps the gold today chip
      });
      txt($('#scr-goal .gweek .cap'), fa(wk.goalDays) + ' روز از ۷ روز این هفته کامل شده' +
        (goalMet(t) ? '' : '؛ با کامل کردن امروز می‌شود ' + fa(Math.min(7, wk.goalDays + 1)) + '!'));
    });
    safe(function () { /* edit + settings */
      txt($('#scr-edit .elev .lvl b'), bookLabel(pos.book));
      txt($('#scr-edit .elev .mtxt span'), fa(remain) + ' واژه تا پایان ' + bookLabel(pos.book) + ' باقی مانده');
      applySet();
    });
  }

  /* ── sync payload (shared schema with the bot, docs/11) ──
     Union merge, never deletes: word ids are lemmas, lesson ids are
     b<book>u<unit>, manual words carry a "<lemma>|<pos>" key. The bot
     side (cloudflare/src/auth-link.js mergeBotIntoAppState) reads/writes
     exactly this shape inside the app state blob (ST.u / ST.aw / ST.awp),
     so a unit passed in either place is the same unit in the other. */
  function buildSyncPayload() {
    var words = {};
    Object.keys(ST.w).forEach(function (en) {
      var w = ST.w[en];
      /* mn travels too: without it the receiving device counts a
         manual-add as learned before any real review (rp >= 2) */
      words[en] = {b: w.b || 0, d: w.d || 0, t: w.t || 0, e: w.e, iv: w.iv,
        rp: w.rp || 0, lp: w.lp || 0, lr: w.lr || 0, mn: w.mn ? 1 : 0, f: w.f || ''};
    });
    return {v: 1, curriculum: 1, words: words,
      units: JSON.parse(JSON.stringify(ST.u)),
      mistakes: JSON.parse(JSON.stringify(ST.m)),
      marked: JSON.parse(JSON.stringify(ST.bm)),
      manual: Object.keys(ST.aw).map(function (en) {
        return {key: ST.awp[en] ? en + '|' + ST.awp[en] : en, word: en,
          pos: ST.awp[en] || '', fa: ST.aw[en]};
      }),
      hard: JSON.parse(JSON.stringify(ST.h)),
      days: JSON.parse(JSON.stringify(ST.d)),
      /* guest→account merge must not drop economy/stats/collections or
         profile fields when the cloud blob is the newer side */
      extra: {coins: ST.coins || 0, xp: ST.xp || 0, quizzes: ST.quizzes || 0,
        perfect: ST.perfect || 0, night: ST.night || 0, best: ST.best || 0,
        my: Array.isArray(ST.my) ? ST.my.slice() : null,
        bmt: JSON.parse(JSON.stringify(ST.bmt || {})),
        myt: JSON.parse(JSON.stringify(ST.myt || {})),
        awt: JSON.parse(JSON.stringify(ST.awt || {})),
        del: JSON.parse(JSON.stringify(ST.del || {bm: {}, my: {}, aw: {}, m: {}})),
        actH: Array.isArray(ST.actH) ? ST.actH.slice() : null,
        ulegacy: JSON.parse(JSON.stringify(ST.ulegacy || {})),
        badges: JSON.parse(JSON.stringify(ST.badges || {})),
        hp: ST.hp ? JSON.parse(JSON.stringify(ST.hp)) : null,
        xd: ST.xd ? JSON.parse(JSON.stringify(ST.xd)) : null,
        set: {sound: !!ST.set.sound, rate: ST.set.rate, auto: !!ST.set.auto,
          ts: (ST.pts && ST.pts.set) || 0},
        rem: {on: !!ST.rem.on, t: ST.rem.t, days: ST.rem.days.slice(),
          smart: !!ST.rem.smart, ts: (ST.pts && ST.pts.rem) || 0},
        profile: {name: ST.name || '', phone: ST.phone || '',
          av: 0, photo: validPhoto(ST.photo) ? ST.photo : '', goal: ST.goal || 10,
          photoTs: (ST.pts && ST.pts.photo) || 0,
          phoneTs: (ST.pts && ST.pts.phone) || 0,
          lvl: ST.lvl, lvlTs: (ST.pts && ST.pts.lvl) || 0,
          ts: (ST.pts && ST.pts.profile) || 0}}};
  }
  function applySyncPayload(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
    /* add/remove timestamps first: a manual-word tombstone in this very
       payload must already be known before the union loops below can
       resurrect the word from its stale words/mistakes/manual copies.
       Every container is plainObj()-checked (an array-shaped map would
       merge its indices as keys) and every key is badKey()-checked
       (__proto__/constructor/prototype must never merge: ST.w or ST.d
       lookups for those names return Object.prototype, and mutating
       that «entry» pollutes every object in the page). */
    var ex0 = plainObj(p.extra), del0 = plainObj(ex0.del);
    /* local add-stamps BEFORE the max-merge below: a meaning edited on
       the other device must win by its awt/bmt, not lose to «already
       have a copy» (the old fill-empty merge kept the stale meaning) */
    var preAwt = {}, preBmt = {};
    Object.keys(ST.awt || {}).forEach(function (k) { preAwt[k] = ST.awt[k]; });
    Object.keys(ST.bmt || {}).forEach(function (k) { preBmt[k] = ST.bmt[k]; });
    var payAwt = plainObj(ex0.awt), payBmt = plainObj(ex0.bmt);
    function payTs(map, en) {
      var v = +map[en];
      return isFinite(v) && v > 0 ? v : 0;
    }
    [['bmt', plainObj(ex0.bmt), true], ['myt', plainObj(ex0.myt), false],
     ['awt', plainObj(ex0.awt), true]].forEach(function (spec) {
      Object.keys(spec[1]).forEach(function (raw) {
        var key = spec[2] ? normWord(raw) : raw, v = +spec[1][raw];
        if (key && !badKey(key) && isFinite(v) && v > 0)
          ST[spec[0]][key] = Math.max(ST[spec[0]][key] || 0, v);
      });
    });
    ['bm', 'my', 'aw'].forEach(function (kind) {
      var src = plainObj(del0[kind]);
      Object.keys(src).forEach(function (raw) {
        var key = kind === 'my' ? raw : normWord(raw), v = +src[raw];
        if (key && !badKey(key) && isFinite(v) && v > 0)
          ST.del[kind][key] = Math.max(ST.del[kind][key] || 0, v);
      });
    });
    Object.keys(plainObj(del0.m)).forEach(function (raw) {
      var key = normWord(raw), v = del0.m[raw];
      if (!key || badKey(key) || !v || typeof v !== 'object' || Array.isArray(v)) return;
      var t = Math.floor(+v.t), n = Math.floor(+v.n);
      if (!isFinite(t) || t <= 0 || !isFinite(n) || n < 0) return;
      var cur = delM()[key];
      if (!cur || t > cur.t || (t === cur.t && n > cur.n)) delM()[key] = {t: t, n: n};
    });
    reconcileDeletions();
    var pWords = plainObj(p.words);
    Object.keys(pWords).forEach(function (raw) {
      var en = normWord(raw), v = pWords[raw], cur = ST.w[en];
      if (!en || badKey(en) || !v || typeof v !== 'object' || Array.isArray(v)) return;
      ['b','d','t','e','iv','rp','lp','lr','mn'].forEach(function (f) {
        v[f] = (typeof v[f] === 'number' && isFinite(v[f])) ? v[f] : 0;
      });
      /* clamp ranges too: ease 0 / negative interval NaN-poisoned SM-2 */
      v.b = Math.max(0, Math.min(4, Math.floor(v.b)));
      v.d = Math.max(0, Math.floor(v.d)); v.t = Math.max(0, Math.floor(v.t));
      v.lr = Math.max(0, Math.floor(v.lr));
      v.iv = Math.max(0, Math.min(365, Math.floor(v.iv)));
      v.rp = Math.max(0, Math.floor(v.rp)); v.lp = Math.max(0, Math.floor(v.lp));
      v.e = (v.e >= 1.3 && v.e <= 2.8) ? v.e : 2.5;
      v.mn = v.mn ? 1 : 0;
      if (typeof v.f !== 'string') v.f = ''; else v.f = v.f.slice(0, 200);
      if (!IX[en] && manualDeleted(en)) return; /* deleted manual word stays deleted */
      if (!cur) {
        ST.w[en] = {b: v.b || 0, d: v.d || today() + 1, t: v.t || today(),
          l: (IX[en] && IX[en].lv) || ST.lvl, f: v.f || (IX[en] ? IX[en].e[2] : ''),
          e: v.e, iv: v.iv, rp: v.rp || 0, lp: v.lp || 0, lr: v.lr || 0, mn: v.mn ? 1 : 0};
        sm2Init(ST.w[en]); sm2Sync(ST.w[en]);
        if ((v.b || 0) >= 1 && ST.w[en].b < 1) ST.w[en].b = 1;
      } else {
        /* SM-2 state belongs to the newest review: taking the earliest due
           date unconditionally made a word reviewed on one device (interval
           21, due in 3 weeks) come due tomorrow again on the other. The
           newer last-review wins interval/ease/due; on a same-day tie the
           earlier due («again») wins, never the rosier one. */
        /* a word merely read (b:0, never lapsed) can carry a newer lr than
           the other side's passed test: reading is not a review and must
           not take «learned» away */
        var curRead = !(cur.b >= 1) && !(cur.lp > 0);
        var vRead = !(v.b >= 1) && !(v.lp > 0);
        if (vRead && cur.b >= 1) {
          /* keep ours */
        } else if (curRead && v.b >= 1) {
          cur.lr = v.lr; cur.iv = v.iv; cur.e = v.e; if (v.d) cur.d = v.d;
          cur.b = v.b; cur.rp = v.rp;
        } else if ((v.lr || 0) > (cur.lr || 0)) {
          cur.lr = v.lr; cur.iv = v.iv; cur.e = v.e;
          if (v.d) cur.d = v.d;
          /* newest review owns b/rp too: a lapse (b=0,rp=0) must
             propagate, not resurrect as learned via max-merge */
          cur.b = v.b; cur.rp = v.rp;
        } else if ((v.lr || 0) === (cur.lr || 0) && v.d && (!cur.d || v.d < cur.d)) {
          cur.iv = v.iv; cur.e = v.e; cur.d = v.d;
          if ((v.b || 0) < (cur.b || 0)) { cur.b = v.b; cur.rp = v.rp; }
          else cur.rp = Math.max(cur.rp || 0, v.rp || 0);
        } else {
          cur.b = Math.max(cur.b || 0, v.b || 0);
          cur.rp = Math.max(cur.rp || 0, v.rp || 0);
        }
        if (v.t) cur.t = Math.min(cur.t || v.t, v.t);
        cur.lp = Math.max(cur.lp || 0, v.lp || 0);
        /* the manual-add gate propagates to an existing entry too,
           until a real review (rp >= 2) has lifted it */
        if (v.mn && (cur.rp || 0) < 2) cur.mn = 1;
        if (!cur.f && v.f) cur.f = v.f;
      }
    });
    var pUnits = plainObj(p.units);
    Object.keys(pUnits).forEach(function (key) {
      if (!/^b[1-6]u(0[1-9]|[12]\d|30)$/.test(key)) return;      // foreign/legacy ticks never enter
      var v = pUnits[key], cur = ST.u[key];
      if (!v || typeof v !== 'object' || Array.isArray(v)) return;
      v = {p: v.p ? 1 : 0,
        s: isFinite(+v.s) ? Math.max(0, Math.min(10, Math.floor(+v.s))) : 0,
        t: isFinite(+v.t) ? Math.max(0, Math.floor(+v.t)) : 0};
      if (!cur || (v.t || 0) > (cur.t || 0) ||
          ((v.t || 0) === (cur.t || 0) && v.p === 1 && cur.p !== 1)) {
        ST.u[key] = {p: v.p ? 1 : 0, s: v.s || 0, t: v.t || 0};
      }
    });
    var pMistakes = plainObj(p.mistakes);
    Object.keys(pMistakes).forEach(function (raw) {
      var en = normWord(raw), v = pMistakes[raw], cur = ST.m[en];
      if (!en || badKey(en) || !v || typeof v !== 'object' || Array.isArray(v)) return;
      v = {n: isFinite(+v.n) && +v.n > 0 ? Math.min(100000, Math.floor(+v.n)) : 1,
        t: isFinite(+v.t) ? Math.max(0, Math.floor(+v.t)) : 0};
      if (!IX[en] && manualDeleted(en)) return;
      if (mistakeSuppressed(en, v)) return; /* forgiven copy stays forgiven */
      /* keep ONE real record (later day wins, tie = higher count):
         max(n)+max(t) Frankensteined a count onto a day it never had,
         which could jump over a same-day forgiveness tombstone and
         resurrect a forgiven mistake */
      if (!cur || (v.t || 0) > (cur.t || 0) ||
          ((v.t || 0) === (cur.t || 0) && (v.n || 0) > (cur.n || 0)))
        ST.m[en] = {n: v.n || 1, t: v.t || 0};
    });
    var pMarked = plainObj(p.marked);
    Object.keys(pMarked).forEach(function (raw) {
      var en = normWord(raw);
      if (!en || badKey(en)) return;
      if (ST.del.bm[en] && ST.del.bm[en] >= (ST.bmt[en] || 0)) return;
      var mv = typeof pMarked[raw] === 'string' ? pMarked[raw].slice(0, 200) : '';
      /* newer bookmark stamp wins the meaning; legacy payloads without
         stamps still fill/update (both stamps 0) */
      if (!ST.bm[en] || payTs(payBmt, en) >= (preBmt[en] || 0))
        ST.bm[en] = mv || (IX[en] ? IX[en].e[2] : '');
    });
    (Array.isArray(p.manual) ? p.manual : []).forEach(function (m) {
      if (!m || typeof m !== 'object' || Array.isArray(m) || !m.word) return;
      var en = normWord(m.word);
      if (!en || badKey(en)) return;
      if (manualDeleted(en)) return; /* stale copy cannot resurrect it */
      var mFa = typeof m.fa === 'string' ? m.fa.slice(0, 200) : '';
      var mPos = typeof m.pos === 'string' ? m.pos.slice(0, 20) : '';
      if (mFa && (!ST.aw[en] || payTs(payAwt, en) >= (preAwt[en] || 0))) {
        ST.aw[en] = mFa;
        if (ST.bm[en] && !(IX[en] && IX[en].src === 'book')) ST.bm[en] = mFa;
        if (ST.w[en] && !(IX[en] && IX[en].src === 'book')) ST.w[en].f = mFa;
      }
      if (mPos && (!ST.awp[en] || payTs(payAwt, en) >= (preAwt[en] || 0)))
        ST.awp[en] = mPos;
      if (!ST.w[en]) {
        /* synced manual word = manual-add on this device too: mn gate
           until a real review, exactly like addManual (rp starts at 1).
           Dataset words are NEVER manual-gated (2026-12-27). */
        ST.w[en] = {b: 1, d: today() + 1, t: today(), l: ST.lvl, f: mFa || '',
          e: 2.5, iv: 1, rp: 1, lp: 0, lr: today(), mn: IX[en] ? 0 : 1};
      } else if (!IX[en] && (ST.w[en].rp || 0) < 2) {
        /* its word entry arrived via the words loop (maybe without mn
           from the bot): the gate still applies until a real review */
        ST.w[en].mn = 1;
      }
    });
    /* a passed unit forgave its words' mistakes when it was passed; the
       union must not resurrect pre-pass mistakes and flip ✅⭐ back to ❌
       (same guard as the bot merge, auth-link.js) */
    Object.keys(ST.m).forEach(function (en) {
      var x = IX[en];
      if (!x || x.src !== 'book') return;
      /* a lemma can sit in two units: a pass in ANY of them forgave
         the pre-pass mistake (checking only x.lesson resurrected it
         and flipped the later unit ✅⭐ -> ❌) */
      var passT = 0;
      (x.lessons || [x.lesson]).forEach(function (lesson) {
        var u = ST.u[lesson];
        if (u && u.p === 1 && (u.t || 0) > passT) passT = u.t || 0;
      });
      /* strict >: a mistake made the same day AFTER the pass survives */
      if (passT > (ST.m[en].t || 0)) forgiveMistake(en, passT);
    });
    var pHard = plainObj(p.hard);
    Object.keys(pHard).forEach(function (raw) {
      var en = normWord(raw);
      var hv = +pHard[raw];
      if (en && !badKey(en) && isFinite(hv) && hv > 0)
        ST.h[en] = Math.max(ST.h[en] || 0, Math.min(100000, Math.floor(hv)));
    });
    var pDays = plainObj(p.days);
    Object.keys(pDays).forEach(function (k) {
      var v = pDays[k];
      if (badKey(k) || !/^-?\d+$/.test(k) ||
          !v || typeof v !== 'object' || Array.isArray(v)) return;
      var cur = ST.d[k] || (ST.d[k] = {l: 0, r: 0, q: 0, s: 0});
      ['l', 'r', 'q', 's', 'ml', 'lc', 'a'].forEach(function (f) {
        var nv = +v[f];
        if (isFinite(nv) && nv > 0)
          cur[f] = Math.max(cur[f] || 0, Math.min(100000, Math.floor(nv)));
      });
      /* the earned-goal flag must travel too: without it the other device
         re-awards the 12 goal coins and past days lose their verdict */
      if (v.g) cur.g = 1;
    });
    var ex = ex0;
    ['coins', 'xp', 'quizzes', 'perfect', 'night', 'best'].forEach(function (k) {
      if (typeof ex[k] === 'number' && isFinite(ex[k]))
        ST[k] = Math.max(ST[k] || 0, ex[k]);
    });
    if (Array.isArray(ex.my)) {
      var mine = Array.isArray(ST.my) ? ST.my.slice() : [];
      ex.my.forEach(function (n) {
        if (typeof n === 'string' && n && !badKey(n) && mine.indexOf(n) < 0) mine.push(n);
      });
      ST.my = mine;
      reconcileDeletions();
      safe(applyMy);
    }
    if (Array.isArray(ex.actH) && ex.actH.length === 24) {
      if (!Array.isArray(ST.actH) || ST.actH.length !== 24)
        ST.actH = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
      ex.actH.forEach(function (n, i) {
        if (typeof n === 'number' && isFinite(n) && n > 0)
          ST.actH[i] = Math.max(ST.actH[i] || 0, Math.min(100000, Math.floor(n)));
      });
    }
    var exLegacy = plainObj(ex.ulegacy), exBadges = plainObj(ex.badges);
    Object.keys(exLegacy).forEach(function (k) {
      if (!badKey(k) && !ST.ulegacy[k]) ST.ulegacy[k] = exLegacy[k];
    });
    Object.keys(exBadges).forEach(function (k) {
      if (!badKey(k) && exBadges[k]) ST.badges[k] = 1;
    });
    var pr = plainObj(ex.profile), prTs = +pr.ts;
    var newerProfile = isFinite(prTs) && prTs > 0 && prTs > ST.pts.profile;
    /* photo and phone carry their own edit stamps: whole-profile LWW
       wiped them whenever the newer side simply never had them (a new
       phone, or a guest who only changed the goal before signing in).
       They are cleared only by a removal newer than ours. */
    function mergeField(key, ok) {
      var inTs = +pr[key + 'Ts'] || 0, mine = ST.pts[key] || 0;
      var val = ok(pr[key]) ? pr[key] : '';
      if (val) {
        /* never edited here: a newer profile wins, and a stamped one may
           fill a blank; an unstamped legacy blob only fills a device that
           never edited its profile at all */
        if (inTs > mine || (!mine && (newerProfile ||
            (!ST[key] && (prTs > 0 || !ST.pts.profile))))) {
          ST[key] = val; ST.pts[key] = inTs;
        }
      } else if (inTs > mine) { ST[key] = ''; ST.pts[key] = inTs; }
    }
    mergeField('photo', validPhoto);
    if (typeof pr.phone === 'string') pr.phone = pr.phone.trim().slice(0, 32);
    mergeField('phone', function (v) { return typeof v === 'string' && !!v; });
    var lvTs = +pr.lvlTs || 0;
    if (lvTs > ST.pts.lvl && LV.indexOf(pr.lvl) >= 0) { ST.lvl = pr.lvl; ST.pts.lvl = lvTs; }
    if (newerProfile) {
      if (typeof pr.name === 'string') ST.name = pr.name.trim().slice(0, 60) || ST.name;
      ST.av = 0; /* preset avatars removed 2026-12-29 */
      if (typeof pr.goal === 'number' && pr.goal >= 1 && pr.goal <= 200)
        ST.goal = Math.floor(pr.goal);
      ST.pts.profile = prTs;
    } else if (!(isFinite(prTs) && prTs > 0) && !ST.pts.profile) {
      /* legacy payload without a stamp: fill-empty only, and only on a
         device that never edited its profile — a deliberate goal of 10
         (pts stamped) is a real edit */
      if (!ST.name && typeof pr.name === 'string') ST.name = pr.name.trim().slice(0, 60);
      if (ST.goal === 10 && typeof pr.goal === 'number' &&
          pr.goal >= 1 && pr.goal <= 200 && pr.goal !== 10) ST.goal = Math.floor(pr.goal);
    }
    if (ex.hp) {
      var hp = hpMerge(hpRead(), ex.hp);
      hpStore(hp); hpPaint();
    }
    var exSet = plainObj(ex.set), setTs = +exSet.ts;
    if (isFinite(setTs) && setTs > ST.pts.set) {
      ST.set = {sound: !!exSet.sound, auto: !!exSet.auto,
        rate: [0, 1, 2].indexOf(Math.floor(+exSet.rate)) >= 0 ? Math.floor(+exSet.rate) : 1};
      ST.pts.set = setTs; safe(applySet);
    }
    var exRem = plainObj(ex.rem), remTs = +exRem.ts;
    if (isFinite(remTs) && remTs > ST.pts.rem &&
        typeof exRem.t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(exRem.t) &&
        Array.isArray(exRem.days) && exRem.days.length === 7) {
      ST.rem = {on: !!exRem.on, smart: !!exRem.smart, t: exRem.t,
        days: exRem.days.map(function (x) { return x ? 1 : 0; })};
      if (ST.rem.on && !ST.rem.days.some(Boolean)) ST.rem.days = [1,1,1,1,1,1,0];
      ST.pts.rem = remTs; safe(applyRem); syncRem(false);
    }
    /* daily-cap counters travel too: without them a fresh device
       re-earns the full quiz/review caps the same day */
    if (ex.xd && typeof ex.xd === 'object' && !Array.isArray(ex.xd) && ex.xd.d === today()) {
      if (!ST.xd || ST.xd.d !== today())
        ST.xd = {d: today(), q: 0, c: 0, r: 0, rx: 0, du: 0, dop: {}};
      var xdCap = {q: QUIZ_XP_CAP, c: QUIZ_COIN_CAP, r: REVIEW_COIN_CAP, rx: REVIEW_XP_CAP, du: DUEL_COIN_CAP};
      ['q', 'c', 'r', 'rx', 'du'].forEach(function (k) {
        if (typeof ex.xd[k] === 'number' && isFinite(ex.xd[k]) && ex.xd[k] > 0)
          ST.xd[k] = Math.max(ST.xd[k] || 0, Math.min(xdCap[k], Math.floor(ex.xd[k])));
      });
      /* same-opponent duel counts merge by max like the counters, or a
         fresh device re-earns the 3 coin games vs the same opponent */
      if (ex.xd.dop && typeof ex.xd.dop === 'object' && !Array.isArray(ex.xd.dop)) {
        if (!ST.xd.dop || typeof ST.xd.dop !== 'object' || Array.isArray(ST.xd.dop))
          ST.xd.dop = {};
        Object.keys(ex.xd.dop).slice(0, 200).forEach(function (k) {
          var v = ex.xd.dop[k];
          if (badKey(k) || k.length > 80 ||
              typeof v !== 'number' || !isFinite(v) || v <= 0) return;
          ST.xd.dop[k] = Math.max(ST.xd.dop[k] || 0, Math.min(1000, Math.floor(v)));
        });
      }
    }
    reconcileDeletions();
    /* a merged today (or a merged lower goal) may complete the daily
       goal here for the first time: award its coins once, after the
       coins max-merge above so the award is not swallowed by it */
    goalCheck();
    ST.book = currentPos().book;
    /* adopted goal/avatar/name must repaint now, or the goal picker
       still shows the default and a plain save silently reverts it */
    safe(applyGoal); safe(applyAvatar); safe(applyEdit);
    dirty(); refreshSoon();
    return true;
  }
  KL.openMistakes = openMistakes;
  KL.duelPool = duelPool;
  KL.duelAward = duelAward;
  KL.duelAwardInfo = duelAwardInfo;
  KL.duelMistakes = duelMistakes;
  KL.duelName = duelName;
  KL.startMistakesQuiz = startMistakesQuiz;
  KL.learnedCount = function () { return learnedWords().length; };
  KL.openLearned = function () {
    if (!learnedWords().length) { startLearnedReview(); return; }
    learnedNext = true; K.go('review'); learnedNext = false;
  };
  KL.mistakeCount = mistakeCount;
  KL.mistakeSummary = mistakeSummary;
  KL.wrongCount = function (en) { en = normWord(en); return (ST.h && ST.h[en]) || (ST.m[en] ? ST.m[en].n : 0) || 0; };
  KL.smartMistakeCount = function () { return smartMistakeList().length; };
  KL.syncPayload = buildSyncPayload;
  KL.applySyncPayload = applySyncPayload;
  KL.flushSave = flushSave;
  /* synchronous home/profile repaint after an external merge (botSync);
     applySyncPayload's refreshSoon is async, so stats could lag a toast */
  KL.refresh = refresh;
  /* Account/profile name adoption must mutate the live state, not just
     localStorage — the next in-memory save used to overwrite it blank. */
  KL.adoptName = function (name, force) {
    var nm = String(name || '').trim().slice(0, 60);
    if (!nm || (!force && ST.name) || ST.name === nm) return false;
    ST.name = nm; dirty(); refreshSoon(); safe(applyEdit);
    return true;
  };
  KL.adoptProfile = function (row) {
    if (!row || typeof row !== 'object') return false;
    var changed = false;
    var rowTs = row.updated_at ? Date.parse(row.updated_at) : 0;
    var newer = isFinite(rowTs) && rowTs > ST.pts.profile;
    if (row.display_name && (newer || !ST.name))
      changed = KL.adoptName(row.display_name, newer) || changed;
    var g = +row.daily_goal;
    /* legacy fill-default only before any local profile edit: a stamped
       deliberate goal of 10 must not be reverted by an older server row */
    if (g >= 1 && g <= 200 && (newer ||
        (!ST.pts.profile && ST.goal === 10 && g !== 10))) {
      if (ST.goal !== Math.floor(g)) { ST.goal = Math.floor(g); changed = true; }
    }
    if (newer) ST.pts.profile = rowTs;
    if (changed) { dirty(); refreshSoon(); safe(applyGoal); }
    return changed;
  };

  /* ── level package progress is real, never the prototype's sample counts
     (LVMETA.done hardcoded 320/260/… showed a fresh user hundreds of
     "reviewed" words). Done = bank words of that level already in ST.w. */
  function levelDone(code) {
    var words = (K.KBW && K.KBW[code]) || [], n = 0;
    words.forEach(function (e) { if (ST.w[normWord(e[0])]) n++; });
    return {done: n, total: words.length};
  }
  function applyLevelProgress(code) {
    if (!code) return;
    var p = levelDone(code);
    var pct = p.total ? Math.round(p.done / p.total * 100) : 0;
    var bar = document.getElementById('lv-bar');
    if (bar) bar.style.width = pct + '%';
    txt(document.getElementById('lv-prog'),
      fa(p.done) + ' از ' + fa(p.total) + ' واژه مرور شده · ' + fa(pct) + '٪');
  }
  safe(function () {
    var origOpenLevel = K.openLevel;
    if (typeof origOpenLevel !== 'function' || origOpenLevel._klReal) return;
    K.openLevel = function (code, coverSrc) {
      var r = origOpenLevel.apply(this, arguments);
      safe(function () { applyLevelProgress(code); });
      return r;
    };
    K.openLevel._klReal = true;
    /* #level deep-link ran openLevel before this layer loaded, so its
       sample count is still on screen — correct it now. */
    var codeEl = document.getElementById('lv-code');
    if (codeEl && codeEl.textContent.trim()) applyLevelProgress(codeEl.textContent.trim());
  });

  /* ── start ── */
  safe(function () {
    var hd = $$('#scr-home .week .day > img.chip'), gd = $$('#scr-goal .gday img');
    IMG.done = hd[0] ? hd[0].src : '';
    IMG.future = hd.length ? hd[hd.length - 1].src : IMG.done;
    IMG.missed = gd[0] ? gd[0].src : IMG.future;
    IMG.today = gd[3] ? gd[3].src : IMG.done;
    /* 3D icons for the two new home rows (already in the page — no extra bytes) */
    IMG.star = ($('#l-done img.big') || {}).src || '';
    IMG.xmark = ($('#ic-mxs') || {}).src || '';
    var hic = $('#h-learned-ic'); if (hic) hic.src = IMG.star;
    var mic = $('#h-mistakes-ic'); if (mic) mic.src = IMG.xmark;
  });
  reconcileDeletions();
  safe(applyMy);
  safe(applyGoal);
  safe(applyRem);
  safe(applySet);
  safe(applyEdit);
  safe(applyAvatar);
  safe(function () {
    var cur = $('.scr.on');
    if (cur && /scr-(learn|review|quiz)$/.test(cur.id)) K.go('home', false);
    /* #topic/#level deep-link/reload with no session context — land on
       the parent entry instead of an empty page. */
    else if (cur && cur.id === 'scr-topic' && !topicHasSession()) K.go('colls', false);
    else if (cur && cur.id === 'scr-level' && !levelHasSession()) K.go('words', false);
  });
  /* model surface for tests (scripts/web/test_live.js) */
  KL._t = {state: function () { return ST; }, unitMark: unitMark, currentPos: currentPos,
    lessonId: lessonId, unitEntries: unitEntries, lessonInfo: lessonInfo, stats: stats,
    buildSyncPayload: buildSyncPayload, applySyncPayload: applySyncPayload,
    search: search, ix: function () { return IX; },
    isTickBlocker: isTickBlocker, sm2: sm2, quizAdvance: quizAdvance, promote: promote,
    addMistake: addMistake, addManual: addManual, deleteManual: deleteManual,
    duelPool: duelPool, duelAward: duelAward, duelAwardInfo: duelAwardInfo,
    duelMistakes: duelMistakes,
    toggleBm: toggleBm, quizXpAward: quizXpAward,
    startLearn: startLearn, startLessonQuiz: startLessonQuiz,
    startMistakesQuiz: startMistakesQuiz, restartQuiz: restartQuiz,
    startPlacement: startPlacement,
    sess: function () { return sess; },
    qkind: function () { return qkind; }, streak: streak, today: today,
    pops: function () { return pops; }, pop: pop, sayUrls: sayUrls,
    smartHour: smartHour, effectiveRem: effectiveRem, recordActivity: recordActivity, goalMet: goalMet,
    levelDone: levelDone, bookList: bookList, unitList: unitList,
    volumeMark: volumeMark, week7: week7,
    startUnit: function (book, unit) {
      if (!(book >= 1 && book <= 6 && unit >= 1 && unit <= 30)) return false;
      pendingUnit = {book: book, unit: unit}; return true;
    },
    /* آزمون یونیت button: start that unit's test directly (the button
       only shows once the unit is fully read) instead of reopening
       the flashcards. Sets the session to THIS unit, then the same
       immediate 10Q unit test as after reading. */
    startUnitQuiz: function (book, unit) {
      if (!(book >= 1 && book <= 6 && unit >= 1 && unit <= 30)) return false;
      var ws = unitEntries(book, unit);
      if (!ws.length || !ws.every(function (e) { return !!ST.w[e.lemma]; })) {
        K.toast('اول لغت‌های این یونیت رو بخون، بعد آزمونش'); return false;
      }
      if (!startLearn('unit', {book: book, unit: unit})) return false;
      startLessonQuiz();
      return quizEntered();
    }};
  safe(function () {
    var stash = null;
    try { stash = sessionStorage.getItem('kiara.mergeAfterPull'); } catch (e) {}
    if (stash) {
      try { sessionStorage.removeItem('kiara.mergeAfterPull'); } catch (e) {}
      try { applySyncPayload(JSON.parse(stash)); } catch (e) {}
    }
  });
  refresh();
  syncRem(false);
  flushSave();
  /* ── loading animations for buttons/actions (Mohammad 2026-12-29) ──
     KL.busy(btn,on,label) is the shared spinner switch; primary buttons
     also get a brief spinner + top load bar on tap so every action shows
     it is working, even when the work itself is instant/local. Async
     flows (auth/update/delete) hold .k-busy themselves until they settle
     (aria-busy), and the pulse never clears those. */
  KL.busy = function (btn, on, label) {
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('k-busy', !!on);
    if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
    if (label && btn.dataset) {
      if (on && !btn.dataset.kLabel) btn.dataset.kLabel = btn.textContent;
      btn.textContent = on ? label : (btn.dataset.kLabel || label);
      if (!on) delete btn.dataset.kLabel;
    }
  };
  safe(function () {
    var bar = document.createElement('div');
    bar.className = 'k-loadbar'; bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var btn = t.closest('.kp-btn, .kbtn, .ksoc, [data-loading]');
      if (!btn || btn.disabled || btn.classList.contains('k-busy')) return;
      bar.classList.remove('on'); void bar.offsetWidth; bar.classList.add('on');
      btn.classList.add('k-busy');
      setTimeout(function () {
        if (!btn.getAttribute('aria-busy')) btn.classList.remove('k-busy');
      }, 650);
    }, true);
  });
  /* loading splash (kiara-shell.css) stays until kiara-pages has built
     its overlays; this is only the failsafe if that script dies */
  setTimeout(function () {
    document.documentElement.classList.add('kready');
  }, 2500);
})();
