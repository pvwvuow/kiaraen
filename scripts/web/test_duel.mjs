#!/usr/bin/env node
/* Duel tests: pure core of web/kiara-duel.js (scoring, question building,
 * bot plan, local match engine, coin rules, friend codes, protocol v1
 * builders/parsers, online client with a fake WebSocket) + static wiring
 * checks (build scripts, patches, home entry, design tokens).
 * The online path is protocol-only until the Worker /duel endpoint is
 * live — these tests pin the wire format, not a real server.
 * Run: node scripts/web/test_duel.mjs */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {fileURLToPath} from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = p => fs.readFileSync(path.join(ROOT, p), "utf8");
let fail = 0, total = 0;
const eq = (a, b, label) => {
  total++;
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log((ok ? "ok   " : "FAIL ") + label + (ok ? "" : ` — got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`));
  if (!ok) fail++;
};

/* load the core without a DOM (UI part must stay inert) */
const sandbox = {console, setTimeout, clearTimeout, setInterval, clearInterval};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(read("web/kiara-duel.js"), sandbox);
const C = sandbox.KiaraDuelCore;
eq(!!C, true, "core exposed without DOM");
eq(C.LEVELS, ["A2", "B1", "B2", "C1"], "levels A2/B1/B2/C1");
eq([C.QUESTION_COUNT, C.QUESTION_MS, C.MATCH_WAIT_MS], [10, 10000, 8000],
  "10 questions, 10s each, 8s match wait");

/* deterministic rng */
const seeded = seed => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

/* ── scoring: 100 + up to 50 speed ── */
eq(C.scoreAnswer(true, 0), 150, "instant correct = 150");
eq(C.scoreAnswer(true, 5000), 125, "5s correct = 125");
eq(C.scoreAnswer(true, 10000), 100, "10s correct = 100");
eq(C.scoreAnswer(true, 99999), 100, "over-window elapsed clamped to 100");
eq(C.scoreAnswer(false, 0), 0, "wrong = 0");
eq(C.scoreAnswer(true, -50), 150, "negative elapsed clamped");

/* ── question building ── */
const pool = [];
for (let i = 0; i < 40; i++) pool.push({en: "word" + i, fa: "معنی" + i});
pool.push({en: "word0", fa: "تکراری"});          // duplicate en dropped
pool.push({en: "other", fa: "معنی1"});            // duplicate fa dropped
pool.push({en: "", fa: "خالی"}, {en: "nof a", fa: ""});
const qs = C.buildQuestions(pool, 10, seeded(7));
eq(qs.length, 10, "builds 10 questions");
eq(qs.every(q => q.options.length === 4), true, "4 FA options each");
eq(qs.every(q => new Set(q.options).size === 4), true, "options distinct");
eq(new Set(qs.map(q => q.en)).size, 10, "targets distinct");
eq(qs.every(q => q.options[q.correct] === "معنی" + q.en.slice(4)), true,
  "correct index points at the real meaning");
eq(C.buildQuestions(pool.slice(0, 5), 10, seeded(1)), [], "small pool -> no fake questions");
eq(C.buildQuestions(null, 10), [], "null pool -> []");
const qs2 = C.buildQuestions(pool.map(p => [p.en, p.fa]), 10, seeded(7));
eq(qs2.map(q => q.en), qs.map(q => q.en), "array pool shape works the same");

/* ── bot plan ── */
const plan = C.botPlan(qs, "B1", seeded(3));
eq(plan.length, 10, "bot plan covers every question");
eq(plan.every(p => p.choice >= 0 && p.choice <= 3), true, "bot choices in range");
eq(plan.every(p => p.delayMs >= 1400 && p.delayMs <= 7500), true,
  "bot answers inside the 10s window");
eq(C.botPlan(qs, "B1", seeded(3)), plan, "bot plan deterministic under seeded rng");
const strong = C.botPlan(qs, "C1", () => 0.01);
eq(strong.every((p, i) => p.choice === qs[i].correct), true,
  "bot that knows answers correctly");

