/*
 * kiara duel — ⚔️ دوئل لغت (v0.10.20)
 *
 * 10 questions, EN word + 4 FA meanings, 10s each. Correct = 100 points
 * + up to 50 speed bonus. Level select A2/B1/B2/C1, random opponent with
 * a 🤖 bot fallback after 8s of searching, friend match by 6-digit code.
 * Guest = offline bot only, no coins.
 * Deep link kiaraen://duel?level=B2 (Android manifest + MainActivity
 * whitelist) opens the lobby with that level preselected; a missing or
 * unknown level opens the lobby on the default level.
 *
 * Coins (Mohammad's design, exact): human win/draw/loss by level —
 * A2 10/5/2, B1 15/7/3, B2 22/11/4, C1 30/15/5. Vs the 🤖 bot every
 * outcome pays half, floored. Fewer than 3 correct answers pays 0,
 * guests pay 0, at most 3 coin-paying games/day against the same
 * opponent (tracked by opponent key in kiara-live.js), and duel coins
 * cap at 200/day. A server-sent coin value is authoritative for the
 * amount when present (it is not re-tabled or halved); the guest,
 * min-correct, same-opponent and daily-cap gates still apply.
 *
 * Online play speaks protocol v1 (docs/duel-protocol-v1.md) over a
 * WebSocket to the workers.dev Worker: join / matched / question /
 * answer / reveal / result. The endpoint is configurable
 * (window.KIARA_CFG.duel from the build, or localStorage
 * 'kiara.duel.url'); the default is derived from the bot Worker URL
 * (https -> wss, + /duel) — no custom domain. NOTE: as of 2026-12-29
 * the server duel endpoint is NOT live yet (GET /duel -> 404), so the
 * online path is implemented against the protocol but UNTESTED against
 * a real server; the local bot simulation makes the whole UI playable
 * offline. A failed/absent server falls back to the bot, never to a
 * fake online result.
 *
 * The pure core (scoring, question building, bot plan, local match
 * engine, protocol builders/parsers, coin rules) is exposed as
 * window.KiaraDuelCore and unit-tested in scripts/web/test_duel.mjs
 * without a DOM. UI state lives in window.KiaraDuel.
 */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;

  /* ───────────────────────── pure core ───────────────────────── */
  var LEVELS = ['A2', 'B1', 'B2', 'C1'];
  var QUESTION_COUNT = 10;
  var QUESTION_MS = 10000;
  var MATCH_WAIT_MS = 8000;      // random search -> bot fallback
  var REVEAL_MS = 1900;
  var BOT_SKILL = {A2: 0.58, B1: 0.64, B2: 0.70, C1: 0.76};

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function isLevel(lv) { return LEVELS.indexOf(lv) >= 0; }
  /* Deep-link level (kiaraen://duel?level=…): case/space tolerant,
     anything that is not a duel level normalizes to null (default). */
  function normalizeLevel(lv) {
    if (typeof lv !== 'string') return null;
    var up = lv.trim().toUpperCase();
    return isLevel(up) ? up : null;
  }

  /* correct = 100 + speed bonus up to 50 (linear over the 10s window) */
  function scoreAnswer(correct, elapsedMs, limitMs) {
    if (!correct) return 0;
    var limit = limitMs > 0 ? limitMs : QUESTION_MS;
    var e = clamp(+elapsedMs || 0, 0, limit);
    return 100 + Math.round(50 * (1 - e / limit));
  }

  function shuffle(arr, rng) {
    var a = arr.slice(), r = rng || Math.random;
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function normEn(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function normFaKey(s) {
    return String(s || '').trim()
      .replace(/[\u064A\u0649]/g, '\u06CC').replace(/\u0643/g, '\u06A9')
      .replace(/[\s\u200C]+/g, ' ');
  }

  /* pool: [{en, fa}] or [[en, fa], ...]. Returns up to `count` questions
     {en, options:[fa x4], correct:index}; targets and meanings are all
     distinct. Returns [] when the pool cannot build honest questions. */
  function buildQuestions(pool, count, rng) {
    var seenEn = {}, seenFa = {}, clean = [];
    (pool || []).forEach(function (e) {
      var en = Array.isArray(e) ? e[0] : e && e.en;
      var fa = Array.isArray(e) ? e[1] : e && e.fa;
      en = String(en || '').trim(); fa = String(fa || '').trim();
      if (!en || !fa) return;
      var ke = normEn(en), kf = normFaKey(fa);
      if (seenEn[ke] || seenFa[kf]) return;
      seenEn[ke] = 1; seenFa[kf] = 1;
      clean.push({en: en, fa: fa});
    });
    var n = count || QUESTION_COUNT;
    if (clean.length < Math.max(n, 4)) return [];
    var targets = shuffle(clean, rng).slice(0, n);
    return targets.map(function (t) {
      var wrong = shuffle(clean.filter(function (e) { return e.en !== t.en; }), rng)
        .slice(0, 3).map(function (e) { return e.fa; });
      var options = shuffle([t.fa].concat(wrong), rng);
      return {en: t.en, options: options, correct: options.indexOf(t.fa)};
    });
  }

  /* Bot plan for a whole match, decided up front (deterministic under a
     seeded rng in tests): per question {choice, delayMs}. */
  function botPlan(questions, level, rng) {
    var r = rng || Math.random;
    var skill = BOT_SKILL[level] != null ? BOT_SKILL[level] : 0.64;
    return (questions || []).map(function (q) {
      var knows = r() < skill;
      var choice;
      if (knows) choice = q.correct;
      else {
        var wrong = [0, 1, 2, 3].filter(function (i) { return i !== q.correct; });
        choice = wrong[Math.floor(r() * wrong.length)];
      }
      /* answers in 1.4s..7.5s; a bot that knows is a bit faster */
      var delay = knows ? 1400 + r() * 4200 : 2200 + r() * 5300;
      return {choice: choice, delayMs: Math.round(delay)};
    });
  }

  /* Local (bot) match engine. The UI feeds elapsed time; the engine owns
     scoring/reveal/result so the rules are testable without timers.
     submit(choice, elapsedMs) / tick(elapsedMs) return a reveal record
     exactly once per question, when both sides are in (bot delay
     reached, player answered, or the 10s window closed). */
  function createLocalMatch(opts) {
    var questions = (opts && opts.questions) || [];
    var plan = (opts && opts.plan) || botPlan(questions, opts && opts.level, opts && opts.rng);
    var i = 0, you = 0, opp = 0, youCorrect = 0, oppCorrect = 0;
    var pending = null, records = [], done = false;
    function reveal(elapsedMs) {
      var q = questions[i], p = plan[i] || {choice: -1, delayMs: 0};
      var youChoice = pending ? pending.choice : -1;
      var youMs = pending ? pending.elapsedMs : QUESTION_MS;
      var youScore = scoreAnswer(youChoice === q.correct, youMs);
      var oppScore = scoreAnswer(p.choice === q.correct, p.delayMs);
      you += youScore; opp += oppScore;
      if (youChoice === q.correct) youCorrect++;
      if (p.choice === q.correct) oppCorrect++;
      var rec = {i: i, en: q.en, options: q.options.slice(), correct: q.correct,
        fa: q.options[q.correct], you: youChoice, opp: p.choice,
        youScore: youScore, oppScore: oppScore, youTotal: you, oppTotal: opp};
      records.push(rec); pending = null;
      return rec;
    }
    function maybeReveal(elapsedMs) {
      if (done || i >= questions.length) return null;
      var p = plan[i] || {delayMs: 0};
      var botIn = elapsedMs >= p.delayMs || elapsedMs >= QUESTION_MS;
      var youIn = !!pending || elapsedMs >= QUESTION_MS;
      return (botIn && youIn) ? reveal(elapsedMs) : null;
    }
    return {
      total: questions.length,
      index: function () { return i; },
      current: function () { return done ? null : questions[i] || null; },
      scores: function () { return {you: you, opp: opp}; },
      answered: function () { return !!pending; },
      botAnswered: function (elapsedMs) {
        var p = plan[i]; return !!p && elapsedMs >= p.delayMs;
      },
      submit: function (choice, elapsedMs) {
        if (done || pending || i >= questions.length) return null;
        if (!(choice >= 0 && choice <= 3)) return null;
        pending = {choice: choice, elapsedMs: clamp(+elapsedMs || 0, 0, QUESTION_MS)};
        return maybeReveal(elapsedMs);
      },
      tick: function (elapsedMs) { return maybeReveal(elapsedMs); },
      next: function () {
        if (i + 1 >= questions.length) { done = true; return null; }
        i++; pending = null; return questions[i];
      },
      isDone: function () { return done; },
      result: function () {
        return {youTotal: you, oppTotal: opp, youCorrect: youCorrect,
          oppCorrect: oppCorrect, total: questions.length,
          outcome: you > opp ? 'win' : you < opp ? 'loss' : 'draw',
          records: records.slice(),
          wrong: records.filter(function (r) { return r.you !== r.correct; })
            .map(function (r) { return {en: r.en, fa: r.fa}; })};
      }
    };
  }

  /* Coins — Mohammad's exact table (human win/draw/loss per level).
     Vs the bot every outcome pays half, floored. The same-opponent
     count and the 200/day cap are enforced by KL.duelAwardInfo in
     kiara-live.js (it owns the persisted daily state); coinAward also
     accepts opponentGamesToday (games already played today against
     this opponent, before this match) so the rule is testable here. */
  var COIN_TABLE = {
    A2: {win: 10, draw: 5, loss: 2},
    B1: {win: 15, draw: 7, loss: 3},
    B2: {win: 22, draw: 11, loss: 4},
    C1: {win: 30, draw: 15, loss: 5}
  };
  var DUEL_DAILY_COIN_CAP = 200;
  var DUEL_SAME_OPPONENT_DAILY_LIMIT = 3;  // 4th+ game/day vs same opponent: 0
  var DUEL_MIN_CORRECT = 3;                // fewer correct answers: 0

  /* {win, draw, loss} for a level (bot = half, floored), or null for an
     unknown level — the lobby shows exactly this, nothing invented. */
  function coinTable(level, bot) {
    var t = COIN_TABLE[level];
    if (!t) return null;
    if (!bot) return {win: t.win, draw: t.draw, loss: t.loss};
    return {win: Math.floor(t.win / 2), draw: Math.floor(t.draw / 2),
      loss: Math.floor(t.loss / 2)};
  }

  /* Stable key for the same-opponent daily limit: the bot is one
     opponent ('bot'); a human uses the server-sent id when present,
     else the normalized display name (weak, but all the protocol had);
     an anonymous human shares 'unknown' rather than evading the limit. */
  function opponentKey(opponent) {
    if (!opponent) return 'unknown';
    if (opponent.bot) return 'bot';
    var id = opponent.id != null ? String(opponent.id).trim() : '';
    if (id) return 'u:' + id.slice(0, 64);
    var name = normFaKey(opponent.name).toLowerCase();
    return name ? 'name:' + name.slice(0, 64) : 'unknown';
  }

  /* Amount this match wants to pay, before the live daily cap /
     same-opponent counting. Gates, in order: guest = 0 always;
     <3 correct (or unknown correct count) = 0; already 3+ games today
     vs this opponent = 0. A server-sent amount is then authoritative
     (not re-tabled, not halved for a bot), sanity-clamped to 0..50.
     Otherwise the per-level table, halved and floored vs the bot. An
     unknown level/outcome pays 0 rather than an invented amount. */
  function coinAward(opts) {
    var o = opts || {};
    if (o.guest) return 0;
    var correct = typeof o.correct === 'number' ? o.correct : o.youCorrect;
    if (!(typeof correct === 'number' && isFinite(correct) &&
        Math.floor(correct) >= DUEL_MIN_CORRECT)) return 0;
    if (typeof o.opponentGamesToday === 'number' &&
        isFinite(o.opponentGamesToday) &&
        o.opponentGamesToday >= DUEL_SAME_OPPONENT_DAILY_LIMIT) return 0;
    if (typeof o.serverCoins === 'number' && isFinite(o.serverCoins))
      return clamp(Math.round(o.serverCoins), 0, 50);
    var t = coinTable(o.level, !!o.bot);
    if (!t) return 0;
    var amount = t[o.outcome];
    return typeof amount === 'number' ? amount : 0;
  }

  /* friend codes: exactly 6 digits; Persian/Arabic digits accepted */
  function normalizeCode(s) {
    return String(s || '')
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
      .replace(/[\s-]/g, '');
  }
  function validCode(s) { return /^\d{6}$/.test(normalizeCode(s)); }
  function genCode(rng) {
    var r = rng || Math.random, out = '';
    for (var i = 0; i < 6; i++) out += String(Math.floor(r() * 10));
    return out;
  }

  /* ── protocol v1 (docs/duel-protocol-v1.md) ── */
  function joinMessage(o) {
    var m = {v: 1, type: 'join', mode: o.mode, level: isLevel(o.level) ? o.level : 'B1',
      name: String(o.name || '').slice(0, 40)};
    if (o.mode !== 'random') m.code = normalizeCode(o.code);
    if (o.token) m.token = o.token;
    return m;
  }
  function answerMessage(i, choice, elapsedMs) {
    return {v: 1, type: 'answer', i: i,
      choice: (choice >= 0 && choice <= 3) ? choice : -1,
      elapsedMs: clamp(Math.round(+elapsedMs || 0), 0, QUESTION_MS)};
  }
  function simpleMessage(type) { return {v: 1, type: type}; }

  function num(v, lo, hi) {
    var n = +v; return isFinite(n) ? clamp(n, lo, hi) : null;
  }
  /* Parse + validate one server frame. Returns null for anything that is
     not a well-formed v1 message — the UI never trusts raw server JSON. */
  function parseServerMessage(raw) {
    var m = raw;
    if (typeof raw === 'string') { try { m = JSON.parse(raw); } catch (e) { return null; } }
    if (!m || typeof m !== 'object' || Array.isArray(m) || m.v !== 1) return null;
    switch (m.type) {
      case 'waiting':
        return {type: 'waiting', code: validCode(m.code) ? normalizeCode(m.code) : null};
      case 'matched': {
        var op = (m.opponent && typeof m.opponent === 'object') ? m.opponent : {};
        return {type: 'matched', matchId: String(m.matchId || ''),
          level: isLevel(m.level) ? m.level : null,
          opponent: {name: String(op.name || 'حریف').slice(0, 40), bot: !!op.bot,
            id: (typeof op.id === 'string' || typeof op.id === 'number')
              ? String(op.id).slice(0, 64) : null},
          total: num(m.total, 1, 50) || QUESTION_COUNT,
          questionMs: num(m.questionMs, 1000, 60000) || QUESTION_MS};
      }
      case 'question': {
        if (!Array.isArray(m.options) || m.options.length !== 4) return null;
        var opts = m.options.map(function (x) { return String(x == null ? '' : x); });
        if (opts.some(function (x) { return !x; }) || !String(m.en || '').trim()) return null;
        var qi = num(m.i, 0, 100);
        if (qi == null) return null;
        return {type: 'question', i: Math.floor(qi), en: String(m.en),
          options: opts, total: num(m.total, 1, 50) || QUESTION_COUNT,
          questionMs: num(m.questionMs, 1000, 60000) || QUESTION_MS};
      }
      case 'reveal': {
        var ri = num(m.i, 0, 100), correct = +m.correct;
        if (ri == null || !(correct >= 0 && correct <= 3) ||
            Math.floor(correct) !== correct) return null;
        return {type: 'reveal', i: Math.floor(ri), correct: Math.floor(correct),
          you: num(m.you, -1, 3), opp: num(m.opp, -1, 3),
          youScore: num(m.youScore, 0, 150) || 0, oppScore: num(m.oppScore, 0, 150) || 0,
          youTotal: num(m.youTotal, 0, 100000) || 0, oppTotal: num(m.oppTotal, 0, 100000) || 0};
      }
      case 'result': {
        var wrong = Array.isArray(m.wrong) ? m.wrong.filter(function (w) {
          return w && String(w.en || '').trim() && String(w.fa || '').trim();
        }).map(function (w) { return {en: String(w.en), fa: String(w.fa)}; }) : null;
        return {type: 'result',
          youTotal: num(m.youTotal, 0, 100000) || 0, oppTotal: num(m.oppTotal, 0, 100000) || 0,
          youCorrect: num(m.youCorrect, 0, 50), oppCorrect: num(m.oppCorrect, 0, 50),
          coins: (typeof m.coins === 'number' && isFinite(m.coins)) ? m.coins : null,
          wrong: wrong};
      }
      case 'error':
        return {type: 'error', code: String(m.code || ''),
          message: String(m.message || '').slice(0, 200)};
      case 'opponent-left':
        return {type: 'opponent-left'};
      default:
        return null;
    }
  }

  /* Endpoint: explicit config wins; otherwise derive from the bot Worker
     URL (workers.dev, no custom domain): https://host -> wss://host/duel */
  function duelEndpoint(cfg, stored) {
    var explicit = (cfg && cfg.duel) || stored || '';
    if (explicit) return String(explicit);
    var bot = (cfg && cfg.bot) || 'https://kiara-vocab-bot.stagmusic4.workers.dev';
    return String(bot).replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')
      .replace(/\/+$/, '') + '/duel';
  }

  /* Thin online client; WebSocketImpl injectable for tests. */
  function createOnlineClient(opts) {
    var WS = opts.WebSocketImpl || root.WebSocket;
    var ws = null, closed = false;
    return {
      connect: function (join) {
        if (!WS) { if (opts.onError) opts.onError(new Error('no-websocket')); return false; }
        try { ws = new WS(opts.url); } catch (e) {
          if (opts.onError) opts.onError(e); return false;
        }
        ws.onopen = function () { try { ws.send(JSON.stringify(join)); } catch (e) {} };
        ws.onmessage = function (ev) {
          var m = parseServerMessage(ev && ev.data);
          if (m && opts.onMessage) opts.onMessage(m);
        };
        ws.onerror = function (e) { if (!closed && opts.onError) opts.onError(e); };
        ws.onclose = function () { if (!closed && opts.onClose) opts.onClose(); };
        return true;
      },
      send: function (msg) {
        if (!ws || ws.readyState !== 1) return false;
        try { ws.send(JSON.stringify(msg)); return true; } catch (e) { return false; }
      },
      close: function () {
        closed = true;
        if (ws) { try { ws.close(); } catch (e) {} ws = null; }
      },
      isOpen: function () { return !!ws && ws.readyState === 1; }
    };
  }

  var Core = {LEVELS: LEVELS, QUESTION_COUNT: QUESTION_COUNT, QUESTION_MS: QUESTION_MS,
    MATCH_WAIT_MS: MATCH_WAIT_MS, REVEAL_MS: REVEAL_MS, BOT_SKILL: BOT_SKILL,
    scoreAnswer: scoreAnswer, buildQuestions: buildQuestions, botPlan: botPlan,
    createLocalMatch: createLocalMatch, coinAward: coinAward,
    COIN_TABLE: COIN_TABLE, coinTable: coinTable, opponentKey: opponentKey,
    DUEL_DAILY_COIN_CAP: DUEL_DAILY_COIN_CAP,
    DUEL_SAME_OPPONENT_DAILY_LIMIT: DUEL_SAME_OPPONENT_DAILY_LIMIT,
    DUEL_MIN_CORRECT: DUEL_MIN_CORRECT,
    normalizeCode: normalizeCode, validCode: validCode, genCode: genCode,
    joinMessage: joinMessage, answerMessage: answerMessage,
    simpleMessage: simpleMessage, parseServerMessage: parseServerMessage,
    duelEndpoint: duelEndpoint, createOnlineClient: createOnlineClient,
    isLevel: isLevel, normalizeLevel: normalizeLevel};
  root.KiaraDuelCore = Core;
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;

  /* ───────────────────────── UI ───────────────────────── */
  if (typeof document === 'undefined' || !document.getElementById) return;

  var FA = '۰۱۲۳۴۵۶۷۸۹';
  function fa(n) { return String(n).replace(/\d/g, function (d) { return FA[+d]; }); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c];
    });
  }
  function $(s, r) { return (r || document).querySelector(s); }
  function toast(msg) { if (root.KIARA && KIARA.toast) KIARA.toast(msg); }
  function go(scr) { if (root.KIARA && KIARA.go) KIARA.go(scr); }
  function clay(name) {
    return '<img class="clay" src="icons/clay-' + name + '.webp" alt="" draggable="false">';
  }
  function isGuest() {
    return !(root.KiaraAuth && KiaraAuth.isLogged && KiaraAuth.isLogged());
  }
  function myName() {
    if (root.KL && KL.duelName) { try { return KL.duelName() || 'تو'; } catch (e) {} }
    return 'تو';
  }
  function poolFor(level) {
    if (root.KL && KL.duelPool) { try { return KL.duelPool(level) || []; } catch (e) {} }
    var bank = (root.KIARA && KIARA.KBW && KIARA.KBW[level]) || [];
    return bank.map(function (e) { return {en: e[0], fa: e[2]}; });
  }

  var S = {view: 'lobby', level: 'B1', mode: 'random', code: '',
    match: null, client: null, opponent: null, online: false,
    q: null, qi: 0, total: QUESTION_COUNT, questionMs: QUESTION_MS,
    startedAt: 0, myChoice: -1, reveal: null, scores: {you: 0, opp: 0},
    result: null, coins: 0, coinsWant: 0, coinsReason: '', coinsSettled: false,
    wrongAdded: false, timers: [], raf: 0,
    searching: false, gen: 0, records: [], onFail: null, revealAt: 0, coinsCapped: false};

  function later(fn, ms) { var t = setTimeout(fn, ms); S.timers.push(t); return t; }
  function clearTimers() {
    S.timers.forEach(clearTimeout); S.timers = [];
    if (S.raf) { clearInterval(S.raf); S.raf = 0; }
  }
  function screenOn() {
    var el = document.getElementById('scr-duel');
    return !!(el && el.classList.contains('on'));
  }

  function buildScreen() {
    if (document.getElementById('scr-duel')) return;
    var scr = document.createElement('section');
    scr.className = 'scr'; scr.id = 'scr-duel';
    scr.innerHTML = '<div class="kd" id="kduel"></div>';
    var stage = document.querySelector('.stage') || document.body;
    stage.appendChild(scr);
  }
  function rootEl() { return document.getElementById('kduel'); }

  function topHtml(title, sub) {
    return '<div class="kd-top">' +
      '<button class="kd-back" data-act="back">⬅️ برگشت</button>' +
      '<div class="kd-title"><h1>' + esc(title) + '</h1>' +
      (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      '<span class="kd-tile">' + clay('medal') + '</span></div>';
  }

  function renderLobby() {
    S.view = 'lobby';
    var guest = isGuest();
    var humanCoins = coinTable(S.level, false) || {win: 0, draw: 0, loss: 0};
    var botCoins = coinTable(S.level, true) || {win: 0, draw: 0, loss: 0};
    var el = rootEl(); if (!el) return;
    el.innerHTML = topHtml('⚔️ دوئل لغت', '۱۰ سؤال · هر سؤال ۱۰ ثانیه') +
      '<div class="kd-hero"><b>جواب درست = ۱۰۰ امتیاز</b>' +
      '<span>+ تا ۵۰ امتیاز سرعت؛ هرچی سریع‌تر، امتیاز بیشتر ⚡</span></div>' +
      '<div class="kd-sec"><h2>سطح دوئل</h2></div>' +
      '<div class="kd-levels" role="radiogroup" aria-label="سطح دوئل">' +
      LEVELS.map(function (lv) {
        return '<button class="kd-level' + (S.level === lv ? ' on' : '') +
          '" data-level="' + lv + '" role="radio" aria-checked="' +
          (S.level === lv) + '">' + lv + '</button>';
      }).join('') + '</div>' +
      '<div class="kd-coininfo"><b>🪙 سکهٔ سطح ' + esc(S.level) + ':</b>' +
      '<span>برد ' + fa(humanCoins.win) + ' · مساوی ' + fa(humanCoins.draw) +
      ' · باخت ' + fa(humanCoins.loss) + '</span>' +
      '<span>با ربات 🤖: برد ' + fa(botCoins.win) + ' · مساوی ' +
      fa(botCoins.draw) + ' · باخت ' + fa(botCoins.loss) + '</span>' +
      '<small>حداقل ' + fa(DUEL_MIN_CORRECT) + ' جواب درست لازمه؛ سقف روزانه ' +
      fa(DUEL_DAILY_COIN_CAP) + ' سکه و حداکثر ' +
      fa(DUEL_SAME_OPPONENT_DAILY_LIMIT) +
      ' دوئل سکه‌دار با هر حریف در روز.' +
      (guest ? ' مهمان سکه نمی‌گیرد.' : '') + '</small></div>' +
      '<button class="kd-btn" data-act="random">🎲 حریف تصادفی</button>' +
      '<div class="kd-card"><h3>👥 دوئل با دوست</h3>' +
      '<p>یه کد ۶ رقمی بساز و به دوستت بده، یا کد دوستت رو وارد کن.</p>' +
      '<button class="kd-btn alt" data-act="friend-create">ساختن کد دوئل</button>' +
      '<div class="kd-join"><input id="kd-code" inputmode="numeric" ' +
      'autocomplete="off" maxlength="8" placeholder="کد ۶ رقمی" ' +
      'aria-label="کد ۶ رقمی دوست">' +
      '<button class="kd-btn small" data-act="friend-join">ورود با کد</button></div></div>' +
      (guest
        ? '<p class="kd-note">حالت مهمان: دوئل آفلاین با ربات 🤖 بازی می‌کنی و سکه نمی‌گیری. ' +
          'برای حریف واقعی و سکه، وارد حسابت شو.</p>'
        : '<p class="kd-note">اگه تا ۸ ثانیه حریف پیدا نشه، ربات 🤖 جاش رو می‌گیره.</p>');
    wireLobby(el);
  }
  function wireLobby(el) {
    $('[data-act="back"]', el).addEventListener('click', leaveToHome);
    Array.prototype.forEach.call(el.querySelectorAll('[data-level]'), function (b) {
      b.addEventListener('click', function () {
        S.level = b.getAttribute('data-level'); S._touched = true; renderLobby();
      });
    });
    $('[data-act="random"]', el).addEventListener('click', function () {
      startRandom();
    });
    $('[data-act="friend-create"]', el).addEventListener('click', function () {
      startFriend('friend-create', genCode());
    });
    $('[data-act="friend-join"]', el).addEventListener('click', function () {
      var input = document.getElementById('kd-code');
      var code = normalizeCode(input && input.value);
      if (!validCode(code)) { toast('کد باید ۶ رقم باشه'); return; }
      startFriend('friend-join', code);
    });
  }

  function renderSearching(title, sub, code) {
    S.view = 'searching';
    var el = rootEl(); if (!el) return;
    el.innerHTML = topHtml('⚔️ دوئل لغت', S.level) +
      '<div class="kd-center"><div class="kd-spin" aria-hidden="true"></div>' +
      '<h2>' + esc(title) + '</h2><p>' + esc(sub) + '</p>' +
      (code ? '<div class="kd-code-big" dir="ltr">' + esc(fa(code)) + '</div>' +
        '<p class="kd-note">این کد رو به دوستت بده تا وارد دوئل بشه.</p>' : '') +
      '<button class="kd-btn alt" data-act="cancel">لغو</button></div>';
    $('[data-act="back"]', el).addEventListener('click', abortToLobby);
    $('[data-act="cancel"]', el).addEventListener('click', abortToLobby);
  }

  function renderMatched() {
    S.view = 'matched';
    var el = rootEl(); if (!el) return;
    var op = S.opponent || {name: 'حریف', bot: false};
    el.innerHTML = topHtml('⚔️ دوئل لغت', S.level) +
      '<div class="kd-vs"><div class="kd-player"><span class="kd-ava">🙂</span>' +
      '<b>' + esc(myName()) + '</b></div><span class="kd-vs-x">VS</span>' +
      '<div class="kd-player"><span class="kd-ava">' + (op.bot ? '🤖' : '🙂') +
      '</span><b>' + esc(op.name) + (op.bot ? ' 🤖' : '') + '</b></div></div>' +
      '<p class="kd-note kd-center-note">' +
      (op.bot ? 'حریف آنلاین پیدا نشد؛ با ربات بازی می‌کنی 🤖' : 'حریف پیدا شد! آماده باش…') +
      '</p>';
    $('[data-act="back"]', el).addEventListener('click', abortToLobby);
  }

  function renderQuestion() {
    S.view = 'question';
    var el = rootEl(); if (!el || !S.q) return;
    var op = S.opponent || {name: 'حریف', bot: false};
    el.innerHTML = topHtml('⚔️ دوئل لغت', 'سؤال ' + fa(S.qi + 1) + ' از ' + fa(S.total)) +
      '<div class="kd-scorebar">' +
      '<span class="kd-score you"><b>' + fa(S.scores.you) + '</b>' + esc(myName()) + '</span>' +
      '<span class="kd-timer" id="kd-timer">' + fa(Math.ceil(S.questionMs / 1000)) + '</span>' +
      '<span class="kd-score opp"><b>' + fa(S.scores.opp) + '</b>' +
      esc(op.name) + (op.bot ? ' 🤖' : '') + '</span></div>' +
      '<div class="kd-tbar"><i id="kd-tbar"></i></div>' +
      '<div class="kd-qcard"><div class="kd-word" dir="ltr">' + esc(S.q.en) + '</div>' +
      '<div class="kd-qhint">معنی درستش کدومه؟</div></div>' +
      '<div class="kd-opts">' + S.q.options.map(function (o, idx) {
        return '<button class="kd-opt" data-opt="' + idx + '">' +
          '<span>' + esc(o) + '</span><span class="kd-badge" data-badge></span></button>';
      }).join('') + '</div>' +
      '<p class="kd-status" id="kd-status"></p>';
    $('[data-act="back"]', el).addEventListener('click', abortToLobby);
    Array.prototype.forEach.call(el.querySelectorAll('[data-opt]'), function (b) {
      b.addEventListener('click', function () {
        answer(+b.getAttribute('data-opt'));
      });
    });
  }

  function paintReveal(rec) {
    S.reveal = rec;
    S.scores = {you: rec.youTotal, opp: rec.oppTotal};
    var el = rootEl(); if (!el) return;
    Array.prototype.forEach.call(el.querySelectorAll('[data-opt]'), function (b) {
      var idx = +b.getAttribute('data-opt');
      b.disabled = true;
      if (idx === rec.correct) b.classList.add('ok');
      if (idx === rec.you && rec.you !== rec.correct) b.classList.add('bad');
      if (idx === rec.you) b.classList.add('mine');
      var badge = $('[data-badge]', b), tags = [];
      if (idx === rec.you) tags.push('تو');
      if (idx === rec.opp) tags.push('حریف');
      if (badge) badge.textContent = tags.join(' · ');
      if (idx === rec.opp) b.classList.add('theirs');
    });
    var status = document.getElementById('kd-status');
    if (status) {
      status.textContent = rec.you === rec.correct
        ? 'آفرین! +' + fa(rec.youScore) + ' امتیاز 🎉'
        : rec.you < 0 ? 'وقتت تموم شد ⏰' : 'اشتباه بود؛ جواب درست سبزه.';
    }
    /* refresh the score chips without rebuilding the question */
    var chips = el.querySelectorAll('.kd-score b');
    if (chips[0]) chips[0].textContent = fa(rec.youTotal);
    if (chips[1]) chips[1].textContent = fa(rec.oppTotal);
  }

  function renderResult() {
    S.view = 'result';
    var el = rootEl(); if (!el || !S.result) return;
    var r = S.result, op = S.opponent || {name: 'حریف', bot: false};
    var title = r.outcome === 'win' ? '🏆 بردی!' :
      r.outcome === 'draw' ? '🤝 مساوی شد' : 'باختی؛ دفعه بعد 💪';
    var coinText, coinNote = '';
    if (S.coins > 0) {
      coinText = '🪙 +' + fa(S.coins) + ' سکه گرفتی';
      if (S.coinsReason === 'daily-cap')
        coinNote = 'به سقف روزانهٔ ' + fa(DUEL_DAILY_COIN_CAP) + ' سکهٔ دوئل رسیدی';
    } else if (S.coinsReason === 'guest' || isGuest()) {
      coinText = 'حالت مهمان: سکه‌ای در کار نیست';
    } else if (S.coinsReason === 'low-correct') {
      coinText = 'کمتر از ' + fa(DUEL_MIN_CORRECT) +
        ' جواب درست داشتی؛ سکه‌ای در کار نیست';
    } else if (S.coinsReason === 'opponent-limit') {
      coinText = 'سقف ' + fa(DUEL_SAME_OPPONENT_DAILY_LIMIT) +
        ' دوئل سکه‌دار امروز با این حریف پر شده';
    } else if (S.coinsReason === 'daily-cap' || S.coinsCapped) {
      coinText = 'سقف سکهٔ امروزت پر شده';
    } else {
      coinText = 'این بار سکه‌ای نگرفتی';
    }
    el.innerHTML = topHtml('⚔️ نتیجه دوئل', S.level) +
      '<div class="kd-center"><img class="kd-mascot" src="kiara-mascot.webp" alt="">' +
      '<h2>' + title + '</h2>' +
      '<div class="kd-final"><div><b>' + fa(r.youTotal) + '</b><span>' +
      esc(myName()) + ' · ' + fa(r.youCorrect) + ' درست</span></div>' +
      '<span class="kd-vs-x">:</span>' +
      '<div><b>' + fa(r.oppTotal) + '</b><span>' + esc(op.name) +
      (op.bot ? ' 🤖' : '') + ' · ' + fa(r.oppCorrect) + ' درست</span></div></div>' +
      '<p class="kd-coins">' + coinText + '</p>' +
      (coinNote ? '<p class="kd-note">' + coinNote + '</p>' : '') + '</div>' +
      (r.wrong.length
        ? '<div class="kd-card"><h3>اشتباه‌های این دوئل</h3>' +
          r.wrong.map(function (w) {
            return '<div class="kd-wrong"><b dir="ltr">' + esc(w.en) + '</b>' +
              '<span>' + esc(w.fa) + '</span></div>';
          }).join('') +
          '<button class="kd-btn alt" data-act="add-wrong"' +
          (S.wrongAdded ? ' disabled' : '') + '>' +
          (S.wrongAdded ? '✓ به مرور اضافه شد' : 'افزودن اشتباه‌ها به مرور') +
          '</button></div>'
        : '<p class="kd-note kd-center-note">هیچ اشتباهی نداشتی، آفرین! 🌟</p>') +
      '<button class="kd-btn" data-act="rematch">🔁 دوئل دوباره</button>' +
      '<button class="kd-btn alt" data-act="lobby">بازگشت به لابی دوئل</button>';
    $('[data-act="back"]', el).addEventListener('click', leaveToHome);
    $('[data-act="lobby"]', el).addEventListener('click', function () {
      cleanupMatch(); renderLobby();
    });
    $('[data-act="rematch"]', el).addEventListener('click', rematch);
    var addBtn = $('[data-act="add-wrong"]', el);
    if (addBtn) addBtn.addEventListener('click', function () {
      var n = 0;
      if (root.KL && KL.duelMistakes) {
        try { n = KL.duelMistakes(r.wrong) || 0; } catch (e) {}
      }
      S.wrongAdded = true;
      toast(n ? fa(n) + ' واژه به مرور اشتباه‌ها اضافه شد' : 'به مرور اضافه شد');
      renderResult();
    });
  }

  /* ── match flow ── */
  function cleanupMatch() {
    S.gen++; clearTimers();
    if (S.client) { S.client.close(); S.client = null; }
    S.match = null; S.q = null; S.reveal = null; S.searching = false; S.onFail = null;
  }
  function abortToLobby() {
    if (S.client && S.client.isOpen()) S.client.send(simpleMessage('leave'));
    cleanupMatch(); renderLobby();
  }
  function leaveToHome() {
    cleanupMatch();
    if (root.KIARA && KIARA.back) KIARA.back(); else go('home');
  }

  function startBotMatch(reason) {
    cleanupMatch();
    var questions = buildQuestions(poolFor(S.level), QUESTION_COUNT);
    if (!questions.length) {
      toast('برای این سطح واژه کافی پیدا نشد');
      renderLobby(); return;
    }
    S.online = false;
    S.opponent = {name: 'ربات کیارا', bot: true};
    S.match = createLocalMatch({questions: questions, level: S.level});
    S.total = questions.length; S.questionMs = QUESTION_MS;
    S.scores = {you: 0, opp: 0}; S.records = []; S.result = null;
    S.wrongAdded = false; S.coins = 0; S.coinsWant = 0;
    S.coinsReason = ''; S.coinsCapped = false; S.coinsSettled = false;
    renderMatched();
    var gen = S.gen;
    later(function () { if (gen === S.gen && screenOn()) beginQuestion(0); }, 1300);
  }

  function beginQuestion(i) {
    S.qi = i; S.myChoice = -2; S.reveal = null;
    S.q = S.online ? S.q : S.match.current();
    if (!S.q) return;
    renderQuestion();
    S.startedAt = Date.now();
    var gen = S.gen;
    if (S.raf) clearInterval(S.raf);
    S.raf = setInterval(function () {
      if (gen !== S.gen) return;
      if (!screenOn()) { cleanupMatch(); return; }  // left via bottom nav
      var elapsed = Date.now() - S.startedAt;
      var left = Math.max(0, S.questionMs - elapsed);
      var t = document.getElementById('kd-timer');
      if (t) t.textContent = fa(Math.ceil(left / 1000));
      var bar = document.getElementById('kd-tbar');
      if (bar) bar.style.width = (left / S.questionMs * 100) + '%';
      if (!S.online && S.match) {
        var rec = S.match.tick(elapsed);
        if (rec) onReveal(rec);
      } else if (S.online && elapsed >= S.questionMs && S.myChoice < 0 && !S.reveal) {
        answer(-1);
      }
    }, 100);
  }

  function answer(choice) {
    if (S.reveal || S.myChoice !== -2) return;
    var elapsed = Date.now() - S.startedAt;
    S.myChoice = choice;
    var el = rootEl();
    if (el) Array.prototype.forEach.call(el.querySelectorAll('[data-opt]'), function (b) {
      b.disabled = true;
      if (+b.getAttribute('data-opt') === choice) b.classList.add('mine');
    });
    var status = document.getElementById('kd-status');
    if (status) status.textContent = choice < 0 ? 'وقتت تموم شد ⏰' : 'منتظر حریف…';
    if (S.online) {
      if (!S.client || !S.client.send(answerMessage(S.qi, choice, elapsed))) {
        toast('ارتباط با سرور دوئل قطع شد');
        abortToLobby();
        return;
      }
      /* server silence guard: never hang on a dead socket */
      var gen = S.gen, qi = S.qi;
      later(function () {
        if (gen === S.gen && S.qi === qi && !S.reveal && S.view === 'question') {
          toast('ارتباط با سرور دوئل قطع شد');
          abortToLobby();
        }
      }, 12000);
    } else if (S.match) {
      var rec = choice >= 0 ? S.match.submit(choice, elapsed) : S.match.tick(elapsed);
      if (rec) onReveal(rec);
    }
  }

  function onReveal(rec) {
    if (S.reveal && S.reveal.i === rec.i) return;
    if (S.raf) { clearInterval(S.raf); S.raf = 0; }
    var full = {i: rec.i, en: S.q ? S.q.en : rec.en,
      options: S.q ? S.q.options : rec.options, correct: rec.correct,
      fa: rec.fa || (S.q ? S.q.options[rec.correct] : ''),
      you: rec.you, opp: rec.opp, youScore: rec.youScore, oppScore: rec.oppScore,
      youTotal: rec.youTotal, oppTotal: rec.oppTotal};
    S.records.push(full); S.revealAt = Date.now();
    paintReveal(full);
    var gen = S.gen;
    later(function () {
      if (gen !== S.gen) return;
      if (S.online) return;               // server sends next question/result
      var next = S.match.next();
      if (next) beginQuestion(S.match.index());
      else finishLocal();
    }, REVEAL_MS);
  }

  /* Settle once per match. Signed-in games always go through
     KL.duelAwardInfo — even when they pay 0 (<3 correct, server 0) —
     because every settled game counts toward the 3/day same-opponent
     limit; it also enforces the 200/day cap. Guests never count and
     never pay. A duplicate result frame cannot pay/count twice. */
  function settleCoins(outcome, serverCoins, youCorrect) {
    if (S.coinsSettled) return;
    S.coinsSettled = true;
    var correct = youCorrect != null ? youCorrect
      : (S.result ? S.result.youCorrect : null);
    if (isGuest()) {
      S.coins = 0; S.coinsWant = 0; S.coinsCapped = false;
      S.coinsReason = 'guest';
      return;
    }
    var want = coinAward({guest: false, bot: !!(S.opponent && S.opponent.bot),
      level: S.level, outcome: outcome, correct: correct,
      serverCoins: serverCoins});
    var key = opponentKey(S.opponent), info = null;
    if (root.KL && KL.duelAwardInfo) {
      try { info = KL.duelAwardInfo(want, key); } catch (e) {}
    }
    if (!info && root.KL && KL.duelAward) {
      try { info = {paid: KL.duelAward(want, key) || 0}; } catch (e) {}
    }
    var got = info && info.paid > 0 ? info.paid : 0;
    S.coins = got; S.coinsWant = want; S.coinsCapped = got < want;
    S.coinsReason = !(correct >= DUEL_MIN_CORRECT) ? 'low-correct'
      : info && info.opponentLimited ? 'opponent-limit'
      : got < want ? 'daily-cap'
      : want === 0 ? 'none' : '';
  }

  function finishLocal() {
    S.result = S.match.result();
    settleCoins(S.result.outcome, null, S.result.youCorrect);
    renderResult();
  }
  function finishOnline(m) {
    var youCorrect = m.youCorrect != null ? m.youCorrect
      : S.records.filter(function (r) { return r.you === r.correct; }).length;
    var oppCorrect = m.oppCorrect != null ? m.oppCorrect
      : S.records.filter(function (r) { return r.opp === r.correct; }).length;
    S.result = {youTotal: m.youTotal, oppTotal: m.oppTotal,
      youCorrect: youCorrect, oppCorrect: oppCorrect, total: S.total,
      outcome: m.youTotal > m.oppTotal ? 'win' : m.youTotal < m.oppTotal ? 'loss' : 'draw',
      records: S.records.slice(),
      wrong: m.wrong && m.wrong.length ? m.wrong
        : S.records.filter(function (r) { return r.you !== r.correct; })
            .map(function (r) { return {en: r.en, fa: r.fa}; })};
    settleCoins(S.result.outcome, m.coins, youCorrect);
    if (S.client) { /* keep socket for rematch */ }
    renderResult();
  }

  function rematch() {
    if (S.online && S.client && S.client.isOpen()) {
      S.result = null; S.records = []; S.wrongAdded = false; S.searching = true;
      S.coins = 0; S.coinsWant = 0; S.coinsReason = '';
      S.coinsCapped = false; S.coinsSettled = false;
      S.onFail = function () { toast('حریف دوئل دوباره رو قبول نکرد'); abortToLobby(); };
      S.scores = {you: 0, opp: 0};
      renderSearching('منتظر قبول حریف…', 'درخواست دوئل دوباره فرستاده شد');
      S.client.send(simpleMessage('rematch'));
      var gen = S.gen;
      later(function () {
        if (gen === S.gen && S.view === 'searching') {
          toast('حریف جواب نداد');
          abortToLobby();
        }
      }, 20000);
      return;
    }
    if (S.mode === 'random') startRandom();
    else startBotMatch('rematch');
  }

  /* ── online entry points ── */
  function endpoint() {
    var stored = '';
    try { stored = localStorage.getItem('kiara.duel.url') || ''; } catch (e) {}
    return duelEndpoint(root.KIARA_CFG || null, stored);
  }
  function withToken(fn) {
    if (root.KiaraAuth && KiaraAuth.accessToken) {
      KiaraAuth.accessToken().then(function (t) { fn(t); }, function () { fn(null); });
    } else fn(null);
  }

  function connectOnline(mode, code, onFail) {
    cleanupMatch();
    S.mode = mode; S.code = code || ''; S.online = true; S.searching = true;
    S.onFail = onFail;
    S.result = null; S.records = []; S.wrongAdded = false;
    S.coins = 0; S.coinsWant = 0; S.coinsReason = '';
    S.coinsCapped = false; S.coinsSettled = false;
    S.scores = {you: 0, opp: 0};
    var gen = S.gen;
    withToken(function (token) {
      if (gen !== S.gen) return;
      var client = createOnlineClient({
        url: endpoint(),
        onMessage: function (m) { if (gen === S.gen) onServerMessage(m); },
        onError: function () { if (gen === S.gen && S.searching && S.onFail) S.onFail('error'); },
        onClose: function () {
          if (gen !== S.gen) return;
          if (S.searching && S.onFail) S.onFail('closed');
          else if (S.view === 'question' || S.view === 'matched') {
            toast('ارتباط با سرور دوئل قطع شد');
            abortToLobby();
          }
        }
      });
      S.client = client;
      if (!client.connect(joinMessage({mode: mode, level: S.level, code: code,
          name: myName(), token: token})) && S.onFail) S.onFail('error');
    });
  }

  function onServerMessage(m) {
    if (m.type === 'waiting') {
      if (m.code) { S.code = m.code; renderSearching('منتظر دوستتیم…',
        'به محض اینکه با این کد وارد بشه، دوئل شروع می‌شه', m.code); }
      return;
    }
    if (m.type === 'matched') {
      S.searching = false;
      S.opponent = m.opponent;
      if (m.level) S.level = m.level;
      S.total = m.total; S.questionMs = m.questionMs;
      S.records = []; S.scores = {you: 0, opp: 0};
      renderMatched();
      return;
    }
    if (m.type === 'question') {
      S.searching = false;
      var startQ = function () {
        S.q = {en: m.en, options: m.options};
        S.total = m.total; S.questionMs = m.questionMs;
        beginQuestion(m.i);
      };
      var waitQ = S.revealAt ? REVEAL_MS - (Date.now() - S.revealAt) : 0;
      if (waitQ > 60 && S.view === 'question') {
        var genQ = S.gen;
        later(function () { if (genQ === S.gen) startQ(); }, waitQ);
      } else startQ();
      return;
    }
    if (m.type === 'reveal') {
      if (m.i === S.qi) onReveal(m);
      return;
    }
    if (m.type === 'result') {
      var waitR = S.revealAt ? REVEAL_MS - (Date.now() - S.revealAt) : 0;
      if (waitR > 60 && S.view === 'question') {
        var genR = S.gen;
        later(function () { if (genR === S.gen) finishOnline(m); }, waitR);
      } else finishOnline(m);
      return;
    }
    if (m.type === 'opponent-left') {
      if (S.view === 'result') return;   // result already on screen
      toast('حریف از دوئل رفت');
      abortToLobby();
      return;
    }
    if (m.type === 'error') {
      if (S.searching && S.onFail) S.onFail('server-error');
      else { toast(m.message || 'خطای سرور دوئل'); abortToLobby(); }
    }
  }

  function startRandom() {
    S.mode = 'random';
    if (isGuest() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      startBotMatch('guest-or-offline');
      return;
    }
    renderSearching('دنبال حریف می‌گردیم…',
      'اگه تا ۸ ثانیه کسی پیدا نشه، ربات 🤖 میاد');
    connectOnline('random', '', function () {
      /* server unreachable / error before matched: bot, no fake result */
      if (S.view === 'searching') startBotMatch('online-failed');
    });
    var gen = S.gen;
    later(function () {
      if (gen === S.gen && S.searching && S.view === 'searching' && screenOn())
        startBotMatch('wait-timeout');
    }, MATCH_WAIT_MS);
  }

  function startFriend(mode, code) {
    if (isGuest()) {
      toast('برای دوئل با دوست اول وارد حسابت شو');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast('اینترنت نداری؛ دوئل با دوست آنلاین لازمه');
      return;
    }
    S.mode = mode;
    renderSearching(mode === 'friend-create' ? 'منتظر دوستتیم…' : 'در حال ورود به دوئل…',
      mode === 'friend-create'
        ? 'به محض اینکه با این کد وارد بشه، دوئل شروع می‌شه'
        : 'کد رو چک می‌کنیم…',
      mode === 'friend-create' ? code : '');
    connectOnline(mode, code, function () {
      if (S.view !== 'searching') return;
      cleanupMatch();
      toast('سرور دوئل در دسترس نیست؛ کمی بعد دوباره تلاش کن');
      renderLobby();
    });
  }

  /* open() = home-row entry (resumes a live match, default level follows
     the player's own level). open(level) = deep-link route
     (kiaraen://duel?level=…): a valid level is preselected and marked
     touched so the player-level default never overrides it, any live
     match/search is left, and the lobby is shown; a missing/unknown
     level still routes to the lobby on the default level. While an auth
     screen is up the level is preselected but the gate stays — the
     router would only bounce duel back to login anyway. */
  var DUEL_ENABLED = false; /* disabled for now (Mohammad 2026-12-29) */
  function open(level) {
    if (!DUEL_ENABLED) return;
    buildScreen();
    var routed = arguments.length > 0;
    var wanted = normalizeLevel(level);
    if (wanted) { S.level = wanted; S._touched = true; }
    else {
      /* default level follows the player's own level when it is a duel level */
      try {
        var st = root.KL && KL._t && KL._t.state && KL._t.state();
        if (st && isLevel(st.lvl) && S.view === 'lobby' && !S._touched) S.level = st.lvl;
      } catch (e) {}
    }
    if (routed) {
      if (S.view !== 'lobby') abortToLobby(); else renderLobby();
      var cur = document.querySelector('.scr.on');
      var curId = cur && cur.id ? cur.id.replace('scr-', '') : '';
      if (['login', 'signup', 'forgot', 'reset'].indexOf(curId) >= 0) return;
    } else if (S.view === 'lobby' || !S.q) renderLobby();
    go('duel');
  }

  buildScreen();
  if (S.view === 'lobby') renderLobby();
  /* Android back while on the duel screen: leave the match first */
  if (root.KL && !KL.onBack) {
    KL.onBack = function () {
      if (!screenOn()) return false;
      if (S.view === 'lobby' || S.view === 'result') { leaveToHome(); return true; }
      abortToLobby(); return true;
    };
  }
  root.KiaraDuel = {open: open, state: function () { return S; },
    _test: {startBotMatch: startBotMatch, renderLobby: renderLobby,
      renderResult: renderResult, answer: answer, settleCoins: settleCoins}};
})();
