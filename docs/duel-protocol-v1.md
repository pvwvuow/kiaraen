# Duel protocol v1 (⚔️ دوئل لغت)

Client: `web/kiara-duel.js`. Transport: one WebSocket per match to the
workers.dev Worker, path `/duel` (e.g.
`wss://kiara-vocab-bot.stagmusic4.workers.dev/duel`). No custom domain.
The endpoint is configurable at build time (`kiara.duel.url` in
`local.properties` / `KIARA_DUEL` env → `window.KIARA_CFG.duel`); when
empty the client derives it from the bot Worker URL (https→wss, +`/duel`).
A per-device override exists for testing: `localStorage['kiara.duel.url']`.

> Status 2026-12-29: the server endpoint is **not live yet**
> (`GET /duel` → 404). The client is implemented against this protocol
> and is fully playable offline vs the local 🤖 bot simulation; the
> online path is **untested against a real server** until the Worker
> implements this document.

All frames are JSON objects with `v: 1` and a `type`. Unknown/invalid
frames are ignored by the client.

Deep link (v0.10.20): `kiaraen://duel?level=B2` opens the app on the
duel lobby with that level preselected. Levels are `A2`/`B1`/`B2`/`C1`
(case-insensitive); a missing or unknown level opens the lobby on its
default level. Android registers the `duel` host in the manifest,
`MainActivity` whitelists the level, and the page re-validates it in
`KiaraDuel.open(level)` — nothing unvalidated reaches the lobby.

## Rules (both sides must agree)

- Levels: `A2`, `B1`, `B2`, `C1`.
- 10 questions, EN word + 4 FA meanings, 10 000 ms per question.
- Correct answer: `100 + round(50 * (1 - elapsedMs / 10000))` points
  (100–150). Wrong / timeout: 0.
- Reveal after both answers are in or the window closes; it shows the
  correct option and both players' choices.
- Random matchmaking: if no human is matched within 8 s the client
  closes the socket and plays the local bot instead (🤖 shown). A socket
  error before `matched` falls back to the bot immediately. The server
  may also match a server-side bot — then `opponent.bot` must be `true`
  so the 🤖 is shown honestly.
- Friend match: 6-digit code. Creator sends `mode:"friend-create"` with
  a client-generated code; the friend sends `mode:"friend-join"` with
  the same code. No bot fallback for friend matches.
- Guest players never join online (client-side rule): offline bot, no
  coins.
- Coins (Mohammad's design, exact; human win/draw/loss per level):
  A2 10/5/2, B1 15/7/3, B2 22/11/4, C1 30/15/5. Against a bot every
  outcome pays half, floored (e.g. B1 bot: 7/3/1). Fewer than 3 correct
  answers pays 0. From the 4th settled game of the day against the
  same opponent no coins are paid, and duel coins cap at 200/day; the
  client tracks both locally (opponent key + daily counter, synced
  with the rest of the daily counters). The server should enforce the
  same rules for online matches.
- A `coins` value in `result` is authoritative for the amount when
  present: the client pays that value instead of the table (it is not
  halved for a bot), sanity-clamped to 0..50, with the guest,
  fewer-than-3-correct, same-opponent and 200/day gates still applied
  locally. Omit `coins` to let the client table decide.

## Client → server

```jsonc
{ "v":1, "type":"join", "mode":"random"|"friend-create"|"friend-join",
  "level":"B1", "code":"123456",        // code only for friend modes
  "name":"…", "token":"<supabase access token>" }  // token when signed in
{ "v":1, "type":"answer", "i":0, "choice":2, "elapsedMs":3400 }
  // choice -1 = timeout / no answer; elapsedMs clamped 0..10000
{ "v":1, "type":"rematch" }
{ "v":1, "type":"leave" }
```

The server should verify `token` (Supabase JWT) before matchmaking a
signed-in player and use the verified identity, not `name`, for records.
`elapsedMs` is client-reported: clamp it, and prefer server receive
time minus question-send time when they disagree wildly.

## Server → client

```jsonc
{ "v":1, "type":"waiting", "code":"123456" }       // friend-create ack;
                                                    // code may be server-assigned
{ "v":1, "type":"matched", "matchId":"…", "level":"B1",
  "opponent":{ "name":"…", "bot":false, "id":"…" }, "total":10, "questionMs":10000 }
  // opponent.id: stable per-player id when available; the client keys
  // the 3-coin-games/day same-opponent limit on it (falling back to
  // the normalized display name, and to one shared 'bot' key)
{ "v":1, "type":"question", "i":0, "total":10, "en":"brilliant",
  "options":["…","…","…","…"], "questionMs":10000 }
  // never include the correct index here
{ "v":1, "type":"reveal", "i":0, "correct":2, "you":2, "opp":1,
  "youScore":133, "oppScore":0, "youTotal":133, "oppTotal":0 }
{ "v":1, "type":"result", "youTotal":812, "oppTotal":640,
  "youCorrect":7, "oppCorrect":5, "coins":15,
  "wrong":[{ "en":"…", "fa":"…" }] }   // coins/wrong optional;
                                        // client derives wrong from reveals
{ "v":1, "type":"error", "code":"bad-code", "message":"…" }
{ "v":1, "type":"opponent-left" }
```

After `result`, the socket stays open: `rematch` from either side
starts a new match with the same opponent (`matched` → `question` …)
once both sides asked, or after a server-side timeout the server sends
`error`/`opponent-left` and the client returns to the lobby.

## Client fallbacks (already implemented)

- Socket error/close before `matched` in random mode → local bot match.
- 8 s without `matched` in random mode → close socket, local bot match.
- Friend mode failure → honest error toast, back to lobby (no bot).
- No `reveal` within 12 s of answering → abort to lobby (no fake result).
- Wrong answers can be added from the result screen to the existing
  «مرور اشتباهات» mistakes list (`KL.duelMistakes`).