/* ── local match engine: full game ── */
{
  const questions = C.buildQuestions(pool, 10, seeded(11));
  const botPlan = questions.map(q => ({choice: q.correct, delayMs: 3000}));
  const m = C.createLocalMatch({questions, plan: botPlan});
  eq(m.current().en, questions[0].en, "match starts at question 1");
  /* answer fast + correct: reveal waits for the bot */
  eq(m.submit(questions[0].correct, 1000), null, "no reveal before bot answers");
  eq(m.submit(0, 1100), null, "second submit ignored");
  const rec = m.tick(3000);
  eq(rec.youScore, 145, "1s correct scores 145");
  eq(rec.oppScore, 135, "bot 3s correct scores 135");
  eq([rec.you, rec.opp, rec.correct].every(x => x === questions[0].correct), true,
    "reveal carries you/opp/correct");
  m.next();
  /* timeout: no submit, tick past the window reveals */
  const rec2 = m.tick(10000);
  eq(rec2.you, -1, "timeout recorded as no answer");
  eq(rec2.youScore, 0, "timeout scores 0");
  m.next();
  /* wrong answer */
  const wrongChoice = (questions[2].correct + 1) % 4;
  m.submit(wrongChoice, 2000);
  const rec3 = m.tick(3000);
  eq(rec3.youScore, 0, "wrong answer scores 0");
  eq(rec3.fa, questions[2].options[questions[2].correct], "reveal carries correct FA");
  /* finish the rest correctly + fast */
  let r;
  while ((r = m.next())) {
    m.submit(r.correct, 500);
    m.tick(3000);
  }
  eq(m.isDone(), true, "match done after 10 questions");
  const res = m.result();
  eq(res.total, 10, "result total 10");
  eq(res.youCorrect, 8, "8 correct (1 timeout, 1 wrong)");
  eq(res.oppCorrect, 10, "bot got all 10");
  eq(res.wrong.length, 2, "wrong list = timeout + wrong");
  eq(res.wrong[0].en, questions[1].en, "wrong list keeps the word");
  eq(res.outcome, res.youTotal > res.oppTotal ? "win" :
     res.youTotal < res.oppTotal ? "loss" : "draw", "outcome matches totals");
  eq(m.submit(0, 0), null, "no answering after done");
}

/* ── coin rules: Mohammad's exact table ──
   human win/draw/loss A2 10/5/2, B1 15/7/3, B2 22/11/4, C1 30/15/5;
   vs bot half floored for every outcome; <3 correct = 0; guest = 0;
   4th+ game/day vs same opponent = 0; daily cap 200 (live layer). */
eq(C.COIN_TABLE, {A2: {win: 10, draw: 5, loss: 2}, B1: {win: 15, draw: 7, loss: 3},
  B2: {win: 22, draw: 11, loss: 4}, C1: {win: 30, draw: 15, loss: 5}},
  "coin table exact");
eq([C.DUEL_DAILY_COIN_CAP, C.DUEL_SAME_OPPONENT_DAILY_LIMIT, C.DUEL_MIN_CORRECT],
  [200, 3, 3], "daily cap 200, same-opponent limit 3, min correct 3");
const HUMAN = {A2: [10, 5, 2], B1: [15, 7, 3], B2: [22, 11, 4], C1: [30, 15, 5]};
const BOT = {A2: [5, 2, 1], B1: [7, 3, 1], B2: [11, 5, 2], C1: [15, 7, 2]};
for (const lv of C.LEVELS) {
  ["win", "draw", "loss"].forEach((outcome, i) => {
    eq(C.coinAward({level: lv, bot: false, outcome, correct: 7}), HUMAN[lv][i],
      `${lv} human ${outcome} = ${HUMAN[lv][i]}`);
    eq(C.coinAward({level: lv, bot: true, outcome, correct: 7}), BOT[lv][i],
      `${lv} bot ${outcome} = half floor ${BOT[lv][i]}`);
  });
  eq(C.coinTable(lv, false), {win: HUMAN[lv][0], draw: HUMAN[lv][1], loss: HUMAN[lv][2]},
    `${lv} lobby table (human)`);
  eq(C.coinTable(lv, true), {win: BOT[lv][0], draw: BOT[lv][1], loss: BOT[lv][2]},
    `${lv} lobby table (bot)`);
}
eq(C.coinTable("ZZ", false), null, "unknown level has no coin table");
eq(C.coinAward({level: "ZZ", outcome: "win", correct: 9}), 0,
  "unknown level pays 0, nothing invented");
eq(C.coinAward({level: "B1", outcome: "nope", correct: 9}), 0, "unknown outcome pays 0");
/* fewer than 3 correct: no coins, any level/outcome/bot */
eq(C.coinAward({level: "C1", outcome: "win", correct: 2}), 0, "2 correct: no coins");
eq(C.coinAward({level: "C1", bot: true, outcome: "win", correct: 0}), 0,
  "0 correct vs bot: no coins");
eq(C.coinAward({level: "A2", outcome: "loss", correct: 3}), 2,
  "exactly 3 correct pays (A2 loss = 2)");
eq(C.coinAward({level: "B1", outcome: "win", youCorrect: 5}), 15,
  "youCorrect alias accepted");
eq(C.coinAward({level: "B1", outcome: "win"}), 0,
  "unknown correct count pays 0 (fail closed)");
/* guest: always 0 */
eq(C.coinAward({guest: true, bot: true, level: "C1", outcome: "win", correct: 10}), 0,
  "guest offline bot: no coins");
eq(C.coinAward({guest: true, bot: false, level: "C1", outcome: "win", correct: 10,
    serverCoins: 30}), 0, "guest never earns, even if server says so");
/* same opponent: first 3 games of the day pay, 4th+ pays 0 */
eq(C.coinAward({level: "B1", outcome: "win", correct: 7, opponentGamesToday: 2}), 15,
  "3rd game vs same opponent still pays");
eq(C.coinAward({level: "B1", outcome: "win", correct: 7, opponentGamesToday: 3}), 0,
  "4th game vs same opponent pays 0");
eq(C.coinAward({level: "B1", bot: true, outcome: "win", correct: 7,
    opponentGamesToday: 9}), 0, "bot is one opponent for the daily limit");
/* server value authoritative when present: not re-tabled, not halved */
eq(C.coinAward({level: "C1", outcome: "win", correct: 7, serverCoins: 7}), 7,
  "server coins override the table");
eq(C.coinAward({level: "C1", outcome: "win", correct: 7, serverCoins: 0}), 0,
  "server 0 is authoritative, no table fallback");
eq(C.coinAward({level: "B1", bot: true, outcome: "win", correct: 7, serverCoins: 15}), 15,
  "server coins are not halved for a bot");
eq(C.coinAward({level: "ZZ", outcome: "win", correct: 7, serverCoins: 12}), 12,
  "server coins need no local level");
eq(C.coinAward({level: "B1", outcome: "win", correct: 7, serverCoins: 9999}), 50,
  "server coins sanity-clamped to 50");
eq(C.coinAward({level: "B1", outcome: "win", correct: 7, serverCoins: -5}), 0,
  "negative server coins pay 0");
eq(C.coinAward({level: "B1", outcome: "win", correct: 2, serverCoins: 15}), 0,
  "<3 correct gate still applies over a server value");
/* opponent keys for the same-opponent limit */
eq(C.opponentKey({name: "ربات کیارا", bot: true}), "bot", "bot opponent key");
eq(C.opponentKey({name: "سارا", bot: false, id: "u-123"}), "u:u-123",
  "human opponent key prefers server id");
eq(C.opponentKey({name: "  سارا   محمدی ", bot: false}), "name:سارا محمدی",
  "human opponent key falls back to normalized name");
eq(C.opponentKey({name: "علي", bot: false}), C.opponentKey({name: "علی", bot: false}),
  "Arabic/Persian name spellings share one opponent key");
eq(C.opponentKey({bot: false}), "unknown", "anonymous human shares the unknown key");
eq(C.opponentKey(null), "unknown", "missing opponent is unknown, not a free pass");

/* ── deep-link level (kiaraen://duel?level=…) ── */
eq(C.normalizeLevel("B2"), "B2", "deep-link level B2");
eq(C.normalizeLevel("c1"), "C1", "deep-link level is case-insensitive");
eq(C.normalizeLevel(" a2 "), "A2", "deep-link level trims spaces");
eq(C.normalizeLevel(""), null, "missing deep-link level -> default");
eq(C.normalizeLevel("ZZ"), null, "unknown deep-link level -> default");
eq(C.normalizeLevel("B3"), null, "non-duel level -> default");
eq(C.normalizeLevel(null), null, "null deep-link level -> default");
eq(C.normalizeLevel(2), null, "non-string deep-link level -> default");
eq(C.LEVELS.map(lv => C.normalizeLevel(lv.toLowerCase())), C.LEVELS,
  "every duel level round-trips through the deep link");

/* ── friend codes ── */
eq(C.validCode("123456"), true, "6-digit code valid");
eq(C.validCode("۱۲۳۴۵۶"), true, "Persian digits accepted");
eq(C.normalizeCode("۱۲۳-۴۵۶"), "123456", "code normalized");
eq(C.validCode("12345"), false, "5 digits invalid");
eq(C.validCode("12345a"), false, "letters invalid");
eq(C.validCode(""), false, "empty invalid");
eq(/^\d{6}$/.test(C.genCode(seeded(5))), true, "generated code is 6 digits");

/* ── protocol v1 builders ── */
eq(C.joinMessage({mode: "random", level: "B2", name: "x", token: "t"}),
  {v: 1, type: "join", mode: "random", level: "B2", name: "x", token: "t"},
  "join random");
eq(C.joinMessage({mode: "friend-join", level: "ZZ", code: "۱۲۳۴۵۶", name: "x"}),
  {v: 1, type: "join", mode: "friend-join", level: "B1", name: "x", code: "123456"},
  "join friend normalizes code + level");
eq(C.answerMessage(3, 2, 3400), {v: 1, type: "answer", i: 3, choice: 2, elapsedMs: 3400},
  "answer message");
eq(C.answerMessage(3, -1, 99999).elapsedMs, 10000, "answer elapsed clamped");
eq(C.simpleMessage("rematch"), {v: 1, type: "rematch"}, "rematch message");

/* ── protocol v1 parser ── */
eq(C.parseServerMessage('{"v":1,"type":"waiting","code":"123456"}'),
  {type: "waiting", code: "123456"}, "parse waiting");
eq(C.parseServerMessage({v: 1, type: "matched", matchId: "m1", level: "A2",
    opponent: {name: "سارا", bot: false}, total: 10, questionMs: 10000}).opponent,
  {name: "سارا", bot: false, id: null}, "parse matched human");
eq(C.parseServerMessage({v: 1, type: "matched",
    opponent: {name: "سارا", bot: false, id: 42}}).opponent.id, "42",
  "parse matched opponent id (same-opponent key)");
eq(C.parseServerMessage({v: 1, type: "matched", opponent: {name: "ربات", bot: true}})
    .opponent.bot, true, "parse matched bot flag");
const q = C.parseServerMessage({v: 1, type: "question", i: 0, en: "brilliant",
  options: ["الف", "ب", "ج", "د"], correct: 2});
eq([q.en, q.options.length, "correct" in q], ["brilliant", 4, false],
  "parse question (correct index never trusted/kept)");
eq(C.parseServerMessage({v: 1, type: "question", i: 0, en: "x", options: ["a", "b"]}),
  null, "question with 2 options rejected");
eq(C.parseServerMessage({v: 1, type: "reveal", i: 0, correct: 2, you: 2, opp: 1,
    youScore: 133, oppScore: 0, youTotal: 133, oppTotal: 0}).youScore, 133,
  "parse reveal");
eq(C.parseServerMessage({v: 1, type: "reveal", i: 0, correct: 9}), null,
  "reveal with bogus correct rejected");
eq(C.parseServerMessage({v: 1, type: "result", youTotal: 812, oppTotal: 640,
    youCorrect: 7, oppCorrect: 5, coins: 30}).coins, 30, "parse result");
eq(C.parseServerMessage({v: 2, type: "result"}), null, "wrong version rejected");
eq(C.parseServerMessage("not json"), null, "garbage rejected");
eq(C.parseServerMessage({v: 1, type: "nope"}), null, "unknown type rejected");
eq(C.parseServerMessage({v: 1, type: "opponent-left"}), {type: "opponent-left"},
  "parse opponent-left");

/* ── endpoint derivation (workers.dev, configurable, no custom domain) ── */
eq(C.duelEndpoint({bot: "https://kiara-vocab-bot.stagmusic4.workers.dev"}),
  "wss://kiara-vocab-bot.stagmusic4.workers.dev/duel", "endpoint derived from bot URL");
eq(C.duelEndpoint({bot: "https://x.workers.dev", duel: "wss://y.workers.dev/duel"}),
  "wss://y.workers.dev/duel", "explicit config endpoint wins");
eq(C.duelEndpoint(null, "ws://localhost:8787/duel"), "ws://localhost:8787/duel",
  "stored override wins");
eq(C.duelEndpoint(null), "wss://kiara-vocab-bot.stagmusic4.workers.dev/duel",
  "default workers.dev endpoint");

/* ── online client with a fake WebSocket ── */
{
  const sent = [], got = [];
  let sock = null;
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 0; sock = this; }
    send(data) { sent.push(JSON.parse(data)); }
    close() { this.readyState = 3; if (this.onclose) this.onclose(); }
  }
  const client = C.createOnlineClient({
    url: "wss://example.workers.dev/duel", WebSocketImpl: FakeWS,
    onMessage: m => got.push(m), onError: () => {}, onClose: () => got.push("closed"),
  });
  eq(client.connect(C.joinMessage({mode: "random", level: "B1", name: "x"})), true,
    "client connects");
  eq(sock.url, "wss://example.workers.dev/duel", "client uses configured endpoint");
  sock.readyState = 1; sock.onopen();
  eq(sent[0].type, "join", "join sent on open");
  sock.onmessage({data: JSON.stringify({v: 1, type: "matched",
    opponent: {name: "حریف", bot: false}})});
  eq(got[0].type, "matched", "matched dispatched");
  sock.onmessage({data: "garbage"});
  eq(got.length, 1, "garbage frame ignored");
  eq(client.send(C.answerMessage(0, 1, 2000)), true, "answer sent");
  eq(sent[1], {v: 1, type: "answer", i: 0, choice: 1, elapsedMs: 2000},
    "answer frame exact");
  client.close();
  eq(got.includes("closed"), false, "own close does not fire onClose");
}

/* ── static wiring ── */
const duelJs = read("web/kiara-duel.js"), duelCss = read("web/kiara-duel.css");
const live = read("web/kiara-live.js"), home = read("web/kiara-home.js");
const buildPy = read("scripts/web/build_web.py"), gradle = read("app/build.gradle.kts");
const patches = read("web/patches.json");
const manifest = read("app/src/main/AndroidManifest.xml");
const mainKt = read("app/src/main/java/com/kiaraen/app/MainActivity.kt");
const hostKt = read("app/src/main/java/com/kiaraen/app/web/KiaraWebHost.kt");
for (const [src, needle, label] of [
  [duelJs, "⬅️ برگشت", "back label ⬅️ برگشت"],
  [duelJs, "🤖", "bot shown with 🤖"],
  [duelJs, "MATCH_WAIT_MS", "8s bot fallback wired"],
  [duelJs, "افزودن اشتباه‌ها به مرور", "add wrong to review button"],
  [duelJs, "دوئل دوباره", "rematch button"],
  [duelCss, "#FECE01", "vivid yellow #FECE01"],
  [live, "KL.duelPool", "live exposes duelPool"],
  [live, "KL.duelAward", "live exposes duelAward"],
  [live, "KL.duelAwardInfo", "live exposes duelAwardInfo"],
  [live, "DUEL_COIN_CAP = 200", "live daily duel cap is 200"],
  [live, "ST.xd.dop", "live tracks same-opponent duel counts"],
  [duelJs, "kd-coininfo", "lobby shows per-level coins"],
  [duelCss, ".kd-coininfo", "lobby coin card styled"],
  [live, "KL.duelMistakes", "live exposes duelMistakes"],
  [home, "kh-duel", "home entry row"],
  [buildPy, "kiara-duel.js", "build_web packs duel js"],
  [buildPy, "kiara-duel.css", "build_web packs duel css"],
  [gradle, "kiara-duel.js", "gradle packs duel js"],
  [gradle, "kiara-duel.css", "gradle packs duel css"],
  [gradle, "kiara.duel.url", "gradle endpoint configurable"],
  [patches, "'duel'", "duel screen registered in router"],
  [patches, "duel:'home'", "duel nav maps home"],
  [manifest, 'android:host="duel"', "manifest registers kiaraen://duel"],
  [manifest, 'android:host="auth"', "manifest still registers kiaraen://auth"],
  [mainKt, '"duel" -> handleDuelIntent', "MainActivity routes the duel host"],
  [mainKt, 'getQueryParameter("level")', "MainActivity reads ?level="],
  [mainKt, 'setOf("A2", "B1", "B2", "C1")', "deep-link level whitelist is the duel levels"],
  [mainKt, "handledDuelUri", "recreate does not re-route the same duel link"],
  [hostKt, "fun handleDuelDeepLink", "web host accepts the duel route"],
  [hostKt, "KiaraDuel.open(", "web host delivers the level to KiaraDuel.open"],
  [hostKt, "pendingDuelLevel", "cold-start duel route queues until the page is ready"],
  [duelJs, "normalizeLevel", "duel page validates the routed level itself"],
]) eq(src.includes(needle), true, label);
eq(fs.existsSync(path.join(ROOT, "docs/duel-protocol-v1.md")), true,
  "protocol doc exists");
eq(duelJs.includes("UNTESTED"), true, "online path flagged untested in code");

/* ── lobby/result render: correct per-level coins on screen ──
   Minimal fake DOM: enough for buildScreen/renderLobby/renderResult;
   KL.duelAwardInfo is stubbed to pay the wanted amount (the real cap /
   same-opponent enforcement is covered in test_live.js). */
{
  const fa = n => String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[+d]);
  class FakeEl {
    constructor() {
      this.innerHTML = ""; this.className = ""; this.id = ""; this.style = {};
      this.classList = {contains: () => false, add() {}, remove() {}};
    }
    querySelector() { return new FakeEl(); }
    querySelectorAll() { return []; }
    addEventListener() {}
    appendChild() {}
  }
  const kduel = new FakeEl();
  const curScr = new FakeEl(); curScr.id = "scr-home";
  const goCalls = [];
  let loggedIn = true, infoMode = "pay";
  const awardCalls = [];
  const ui = {console, setTimeout, clearTimeout, setInterval, clearInterval,
    document: {
      getElementById: id => id === "kduel" ? kduel : new FakeEl(),
      createElement: () => new FakeEl(),
      querySelector: sel => sel === ".scr.on" ? curScr : new FakeEl(),
      body: new FakeEl(),
    },
    KiaraAuth: {isLogged: () => loggedIn},
    KIARA: {go: scr => goCalls.push(scr), toast() {}},
    KL: {duelName: () => "تو",
      duelAwardInfo: (want, key) => {
        awardCalls.push([want, key]);
        if (infoMode === "opponent")
          return {paid: 0, want, opponentLimited: true, capped: false};
        if (infoMode === "cap-partial")
          return {paid: 4, want, opponentLimited: false, capped: true};
        return {paid: want, want, opponentLimited: false, capped: false};
      }}};
  ui.window = ui; ui.globalThis = ui;
  vm.createContext(ui);
  vm.runInContext(read("web/kiara-duel.js"), ui);
  const S = ui.KiaraDuel.state(), T = ui.KiaraDuel._test;
  for (const lv of C.LEVELS) {
    S.level = lv; T.renderLobby();
    const h = HUMAN[lv], b = BOT[lv];
    eq(kduel.innerHTML.includes(`سکهٔ سطح ${lv}`) &&
       kduel.innerHTML.includes(`برد ${fa(h[0])} · مساوی ${fa(h[1])} · باخت ${fa(h[2])}`),
      true, `lobby ${lv} shows human coins ${h.join("/")}`);
    eq(kduel.innerHTML.includes(
       `با ربات 🤖: برد ${fa(b[0])} · مساوی ${fa(b[1])} · باخت ${fa(b[2])}`),
      true, `lobby ${lv} shows bot coins ${b.join("/")}`);
  }
  eq(kduel.innerHTML.includes("سقف روزانه ۲۰۰ سکه") &&
     kduel.innerHTML.includes("حداقل ۳ جواب درست"), true,
    "lobby states min-3-correct and 200/day cap");
  loggedIn = false; S.level = "B1"; T.renderLobby();
  eq(kduel.innerHTML.includes("مهمان سکه نمی‌گیرد"), true, "guest lobby says no coins");
  loggedIn = true;

  const settleCase = ({level, opponent, outcome, correct, serverCoins = null}) => {
    S.level = level; S.opponent = opponent; S.coinsSettled = false;
    S.result = {youTotal: 800, oppTotal: 600, youCorrect: correct,
      oppCorrect: 5, wrong: []};
    T.settleCoins(outcome, serverCoins, correct);
    T.renderResult();
    return kduel.innerHTML;
  };
  for (const lv of C.LEVELS) {
    const html = settleCase({level: lv, opponent: {name: "سارا", bot: false, id: "u1"},
      outcome: "win", correct: 7});
    eq(html.includes(`🪙 +${fa(HUMAN[lv][0])} سکه گرفتی`), true,
      `result ${lv} human win shows +${HUMAN[lv][0]} coins`);
  }
  eq(awardCalls[awardCalls.length - 1], [30, "u:u1"],
    "settle passes amount + opponent key to live");
  let html = settleCase({level: "B2", opponent: {name: "ربات کیارا", bot: true},
    outcome: "draw", correct: 4});
  eq(html.includes("🪙 +۵ سکه گرفتی"), true, "result B2 bot draw shows +5 (half floor)");
  eq(awardCalls[awardCalls.length - 1], [5, "bot"], "bot settle keyed as bot");
  html = settleCase({level: "C1", opponent: {name: "سارا", bot: false},
    outcome: "loss", correct: 3});
  eq(html.includes("🪙 +۵ سکه گرفتی"), true, "result C1 loss with 3 correct shows +5");
  html = settleCase({level: "C1", opponent: {name: "سارا", bot: false},
    outcome: "win", correct: 2});
  eq(S.coins, 0, "<3 correct settles 0");
  eq(html.includes("کمتر از ۳ جواب درست"), true, "result explains <3 correct = no coins");
  eq(awardCalls[awardCalls.length - 1][0], 0,
    "0-coin game still recorded vs the opponent");
  html = settleCase({level: "B1", opponent: {name: "سارا", bot: false},
    outcome: "win", correct: 7, serverCoins: 7});
  eq(html.includes("🪙 +۷ سکه گرفتی"), true, "result shows server-authoritative 7, not table 15");
  infoMode = "opponent";
  html = settleCase({level: "B1", opponent: {name: "سارا", bot: false},
    outcome: "win", correct: 7});
  eq(html.includes("سقف ۳ دوئل سکه‌دار امروز با این حریف پر شده"), true,
    "result explains same-opponent limit");
  infoMode = "cap-partial";
  html = settleCase({level: "C1", opponent: {name: "سارا", bot: false},
    outcome: "win", correct: 7});
  eq(html.includes("🪙 +۴ سکه گرفتی") && html.includes("سقف روزانهٔ ۲۰۰"),
    true, "result shows partial daily-cap payment + cap note");
  infoMode = "pay";
  /* duplicate settle of the same match pays/counts once */
  const callsBefore = awardCalls.length, coinsBefore = S.coins;
  T.settleCoins("win", null, 7);
  eq([awardCalls.length, S.coins], [callsBefore, coinsBefore],
    "duplicate settle does not pay or count twice");
  loggedIn = false;
  const guestCalls = awardCalls.length;
  html = settleCase({level: "C1", opponent: {name: "ربات کیارا", bot: true},
    outcome: "win", correct: 10});
  eq([S.coins, awardCalls.length], [0, guestCalls],
    "guest settles 0 and is not counted");
  eq(html.includes("حالت مهمان: سکه‌ای در کار نیست"), true, "guest result says no coins");
  loggedIn = true;

  /* ── deep-link route: open(level) preselects + shows the lobby ── */
  S.view = "question"; S.q = {en: "x", options: ["الف", "ب", "ج", "د"], correct: 0};
  goCalls.length = 0;
  ui.KiaraDuel.open("c1");
  eq([S.level, S.view, goCalls], ["C1", "lobby", ["duel"]],
    "kiaraen://duel?level=c1 leaves the match, preselects C1, routes to duel");
  eq(kduel.innerHTML.includes('kd-level on" data-level="C1"') &&
     kduel.innerHTML.includes("سکهٔ سطح C1"), true,
    "lobby renders C1 selected with C1 coins");
  ui.KiaraDuel.open("ZZ");
  eq([S.level, S.view], ["C1", "lobby"],
    "unknown deep-link level keeps the current level, still routes to lobby");
  ui.KiaraDuel.open("");
  eq(S.level, "C1", "missing deep-link level keeps the current level");
  ui.KiaraDuel.open(" a2 ");
  eq(S.level, "A2", "deep-link level trims + uppercases in the page too");
  ui.KiaraDuel.open();
  eq([S.level, S.view], ["A2", "lobby"],
    "plain open() keeps the preselected level (touched, no default override)");
  /* auth gate: preselect but do not route past login */
  curScr.id = "scr-login"; goCalls.length = 0;
  ui.KiaraDuel.open("B2");
  eq([S.level, goCalls], ["B2", []],
    "deep link on the login screen preselects B2 without bypassing the gate");
  curScr.id = "scr-home";
  ui.KiaraDuel.open("B2");
  eq(goCalls, ["duel"], "same link routes to duel once past the gate");
}

console.log(fail ? `\n${fail}/${total} FAILURE(S)` : `\nall ok (${total})`);
process.exit(fail ? 1 : 0);
